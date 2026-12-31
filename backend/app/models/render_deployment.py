
from datetime import datetime, timezone
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.extensions import db


class RenderDeployment(db.Model):
    __tablename__ = "render_deployments"

    __table_args__ = (
        UniqueConstraint(
            "render_service_id",
            name="uq_render_deployments_service_id",
        ),
        CheckConstraint(
            "service_type IN ('static_site', 'web_service')",
            name="ck_render_deployments_service_type",
        ),
        Index(
            "ix_render_deployments_user_created",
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

    render_service_id: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    service_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    service_name: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
    )

    repository_full_name: Mapped[str] = mapped_column(
        String(512),
        nullable=False,
    )

    branch_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    root_directory: Mapped[str | None] = mapped_column(
        String(512),
        nullable=True,
    )

    service_url: Mapped[str | None] = mapped_column(
        String(2048),
        nullable=True,
    )

    dashboard_url: Mapped[str | None] = mapped_column(
        String(2048),
        nullable=True,
    )

    latest_deploy_id: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    latest_deploy_status: Mapped[str | None] = mapped_column(
        String(50),
        nullable=True,
    )

    last_deployed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    def __repr__(self) -> str:
        return (
            f"<RenderDeployment "
            f"service={self.render_service_id} "
            f"user_id={self.user_id}>"
        )
