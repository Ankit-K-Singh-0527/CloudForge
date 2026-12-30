from cryptography.fernet import Fernet, InvalidToken
from flask import current_app


class GitHubTokenEncryptionError(Exception):
    """Raised when GitHub token encryption or decryption fails."""


def _get_fernet() -> Fernet:
    """Build a Fernet instance using the configured encryption key."""

    key = current_app.config.get("GITHUB_TOKEN_ENCRYPTION_KEY")

    if not key:
        raise GitHubTokenEncryptionError(
            "GitHub token encryption key is not configured."
        )

    try:
        return Fernet(key.encode("utf-8"))
    except (TypeError, ValueError) as exc:
        raise GitHubTokenEncryptionError(
            "GitHub token encryption key is invalid."
        ) from exc


def encrypt_github_token(token: str) -> str:
    """Encrypt a GitHub OAuth token before database storage."""

    if not isinstance(token, str) or not token:
        raise GitHubTokenEncryptionError(
            "A non-empty token is required."
        )

    try:
        encrypted = _get_fernet().encrypt(
            token.encode("utf-8")
        )

        return encrypted.decode("utf-8")

    except GitHubTokenEncryptionError:
        raise

    except Exception as exc:
        raise GitHubTokenEncryptionError(
            "GitHub token encryption failed."
        ) from exc


def decrypt_github_token(encrypted_token: str) -> str:
    """Decrypt a stored GitHub OAuth token for backend use."""

    if not isinstance(encrypted_token, str) or not encrypted_token:
        raise GitHubTokenEncryptionError(
            "A non-empty encrypted token is required."
        )

    try:
        decrypted = _get_fernet().decrypt(
            encrypted_token.encode("utf-8")
        )

        return decrypted.decode("utf-8")

    except InvalidToken as exc:
        raise GitHubTokenEncryptionError(
            "GitHub token could not be decrypted."
        ) from exc

    except GitHubTokenEncryptionError:
        raise

    except Exception as exc:
        raise GitHubTokenEncryptionError(
            "GitHub token decryption failed."
        ) from exc