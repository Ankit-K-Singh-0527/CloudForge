
import hashlib
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.extensions import db
from app.models import (
    PasswordResetToken,
    User,
    UserCredential,
    UserSession,
)
from app.services.auth_service import register_user
from app.services.password_service import verify_password
from app.services.password_reset_service import (
    create_password_reset_token,
    reset_password,
)
from app.services.session_service import create_session


def _create_test_user():
    return register_user(
        full_name="Ankit Kumar",
        email="ankit@example.com",
        password="CloudForge-Secure-2026",
    )


def test_create_password_reset_token_stores_only_hash(app):
    with app.app_context():
        user = _create_test_user()

        result = create_password_reset_token(user)

        stored_token = db.session.scalar(
            select(PasswordResetToken).where(
                PasswordResetToken.id == result.reset_token.id
            )
        )

        expected_hash = hashlib.sha256(
            result.raw_token.encode("utf-8")
        ).hexdigest()

        assert stored_token is not None
        assert stored_token.token_hash == expected_hash
        assert stored_token.token_hash != result.raw_token
        assert stored_token.used_at is None
        assert stored_token.expires_at > stored_token.created_at


def test_new_reset_token_invalidates_previous_token(app):
    with app.app_context():
        user = _create_test_user()

        first = create_password_reset_token(user)
        second = create_password_reset_token(user)

        assert first.reset_token.used_at is not None
        assert second.reset_token.used_at is None

        assert reset_password(
            first.raw_token,
            "New-Secure-Password-2026",
        ) is False


def test_create_reset_token_rejects_inactive_user(app):
    with app.app_context():
        user = _create_test_user()
        user.is_active = False
        db.session.commit()

        with pytest.raises(ValueError):
            create_password_reset_token(user)


def test_create_reset_token_rejects_google_only_account(app):
    with app.app_context():
        user = User(
            email="google@example.com",
            full_name="Google User",
            is_active=True,
        )

        db.session.add(user)
        db.session.commit()

        with pytest.raises(ValueError):
            create_password_reset_token(user)


def test_reset_password_rejects_unknown_token(app):
    with app.app_context():
        assert reset_password(
            "unknown-reset-token",
            "New-Secure-Password-2026",
        ) is False


def test_reset_password_rejects_expired_token(app):
    with app.app_context():
        user = _create_test_user()
        result = create_password_reset_token(user)

        result.reset_token.expires_at = (
            datetime.now(timezone.utc) - timedelta(minutes=1)
        )
        db.session.commit()

        assert reset_password(
            result.raw_token,
            "New-Secure-Password-2026",
        ) is False

        assert result.reset_token.used_at is not None


def test_reset_password_rejects_used_token(app):
    with app.app_context():
        user = _create_test_user()
        result = create_password_reset_token(user)

        result.reset_token.used_at = datetime.now(timezone.utc)
        db.session.commit()

        assert reset_password(
            result.raw_token,
            "New-Secure-Password-2026",
        ) is False


def test_reset_password_updates_password_and_consumes_token(app):
    with app.app_context():
        user = _create_test_user()
        result = create_password_reset_token(user)

        credential = user.credential
        old_password_hash = credential.password_hash

        success = reset_password(
            result.raw_token,
            "New-Secure-Password-2026",
        )

        db.session.refresh(credential)
        db.session.refresh(result.reset_token)

        assert success is True
        assert credential.password_hash != old_password_hash
        assert verify_password(
            credential.password_hash,
            "New-Secure-Password-2026",
        ) is True
        assert result.reset_token.used_at is not None


def test_reset_password_revokes_all_active_sessions(app):
    with app.app_context():
        user = _create_test_user()

        first_session = create_session(user)
        second_session = create_session(user)

        result = create_password_reset_token(user)

        success = reset_password(
            result.raw_token,
            "New-Secure-Password-2026",
        )

        db.session.refresh(first_session.session)
        db.session.refresh(second_session.session)

        assert success is True
        assert first_session.session.revoked_at is not None
        assert second_session.session.revoked_at is not None


def test_reset_password_token_cannot_be_reused(app):
    with app.app_context():
        user = _create_test_user()
        result = create_password_reset_token(user)

        assert reset_password(
            result.raw_token,
            "New-Secure-Password-2026",
        ) is True

        assert reset_password(
            result.raw_token,
            "Another-Secure-Password-2026",
        ) is False


def test_reset_password_rolls_back_on_session_revocation_failure(
    app,
    monkeypatch,
):
    with app.app_context():
        user = _create_test_user()
        session = create_session(user)
        result = create_password_reset_token(user)

        credential = user.credential
        original_password_hash = credential.password_hash

        from app.services import password_reset_service
        from app.services.session_service import revoke_all_user_sessions

        def fail_after_revocation(user_id, *, commit=True):
            revoke_all_user_sessions(user_id, commit=False)
            raise RuntimeError("Simulated session revocation failure.")

        monkeypatch.setattr(
            password_reset_service,
            "revoke_all_user_sessions",
            fail_after_revocation,
        )

        with pytest.raises(RuntimeError):
            reset_password(
                result.raw_token,
                "New-Secure-Password-2026",
            )

        db.session.refresh(credential)
        db.session.refresh(result.reset_token)
        db.session.refresh(session.session)

        assert credential.password_hash == original_password_hash
        assert result.reset_token.used_at is None
        assert session.session.revoked_at is None
