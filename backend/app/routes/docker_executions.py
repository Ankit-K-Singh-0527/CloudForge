from uuid import UUID

from flask import Blueprint, g, jsonify, request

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


docker_executions_bp = Blueprint(
    "docker_executions",
    __name__,
)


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