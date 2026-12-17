"""Shared force-layout position cache for the global producer overview.

A row is keyed by ``(analysis_run_id, engine, params_hash)`` where ``params_hash``
is the hash of the rendered layout graph (node ids with their display type plus
edge endpoints) computed by the overview response. Hashing the rendered graph
instead of the request parameters means any two requests that produce the same
graph share one layout, and a filtered graph can never reuse or overwrite a
full-graph layout.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import uuid
from collections.abc import Iterable, Mapping
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from hmde.models import AnalysisRun, DatasetMembership, GraphLayoutCache, GraphNode

ENGINES = ("d3-force", "cose", "fcose")
MAX_CACHED_NODES = 5000
LAYOUT_KEY_PATTERN = re.compile(r"^[0-9a-f]{64}$")
# Bump when the stored coordinate space changes so older rows are ignored.
LAYOUT_KEY_VERSION = 2

COMPLETED_STATUSES = ("completed", "completed_with_limitations")

PositionMap = dict[str, tuple[float, float]]


class LayoutCacheError(ValueError):
    """Invalid layout cache request; the route maps it to an HTTP status."""


class UnknownEngineError(LayoutCacheError):
    pass


class InvalidPositionsError(LayoutCacheError):
    pass


class PositionsOutsideRunError(LayoutCacheError):
    pass


def layout_graph_hash(
    nodes: Iterable[tuple[str | UUID, str]],
    edges: Iterable[tuple[str | UUID, str | UUID]],
) -> str:
    """Hash the rendered layout graph so equivalent configs share one cached layout."""
    try:
        canonical_nodes = sorted({f"{_canonical_id(node_id)}:{kind}" for node_id, kind in nodes})
        canonical_edges = sorted(
            {f"{_canonical_id(source)}>{_canonical_id(target)}" for source, target in edges}
        )
    except ValueError as error:
        raise InvalidPositionsError(str(error)) from error
    payload = json.dumps(
        {"v": LAYOUT_KEY_VERSION, "nodes": canonical_nodes, "edges": canonical_edges},
        separators=(",", ":"),
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def get_cached_layout(
    session: Session,
    *,
    run: AnalysisRun,
    engine: str,
    layout_key: str,
    required_ids: Iterable[str | UUID],
) -> PositionMap | None:
    if engine not in ENGINES:
        return None
    required = {_canonical_id(node_id) for node_id in required_ids}
    if not required:
        return None
    row = session.scalar(
        select(GraphLayoutCache).where(
            GraphLayoutCache.analysis_run_id == run.id,
            GraphLayoutCache.engine == engine,
            GraphLayoutCache.params_hash == layout_key,
        )
    )
    if row is None:
        return None
    decoded = _decode_positions(row.positions)
    if _is_degenerate(decoded) or not required.issubset(decoded):
        return None
    return {node_id: decoded[node_id] for node_id in required}


def put_cached_layout(
    session: Session,
    *,
    run: AnalysisRun,
    engine: str,
    layout_key: str,
    positions: Mapping[str, object],
    max_nodes: int = MAX_CACHED_NODES,
) -> tuple[int, str]:
    if engine not in ENGINES:
        raise UnknownEngineError(f"unsupported engine {engine!r}")
    if run.status not in COMPLETED_STATUSES:
        raise LayoutCacheError("analysis run is not terminal")
    if not LAYOUT_KEY_PATTERN.fullmatch(layout_key):
        raise InvalidPositionsError(f"invalid layout key {layout_key!r}")

    decoded = _decode_positions(positions)
    if not decoded:
        raise InvalidPositionsError("positions must not be empty")
    if len(decoded) != len(positions):
        raise InvalidPositionsError("positions contain duplicate node ids")
    if len(decoded) > max_nodes:
        raise InvalidPositionsError("positions exceed max_nodes")
    if _is_degenerate(decoded):
        raise InvalidPositionsError("positions are all identical")

    allowed = _run_entity_ids(session, run=run)
    outside = set(decoded) - allowed
    if outside:
        raise PositionsOutsideRunError(
            f"{len(outside)} positions are not part of analysis run {run.id}"
        )

    payload = {node_id: [x, y] for node_id, (x, y) in sorted(decoded.items())}
    row = session.scalar(
        select(GraphLayoutCache).where(
            GraphLayoutCache.analysis_run_id == run.id,
            GraphLayoutCache.engine == engine,
            GraphLayoutCache.params_hash == layout_key,
        )
    )
    if row is None:
        row = GraphLayoutCache(
            id=uuid.uuid4(),
            analysis_run_id=run.id,
            engine=engine,
            params_hash=layout_key,
            node_count=len(payload),
            positions=payload,
        )
        session.add(row)
    else:
        row.node_count = len(payload)
        row.positions = payload
    session.commit()
    return len(payload), layout_key


def _canonical_id(value: str | UUID) -> str:
    if isinstance(value, UUID):
        return str(value)
    try:
        return str(UUID(str(value)))
    except (AttributeError, TypeError, ValueError) as error:
        raise ValueError(f"invalid node id {value!r}") from error


def _is_degenerate(positions: Mapping[str, tuple[float, float]]) -> bool:
    """A multi-node layout whose nodes all share one point was never simulated."""
    if len(positions) < 2:
        return False
    xs = [x for x, _ in positions.values()]
    ys = [y for _, y in positions.values()]
    return (max(xs) - min(xs)) < 1e-9 and (max(ys) - min(ys)) < 1e-9


def _run_entity_ids(session: Session, *, run: AnalysisRun) -> set[str]:
    """Entity ids the overview can draw: persisted graph nodes plus dataset bands."""
    node_ids = session.scalars(
        select(GraphNode.entity_id).where(GraphNode.analysis_run_id == run.id)
    )
    band_ids = session.scalars(
        select(DatasetMembership.artist_id).where(
            DatasetMembership.dataset_version == run.dataset_version,
            DatasetMembership.lifecycle == "active",
        )
    )
    return {str(value) for value in node_ids} | {str(value) for value in band_ids}


def _decode_positions(raw: Mapping[str, object]) -> PositionMap:
    decoded: PositionMap = {}
    for node_id, value in raw.items():
        try:
            key = _canonical_id(node_id)
        except ValueError as error:
            raise InvalidPositionsError(str(error)) from error
        if not isinstance(value, (list, tuple)) or len(value) != 2:
            raise InvalidPositionsError(f"invalid position for {node_id}")
        try:
            x = float(value[0])
            y = float(value[1])
        except (TypeError, ValueError) as error:
            raise InvalidPositionsError(f"non-numeric position for {node_id}") from error
        if not (math.isfinite(x) and math.isfinite(y)):
            raise InvalidPositionsError(f"non-finite position for {node_id}")
        decoded[key] = (x, y)
    return decoded
