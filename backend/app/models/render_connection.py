
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db


class RenderConnection(db.Model):
    __tablename__ = "render_connections"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            name="uq_render_connections_user_id",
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

    owner_id: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    workspace_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    api_key_encrypted: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    last_verified_at: Mapped[datetime | None] = mapped_column(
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
        onupdate=func.now(),
    )

    user: Mapped["User"] = relationship(
        "User",
        back_populates="render_connection",
    )

    def __repr__(self) -> str:
        return (
            f"<RenderConnection "
            f"user_id={self.user_id} owner_id={self.owner_id}>"
        )
