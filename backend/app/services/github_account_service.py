
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.extensions import db
from app.models import GitHubConnection
from app.services.github_token_service import encrypt_github_token


class GitHubAccountError(Exception):
    """Base exception for GitHub account-linking failures."""


class GitHubAccountConflict(GitHubAccountError):
    """Raised when a GitHub account is already linked elsewhere."""


class GitHubAccountServiceError(GitHubAccountError):
    """Raised when GitHub account linking cannot be completed."""


def link_github_account(
    user,
    github_user_id: int,
    github_login: str,
    access_token: str,
    refresh_token: str | None = None,
    avatar_url: str | None = None,
    token_type: str | None = None,
    granted_scopes: str | None = None,
    access_token_expires_in: int | None = None,
    refresh_token_expires_in: int | None = None,
) -> GitHubConnection:
    """
    Link or update a GitHub account for an existing CloudForge user.

    Never creates a CloudForge user or session.
    OAuth tokens are encrypted before database storage.
    """

    if (
        user is None
        or not getattr(user, "id", None)
        or not isinstance(github_user_id, int)
        or isinstance(github_user_id, bool)
        or github_user_id <= 0
        or not isinstance(github_login, str)
        or not github_login.strip()
        or len(github_login.strip()) > 255
        or not isinstance(access_token, str)
        or not access_token
    ):
        raise GitHubAccountError(
            "Valid CloudForge and GitHub account information is required."
        )

    if refresh_token is not None and (
        not isinstance(refresh_token, str) or not refresh_token
    ):
        raise GitHubAccountError("Invalid GitHub refresh token.")

    if avatar_url is not None and (
        not isinstance(avatar_url, str) or len(avatar_url) > 2048
    ):
        raise GitHubAccountError("Invalid GitHub avatar URL.")

    if token_type is not None and (
        not isinstance(token_type, str) or len(token_type) > 50
    ):
        raise GitHubAccountError("Invalid GitHub token type.")

    if granted_scopes is not None and not isinstance(granted_scopes, str):
        raise GitHubAccountError("Invalid GitHub permission scopes.")

    for duration in (
        access_token_expires_in,
        refresh_token_expires_in,
    ):
        if duration is not None and (
            not isinstance(duration, int)
            or isinstance(duration, bool)
            or duration <= 0
        ):
            raise GitHubAccountError("Invalid token expiration duration.")

    try:
        encrypted_access_token = encrypt_github_token(access_token)

        encrypted_refresh_token = (
            encrypt_github_token(refresh_token)
            if refresh_token is not None
            else None
        )

        now = datetime.now(timezone.utc)

        connection = db.session.scalar(
            select(GitHubConnection).where(
                GitHubConnection.user_id == user.id
            )
        )

        other_connection = db.session.scalar(
            select(GitHubConnection).where(
                GitHubConnection.github_user_id == github_user_id,
                GitHubConnection.user_id != user.id,
            )
        )

        if other_connection is not None:
            raise GitHubAccountConflict(
                "This GitHub account is already linked to another CloudForge account."
            )

        if connection is not None:
            if connection.github_user_id != github_user_id:
                raise GitHubAccountConflict(
                    "Disconnect the currently linked GitHub account before connecting another one."
                )

            connection.github_login = github_login.strip()
            connection.avatar_url = avatar_url
            connection.access_token_encrypted = encrypted_access_token

            if encrypted_refresh_token is not None:
                connection.refresh_token_encrypted = encrypted_refresh_token

            connection.token_type = token_type
            connection.granted_scopes = granted_scopes
            connection.access_token_expires_at = (
                now + timedelta(seconds=access_token_expires_in)
                if access_token_expires_in is not None
                else None
            )
            connection.refresh_token_expires_at = (
                now + timedelta(seconds=refresh_token_expires_in)
                if refresh_token_expires_in is not None
                else None
            )
            connection.last_verified_at = now

        else:
            connection = GitHubConnection(
                user_id=user.id,
                github_user_id=github_user_id,
                github_login=github_login.strip(),
                avatar_url=avatar_url,
                access_token_encrypted=encrypted_access_token,
                refresh_token_encrypted=encrypted_refresh_token,
                token_type=token_type,
                granted_scopes=granted_scopes,
                access_token_expires_at=(
                    now + timedelta(seconds=access_token_expires_in)
                    if access_token_expires_in is not None
                    else None
                ),
                refresh_token_expires_at=(
                    now + timedelta(seconds=refresh_token_expires_in)
                    if refresh_token_expires_in is not None
                    else None
                ),
                last_verified_at=now,
            )

            db.session.add(connection)

        db.session.commit()

        return connection

    except GitHubAccountError:
        db.session.rollback()
        raise

    except IntegrityError as exc:
        db.session.rollback()
        raise GitHubAccountConflict(
            "This GitHub account could not be linked because it conflicts with an existing connection."
        ) from exc

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise GitHubAccountServiceError(
            "GitHub account linking could not be completed."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise GitHubAccountServiceError(
            "GitHub account linking could not be completed."
        ) from exc

def disconnect_github_account(user) -> bool:
    """
    Disconnect the GitHub account linked to a CloudForge user.

    Deletes the stored GitHub connection and encrypted tokens.
    Does not delete or invalidate the CloudForge login session.
    """

    if user is None or not getattr(user, "id", None):
        raise GitHubAccountError(
            "A valid CloudForge user is required."
        )

    try:
        connection = db.session.scalar(
            select(GitHubConnection).where(
                GitHubConnection.user_id == user.id
            )
        )

        if connection is None:
            return False

        db.session.delete(connection)
        db.session.commit()

        return True

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise GitHubAccountServiceError(
            "GitHub account disconnection could not be completed."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise GitHubAccountServiceError(
            "GitHub account disconnection could not be completed."
        ) from exc


def get_github_connection_status(user) -> dict:
    """
    Return safe GitHub connection information for a CloudForge user.

    Never returns OAuth tokens or encrypted token values.
    """

    if user is None or not getattr(user, "id", None):
        raise GitHubAccountError(
            "A valid CloudForge user is required."
        )

    try:
        connection = db.session.scalar(
            select(GitHubConnection).where(
                GitHubConnection.user_id == user.id
            )
        )

        if connection is None:
            return {
                "connected": False,
                "github_account": None,
            }

        return {
            "connected": True,
            "github_account": {
                "id": connection.github_user_id,
                "login": connection.github_login,
                "avatar_url": connection.avatar_url,
                "granted_scopes": connection.granted_scopes,
                "connected_at": (
                    connection.created_at.isoformat()
                    if connection.created_at
                    else None
                ),
                "last_verified_at": (
                    connection.last_verified_at.isoformat()
                    if connection.last_verified_at
                    else None
                ),
                "access_token_expires_at": (
                    connection.access_token_expires_at.isoformat()
                    if connection.access_token_expires_at
                    else None
                ),
            },
        }

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise GitHubAccountServiceError(
            "GitHub connection status could not be retrieved."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise GitHubAccountServiceError(
            "GitHub connection status could not be retrieved."
        ) from exc
