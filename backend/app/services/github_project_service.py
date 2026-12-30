
from pathlib import PurePosixPath

from app.services.github_repository_service import (
    GitHubRepositoryValidationError,
    get_repository_blob,
    get_repository_tree,
)


def _validate_repository_file_path(path: str) -> None:
    """Ensure a repository file path cannot escape its project directory."""

    if (
        not isinstance(path, str)
        or not path
        or path.startswith("/")
        or "\\" in path
    ):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid repository file path."
        )

    path_parts = PurePosixPath(path).parts

    if any(part in {"", ".", ".."} for part in path_parts):
        raise GitHubRepositoryValidationError(
            "GitHub returned an unsafe repository file path."
        )


def retrieve_repository_snapshot(
    user,
    owner: str,
    repository: str,
    *,
    branch: str,
) -> dict:
    """
    Retrieve the files belonging to a selected repository branch.

    The returned snapshot contains Base64 file content so that both
    text and binary files can be preserved for the execution runner.
    """

    tree_result = get_repository_tree(
        user,
        owner,
        repository,
        branch=branch,
    )

    repository_files = []

    for entry in tree_result["tree"]:
        # Directories do not contain file content.
        if entry["type"] != "file":
            continue

        path = entry["path"]
        sha = entry["sha"]

        _validate_repository_file_path(path)

        blob_result = get_repository_blob(
            user,
            owner,
            repository,
            sha=sha,
        )

        repository_files.append({
            "path": path,
            "sha": blob_result["sha"],
            "size": blob_result["size"],
            "mode": entry["mode"],
            "encoding": blob_result["encoding"],
            "content": blob_result["content"],
        })

    return {
        "repository": f"{owner}/{repository}",
        "branch": branch,
        "commit_sha": tree_result["commit_sha"],
        "file_count": len(repository_files),
        "files": repository_files,
    }
