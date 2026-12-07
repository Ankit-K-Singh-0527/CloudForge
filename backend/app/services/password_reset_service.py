
import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import PasswordResetToken, User, UserCredential
from app.services.password_service import (
    hash_password,
    validate_password,
)
from app.services.session_service import revoke_all_user_sessions


RESET_TOKEN_LIFETIME = timedelta(minutes=30)


@dataclass(frozen=True)
class CreatedPasswordReset:
    """Contains a newly created password-reset token."""

    reset_token: PasswordResetToken
    raw_token: str


def _hash_token(token: str) -> str:
    """Return the SHA-256 hexadecimal digest of a reset token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_password_reset_token(
    user: User,
) -> CreatedPasswordReset:
    """
    Create a password-reset token for an eligible user.

    Only the SHA-256 hash is persisted.
    The raw token is returned once for email delivery.
    Previous unused tokens are invalidated.
    """
    if not isinstance(user, User) or not user.is_active:
        raise ValueError("An active user is required.")

    if user.credential is None:
        raise ValueError(
            "This account does not have password credentials."
        )

    now = datetime.now(timezone.utc)
    raw_token = secrets.token_urlsafe(32)

    try:
        existing_tokens = db.session.scalars(
            select(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_(None),
            )
            .with_for_update()
        ).all()

        for existing_token in existing_tokens:
            existing_token.used_at = now

        reset_token = PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_token(raw_token),
            expires_at=now + RESET_TOKEN_LIFETIME,
            created_at=now,
        )

        db.session.add(reset_token)
        db.session.commit()

        return CreatedPasswordReset(
            reset_token=reset_token,
            raw_token=raw_token,
        )

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError(
            "Password-reset token creation failed."
        ) from exc



def reset_password(
    raw_token: str,
    new_password: str,
) -> bool:
    """
    Reset a user's password using a valid reset token.

    Returns False for invalid, expired, used, or ineligible tokens.
    On success, updates the password, consumes the token,
    and revokes all active sessions in one transaction.
    """
    if (
        not isinstance(raw_token, str)
        or not raw_token
        or not isinstance(new_password, str)
        or not new_password
    ):
        return False

    validate_password(new_password)

    token_hash = _hash_token(raw_token)

    try:
        reset_token = db.session.scalar(
            select(PasswordResetToken)
            .where(
                PasswordResetToken.token_hash == token_hash,
            )
            .with_for_update()
        )

        if reset_token is None or reset_token.used_at is not None:
            return False

        now = datetime.now(timezone.utc)

        expires_at = reset_token.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)

        if now >= expires_at:
            reset_token.used_at = now
            db.session.commit()
            return False

        user = db.session.scalar(
            select(User)
            .where(User.id == reset_token.user_id)
            .with_for_update()
        )

        if user is None or not user.is_active:
            return False

        credential = db.session.scalar(
            select(UserCredential)
            .where(UserCredential.user_id == user.id)
            .with_for_update()
        )

        if credential is None:
            return False

        credential.password_hash = hash_password(new_password)
        credential.updated_at = now
        reset_token.used_at = now

        revoke_all_user_sessions(user.id, commit=False)

        db.session.commit()

        return True

    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError(
            "Password reset could not be completed."
        ) from exc
    except RuntimeError:
        db.session.rollback()
        raise
