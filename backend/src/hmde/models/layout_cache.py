"""Cached force-layout positions for the global producer overview."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from hmde.db.base import Base


class GraphLayoutCache(Base):
    __tablename__ = "graph_layout_cache"
    __table_args__ = (
        CheckConstraint(
            "engine IN ('d3-force', 'cose', 'fcose')",
            name="ck_graph_layout_cache_engine",
        ),
        UniqueConstraint(
            "analysis_run_id",
            "engine",
            "params_hash",
            name="uq_graph_layout_cache_key",
        ),
        Index("ix_graph_layout_cache_run", "analysis_run_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    analysis_run_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("analysis_run.id", ondelete="CASCADE"),
        nullable=False,
    )
    engine: Mapped[str] = mapped_column(String(20), nullable=False)
    # Hash of the rendered node set the cached layout covers.
    params_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    node_count: Mapped[int] = mapped_column(Integer, nullable=False)
    positions: Mapped[dict[str, object]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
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
