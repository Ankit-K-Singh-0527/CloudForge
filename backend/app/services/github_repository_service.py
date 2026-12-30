
import re
from urllib.parse import quote

from app.services.github_api_client import GitHubAPIClient


class GitHubRepositoryValidationError(Exception):
    """Raised when repository query or identifier input is invalid."""


OWNER_PATTERN = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$")
REPOSITORY_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{1,100}$")

REPOSITORY_NAME_PATTERN = re.compile(
    r"^[A-Za-z0-9_.-]{1,100}$"
)

BRANCH_COMPONENT_PATTERN = re.compile(
    r"^[A-Za-z0-9][A-Za-z0-9._-]*$"
)

ALLOWED_VISIBILITY = {"all", "public", "private"}
ALLOWED_SORTS = {"created", "updated", "pushed", "full_name"}
ALLOWED_DIRECTIONS = {"asc", "desc"}


def _validate_repository_identity(owner: str, repository: str) -> None:
    if (
        not isinstance(owner, str)
        or not OWNER_PATTERN.fullmatch(owner)
        or not isinstance(repository, str)
        or repository in {".", ".."}
        or not REPOSITORY_PATTERN.fullmatch(repository)
    ):
        raise GitHubRepositoryValidationError(
            "A valid GitHub owner and repository name are required."
        )


def _repository_summary(data: dict) -> dict:
    """Return an allowlisted repository representation."""

    if not isinstance(data, dict):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid repository."
        )

    owner_data = data.get("owner")
    if not isinstance(owner_data, dict):
        owner_data = {}

    return {
        "id": data.get("id"),
        "name": data.get("name"),
        "full_name": data.get("full_name"),
        "owner": {
            "login": owner_data.get("login"),
            "avatar_url": owner_data.get("avatar_url"),
        },
        "description": data.get("description"),
        "html_url": data.get("html_url"),
        "private": bool(data.get("private", False)),
        "visibility": data.get("visibility"),
        "default_branch": data.get("default_branch"),
        "language": data.get("language"),
        "stargazers_count": data.get("stargazers_count", 0),
        "forks_count": data.get("forks_count", 0),
        "open_issues_count": data.get("open_issues_count", 0),
        "archived": bool(data.get("archived", False)),
        "disabled": bool(data.get("disabled", False)),
        "updated_at": data.get("updated_at"),
        "pushed_at": data.get("pushed_at"),
        "permissions": data.get("permissions"),
    }


def _branch_summary(data: dict) -> dict:
    if not isinstance(data, dict):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid branch."
        )

    commit = data.get("commit")
    if not isinstance(commit, dict):
        commit = {}

    return {
        "name": data.get("name"),
        "protected": bool(data.get("protected", False)),
        "commit": {
            "sha": commit.get("sha"),
        },
    }


def list_user_repositories(
    user,
    *,
    page: int = 1,
    per_page: int = 30,
    visibility: str = "all",
    sort: str = "updated",
    direction: str = "desc",
) -> dict:
    """List repositories accessible to the connected GitHub account."""

    if (
        not isinstance(page, int)
        or isinstance(page, bool)
        or not 1 <= page <= 10_000
    ):
        raise GitHubRepositoryValidationError("Invalid page number.")

    if (
        not isinstance(per_page, int)
        or isinstance(per_page, bool)
        or not 1 <= per_page <= 100
    ):
        raise GitHubRepositoryValidationError(
            "per_page must be between 1 and 100."
        )

    if visibility not in ALLOWED_VISIBILITY:
        raise GitHubRepositoryValidationError(
            "Invalid repository visibility filter."
        )

    if sort not in ALLOWED_SORTS:
        raise GitHubRepositoryValidationError(
            "Invalid repository sort option."
        )

    if direction not in ALLOWED_DIRECTIONS:
        raise GitHubRepositoryValidationError(
            "Invalid repository sort direction."
        )

    params = {
        "visibility": visibility,
        "affiliation": "owner,collaborator,organization_member",
        "sort": sort,
        "direction": direction,
        "per_page": per_page,
        "page": page,
    }

    with GitHubAPIClient(user) as client:
        data = client.get("/user/repos", params=params)

    if not isinstance(data, list):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid repository list."
        )

    return {
        "repositories": [
            _repository_summary(repository)
            for repository in data
        ],
        "page": page,
        "per_page": per_page,
        "count": len(data),
    }


def get_repository(user, owner: str, repository: str) -> dict:
    """Retrieve details for one repository accessible to the user."""

    _validate_repository_identity(owner, repository)

    owner_path = quote(owner, safe="")
    repository_path = quote(repository, safe="")

    with GitHubAPIClient(user) as client:
        data = client.get(
            f"/repos/{owner_path}/{repository_path}"
        )

    return _repository_summary(data)


def list_repository_branches(
    user,
    owner: str,
    repository: str,
    *,
    page: int = 1,
    per_page: int = 100,
) -> dict:
    """Retrieve one page of branches for an accessible repository."""

    _validate_repository_identity(owner, repository)

    if (
        not isinstance(page, int)
        or isinstance(page, bool)
        or not 1 <= page <= 10_000
    ):
        raise GitHubRepositoryValidationError("Invalid page number.")

    if (
        not isinstance(per_page, int)
        or isinstance(per_page, bool)
        or not 1 <= per_page <= 100
    ):
        raise GitHubRepositoryValidationError(
            "per_page must be between 1 and 100."
        )

    owner_path = quote(owner, safe="")
    repository_path = quote(repository, safe="")

    with GitHubAPIClient(user) as client:
        data = client.get(
            f"/repos/{owner_path}/{repository_path}/branches",
            params={
                "page": page,
                "per_page": per_page,
            },
        )

    if not isinstance(data, list):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid branch list."
        )

    return {
        "branches": [
            _branch_summary(branch)
            for branch in data
        ],
        "page": page,
        "per_page": per_page,
        "count": len(data),
    }


def _validate_new_repository_name(name: str) -> None:
    if (
        not isinstance(name, str)
        or not REPOSITORY_NAME_PATTERN.fullmatch(name)
        or name in {".", ".."}
        or name.endswith(".git")
    ):
        raise GitHubRepositoryValidationError(
            "Repository name must contain 1–100 valid characters."
        )


def _validate_git_branch_name(branch_name: str) -> None:
    """Validate a branch name against Git ref naming restrictions."""

    if not isinstance(branch_name, str) or not branch_name:
        raise GitHubRepositoryValidationError(
            "A branch name is required."
        )

    if (
        len(branch_name) > 240
        or branch_name.startswith("/")
        or branch_name.endswith("/")
        or branch_name.endswith(".")
        or "//" in branch_name
        or ".." in branch_name
        or "@{" in branch_name
        or any(
            ord(character) < 32
            or ord(character) == 127
            or character in (" ", "~", "^", ":", "?", "*", "[", "\\")
            for character in branch_name
        )
    ):
        raise GitHubRepositoryValidationError(
            "The supplied branch name is not valid."
        )

    components = branch_name.split("/")

    if any(
        not component
        or component.startswith(".")
        or component.endswith(".")
        or component.lower().endswith(".lock")
        or not BRANCH_COMPONENT_PATTERN.fullmatch(component)
        for component in components
    ):
        raise GitHubRepositoryValidationError(
            "The supplied branch name is not valid."
        )


def _validate_branch_name(branch_name: str) -> None:
    """Validate a CloudForge-created branch name."""

    _validate_git_branch_name(branch_name)

    if not branch_name.startswith("cloudforge/"):
        raise GitHubRepositoryValidationError(
            "CloudForge-created branches must use the cloudforge/ prefix."
        )


def create_user_repository(
    user,
    *,
    name: str,
    description: str | None = None,
    private: bool = True,
) -> dict:
    """
    Create a repository under the connected user's GitHub account.

    auto_init=True ensures GitHub creates an initial commit and default
    branch, allowing later branch creation and publishing operations.
    """

    _validate_new_repository_name(name)

    if description is not None and (
        not isinstance(description, str)
        or len(description) > 350
    ):
        raise GitHubRepositoryValidationError(
            "Repository description must not exceed 350 characters."
        )

    if not isinstance(private, bool):
        raise GitHubRepositoryValidationError(
            "Repository visibility must be a boolean."
        )

    payload = {
        "name": name,
        "description": description or "",
        "private": private,
        "auto_init": True,
    }

    with GitHubAPIClient(user) as client:
        data = client.post(
            "/user/repos",
            json=payload,
        )

    return _repository_summary(data)


def create_repository_branch(
    user,
    owner: str,
    repository: str,
    *,
    base_branch: str,
    branch_name: str,
) -> dict:
    """
    Create a dedicated CloudForge branch from an existing base branch.

    This operation creates a new Git reference. It does not push commits
    or modify the base branch.
    """

    _validate_repository_identity(owner, repository)

    # Validate the new CloudForge branch.
    _validate_branch_name(branch_name)

    # Validate the selected existing base branch.
    _validate_git_branch_name(base_branch)

    owner_path = quote(owner, safe="")
    repository_path = quote(repository, safe="")

    base_ref = quote(f"heads/{base_branch}", safe="/")

    with GitHubAPIClient(user) as client:
        # Resolve the selected base branch to its latest commit SHA.
        base_data = client.get(
            f"/repos/{owner_path}/{repository_path}/git/ref/{base_ref}"
        )

        if not isinstance(base_data, dict):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid base branch reference."
            )

        object_data = base_data.get("object")

        if not isinstance(object_data, dict):
            raise GitHubRepositoryValidationError(
                "The selected base branch has no valid commit reference."
            )

        base_sha = object_data.get("sha")

        if (
            not isinstance(base_sha, str)
            or not re.fullmatch(r"[0-9a-fA-F]{40,64}", base_sha)
        ):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid base commit SHA."
            )

        # Create a new branch pointing to the base branch's current commit.
        result = client.post(
            f"/repos/{owner_path}/{repository_path}/git/refs",
            json={
                "ref": f"refs/heads/{branch_name}",
                "sha": base_sha,
            },
        )

    if not isinstance(result, dict):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid branch creation response."
        )

    return {
        "name": branch_name,
        "ref": result.get("ref"),
        "sha": base_sha,
        "url": result.get("url"),
        "base_branch": base_branch,
    }


def get_repository_tree(
    user,
    owner: str,
    repository: str,
    *,
    branch: str,
) -> dict:
    """
    Retrieve the complete recursive file and directory tree
    for a selected repository branch.
    """

    _validate_repository_identity(owner, repository)
    _validate_git_branch_name(branch)

    owner_path = quote(owner, safe="")
    repository_path = quote(repository, safe="")
    branch_ref = quote(f"heads/{branch}", safe="/")

    with GitHubAPIClient(user) as client:
        # Resolve the selected branch to its current commit.
        reference = client.get(
            f"/repos/{owner_path}/{repository_path}/git/ref/{branch_ref}"
        )

        if not isinstance(reference, dict):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid branch reference."
            )

        commit_object = reference.get("object")

        if not isinstance(commit_object, dict):
            raise GitHubRepositoryValidationError(
                "The selected branch has no valid commit."
            )

        commit_sha = commit_object.get("sha")

        if (
            not isinstance(commit_sha, str)
            or not re.fullmatch(r"[0-9a-fA-F]{40,64}", commit_sha)
        ):
            raise GitHubRepositoryValidationError(
                "GitHub returned an invalid commit SHA."
            )

        # Retrieve all files and directories from the commit tree.
        tree_data = client.get(
            f"/repos/{owner_path}/{repository_path}/git/trees/{commit_sha}",
            params={"recursive": "1"},
        )

    if not isinstance(tree_data, dict):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid repository tree."
        )

    if tree_data.get("truncated"):
        raise GitHubRepositoryValidationError(
            "The repository tree is too large to retrieve completely."
        )

    entries = tree_data.get("tree")

    if not isinstance(entries, list):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid repository tree."
        )

    items = []

    for entry in entries:
        if not isinstance(entry, dict):
            continue

        entry_type = entry.get("type")

        if entry_type not in {"blob", "tree"}:
            continue

        path = entry.get("path")
        sha = entry.get("sha")

        if not isinstance(path, str) or not isinstance(sha, str):
            continue

        items.append({
            "path": path,
            "type": "file" if entry_type == "blob" else "directory",
            "sha": sha,
            "size": entry.get("size") if entry_type == "blob" else None,
            "mode": entry.get("mode"),
        })

    return {
        "repository": f"{owner}/{repository}",
        "branch": branch,
        "commit_sha": commit_sha,
        "count": len(items),
        "tree": items,
    }



def get_repository_blob(
    user,
    owner: str,
    repository: str,
    *,
    sha: str,
) -> dict:
    """
    Retrieve the content of a Git blob from an accessible repository.

    The SHA comes from a file entry returned by get_repository_tree().
    Content is returned in Base64 to preserve both text and binary files.
    """

    _validate_repository_identity(owner, repository)

    if (
        not isinstance(sha, str)
        or not re.fullmatch(r"[0-9a-fA-F]{40,64}", sha)
    ):
        raise GitHubRepositoryValidationError(
            "A valid Git blob SHA is required."
        )

    owner_path = quote(owner, safe="")
    repository_path = quote(repository, safe="")
    blob_sha = quote(sha, safe="")

    with GitHubAPIClient(user) as client:
        blob_data = client.get(
            f"/repos/{owner_path}/{repository_path}/git/blobs/{blob_sha}"
        )

    if not isinstance(blob_data, dict):
        raise GitHubRepositoryValidationError(
            "GitHub returned an invalid file blob."
        )

    content = blob_data.get("content")
    encoding = blob_data.get("encoding")
    returned_sha = blob_data.get("sha")

    if (
        not isinstance(content, str)
        or encoding != "base64"
        or returned_sha != sha
    ):
        raise GitHubRepositoryValidationError(
            "GitHub returned invalid or incomplete file content."
        )

    return {
        "sha": returned_sha,
        "encoding": encoding,
        "size": blob_data.get("size"),
        "content": content,
    }
