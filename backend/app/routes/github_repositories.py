
import base64
import json
import re
from uuid import uuid4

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
    get_repository_blob,
    get_repository_tree,
    list_repository_branches,
    list_user_repositories,
    create_repository_branch,
    create_user_repository,
)
from app.services.github_publish_service import (
    MAX_PUBLISH_FILES,
    publish_project_files,
)

from app.services.github_publication_service import (
    get_latest_publication,
    save_publication,
)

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


def _github_publish_error_response(
    exc,
    stage: str,
    repository: dict | None = None,
):
    response, status_code = _github_error_response(exc)

    payload = response.get_json()

    payload["stage"] = stage

    if repository:
        payload["repository"] = {
            "name": repository.get("name"),
            "full_name": repository.get("full_name"),
            "url": repository.get("html_url"),
            "private": repository.get("private"),
        }

    return jsonify(payload), status_code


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

@github_repositories_bp.get(
    "/github/repositories/<string:owner>/<string:repository>/tree"
)
@require_auth
def github_repository_tree(owner: str, repository: str):
    """Retrieve the recursive file and directory tree of a branch."""

    try:
        branch = request.args.get("branch", "").strip()

        if not branch:
            raise GitHubRepositoryValidationError(
                "A repository branch is required."
            )

        result = get_repository_tree(
            g.current_user,
            owner,
            repository,
            branch=branch,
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
    "/github/repositories/<string:owner>/<string:repository>/blobs/<string:sha>"
)
@require_auth
def github_repository_blob(owner: str, repository: str, sha: str):
    """Retrieve a repository file's content using its Git blob SHA."""

    try:
        result = get_repository_blob(
            g.current_user,
            owner,
            repository,
            sha=sha,
        )

        return jsonify({
            "blob": result,
        }), 200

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

@github_repositories_bp.post("/github/publish")
@require_auth
@require_csrf
def github_publish_uploaded_project():
    """
    Automatically create a GitHub repository and publish
    an uploaded project folder to it.
    """

    stage = "repository_creation"
    repository = None

    try:
        folder_name = request.form.get("folder_name", "").strip()
        paths_json = request.form.get("paths")
        uploaded_files = request.files.getlist("files")

        if not folder_name:
            raise GitHubRepositoryValidationError(
                "A project folder name is required."
            )

        if not paths_json:
            raise GitHubRepositoryValidationError(
                "Project file paths are required."
            )

        try:
            paths = json.loads(paths_json)
        except (TypeError, ValueError) as exc:
            raise GitHubRepositoryValidationError(
                "Invalid project file paths."
            ) from exc

        if not isinstance(paths, list) or not paths:
            raise GitHubRepositoryValidationError(
                "At least one project file is required."
            )

        if len(uploaded_files) != len(paths):
            raise GitHubRepositoryValidationError(
                "Uploaded files and file paths do not match."
            )

        if len(uploaded_files) > MAX_PUBLISH_FILES:
            raise GitHubRepositoryValidationError(
                "Too many project files were uploaded."
            )

        # Temporarily read uploaded files into memory.
        # CloudForge does not permanently store project files.
        publish_files = []

        for uploaded_file, relative_path in zip(
            uploaded_files,
            paths,
        ):
            if not uploaded_file or not uploaded_file.filename:
                raise GitHubRepositoryValidationError(
                    "An uploaded project file is invalid."
                )

            file_bytes = uploaded_file.stream.read()

            publish_files.append({
                "path": relative_path,
                "content": base64.b64encode(
                    file_bytes
                ).decode("ascii"),
                "encoding": "base64",
            })

        # Generate a unique repository name from the folder name.
        repository_slug = re.sub(
            r"[^A-Za-z0-9._-]+",
            "-",
            folder_name,
        ).strip("._-")

        if not repository_slug:
            repository_slug = "cloudforge-project"

        repository_name = (
            f"{repository_slug[:85]}-cf-{uuid4().hex[:8]}"
        )

        # Step 1: Automatically create the GitHub repository.
        stage = "repository_creation"

        repository = create_user_repository(
            g.current_user,
            name=repository_name,
            description="Project published through CloudForge.",
            private=True,
        )

        owner = repository["owner"]["login"]
        repository_name = repository["name"]
        default_branch = repository["default_branch"]

        if not owner or not default_branch:
            raise GitHubRepositoryValidationError(
                "GitHub returned incomplete repository information."
            )

        # Step 2: Automatically create the CloudForge branch.
        stage = "branch_creation"

        branch_name = "cloudforge/project-upload"

        create_repository_branch(
            g.current_user,
            owner,
            repository_name,
            base_branch=default_branch,
            branch_name=branch_name,
        )

        # Step 3: Publish the uploaded project files.
        stage = "file_publishing"

        publication = publish_project_files(
            g.current_user,
            owner,
            repository_name,
            branch_name=branch_name,
            commit_message="Initial project upload via CloudForge",
            files=publish_files,
        )

        # Step 4: Return the completed result.
        result = {
            "message": "Project successfully published to GitHub.",
            "repository": {
                "name": repository_name,
                "full_name": repository["full_name"],
                "url": repository["html_url"],
                "private": repository["private"],
            },
            "publication": publication,
        }

        # Persist publication metadata for restoration after refresh.
        save_publication(g.current_user, result)

        return jsonify(result), 201

    except (
        GitHubAPIError,
        GitHubTokenError,
        GitHubRepositoryValidationError,
    ) as exc:
        return _github_publish_error_response(
            exc,
            stage,
            repository,
        )

    except Exception as exc:
        return _github_publish_error_response(
            exc,
            stage,
            repository,
        )

@github_repositories_bp.get("/github/publications/latest")
@require_auth
def github_latest_publication():
    """Return the authenticated user's latest successful publication."""

    try:
        publication = get_latest_publication(g.current_user)

        return jsonify({
            "publication": publication,
        }), 200

    except Exception:
        current_app.logger.exception(
            "Unable to retrieve the latest GitHub publication."
        )

        return jsonify({
            "error": "Unable to retrieve your latest GitHub publication.",
        }), 500