
import base64
import binascii
import re
from urllib.parse import quote

from app.services.github_api_client import GitHubAPIClient
from app.services.github_repository_service import (
    GitHubRepositoryValidationError,
    _validate_branch_name,
    _validate_repository_identity,
)


MAX_PUBLISH_FILES = 100
MAX_PUBLISH_BYTES = 5 * 1024 * 1024
MAX_FILE_PATH_LENGTH = 500
MAX_COMMIT_MESSAGE_LENGTH = 200

GIT_SHA_PATTERN = re.compile(r"^[0-9a-fA-F]{40,64}$")


def _validate_publish_path(path: str) -> None:
    """Reject unsafe or invalid project file paths."""

    if (
        not isinstance(path, str)
        or not path
        or len(path) > MAX_FILE_PATH_LENGTH
        or path.startswith("/")
        or "\\" in path
        or "\x00" in path
    ):
        raise GitHubRepositoryValidationError(
            "A valid relative project file path is required."
        )

    components = path.split("/")

    if any(
        not component
        or component in {".", ".."}
        or component.lower() == ".git"
        for component in components
    ):
        raise GitHubRepositoryValidationError(
            "The supplied project file path is not allowed."
        )


def _prepare_publish_files(files: list) -> list:
    """
    Validate and normalize project files.

    Supported encodings:
    - utf-8: ordinary text files
    - base64: binary or pre-encoded file content
    """

    if not isinstance(files, list) or not files:
        raise GitHubRepositoryValidationError(
            "At least one project file is required."
        )

    if len(files) > MAX_PUBLISH_FILES:
        raise GitHubRepositoryValidationError(
            f"A maximum of {MAX_PUBLISH_FILES} files can be published at once."
        )

    prepared_files = []
    seen_paths = set()
    total_bytes = 0

    for file_data in files:
        if not isinstance(file_data, dict):
            raise GitHubRepositoryValidationError(
                "Every project file must be an object."
            )

        path = file_data.get("path")
        content = file_data.get("content")
        encoding = file_data.get("encoding", "utf-8")

        _validate_publish_path(path)

        if path in seen_paths:
            raise GitHubRepositoryValidationError(
                "Duplicate project file paths are not allowed."
            )

        seen_paths.add(path)

        if not isinstance(content, str):
            raise GitHubRepositoryValidationError(
                "Project file content must be a string."
            )

        if encoding == "utf-8":
            try:
                content_bytes = content.encode("utf-8")
            except UnicodeEncodeError as exc:
                raise GitHubRepositoryValidationError(
                    "A project file contains invalid UTF-8 content."
                ) from exc

        elif encoding == "base64":
            try:
                content_bytes = base64.b64decode(
                    content,
                    validate=True,
                )
            except (ValueError, binascii.Error) as exc:
                raise GitHubRepositoryValidationError(
                    "A project file contains invalid Base64 content."
                ) from exc

        else:
            raise GitHubRepositoryValidationError(
                "File encoding must be either utf-8 or base64."
            )

        total_bytes += len(content_bytes)

        if total_bytes > MAX_PUBLISH_BYTES:
            raise GitHubRepositoryValidationError(
                "The total project upload size cannot exceed 5 MB."
            )

        prepared_files.append({
            "path": path,
            "content": content,
            "encoding": encoding,
        })

    return prepared_files


def publish_project_files(
    user,
    owner: str,
    repository: str,
    *,
    branch_name: str,
    commit_message: str,
    files: list,
) -> dict:
    """
    Publish project files to an existing dedicated CloudForge branch.

    The function creates Git blobs, a tree and a commit, then advances
    only the requested cloudforge/* branch.

    It never updates the selected base/default branch.
    """

    _validate_repository_identity(owner, repository)
    _validate_branch_name(branch_name)

    if (
        not isinstance(commit_message, str)
        or not commit_message.strip()
        or len(commit_message) > MAX_COMMIT_MESSAGE_LENGTH
    ):
        raise GitHubRepositoryValidationError(
            "A commit message between 1 and 200 characters is required."
        )

    prepared_files = _prepare_publish_files(files)

    owner_path = quote(owner, safe="")
    repository_path = quote(repository, safe="")
    branch_ref = quote(f"heads/{branch_name}", safe="/")

    repository_path_prefix = (
        f"/repos/{owner_path}/{repository_path}"
    )

    with GitHubAPIClient(user) as client:
        # 1. Resolve the existing dedicated CloudForge branch.
        branch_data = client.get(
            f"{repository_path_prefix}/git/ref/{branch_ref}"
        )

        if not isinstance(branch_data, dict):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid branch reference."
            )

        branch_object = branch_data.get("object")

        if not isinstance(branch_object, dict):
            raise GitHubRepositoryValidationError(
                "The destination branch has no valid commit reference."
            )

        parent_sha = branch_object.get("sha")

        if (
            not isinstance(parent_sha, str)
            or not GIT_SHA_PATTERN.fullmatch(parent_sha)
        ):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid destination commit SHA."
            )

        # 2. Retrieve the current commit's tree.
        parent_commit = client.get(
            f"{repository_path_prefix}/git/commits/{parent_sha}"
        )

        if not isinstance(parent_commit, dict):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid parent commit."
            )

        parent_tree = parent_commit.get("tree")

        if not isinstance(parent_tree, dict):
            raise GitHubRepositoryValidationError(
                "The destination commit has no valid Git tree."
            )

        base_tree_sha = parent_tree.get("sha")

        if (
            not isinstance(base_tree_sha, str)
            or not GIT_SHA_PATTERN.fullmatch(base_tree_sha)
        ):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid base tree SHA."
            )

        # 3. Create one Git blob for each project file.
        tree_entries = []

        for file_data in prepared_files:
            blob = client.post(
                f"{repository_path_prefix}/git/blobs",
                json={
                    "content": file_data["content"],
                    "encoding": file_data["encoding"],
                },
            )

            if not isinstance(blob, dict):
                raise GitHubRepositoryValidationError(
                    "GitHub returned an invalid file blob response."
                )

            blob_sha = blob.get("sha")

            if (
                not isinstance(blob_sha, str)
                or not GIT_SHA_PATTERN.fullmatch(blob_sha)
            ):
                raise GitHubRepositoryValidationError(
                    "GitHub returned an invalid file blob SHA."
                )

            tree_entries.append({
                "path": file_data["path"],
                "mode": "100644",
                "type": "blob",
                "sha": blob_sha,
            })

        # 4. Create a new tree based on the destination branch's tree.
        tree = client.post(
            f"{repository_path_prefix}/git/trees",
            json={
                "base_tree": base_tree_sha,
                "tree": tree_entries,
            },
        )

        if not isinstance(tree, dict):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid Git tree."
            )

        tree_sha = tree.get("sha")

        if (
            not isinstance(tree_sha, str)
            or not GIT_SHA_PATTERN.fullmatch(tree_sha)
        ):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid new tree SHA."
            )

        # 5. Create a commit whose parent is the current branch commit.
        commit = client.post(
            f"{repository_path_prefix}/git/commits",
            json={
                "message": commit_message.strip(),
                "tree": tree_sha,
                "parents": [parent_sha],
            },
        )

        if not isinstance(commit, dict):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid commit response."
            )

        commit_sha = commit.get("sha")

        if (
            not isinstance(commit_sha, str)
            or not GIT_SHA_PATTERN.fullmatch(commit_sha)
        ):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid new commit SHA."
            )

        # 6. Advance only the dedicated CloudForge branch.
        # force=False prevents overwriting a newer branch history.
        updated_ref = client.patch(
            f"{repository_path_prefix}/git/refs/{branch_ref}",
            json={
                "sha": commit_sha,
                "force": False,
            },
        )

    if not isinstance(updated_ref, dict):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid branch update response."
        )

    return {
        "repository": f"{owner}/{repository}",
        "branch": branch_name,
        "commit": {
            "sha": commit_sha,
            "message": commit_message.strip(),
            "url": commit.get("html_url"),
        },
        "files_published": len(prepared_files),
        "branch_url": (
            f"https://github.com/{owner}/{repository}/tree/{branch_name}"
        ),
    }
