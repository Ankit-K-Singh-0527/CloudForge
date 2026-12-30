from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.extensions import db


class GitHubPublication(db.Model):
    __tablename__ = "github_publications"

    __table_args__ = (
        Index(
            "ix_github_publications_user_created",
            "user_id",
            "created_at",
        ),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True,
        default=uuid4,
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id"),
        nullable=False,
    )

    repository_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    repository_full_name: Mapped[str] = mapped_column(
        String(512),
        nullable=False,
    )

    repository_url: Mapped[str] = mapped_column(
        String(2048),
        nullable=False,
    )

    repository_private: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
    )

    branch_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    branch_url: Mapped[str] = mapped_column(
        String(2048),
        nullable=False,
    )

    commit_sha: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )

    commit_message: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    commit_url: Mapped[str | None] = mapped_column(
        String(2048),
        nullable=True,
    )

    files_published: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )