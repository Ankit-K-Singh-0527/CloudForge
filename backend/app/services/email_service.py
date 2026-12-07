
import requests

from app.services.email_config import get_email_config


RESEND_API_URL = "https://api.resend.com/emails"
REQUEST_TIMEOUT = 10


class EmailDeliveryError(Exception):
    """Raised when transactional email delivery fails."""


def send_email(
    *,
    to: str,
    subject: str,
    html: str,
    text: str | None = None,
) -> str:
    """
    Send a transactional email through Resend's HTTPS API.

    Returns the provider's email ID after successful acceptance.
    """

    if not isinstance(to, str) or not to.strip():
        raise ValueError("A valid recipient email address is required.")

    if not isinstance(subject, str) or not subject.strip():
        raise ValueError("An email subject is required.")

    if not isinstance(html, str) or not html.strip():
        raise ValueError("HTML email content is required.")

    if text is not None and not isinstance(text, str):
        raise ValueError("Plain-text email content must be a string.")

    email_config = get_email_config()

    headers = {
        "Authorization": f"Bearer {email_config['RESEND_API_KEY']}",
        "Content-Type": "application/json",
    }

    payload = {
        "from": email_config["MAIL_FROM"],
        "to": [to.strip()],
        "subject": subject.strip(),
        "html": html,
    }

    if text is not None:
        payload["text"] = text

    try:
        response = requests.post(
            RESEND_API_URL,
            headers=headers,
            json=payload,
            timeout=REQUEST_TIMEOUT,
        )

    except requests.Timeout as exc:
        raise EmailDeliveryError(
            "Email delivery request timed out."
        ) from exc

    except requests.RequestException as exc:
        raise EmailDeliveryError(
            "Could not communicate with the email provider."
        ) from exc

    if not response.ok:
        raise EmailDeliveryError(
            f"Email provider rejected the request "
            f"(HTTP {response.status_code})."
        )

    try:
        response_data = response.json()
    except ValueError as exc:
        raise EmailDeliveryError(
            "Email provider returned an invalid response."
        ) from exc

    email_id = response_data.get("id")

    if not isinstance(email_id, str) or not email_id:
        raise EmailDeliveryError(
            "Email provider did not return an email ID."
        )

    return email_id
