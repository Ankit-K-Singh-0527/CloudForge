from uuid import UUID

from flask import Blueprint, current_app, g, jsonify, request

from app.middleware import require_auth, require_csrf
from app.services.docker_execution_service import (
    DockerExecutionError,
    create_docker_execution,
    get_user_docker_execution,
)
from app.services.github_api_client import (
    GitHubAPIError,
    GitHubAuthenticationError,
    GitHubPermissionError,
    GitHubRateLimitError,
    GitHubResourceNotFound,
    GitHubValidationError,
)
from app.services.github_repository_service import (
    GitHubRepositoryValidationError,
)
from app.services.github_token_manager import GitHubTokenError
from app.services.docker_runner_service import (
    DockerRunnerError,
    complete_runner_execution,
    get_runner_execution,
    update_runner_stage,
)
from app.services.github_runner_auth_service import (
    GitHubRunnerAuthenticationError,
    verify_github_runner_token,
)


docker_executions_bp = Blueprint(
    "docker_executions",
    __name__,
)
def _authenticate_runner():
    """Authenticate a request from the authorised GitHub Actions runner."""

    authorization = request.headers.get("Authorization", "")
    scheme, separator, token = authorization.partition(" ")

    if (
        not separator
        or scheme.lower() != "bearer"
        or not token.strip()
    ):
        return None, (
            jsonify({"error": "Runner authentication is required."}),
            401,
        )

    try:
        claims = verify_github_runner_token(token.strip())

    except GitHubRunnerAuthenticationError:
        return None, (
            jsonify({"error": "Runner authentication failed."}),
            401,
        )

    return claims, None


@docker_executions_bp.post("/docker/executions")
@require_auth
@require_csrf
def create_execution():
    """Create a Docker execution request for a GitHub repository."""

    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({
            "error": "A valid JSON request body is required."
        }), 400

    try:
        execution = create_docker_execution(
            user=g.current_user,
            repository_full_name=payload.get(
                "repository_full_name"
            ),
            branch=payload.get("branch"),
            build_config=payload.get("build_config"),
        )

        return jsonify({
            "message": "Docker execution request created successfully.",
            "execution": {
                "id": str(execution.id),
                "repository": execution.repository_full_name,
                "branch": execution.branch_name,
                "commit_sha": execution.commit_sha,
                "status": execution.status,
                "created_at": execution.created_at.isoformat(),
                "expires_at": execution.expires_at.isoformat(),
            },
        }), 201

    except DockerExecutionError as exc:
        return jsonify({
            "error": str(exc),
        }), 400

    except GitHubAuthenticationError:
        return jsonify({
            "error": "GitHub authentication failed. Reconnect GitHub.",
        }), 401

    except GitHubPermissionError:
        return jsonify({
            "error": "Your connected GitHub account lacks the required permission.",
        }), 403

    except GitHubResourceNotFound:
        return jsonify({
            "error": "The requested GitHub repository or branch was not found or is inaccessible.",
        }), 404

    except GitHubRateLimitError:
        return jsonify({
            "error": "GitHub API rate limit reached. Try again later.",
        }), 429

    except (
        GitHubValidationError,
        GitHubRepositoryValidationError,
    ) as exc:
        return jsonify({
            "error": str(exc),
        }), 400

    except GitHubTokenError:
        return jsonify({
            "error": "GitHub credentials are unavailable. Reconnect GitHub.",
        }), 401

    except GitHubAPIError:
        return jsonify({
            "error": "Unable to retrieve the GitHub repository snapshot.",
        }), 502

    except Exception:
        from flask import current_app

        current_app.logger.exception(
            "Docker execution creation failed."
        )

        return jsonify({
            "error": "An unexpected error occurred while creating the execution.",
        }), 500


@docker_executions_bp.get("/docker/executions/<string:execution_id>")
@require_auth
def get_execution(execution_id: str):
    """Retrieve execution status for the authenticated user."""

    try:
        parsed_id = UUID(execution_id)

    except ValueError:
        return jsonify({
            "error": "Invalid execution ID."
        }), 400

    execution = get_user_docker_execution(
        g.current_user,
        parsed_id,
    )

    if execution is None:
        return jsonify({
            "error": "Docker execution not found."
        }), 404

    return jsonify({
        "execution": {
            "id": str(execution.id),
            "repository": execution.repository_full_name,
            "branch": execution.branch_name,
            "commit_sha": execution.commit_sha,
            "status": execution.status,
            "current_stage": execution.current_stage,
            "result": execution.result,
            "error_message": execution.error_message,
            "created_at": execution.created_at.isoformat(),
            "started_at": (
                execution.started_at.isoformat()
                if execution.started_at else None
            ),
            "completed_at": (
                execution.completed_at.isoformat()
                if execution.completed_at else None
            ),
            "expires_at": execution.expires_at.isoformat(),
        },
    }), 200



@docker_executions_bp.get(
    "/internal/docker/executions/<string:execution_id>"
)
def get_runner_execution_route(execution_id: str):
    """Allow the authenticated runner to retrieve an execution snapshot."""

    _, auth_error = _authenticate_runner()

    if auth_error:
        return auth_error

    try:
        parsed_id = UUID(execution_id)

    except ValueError:
        return jsonify({"error": "Invalid execution ID."}), 400

    try:
        execution = get_runner_execution(parsed_id)

        return jsonify({
            "execution": execution,
        }), 200

    except DockerRunnerError as exc:
        return jsonify({"error": str(exc)}), 400

    except Exception:
        current_app.logger.exception(
            "Runner failed to retrieve Docker execution."
        )

        return jsonify({
            "error": "Unable to retrieve the Docker execution.",
        }), 500


@docker_executions_bp.patch(
    "/internal/docker/executions/<string:execution_id>/stage"
)
def update_runner_execution_stage_route(execution_id: str):
    """Allow the runner to report its current execution stage."""

    _, auth_error = _authenticate_runner()

    if auth_error:
        return auth_error

    try:
        parsed_id = UUID(execution_id)

    except ValueError:
        return jsonify({"error": "Invalid execution ID."}), 400

    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({
            "error": "A valid JSON request body is required.",
        }), 400

    try:
        result = update_runner_stage(
            parsed_id,
            payload.get("stage"),
        )

        return jsonify({
            "message": "Execution stage updated.",
            "execution": result,
        }), 200

    except DockerRunnerError as exc:
        return jsonify({"error": str(exc)}), 400

    except Exception:
        current_app.logger.exception(
            "Runner failed to update Docker execution stage."
        )

        return jsonify({
            "error": "Unable to update the execution stage.",
        }), 500


@docker_executions_bp.post(
    "/internal/docker/executions/<string:execution_id>/complete"
)
def complete_runner_execution_route(execution_id: str):
    """Receive runner results and publish generated files to GitHub."""

    _, auth_error = _authenticate_runner()

    if auth_error:
        return auth_error

    try:
        parsed_id = UUID(execution_id)

    except ValueError:
        return jsonify({"error": "Invalid execution ID."}), 400

    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({
            "error": "A valid JSON request body is required.",
        }), 400

    try:
        result = complete_runner_execution(
            parsed_id,
            payload,
        )

        return jsonify({
            "message": "Docker execution completion received.",
            "execution": result,
        }), 200

    except DockerRunnerError as exc:
        return jsonify({"error": str(exc)}), 400

    except GitHubAuthenticationError:
        return jsonify({
            "error": "The connected GitHub account needs to be reconnected.",
        }), 401

    except GitHubPermissionError:
        return jsonify({
            "error": "The connected GitHub account lacks publication permission.",
        }), 403

    except GitHubResourceNotFound:
        return jsonify({
            "error": "The GitHub repository or destination branch was not found.",
        }), 404

    except GitHubRateLimitError:
        return jsonify({
            "error": "GitHub API rate limit reached.",
        }), 429

    except GitHubAPIError:
        current_app.logger.exception(
            "GitHub API failed during Docker output publication."
        )

        return jsonify({
            "error": "GitHub publication failed.",
        }), 502

    except GitHubTokenError:
        return jsonify({
            "error": "GitHub credentials are unavailable. Reconnect GitHub.",
        }), 401

    except Exception:
        current_app.logger.exception(
            "Runner completion or GitHub publication failed."
        )

        return jsonify({
            "error": "Unable to complete Docker execution publication.",
        }), 500
