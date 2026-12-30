
from datetime import datetime, timezone
from uuid import UUID

from app.extensions import db
from app.models import DockerExecution, User
from app.services.github_api_client import GitHubResourceNotFound
from app.services.github_publish_service import publish_project_files
from app.services.github_publication_service import (
    save_publication,
    serialize_publication,
)
from app.services.github_repository_service import (
    create_repository_branch,
    get_repository,
    get_repository_tree,
)


DESTINATION_BRANCH = "cloudforge/docker-output"

ALLOWED_EXECUTION_STAGES = {
    "repository_retrieval",
    "dockerfile_generation",
    "image_build",
    "container_execution",
    "output_collection",
    "github_publication",
}


class DockerRunnerError(Exception):
    """Raised when a Docker runner operation is invalid."""


def _get_execution(execution_id: UUID) -> DockerExecution:
    execution = db.session.get(DockerExecution, execution_id)

    if execution is None:
        raise DockerRunnerError("Docker execution not found.")

    return execution


def _check_execution_active(execution: DockerExecution) -> None:
    if execution.status in {"succeeded", "failed", "expired"}:
        raise DockerRunnerError(
            "This Docker execution is already finished."
        )

    now = datetime.now(timezone.utc)

    if execution.expires_at <= now:
        execution.status = "expired"
        execution.completed_at = now
        execution.error_message = "The Docker execution expired."

        db.session.commit()

        raise DockerRunnerError("This Docker execution has expired.")


def get_runner_execution(execution_id: UUID) -> dict:
    """Return the stored repository snapshot to an authenticated runner."""

    execution = _get_execution(execution_id)
    _check_execution_active(execution)

    now = datetime.now(timezone.utc)

    if execution.status == "queued":
        execution.status = "running"
        execution.started_at = now
        execution.current_stage = "repository_retrieval"
        db.session.commit()

    return {
        "id": str(execution.id),
        "repository": execution.repository_full_name,
        "branch": execution.branch_name,
        "commit_sha": execution.commit_sha,
        "repository_snapshot": execution.repository_snapshot,
        "build_config": execution.build_config,
    }


def update_runner_stage(
    execution_id: UUID,
    stage: str,
) -> dict:
    """Update the current stage reported by the GitHub Actions runner."""

    if stage not in ALLOWED_EXECUTION_STAGES:
        raise DockerRunnerError("Invalid Docker execution stage.")

    execution = _get_execution(execution_id)
    _check_execution_active(execution)

    now = datetime.now(timezone.utc)

    if execution.status == "queued":
        execution.started_at = now

    execution.status = "running"
    execution.current_stage = stage

    db.session.commit()

    return {
        "id": str(execution.id),
        "status": execution.status,
        "current_stage": execution.current_stage,
    }


def complete_runner_execution(
    execution_id: UUID,
    payload: dict,
) -> dict:
    """Record runner completion and publish generated files to GitHub."""

    if not isinstance(payload, dict):
        raise DockerRunnerError("A valid completion payload is required.")

    execution = _get_execution(execution_id)
    _check_execution_active(execution)

    now = datetime.now(timezone.utc)

    if payload.get("success") is not True:
        error_message = payload.get(
            "error_message",
            "Docker execution failed.",
        )

        if not isinstance(error_message, str):
            error_message = "Docker execution failed."

        execution.status = "failed"
        execution.error_message = error_message[:1000]
        execution.completed_at = now
        execution.current_stage = None

        db.session.commit()

        return {
            "id": str(execution.id),
            "status": "failed",
            "error_message": execution.error_message,
        }

    dockerfile = payload.get("dockerfile")
    artifacts = payload.get("artifacts", [])

    if not isinstance(dockerfile, str) or not dockerfile.strip():
        raise DockerRunnerError("The generated Dockerfile is required.")

    if not isinstance(artifacts, list):
        raise DockerRunnerError("Artifacts must be provided as a list.")

    files = [
        {
            "path": "Dockerfile",
            "content": dockerfile,
            "encoding": "utf-8",
        }
    ]

    for artifact in artifacts:
        if not isinstance(artifact, dict):
            raise DockerRunnerError("An artifact entry is invalid.")

        path = artifact.get("path")

        if (
            not isinstance(path, str)
            or not path.startswith("docker-output/")
            or path == "docker-output/"
        ):
            raise DockerRunnerError(
                "Every output artifact must be inside docker-output/."
            )

        files.append({
            "path": path,
            "content": artifact.get("content"),
            "encoding": artifact.get("encoding", "utf-8"),
        })

    owner, repository = execution.repository_full_name.split("/", 1)

    user = db.session.get(User, execution.user_id)

    if user is None:
        raise DockerRunnerError(
            "The CloudForge user associated with this execution was not found."
        )

    try:
        # Reuse the destination branch if it already exists.
        try:
            get_repository_tree(
                user,
                owner,
                repository,
                branch=DESTINATION_BRANCH,
            )

        except GitHubResourceNotFound:
            create_repository_branch(
                user,
                owner,
                repository,
                base_branch=execution.branch_name,
                branch_name=DESTINATION_BRANCH,
            )

        publication = publish_project_files(
            user,
            owner,
            repository,
            branch_name=DESTINATION_BRANCH,
            commit_message="chore(docker): publish Docker execution output",
            files=files,
        )

        repository_details = get_repository(
            user,
            owner,
            repository,
        )

        publication_record = save_publication(
            user,
            {
                "repository": {
                    "name": repository_details["name"],
                    "full_name": repository_details["full_name"],
                    "url": repository_details["html_url"],
                    "private": repository_details["private"],
                },
                "publication": publication,
            },
        )

    except Exception:
        db.session.rollback()

        failed_execution = db.session.get(
            DockerExecution,
            execution_id,
        )

        if (
            failed_execution is not None
            and failed_execution.status not in {
                "succeeded",
                "failed",
                "expired",
            }
        ):
            failed_execution.status = "failed"
            failed_execution.current_stage = "github_publication"
            failed_execution.error_message = (
                "Unable to publish Docker execution output to GitHub."
            )
            failed_execution.completed_at = datetime.now(timezone.utc)

            db.session.commit()

        raise

    result = serialize_publication(publication_record)

    execution.status = "succeeded"
    execution.result = result
    execution.error_message = None
    execution.current_stage = None
    execution.completed_at = datetime.now(timezone.utc)

    db.session.commit()

    return {
        "id": str(execution.id),
        "status": execution.status,
        "result": result,
    }
