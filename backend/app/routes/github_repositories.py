
from flask import Blueprint, current_app, g, jsonify, request

from app.middleware import require_auth, require_csrf
from app.services.github_api_client import (
    GitHubAPIError,
    GitHubAuthenticationError,
    GitHubPermissionError,
    GitHubRateLimitError,
    GitHubResourceNotFound,
    GitHubValidationError,
)
from app.services.github_token_manager import (
    GitHubReauthorizationRequired,
    GitHubTokenError,
)
from app.services.github_repository_service import (
    GitHubRepositoryValidationError,
    get_repository,
    list_repository_branches,
    list_user_repositories,
    create_repository_branch,
    create_user_repository,
)
from app.services.github_publish_service import publish_project_files


github_repositories_bp = Blueprint(
    "github_repositories",
    __name__,
)


def _positive_integer(value: str | None, default: int) -> int:
    if value is None:
        return default

    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise GitHubRepositoryValidationError(
            "Pagination values must be integers."
        ) from exc

    if parsed <= 0:
        raise GitHubRepositoryValidationError(
            "Pagination values must be positive."
        )

    return parsed


def _github_error_response(exc):
    if isinstance(exc, GitHubReauthorizationRequired):
        return jsonify({
            "error": "GitHub authorization has expired. Reconnect GitHub.",
            "code": "github_reauthorization_required",
        }), 401

    if isinstance(exc, GitHubAuthenticationError):
        return jsonify({
            "error": "GitHub authentication failed. Reconnect GitHub.",
            "code": "github_authentication_failed",
        }), 401

    if isinstance(exc, GitHubPermissionError):
        return jsonify({
            "error": "The connected GitHub account lacks the required permission.",
            "code": "github_permission_denied",
        }), 403

    if isinstance(exc, GitHubResourceNotFound):
        return jsonify({
            "error": "The requested GitHub resource was not found or is inaccessible.",
            "code": "github_resource_not_found",
        }), 404

    if isinstance(exc, GitHubRateLimitError):
        response = {
            "error": "GitHub API rate limit reached. Try again later.",
            "code": "github_rate_limited",
        }

        if exc.retry_after is not None:
            response["retry_after"] = exc.retry_after

        return jsonify(response), 429

    if isinstance(exc, GitHubValidationError):
        return jsonify({
            "error": "GitHub rejected the request.",
            "code": "github_request_invalid",
        }), 400

    if isinstance(exc, GitHubRepositoryValidationError):
        return jsonify({
            "error": str(exc),
            "code": "invalid_repository_request",
        }), 400

    if isinstance(exc, GitHubTokenError):
        return jsonify({
            "error": "GitHub credentials could not be retrieved. Reconnect GitHub if the problem continues.",
            "code": "github_token_error",
        }), 401

    if isinstance(exc, GitHubAPIError):
        current_app.logger.warning(
            "GitHub API operation failed with status %s.",
            exc.status_code,
        )
        return jsonify({
            "error": "Unable to complete the GitHub API request.",
            "code": "github_api_error",
        }), 502

    current_app.logger.exception(
        "Unexpected GitHub repository operation failure."
    )
    return jsonify({
        "error": "An unexpected error occurred while accessing GitHub.",
        "code": "github_internal_error",
    }), 500


@github_repositories_bp.get("/github/repositories")
@require_auth
def github_repositories():
    """List repositories accessible to the connected GitHub account."""

    try:
        page = _positive_integer(request.args.get("page"), 1)
        per_page = _positive_integer(
            request.args.get("per_page"),
            30,
        )

        result = list_user_repositories(
            g.current_user,
            page=page,
            per_page=per_page,
            visibility=request.args.get("visibility", "all"),
            sort=request.args.get("sort", "updated"),
            direction=request.args.get("direction", "desc"),
        )

        return jsonify(result), 200

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_error_response(exc)

    except Exception as exc:
        return _github_error_response(exc)


@github_repositories_bp.get(
    "/github/repositories/<string:owner>/<string:repository>"
)
@require_auth
def github_repository_detail(owner: str, repository: str):
    """Retrieve one repository's details."""

    try:
        result = get_repository(
            g.current_user,
            owner,
            repository,
        )

        return jsonify({
            "repository": result,
        }), 200

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_error_response(exc)

    except Exception as exc:
        return _github_error_response(exc)


@github_repositories_bp.get(
    "/github/repositories/<string:owner>/<string:repository>/branches"
)
@require_auth
def github_repository_branches(owner: str, repository: str):
    """List branches belonging to one repository."""

    try:
        page = _positive_integer(request.args.get("page"), 1)
        per_page = _positive_integer(
            request.args.get("per_page"),
            100,
        )

        result = list_repository_branches(
            g.current_user,
            owner,
            repository,
            page=page,
            per_page=per_page,
        )

        return jsonify(result), 200

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_error_response(exc)

    except Exception as exc:
        return _github_error_response(exc)



@github_repositories_bp.post("/github/repositories")
@require_auth
@require_csrf
def github_create_repository():
    """Create a new repository under the connected GitHub account."""

    try:
        payload = request.get_json(silent=True)

        if not isinstance(payload, dict):
            raise GitHubRepositoryValidationError(
                "A valid JSON request body is required."
            )

        result = create_user_repository(
            g.current_user,
            name=payload.get("name"),
            description=payload.get("description"),
            private=payload.get("private", True),
        )

        return jsonify({
            "message": "GitHub repository created successfully.",
            "repository": result,
        }), 201

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_error_response(exc)

    except Exception as exc:
        return _github_error_response(exc)


@github_repositories_bp.post(
    "/github/repositories/<string:owner>/<string:repository>/branches"
)
@require_auth
@require_csrf
def github_create_repository_branch(owner: str, repository: str):
    """Create a dedicated CloudForge branch from an existing branch."""

    try:
        payload = request.get_json(silent=True)

        if not isinstance(payload, dict):
            raise GitHubRepositoryValidationError(
                "A valid JSON request body is required."
            )

        result = create_repository_branch(
            g.current_user,
            owner,
            repository,
            base_branch=payload.get("base_branch"),
            branch_name=payload.get("branch_name"),
        )

        return jsonify({
            "message": "CloudForge branch created successfully.",
            "branch": result,
        }), 201

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_error_response(exc)

    except Exception as exc:
        return _github_error_response(exc)


@github_repositories_bp.post(
    "/github/repositories/<string:owner>/<string:repository>/publish"
)
@require_auth
@require_csrf
def github_publish_repository_files(owner: str, repository: str):
    """Publish project files to a dedicated CloudForge branch."""

    try:
        payload = request.get_json(silent=True)

        if not isinstance(payload, dict):
            raise GitHubRepositoryValidationError(
                "A valid JSON request body is required."
            )

        result = publish_project_files(
            g.current_user,
            owner,
            repository,
            branch_name=payload.get("branch_name"),
            commit_message=payload.get("commit_message"),
            files=payload.get("files"),
        )

        return jsonify({
            "message": "Project files published successfully.",
            "publication": result,
        }), 201

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_error_response(exc)

    except Exception as exc:
        return _github_error_response(exc)
