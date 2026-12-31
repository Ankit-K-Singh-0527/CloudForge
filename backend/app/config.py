
import os

from dotenv import load_dotenv

load_dotenv()


class BaseConfig:
    SECRET_KEY = os.getenv("SECRET_KEY", "development-only-change-me")

        # Flask session cookie used by Authlib during OAuth.
    SESSION_COOKIE_NAME = "cloudforge_oauth"
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SECURE = False
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_PATH = "/"

    DEBUG = False
    TESTING = False

    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL")
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Transactional email delivery through Resend's HTTPS API.
    RESEND_API_KEY = os.getenv("RESEND_API_KEY")
    MAIL_FROM = os.getenv("MAIL_FROM")
    FRONTEND_URL = os.getenv("FRONTEND_URL")

    # Google OAuth authentication.
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
    GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET")
    GOOGLE_REDIRECT_URI = os.getenv(
        "GOOGLE_REDIRECT_URI",
        "http://127.0.0.1:5000/api/v1/auth/google/callback",
    )

    # GitHub OAuth integration.
    GITHUB_CLIENT_ID = os.getenv("GITHUB_CLIENT_ID")
    GITHUB_CLIENT_SECRET = os.getenv("GITHUB_CLIENT_SECRET")
    GITHUB_REDIRECT_URI = os.getenv("GITHUB_REDIRECT_URI")

    # Encryption key for stored GitHub OAuth tokens.
    GITHUB_TOKEN_ENCRYPTION_KEY = os.getenv(
        "GITHUB_TOKEN_ENCRYPTION_KEY"
    )

    # GitHub Actions Docker runner configuration.
    CLOUDFORGE_RUNNER_DISPATCH_TOKEN = os.getenv(
        "CLOUDFORGE_RUNNER_DISPATCH_TOKEN"
    )

    CLOUDFORGE_RUNNER_REPOSITORY = os.getenv(
        "CLOUDFORGE_RUNNER_REPOSITORY",
        "Ankit-K-Singh-0527/CloudForge",
    )

    CLOUDFORGE_RUNNER_WORKFLOW = os.getenv(
        "CLOUDFORGE_RUNNER_WORKFLOW",
        "docker-execution.yml",
    )

    CLOUDFORGE_RUNNER_REF = os.getenv(
        "CLOUDFORGE_RUNNER_REF",
        "develop",
    )

        # GitHub Actions OIDC authentication for the Docker runner.
    CLOUDFORGE_RUNNER_OIDC_AUDIENCE = os.getenv(
        "CLOUDFORGE_RUNNER_OIDC_AUDIENCE",
        "https://cloudforge-runner",
    )

    CLOUDFORGE_RUNNER_ALLOWED_REPOSITORY = os.getenv(
        "CLOUDFORGE_RUNNER_ALLOWED_REPOSITORY",
        "Ankit-K-Singh-0527/CloudForge",
    )

    CLOUDFORGE_RUNNER_ALLOWED_REF = os.getenv(
        "CLOUDFORGE_RUNNER_ALLOWED_REF",
        "refs/heads/develop",
    )

    # Render
    RENDER_TOKEN_ENCRYPTION_KEY = os.getenv(
        "RENDER_TOKEN_ENCRYPTION_KEY"
    )

    # CloudForge browser authentication cookie.
    AUTH_COOKIE_NAME = "cloudforge_session"
    AUTH_COOKIE_HTTPONLY = True
    AUTH_COOKIE_SECURE = False
    AUTH_COOKIE_SAMESITE = "Lax"
    AUTH_COOKIE_PATH = "/"

    # Frontend origins trusted by the backend.
    FRONTEND_ORIGINS = [
        origin.strip()
        for origin in os.getenv(
            "FRONTEND_ORIGINS",
            "http://localhost:5173",
        ).split(",")
        if origin.strip()
    ]


class DevelopmentConfig(BaseConfig):
    DEBUG = True
    AUTH_COOKIE_SECURE = False


class ProductionConfig(BaseConfig):
    # Production must never use the development fallback.
    SECRET_KEY = os.getenv("SECRET_KEY")
    DEBUG = False

    AUTH_COOKIE_SECURE = True
    AUTH_COOKIE_SAMESITE = "None"

    SESSION_COOKIE_SECURE = True
    SESSION_COOKIE_SAMESITE = "None"

    FRONTEND_ORIGINS = [
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGINS", "").split(",")
        if origin.strip()
    ]


class TestingConfig(BaseConfig):
    TESTING = True
    SECRET_KEY = "test-secret-key"
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    AUTH_COOKIE_SECURE = False


config_by_name = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
}
