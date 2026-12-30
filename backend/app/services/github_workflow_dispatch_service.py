
import requests

from flask import current_app


class GitHubWorkflowDispatchError(Exception):
    """Raised when CloudForge cannot dispatch its GitHub Actions workflow."""


def dispatch_docker_execution(execution_id: str) -> None:
    """Trigger the central CloudForge Docker execution workflow."""

    token = current_app.config.get(
        "CLOUDFORGE_RUNNER_DISPATCH_TOKEN"
    )

    repository = current_app.config.get(
        "CLOUDFORGE_RUNNER_REPOSITORY"
    )

    workflow = current_app.config.get(
        "CLOUDFORGE_RUNNER_WORKFLOW"
    )

    ref = current_app.config.get(
        "CLOUDFORGE_RUNNER_REF"
    )

    if not token:
        raise GitHubWorkflowDispatchError(
            "GitHub Actions dispatch token is not configured."
        )

    url = (
        f"https://api.github.com/repos/{repository}"
        f"/actions/workflows/{workflow}/dispatches"
    )

    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    payload = {
        "ref": ref,
        "inputs": {
            "execution_id": execution_id,
        },
    }

    try:
        response = requests.post(
            url,
            headers=headers,
            json=payload,
            timeout=(5, 20),
        )

    except requests.RequestException as exc:
        raise GitHubWorkflowDispatchError(
            "Unable to communicate with GitHub Actions."
        ) from exc

    if response.status_code != 204:
        raise GitHubWorkflowDispatchError(
            "GitHub Actions rejected the Docker execution request. "
            f"HTTP status: {response.status_code}."
        )
