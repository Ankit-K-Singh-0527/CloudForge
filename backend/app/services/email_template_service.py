from urllib.parse import urlsplit

from flask import current_app, render_template


class EmailTemplateError(Exception):
    """Raised when an email template cannot be rendered safely."""


def validate_reset_url(reset_url: str) -> str:
    if not isinstance(reset_url, str) or not reset_url.strip():
        raise EmailTemplateError("A valid password reset URL is required.")

    frontend_url = current_app.config.get("FRONTEND_URL")

    if not isinstance(frontend_url, str) or not frontend_url.strip():
        raise EmailTemplateError("Frontend URL is not configured.")

    try:
        expected = urlsplit(frontend_url.strip())
        actual = urlsplit(reset_url.strip())
    except ValueError as exc:
        raise EmailTemplateError("Invalid password reset URL.") from exc

    if (
        expected.scheme not in {"http", "https"}
        or not expected.netloc
        or expected.username is not None
        or expected.password is not None
    ):
        raise EmailTemplateError("Invalid frontend URL configuration.")

    if (
        actual.scheme != expected.scheme
        or actual.netloc != expected.netloc
        or actual.username is not None
        or actual.password is not None
    ):
        raise EmailTemplateError(
            "Password reset URL must use the configured frontend origin."
        )

    return reset_url.strip()


def render_password_reset_email(reset_url: str) -> dict[str, str]:
    safe_reset_url = validate_reset_url(reset_url)

    try:
        html = render_template(
            "emails/password_reset.html",
            reset_url=safe_reset_url,
        )

        text = render_template(
            "emails/password_reset.txt",
            reset_url=safe_reset_url,
        )
    except Exception as exc:
        raise EmailTemplateError(
            "Could not render the password reset email templates."
        ) from exc

    return {
        "html": html,
        "text": text,
    }