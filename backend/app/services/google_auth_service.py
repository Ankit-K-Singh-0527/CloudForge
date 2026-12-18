import re
import secrets
import unicodedata

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.extensions import db
from app.models import (
    AuditEvent,
    User,
    UserIdentity,
    Workspace,
    WorkspaceMembership,
)


class GoogleAuthenticationError(Exception):
    """Base exception for Google authentication failures."""


class GoogleAccountConflict(GoogleAuthenticationError):
    """Raised when a Google identity conflicts with an existing account."""


class GoogleAuthenticationServiceError(GoogleAuthenticationError):
    """Raised when Google account processing fails."""


def authenticate_google_user(
    provider_user_id: str,
    email: str,
    full_name: str,
    email_verified: bool,
) -> User:
    """
    Find or create a CloudForge user using a verified Google identity.

    Existing accounts are matched by their linked Google provider ID.
    An existing email account is never silently linked.
    """
    if (
        not isinstance(provider_user_id, str)
        or not provider_user_id
        or not isinstance(email, str)
        or not isinstance(full_name, str)
        or not isinstance(email_verified, bool)
        or not email_verified
    ):
        raise GoogleAuthenticationError(
            "Google account information could not be verified."
        )

    normalized_email = email.strip().lower()
    normalized_name = " ".join(full_name.split())

    if not normalized_email or not normalized_name:
        raise GoogleAuthenticationError(
            "Google account information is incomplete."
        )

    try:
        identity = db.session.scalar(
            select(UserIdentity).where(
                UserIdentity.provider == "google",
                UserIdentity.provider_user_id == provider_user_id,
            )
        )

        if identity is not None:
            if not identity.user.is_active:
                raise GoogleAuthenticationError(
                    "This account is unavailable."
                )

            return identity.user

        existing_user = db.session.scalar(
            select(User).where(User.email == normalized_email)
        )

        if existing_user is not None:
            raise GoogleAccountConflict(
                "An account with this email already exists. "
                "Sign in using your existing method."
            )

        user = User(
            email=normalized_email,
            full_name=normalized_name,
            email_verified_at=datetime.now(timezone.utc),
        )

        db.session.add(user)
        db.session.flush()

        identity = UserIdentity(
            user_id=user.id,
            provider="google",
            provider_user_id=provider_user_id,
            provider_email=normalized_email,
        )

        workspace = Workspace(
            name=f"{normalized_name}'s Workspace",
            slug=_generate_workspace_slug(normalized_name),
            kind="personal",
            created_by=user.id,
        )

        db.session.add_all([identity, workspace])
        db.session.flush()

        membership = WorkspaceMembership(
            user_id=user.id,
            workspace_id=workspace.id,
            role="owner",
        )

        audit_event = AuditEvent(
            actor_user_id=user.id,
            workspace_id=workspace.id,
            action="user.registered",
            resource_type="user",
            resource_id=user.id,
            metadata_={
                "registration_method": "google",
            },
        )

        db.session.add_all([membership, audit_event])
        db.session.commit()

        return user

    except GoogleAuthenticationError:
        db.session.rollback()
        raise

    except IntegrityError as exc:
        db.session.rollback()
        raise GoogleAccountConflict(
            "Google authentication could not be completed."
        ) from exc

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise GoogleAuthenticationServiceError(
            "Google authentication could not be completed."
        ) from exc


def _generate_workspace_slug(full_name: str) -> str:
    normalized = unicodedata.normalize("NFKD", full_name)
    ascii_name = normalized.encode("ascii", "ignore").decode("ascii")
    base_slug = re.sub(
        r"[^a-z0-9]+",
        "-",
        ascii_name.lower(),
    ).strip("-")

    if not base_slug:
        base_slug = "workspace"

    return f"{base_slug}-{secrets.token_hex(4)}"