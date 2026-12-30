from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy.exc import SQLAlchemyError

from app.extensions import db
from app.models import DockerExecution
from app.services.github_project_service import retrieve_repository_snapshot
from app.services.github_workflow_dispatch_service import (
    GitHubWorkflowDispatchError,
    dispatch_docker_execution,
)


EXECUTION_EXPIRY_HOURS = 1

MAX_REPOSITORY_FILES = 100
MAX_REPOSITORY_SIZE = 5 * 1024 * 1024


class DockerExecutionError(Exception):
    """Raised when a Docker execution request cannot be created."""


def create_docker_execution(
    user,
    repository_full_name: str,
    branch: str,
    build_config: dict,
) -> DockerExecution:
    """
    Create a queued Docker execution using a GitHub repository snapshot.
    """

    if not isinstance(repository_full_name, str):
        raise DockerExecutionError("Invalid repository name.")

    repository_parts = repository_full_name.strip().split("/")

    if len(repository_parts) != 2:
        raise DockerExecutionError(
            "Repository must use the owner/repository format."
        )

    owner, repository = repository_parts

    if not isinstance(branch, str) or not branch.strip():
        raise DockerExecutionError("A repository branch is required.")

    if not isinstance(build_config, dict) or not build_config:
        raise DockerExecutionError(
            "A valid build configuration is required."
        )

    # Retrieve the exact repository files from the selected branch.
    snapshot = retrieve_repository_snapshot(
        user,
        owner,
        repository,
        branch=branch.strip(),
    )

    # Apply limits before storing the snapshot in the database.
    if snapshot["file_count"] == 0:
        raise DockerExecutionError(
            "The selected repository contains no files."
        )

    if snapshot["file_count"] > MAX_REPOSITORY_FILES:
        raise DockerExecutionError(
            f"Repository exceeds the maximum of {MAX_REPOSITORY_FILES} files."
        )

    total_size = sum(
        file["size"] for file in snapshot["files"]
    )

    if total_size > MAX_REPOSITORY_SIZE:
        raise DockerExecutionError(
            "Repository snapshot exceeds the 5 MB execution limit."
        )

    execution = DockerExecution(
        user_id=user.id,
        repository_full_name=snapshot["repository"],
        branch_name=snapshot["branch"],
        commit_sha=snapshot["commit_sha"],
        repository_snapshot=snapshot,
        build_config=build_config,
        status="queued",
        expires_at=(
            datetime.now(timezone.utc)
            + timedelta(hours=EXECUTION_EXPIRY_HOURS)
        ),
    )

    try:
        db.session.add(execution)
        db.session.commit()

    except SQLAlchemyError as exc:
        db.session.rollback()

        raise DockerExecutionError(
            "Unable to save the Docker execution request."
        ) from exc

    # Trigger the central GitHub Actions Docker runner.
    try:
        dispatch_docker_execution(str(execution.id))

    except GitHubWorkflowDispatchError as exc:
        execution.status = "failed"
        execution.error_message = str(exc)
        execution.completed_at = datetime.now(timezone.utc)

        try:
            db.session.commit()

        except SQLAlchemyError:
            db.session.rollback()

        raise DockerExecutionError(
            "Unable to start the Docker runner. "
            "Please try again later."
        ) from exc

    return execution


def get_user_docker_execution(
    user,
    execution_id: UUID,
) -> DockerExecution | None:
    """Retrieve an execution belonging to the authenticated user."""

    return db.session.scalar(
        db.select(DockerExecution).where(
            DockerExecution.id == execution_id,
            DockerExecution.user_id == user.id,
        )
    )