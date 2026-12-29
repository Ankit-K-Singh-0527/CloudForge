
from flask import Blueprint, current_app, g, jsonify, redirect, session

from authlib.integrations.base_client.errors import OAuthError
from requests.exceptions import RequestException

from app.extensions import oauth
from app.middleware import require_auth, require_csrf
from app.services.github_account_service import (
    GitHubAccountConflict,
    GitHubAccountError,
    disconnect_github_account,
    get_github_connection_status,
    link_github_account,
)


github_bp = Blueprint("github", __name__)


def _normalize_github_scopes(scopes):
    """Normalize GitHub's granted scopes into a set."""
    if isinstance(scopes, str):
        return set(scopes.replace(",", " ").split())

    if isinstance(scopes, (list, tuple, set)):
        return {
            scope.strip()
            for scope in scopes
            if isinstance(scope, str) and scope.strip()
        }

    return set()


def _settings_redirect(status: str):
    """Return the user to Settings with a GitHub connection result."""
    frontend_url = current_app.config["FRONTEND_URL"].rstrip("/")
    return redirect(f"{frontend_url}/settings?github={status}")


@github_bp.get("/github/connect")
@require_auth
def connect_github():
    """
    Start GitHub OAuth account linking for the authenticated CloudForge user.

    Stores the current CloudForge user ID in the OAuth session so that
    the callback can verify that the same user initiated the connection.
    """

    github = oauth.create_client("github")

    if github is None:
        return jsonify({
            "error": "GitHub authentication is not configured."
        }), 503

    # Bind this OAuth attempt to the currently authenticated CloudForge user.
    session["github_link_user_id"] = str(g.current_user.id)

    try:
        return github.authorize_redirect(
            redirect_uri=current_app.config["GITHUB_REDIRECT_URI"]
        )

    except (OAuthError, RequestException, RuntimeError, ValueError):
        # Remove the temporary binding if OAuth initiation fails.
        session.pop("github_link_user_id", None)

        current_app.logger.exception(
            "GitHub OAuth initiation failed."
        )

        return jsonify({
            "error": "GitHub account connection could not be started."
        }), 500


@github_bp.get("/github/callback")
@require_auth
def github_callback():
    """Verify GitHub OAuth and link the account without creating a new session."""

    github = oauth.create_client("github")

    if github is None:
        session.pop("github_link_user_id", None)
        return _settings_redirect("failed")

    try:
        # Authlib validates the OAuth state stored in its Flask session.
        token = github.authorize_access_token()

        # Ensure the OAuth attempt belongs to the currently logged-in user.
        linked_user_id = session.pop("github_link_user_id", None)

        if (
            linked_user_id is None
            or linked_user_id != str(g.current_user.id)
        ):
            current_app.logger.warning(
                "GitHub OAuth callback user binding validation failed."
            )
            return _settings_redirect("failed")

        # Ensure GitHub granted repository access.
        granted_scopes = token.get("scope")
        normalized_scopes = _normalize_github_scopes(granted_scopes)

        if "repo" not in normalized_scopes:
            current_app.logger.warning(
                "GitHub OAuth completed without the required repo scope."
            )
            return _settings_redirect("insufficient_scope")

        granted_scopes = " ".join(sorted(normalized_scopes))

        # Fetch identity directly from GitHub, not from browser-supplied data.
        response = github.get("user")
        response.raise_for_status()
        github_user = response.json()

        if not isinstance(github_user, dict):
            raise ValueError("Invalid GitHub user response.")

        github_user_id = github_user.get("id")
        github_login = github_user.get("login")
        avatar_url = github_user.get("avatar_url")

        if (
            not isinstance(github_user_id, int)
            or isinstance(github_user_id, bool)
            or not isinstance(github_login, str)
            or not github_login.strip()
        ):
            raise ValueError("GitHub identity information is invalid.")

        link_github_account(
            user=g.current_user,
            github_user_id=github_user_id,
            github_login=github_login,
            avatar_url=avatar_url,
            access_token=token.get("access_token"),
            refresh_token=token.get("refresh_token"),
            token_type=token.get("token_type"),
            granted_scopes=granted_scopes,
            access_token_expires_in=token.get("expires_in"),
            refresh_token_expires_in=token.get(
                "refresh_token_expires_in"
            ),
        )

        return _settings_redirect("connected")

    except GitHubAccountConflict:
        current_app.logger.info(
            "GitHub account linking rejected due to an account conflict."
        )
        return _settings_redirect("account_conflict")

    except GitHubAccountError:
        current_app.logger.exception(
            "GitHub account linking failed."
        )
        return _settings_redirect("failed")

    except (OAuthError, RequestException, ValueError, TypeError):
        current_app.logger.exception(
            "GitHub OAuth callback failed."
        )
        return _settings_redirect("failed")

    finally:
        # Remove temporary user binding after the callback is processed.
        session.pop("github_link_user_id", None)


@github_bp.delete("/github/disconnect")
@require_auth
@require_csrf
def disconnect_github():
    """Disconnect the GitHub account of the authenticated CloudForge user."""

    try:
        disconnected = disconnect_github_account(g.current_user)

        if not disconnected:
            return jsonify({
                "message": "No GitHub account is currently connected.",
                "connected": False,
            }), 200

        return jsonify({
            "message": "GitHub account disconnected successfully.",
            "connected": False,
        }), 200

    except GitHubAccountError:
        current_app.logger.exception(
            "GitHub account disconnection failed."
        )

        return jsonify({
            "error": "Unable to disconnect the GitHub account."
        }), 500


@github_bp.get("/github/status")
@require_auth
def github_connection_status():
    """Return the GitHub connection status of the authenticated user."""

    try:
        status = get_github_connection_status(g.current_user)

        return jsonify(status), 200

    except GitHubAccountError:
        current_app.logger.exception(
            "GitHub connection status retrieval failed."
        )

        return jsonify({
            "error": "GitHub connection status could not be retrieved."
        }), 500
