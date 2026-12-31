
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.extensions import db
from app.models import RenderConnection
from app.services.render_api_service import RenderAPIClient
from app.services.render_token_service import (
    encrypt_render_token,
    decrypt_render_token,
)


class RenderAccountError(Exception):
    """Base exception for Render account connection failures."""


class RenderWorkspaceNotAccessible(RenderAccountError):
    """The selected workspace is not accessible to the API key."""


class RenderAccountServiceError(RenderAccountError):
    """A Render account database operation failed."""


def verify_render_workspaces(api_key: str) -> list[dict]:
    """
    Verify a Render API key and return its accessible workspaces.

    Only safe workspace fields are returned. The API key is not stored
    by this operation.
    """

    if (
        not isinstance(api_key, str)
        or not api_key.strip()
        or len(api_key) > 4096
    ):
        raise RenderAccountError(
            "A valid Render API key is required."
        )

    client = RenderAPIClient(api_key)

    try:
        workspaces = client.list_workspaces()

        safe_workspaces = []

        for workspace in workspaces:
            workspace_id = workspace.get("id")
            workspace_name = workspace.get("name")
            workspace_type = workspace.get("type")

            if (
                isinstance(workspace_id, str)
                and workspace_id.strip()
                and isinstance(workspace_name, str)
                and workspace_name.strip()
            ):
                safe_workspaces.append({
                    "id": workspace_id,
                    "name": workspace_name,
                    "type": workspace_type,
                })

        if not safe_workspaces:
            raise RenderAccountError(
                "No accessible Render workspaces were found."
            )

        return safe_workspaces

    finally:
        client.close()


def connect_render_account(
    user,
    api_key: str,
    owner_id: str,
) -> RenderConnection:
    """
    Verify and connect a Render workspace to a CloudForge user.

    The workspace is checked against the workspaces accessible to
    the supplied API key before the encrypted key is stored.
    """

    if user is None or not getattr(user, "id", None):
        raise RenderAccountError(
            "A valid CloudForge user is required."
        )

    if (
        not isinstance(api_key, str)
        or not api_key.strip()
        or len(api_key) > 4096
    ):
        raise RenderAccountError(
            "A valid Render API key is required."
        )

    if (
        not isinstance(owner_id, str)
        or not owner_id.strip()
        or len(owner_id) > 255
    ):
        raise RenderAccountError(
            "A valid Render workspace ID is required."
        )

    # Verify the key and confirm the selected workspace is accessible.
    workspaces = verify_render_workspaces(api_key)

    selected_workspace = next(
        (
            workspace
            for workspace in workspaces
            if workspace["id"] == owner_id.strip()
        ),
        None,
    )

    if selected_workspace is None:
        raise RenderWorkspaceNotAccessible(
            "The selected workspace is not accessible to this API key."
        )

    try:
        encrypted_api_key = encrypt_render_token(api_key.strip())

        connection = db.session.scalar(
            select(RenderConnection).where(
                RenderConnection.user_id == user.id
            )
        )

        now = datetime.now(timezone.utc)

        if connection is None:
            connection = RenderConnection(
                user_id=user.id,
                owner_id=selected_workspace["id"],
                workspace_name=selected_workspace["name"],
                api_key_encrypted=encrypted_api_key,
                last_verified_at=now,
            )

            db.session.add(connection)

        else:
            connection.owner_id = selected_workspace["id"]
            connection.workspace_name = selected_workspace["name"]
            connection.api_key_encrypted = encrypted_api_key
            connection.last_verified_at = now

        db.session.commit()

        return connection

    except RenderAccountError:
        db.session.rollback()
        raise

    except IntegrityError as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "The Render connection conflicts with an existing record."
        ) from exc

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "The Render connection could not be saved."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "The Render connection could not be completed."
        ) from exc


def get_render_connection_status(user) -> dict:
    """
    Return safe Render connection information.

    Never returns the plaintext or encrypted API key.
    """

    if user is None or not getattr(user, "id", None):
        raise RenderAccountError(
            "A valid CloudForge user is required."
        )

    try:
        connection = db.session.scalar(
            select(RenderConnection).where(
                RenderConnection.user_id == user.id
            )
        )

        if connection is None:
            return {
                "connected": False,
                "workspace": None,
            }

        return {
            "connected": True,
            "workspace": {
                "id": connection.owner_id,
                "name": connection.workspace_name,
            },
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
        }

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "Render connection status could not be retrieved."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "Render connection status could not be retrieved."
        ) from exc


def get_user_render_client(user) -> tuple[RenderAPIClient, RenderConnection]:
    """
    Retrieve a user's saved Render connection and create an API client.

    The decrypted API key is used only server-side.
    """

    if user is None or not getattr(user, "id", None):
        raise RenderAccountError(
            "A valid CloudForge user is required."
        )

    try:
        connection = db.session.scalar(
            select(RenderConnection).where(
                RenderConnection.user_id == user.id
            )
        )

        if connection is None:
            raise RenderAccountError(
                "A Render account is not connected."
            )

        api_key = decrypt_render_token(
            connection.api_key_encrypted
        )

        return RenderAPIClient(api_key), connection

    except RenderAccountError:
        raise

    except Exception as exc:
        raise RenderAccountServiceError(
            "Saved Render credentials could not be retrieved."
        ) from exc


def disconnect_render_account(user) -> bool:
    """
    Remove the Render connection and encrypted API key.

    This does not affect the CloudForge login session.
    """

    if user is None or not getattr(user, "id", None):
        raise RenderAccountError(
            "A valid CloudForge user is required."
        )

    try:
        connection = db.session.scalar(
            select(RenderConnection).where(
                RenderConnection.user_id == user.id
            )
        )

        if connection is None:
            return False

        db.session.delete(connection)
        db.session.commit()

        return True

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "The Render connection could not be removed."
        ) from exc

    except Exception as exc:
        db.session.rollback()
        raise RenderAccountServiceError(
            "The Render connection could not be removed."
        ) from exc
