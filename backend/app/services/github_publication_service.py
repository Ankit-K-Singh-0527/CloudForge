from app.extensions import db
from app.models.github_publication import GitHubPublication


def save_publication(user, result: dict) -> GitHubPublication:
    repository = result["repository"]
    publication = result["publication"]
    commit = publication["commit"]

    record = GitHubPublication(
        user_id=user.id,
        repository_name=repository["name"],
        repository_full_name=repository["full_name"],
        repository_url=repository["url"],
        repository_private=repository["private"],
        branch_name=publication["branch"],
        branch_url=publication["branch_url"],
        commit_sha=commit["sha"],
        commit_message=commit["message"],
        commit_url=commit.get("url"),
        files_published=publication["files_published"],
    )

    try:
        db.session.add(record)
        db.session.commit()
    except Exception:
        db.session.rollback()
        raise

    return record


def serialize_publication(record: GitHubPublication) -> dict:
    return {
        "message": "Project successfully published to GitHub.",
        "repository": {
            "name": record.repository_name,
            "full_name": record.repository_full_name,
            "url": record.repository_url,
            "private": record.repository_private,
        },
        "publication": {
            "repository": record.repository_full_name,
            "branch": record.branch_name,
            "commit": {
                "sha": record.commit_sha,
                "message": record.commit_message,
                "url": record.commit_url,
            },
            "files_published": record.files_published,
            "branch_url": record.branch_url,
        },
    }


def get_latest_publication(user):
    record = (
        GitHubPublication.query
        .filter_by(user_id=user.id)
        .order_by(GitHubPublication.created_at.desc())
        .first()
    )

    if record is None:
        return None

    return serialize_publication(record)