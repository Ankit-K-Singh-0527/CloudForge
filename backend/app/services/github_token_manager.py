
from datetime import datetime, timedelta, timezone

import requests
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import GitHubConnection
from app.services.github_token_service import (
    decrypt_github_token,
    encrypt_github_token,
)


GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token"

TOKEN_REFRESH_TIMEOUT = (5, 15)
TOKEN_EXPIRY_BUFFER_SECONDS = 60


class GitHubTokenError(Exception):
    """Base exception for GitHub token management failures."""


class GitHubReauthorizationRequired(GitHubTokenError):
    """Raised when the user must connect GitHub again."""


class GitHubTokenServiceError(GitHubTokenError):
    """Raised when GitHub token management cannot be completed."""


def _utc_datetime(value: datetime) -> datetime:
    """Normalize a database datetime to UTC."""

    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)

    return value.astimezone(timezone.utc)


def _valid_duration(value) -> bool:
    """Check whether a token lifetime is a positive integer."""

    return (
        isinstance(value, int)
        and not isinstance(value, bool)
        and value > 0
    )


def _refresh_github_token(connection) -> str:
    """
    Refresh an expiring GitHub access token.

    GitHub rotates both access and refresh tokens during refresh.
    The newly issued token pair is encrypted before database storage.
    """

    refresh_token_encrypted = connection.refresh_token_encrypted

    if not refresh_token_encrypted:
        raise GitHubReauthorizationRequired(
            "GitHub authorization has expired. Reconnect your account."
        )

    now = datetime.now(timezone.utc)

    if connection.refresh_token_expires_at is not None:
        refresh_expiry = _utc_datetime(
            connection.refresh_token_expires_at
        )

        if refresh_expiry <= now + timedelta(
            seconds=TOKEN_EXPIRY_BUFFER_SECONDS
        ):
            raise GitHubReauthorizationRequired(
                "GitHub refresh authorization has expired. Reconnect your account."
            )

    try:
        refresh_token = decrypt_github_token(
            refresh_token_encrypted
        )

        from flask import current_app

        client_id = current_app.config.get("GITHUB_CLIENT_ID")
        client_secret = current_app.config.get("GITHUB_CLIENT_SECRET")

        if not client_id or not client_secret:
            raise GitHubTokenServiceError(
                "GitHub OAuth credentials are not configured."
            )

        response = requests.post(
            GITHUB_TOKEN_URL,
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
            headers={
                "Accept": "application/json",
            },
            timeout=TOKEN_REFRESH_TIMEOUT,
        )

        try:
            token_data = response.json()
        except ValueError as exc:
            raise GitHubTokenServiceError(
                "GitHub returned an invalid token refresh response."
            ) from exc

        if not isinstance(token_data, dict):
            raise GitHubTokenServiceError(
                "GitHub returned an invalid token refresh response."
            )

        if token_data.get("error") == "bad_refresh_token":
            raise GitHubReauthorizationRequired(
                "GitHub refresh token is invalid or expired. Reconnect your account."
            )

        response.raise_for_status()

        access_token = token_data.get("access_token")
        new_refresh_token = token_data.get("refresh_token")
        expires_in = token_data.get("expires_in")
        refresh_expires_in = token_data.get(
            "refresh_token_expires_in"
        )

        if (
            not isinstance(access_token, str)
            or not access_token
            or not isinstance(new_refresh_token, str)
            or not new_refresh_token
            or not _valid_duration(expires_in)
            or not _valid_duration(refresh_expires_in)
        ):
            raise GitHubTokenServiceError(
                "GitHub returned incomplete refreshed token information."
            )

        encrypted_access_token = encrypt_github_token(access_token)
        encrypted_refresh_token = encrypt_github_token(
            new_refresh_token
        )

        refreshed_at = datetime.now(timezone.utc)

        connection.access_token_encrypted = encrypted_access_token
        connection.refresh_token_encrypted = encrypted_refresh_token

        connection.access_token_expires_at = (
            refreshed_at + timedelta(seconds=expires_in)
        )

        connection.refresh_token_expires_at = (
            refreshed_at + timedelta(seconds=refresh_expires_in)
        )

        connection.token_type = token_data.get(
            "token_type",
            connection.token_type,
        )

        db.session.commit()

        return access_token

    except GitHubTokenError:
        db.session.rollback()
        raise

    except requests.RequestException as exc:
        db.session.rollback()
        raise GitHubTokenServiceError(
            "Unable to communicate with GitHub token service."
        ) from exc

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise GitHubTokenServiceError(
            "Unable to update refreshed GitHub credentials."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise GitHubTokenServiceError(
            "GitHub token refresh could not be completed."
        ) from exc


def get_github_access_token(user) -> str:
    """
    Retrieve a usable GitHub access token for a CloudForge user.

    Non-expiring tokens are returned directly.
    Expiring tokens are refreshed before they expire.
    """

    if user is None or not getattr(user, "id", None):
        raise GitHubTokenError(
            "A valid CloudForge user is required."
        )

    try:
        connection = db.session.scalar(
            select(GitHubConnection)
            .where(GitHubConnection.user_id == user.id)
            .with_for_update()
        )

        if connection is None:
            raise GitHubReauthorizationRequired(
                "No GitHub account is connected."
            )

        now = datetime.now(timezone.utc)

        # No expiry timestamp means this is a non-expiring token.
        if connection.access_token_expires_at is None:
            return decrypt_github_token(
                connection.access_token_encrypted
            )

        access_expiry = _utc_datetime(
            connection.access_token_expires_at
        )

        # Reuse the current token while it remains safely valid.
        if access_expiry > now + timedelta(
            seconds=TOKEN_EXPIRY_BUFFER_SECONDS
        ):
            return decrypt_github_token(
                connection.access_token_encrypted
            )

        # Expiring token is near expiry or already expired.
        return _refresh_github_token(connection)

    except GitHubTokenError:
        db.session.rollback()
        raise

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise GitHubTokenServiceError(
            "Unable to retrieve GitHub connection information."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise GitHubTokenServiceError(
            "GitHub access token retrieval failed."
        ) from exc
