
from urllib.parse import urlencode

from flask import current_app
from sqlalchemy import select

from app.extensions import db
from app.models import User
from app.services.email_service import send_email
from app.services.email_template_service import render_password_reset_email
from app.services.password_reset_service import (
    create_password_reset_token,
)


PASSWORD_RESET_SUBJECT = "Reset your CloudForge password"


def request_password_reset(email: str) -> None:
    """
    Generate and email a password-reset link for an eligible account.

    Nonexistent, inactive, and passwordless accounts are silently ignored.
    Email delivery failures invalidate the generated token before propagating.
    """
    if not isinstance(email, str):
        return

    normalized_email = email.strip().lower()

    if not normalized_email or len(normalized_email) > 320:
        return

    user = db.session.scalar(
        select(User).where(User.email == normalized_email)
    )

    if user is None or not user.is_active or user.credential is None:
        return

    created_reset = create_password_reset_token(user)

    frontend_url = current_app.config["FRONTEND_URL"].rstrip("/")

    query_string = urlencode({"token": created_reset.raw_token})

    reset_url = f"{frontend_url}/reset-password?{query_string}"

    try:
        email_content = render_password_reset_email(reset_url)

        send_email(
            to=user.email,
            subject=PASSWORD_RESET_SUBJECT,
            html=email_content["html"],
            text=email_content["text"],
        )

    except Exception:
        # Do not leave a usable reset token when delivery fails.
        try:
            from datetime import datetime, timezone

            created_reset.reset_token.used_at = datetime.now(timezone.utc)
            db.session.commit()
        except Exception:
            db.session.rollback()

        raise
