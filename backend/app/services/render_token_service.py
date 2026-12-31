
from cryptography.fernet import Fernet, InvalidToken
from flask import current_app


class RenderTokenEncryptionError(Exception):
    """Raised when Render token encryption or decryption fails."""


def _get_fernet() -> Fernet:
    key = current_app.config.get("RENDER_TOKEN_ENCRYPTION_KEY")

    if not key:
        raise RenderTokenEncryptionError(
            "Render token encryption key is not configured."
        )

    try:
        return Fernet(key.encode("utf-8"))
    except (TypeError, ValueError) as exc:
        raise RenderTokenEncryptionError(
            "Render token encryption key is invalid."
        ) from exc


def encrypt_render_token(token: str) -> str:
    if not isinstance(token, str) or not token:
        raise RenderTokenEncryptionError(
            "A non-empty Render API key is required."
        )

    try:
        return _get_fernet().encrypt(
            token.encode("utf-8")
        ).decode("utf-8")

    except RenderTokenEncryptionError:
        raise

    except Exception as exc:
        raise RenderTokenEncryptionError(
            "Render API key encryption failed."
        ) from exc


def decrypt_render_token(encrypted_token: str) -> str:
    if not isinstance(encrypted_token, str) or not encrypted_token:
        raise RenderTokenEncryptionError(
            "A valid encrypted Render API key is required."
        )

    try:
        return _get_fernet().decrypt(
            encrypted_token.encode("utf-8")
        ).decode("utf-8")

    except InvalidToken as exc:
        raise RenderTokenEncryptionError(
            "Render API key could not be decrypted."
        ) from exc

    except RenderTokenEncryptionError:
        raise

    except Exception as exc:
        raise RenderTokenEncryptionError(
            "Render API key decryption failed."
        ) from exc
