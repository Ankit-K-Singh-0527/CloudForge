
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


render_bp = Blueprint("render", __name__)


def _render_error_response(exc):
    """Convert Render integration exceptions into safe API responses."""

    if isinstance(exc, RenderAccountServiceError):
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

    else:
        status_code = 500

    return jsonify({
        "success": False,
        "message": str(exc),
    }), status_code


@render_bp.route("/render/workspaces", methods=["POST"])
@require_auth
@require_csrf
def get_render_workspaces():
    """Verify a Render API key and return its accessible workspaces."""

    data = request.get_json(silent=True) or {}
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
    """Connect the authenticated CloudForge user to a Render workspace."""

    data = request.get_json(silent=True) or {}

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
