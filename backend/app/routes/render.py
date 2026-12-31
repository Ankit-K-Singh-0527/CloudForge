
from uuid import UUID

from flask import Blueprint, current_app, g, jsonify, request

from app.middleware import require_auth, require_csrf

from app.services.render_api_service import (
    RenderAPIError,
    RenderAuthenticationError,
    RenderPermissionError,
    RenderRateLimitError,
    RenderResourceNotFound,
    RenderServiceUnavailable,
    RenderValidationError,
)

from app.services.render_account_service import (
    RenderAccountError,
    RenderAccountServiceError,
    RenderWorkspaceNotAccessible,
    connect_render_account,
    disconnect_render_account,
    get_render_connection_status,
    verify_render_workspaces,
)

from app.services.render_deployment_service import (
    RenderDeploymentError,
    RenderDeploymentPersistenceError,
    RenderDeploymentValidationError,
    create_render_deployment,
    get_user_render_deployments,
    refresh_render_deployment,
    trigger_render_redeployment,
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


render_bp = Blueprint("render", __name__)


def _render_error_response(exc):
    """Convert integration exceptions into safe API responses."""

    if isinstance(exc, RenderDeploymentPersistenceError):
        status_code = 500

    elif isinstance(exc, RenderDeploymentValidationError):
        status_code = 400

    elif isinstance(exc, RenderDeploymentError):
        status_code = 502

    elif isinstance(exc, RenderAccountServiceError):
        status_code = 500

    elif isinstance(exc, RenderAuthenticationError):
        status_code = 401

    elif isinstance(exc, RenderPermissionError):
        status_code = 403

    elif isinstance(exc, RenderRateLimitError):
        status_code = 429

    elif isinstance(exc, RenderResourceNotFound):
        status_code = 404

    elif isinstance(exc, RenderValidationError):
        status_code = 400

    elif isinstance(exc, RenderServiceUnavailable):
        status_code = 503

    elif isinstance(exc, RenderAPIError):
        status_code = 502

    elif isinstance(exc, RenderWorkspaceNotAccessible):
        status_code = 400

    elif isinstance(exc, RenderAccountError):
        status_code = 400

    elif isinstance(exc, GitHubAuthenticationError):
        status_code = 401

    elif isinstance(exc, GitHubPermissionError):
        status_code = 403

    elif isinstance(exc, GitHubRateLimitError):
        status_code = 429

    elif isinstance(exc, GitHubResourceNotFound):
        status_code = 404

    elif isinstance(
        exc,
        (GitHubValidationError, GitHubRepositoryValidationError),
    ):
        status_code = 400

    elif isinstance(exc, GitHubTokenError):
        status_code = 401

    elif isinstance(exc, GitHubAPIError):
        status_code = 502

    else:
        status_code = 500

    return jsonify({
        "success": False,
        "message": str(exc),
    }), status_code


def _serialize_deployment(deployment):
    """Return safe deployment fields for the frontend."""

    return {
        "id": str(deployment.id),
        "service_name": deployment.service_name,
        "service_type": deployment.service_type,
        "repository_full_name": deployment.repository_full_name,
        "branch_name": deployment.branch_name,
        "root_directory": deployment.root_directory,
        "service_url": deployment.service_url,
        "dashboard_url": deployment.dashboard_url,
        "latest_deploy_id": deployment.latest_deploy_id,
        "latest_deploy_status": deployment.latest_deploy_status,
        "last_deployed_at": (
            deployment.last_deployed_at.isoformat()
            if deployment.last_deployed_at
            else None
        ),
        "created_at": (
            deployment.created_at.isoformat()
            if deployment.created_at
            else None
        ),
        "updated_at": (
            deployment.updated_at.isoformat()
            if deployment.updated_at
            else None
        ),
    }


# ---------------------------------------------------------
# Render account connection
# ---------------------------------------------------------

@render_bp.route("/render/workspaces", methods=["POST"])
@require_auth
@require_csrf
def get_render_workspaces():
    """Verify a Render API key and return accessible workspaces."""

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "success": False,
            "message": "A valid JSON request body is required.",
        }), 400

    api_key = data.get("api_key")

    try:
        workspaces = verify_render_workspaces(api_key)

        return jsonify({
            "success": True,
            "workspaces": workspaces,
        }), 200

    except (RenderAPIError, RenderAccountError) as exc:
        current_app.logger.warning(
            "Render workspace verification failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while retrieving Render workspaces."
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve Render workspaces.",
        }), 500


@render_bp.route("/render/connect", methods=["POST"])
@require_auth
@require_csrf
def connect_render():
    """Connect the authenticated user to a Render workspace."""

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "success": False,
            "message": "A valid JSON request body is required.",
        }), 400

    api_key = data.get("api_key")
    owner_id = data.get("owner_id")

    try:
        connection = connect_render_account(
            user=g.current_user,
            api_key=api_key,
            owner_id=owner_id,
        )

        return jsonify({
            "success": True,
            "message": "Render account connected successfully.",
            "workspace": {
                "id": connection.owner_id,
                "name": connection.workspace_name,
            },
            "last_verified_at": (
                connection.last_verified_at.isoformat()
                if connection.last_verified_at
                else None
            ),
        }), 200

    except (RenderAPIError, RenderAccountError) as exc:
        current_app.logger.warning(
            "Render account connection failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while connecting Render account."
        )

        return jsonify({
            "success": False,
            "message": "Unable to connect the Render account.",
        }), 500


@render_bp.route("/render/status", methods=["GET"])
@require_auth
def render_connection_status():
    """Return the authenticated user's Render connection status."""

    try:
        status = get_render_connection_status(g.current_user)

        return jsonify({
            "success": True,
            **status,
        }), 200

    except RenderAccountError as exc:
        current_app.logger.warning(
            "Render connection status failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while checking Render connection status."
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve Render connection status.",
        }), 500


@render_bp.route("/render/disconnect", methods=["DELETE"])
@require_auth
@require_csrf
def disconnect_render():
    """Disconnect the authenticated user's Render account."""

    try:
        disconnected = disconnect_render_account(g.current_user)

        if not disconnected:
            return jsonify({
                "success": True,
                "message": "No Render account connection was found.",
            }), 200

        return jsonify({
            "success": True,
            "message": "Render account disconnected successfully.",
        }), 200

    except RenderAccountError as exc:
        current_app.logger.warning(
            "Render account disconnection failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while disconnecting Render account."
        )

        return jsonify({
            "success": False,
            "message": "Unable to disconnect the Render account.",
        }), 500


# ---------------------------------------------------------
# Render deployments
# ---------------------------------------------------------

@render_bp.route("/render/deployments", methods=["POST"])
@require_auth
@require_csrf
def create_deployment():
    """Create a Render Static Site or Web Service."""

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({
            "success": False,
            "message": "A valid deployment configuration is required.",
        }), 400

    try:
        deployment = create_render_deployment(
            user=g.current_user,
            config=data,
        )

        return jsonify({
            "success": True,
            "message": "Render service created successfully.",
            "deployment": _serialize_deployment(deployment),
        }), 201

    except (
        RenderDeploymentError,
        RenderAccountError,
        RenderAPIError,
        GitHubAPIError,
        GitHubRepositoryValidationError,
        GitHubTokenError,
    ) as exc:
        current_app.logger.warning(
            "Render deployment creation failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while creating Render deployment."
        )

        return jsonify({
            "success": False,
            "message": "Unable to create the Render deployment.",
        }), 500


@render_bp.route("/render/deployments", methods=["GET"])
@require_auth
def list_deployments():
    """List deployments belonging to the authenticated user."""

    try:
        deployments = get_user_render_deployments(
            g.current_user
        )

        return jsonify({
            "success": True,
            "deployments": [
                _serialize_deployment(deployment)
                for deployment in deployments
            ],
        }), 200

    except RenderDeploymentError as exc:
        current_app.logger.warning(
            "Render deployment listing failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while listing Render deployments."
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve Render deployments.",
        }), 500


@render_bp.route(
    "/render/deployments/<string:deployment_id>",
    methods=["GET"],
)
@require_auth
def get_deployment(deployment_id: str):
    """Retrieve a deployment and refresh its status from Render."""

    try:
        parsed_id = UUID(deployment_id)

    except ValueError:
        return jsonify({
            "success": False,
            "message": "Invalid deployment ID.",
        }), 400

    try:
        deployment = refresh_render_deployment(
            user=g.current_user,
            deployment_id=parsed_id,
        )

        if deployment is None:
            return jsonify({
                "success": False,
                "message": "Render deployment not found.",
            }), 404

        return jsonify({
            "success": True,
            "deployment": _serialize_deployment(deployment),
        }), 200

    except (
        RenderDeploymentError,
        RenderAccountError,
        RenderAPIError,
    ) as exc:
        current_app.logger.warning(
            "Render deployment status refresh failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while retrieving Render deployment."
        )

        return jsonify({
            "success": False,
            "message": "Unable to retrieve Render deployment.",
        }), 500



@render_bp.route(
    "/render/deployments/<string:deployment_id>/redeploy",
    methods=["POST"],
)
@require_auth
@require_csrf
def redeploy(deployment_id: str):
    """Trigger a new deployment for a CloudForge-owned Render service."""

    try:
        parsed_id = UUID(deployment_id)

    except ValueError:
        return jsonify({
            "success": False,
            "message": "Invalid deployment ID.",
        }), 400

    data = request.get_json(silent=True)

    if data is None:
        data = {}

    if not isinstance(data, dict):
        return jsonify({
            "success": False,
            "message": "A valid JSON request body is required.",
        }), 400

    try:
        deployment = trigger_render_redeployment(
            user=g.current_user,
            deployment_id=parsed_id,
            clear_cache=data.get("clear_cache", False),
        )

        if deployment is None:
            return jsonify({
                "success": False,
                "message": "Render deployment not found.",
            }), 404

        return jsonify({
            "success": True,
            "message": "Redeployment triggered successfully.",
            "deployment": _serialize_deployment(deployment),
        }), 202

    except (
        RenderDeploymentError,
        RenderAccountError,
        RenderAPIError,
    ) as exc:
        current_app.logger.warning(
            "Render redeployment failed: %s",
            type(exc).__name__,
        )
        return _render_error_response(exc)

    except Exception:
        current_app.logger.exception(
            "Unexpected error while triggering Render redeployment."
        )

        return jsonify({
            "success": False,
            "message": "Unable to trigger Render redeployment.",
        }), 500

