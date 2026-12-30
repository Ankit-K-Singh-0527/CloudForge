import jwt

from flask import current_app
from jwt import PyJWKClient


GITHUB_OIDC_ISSUER = "https://token.actions.githubusercontent.com"
GITHUB_OIDC_JWKS_URL = (
    "https://token.actions.githubusercontent.com/.well-known/jwks"
)


class GitHubRunnerAuthenticationError(Exception):
    """Raised when a GitHub Actions runner identity is invalid."""


_jwks_client = PyJWKClient(GITHUB_OIDC_JWKS_URL)


def verify_github_runner_token(token: str) -> dict:
    """Verify the identity token issued to the CloudForge GitHub workflow."""

    if not isinstance(token, str) or not token:
        raise GitHubRunnerAuthenticationError(
            "A runner identity token is required."
        )

    audience = current_app.config.get(
        "CLOUDFORGE_RUNNER_OIDC_AUDIENCE"
    )

    allowed_repository = current_app.config.get(
        "CLOUDFORGE_RUNNER_ALLOWED_REPOSITORY"
    )

    allowed_ref = current_app.config.get(
        "CLOUDFORGE_RUNNER_ALLOWED_REF"
    )

    if not audience or not allowed_repository or not allowed_ref:
        raise GitHubRunnerAuthenticationError(
            "Runner authentication is not configured."
        )

    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)

        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=audience,
            issuer=GITHUB_OIDC_ISSUER,
            options={
                "require": [
                    "exp",
                    "iat",
                    "iss",
                    "aud",
                    "repository",
                    "ref",
                    "event_name",
                    "workflow_ref",
                ],
            },
        )

    except jwt.PyJWTError as exc:
        raise GitHubRunnerAuthenticationError(
            "The runner identity token is invalid or expired."
        ) from exc

    expected_workflow_ref = (
        f"{allowed_repository}/.github/workflows/"
        f"{current_app.config['CLOUDFORGE_RUNNER_WORKFLOW']}"
        f"@{allowed_ref}"
    )

    if (
        claims.get("repository") != allowed_repository
        or claims.get("ref") != allowed_ref
        or claims.get("event_name") != "workflow_dispatch"
        or claims.get("workflow_ref") != expected_workflow_ref
    ):
        raise GitHubRunnerAuthenticationError(
            "The GitHub Actions workflow is not authorised."
        )

    return claims