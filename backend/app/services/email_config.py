
from flask import current_app


class EmailConfigurationError(Exception):
    """Raised when email delivery configuration is incomplete."""


def get_email_config() -> dict[str, str]:
    """
    Retrieve and validate transactional email configuration.

    Reads values from the active Flask application configuration.
    """

    required_settings = {
        "RESEND_API_KEY": current_app.config.get("RESEND_API_KEY"),
        "MAIL_FROM": current_app.config.get("MAIL_FROM"),
        "FRONTEND_URL": current_app.config.get("FRONTEND_URL"),
    }

    missing_settings = [
        name
        for name, value in required_settings.items()
        if not isinstance(value, str) or not value.strip()
    ]

    if missing_settings:
        raise EmailConfigurationError(
            "Email configuration is incomplete: "
            + ", ".join(missing_settings)
        )

    return {
        name: value.strip()
        for name, value in required_settings.items()
    }
