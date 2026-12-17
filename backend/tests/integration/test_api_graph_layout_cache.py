from __future__ import annotations

import uuid

import pytest
from sqlalchemy import delete

from hmde.models import AnalysisRun, GraphLayoutCache
from hmde.services.layout_cache import (
    InvalidPositionsError,
    PositionsOutsideRunError,
    get_cached_layout,
    layout_graph_hash,
    put_cached_layout,
)
from hmde.services.producers import get_producer_overview_graph

ENGINE = "d3-force"


@pytest.fixture(autouse=True)
def _clear_layout_cache(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        session.execute(
            delete(GraphLayoutCache).where(GraphLayoutCache.analysis_run_id == network_analysis_run)
        )
        session.commit()
    yield


def _overview(session, run, **overrides):
    parameters = {
        "view": "bands",
        "producer_limit": 0,
        "include_isolated": True,
        "max_nodes": 1000,
        "max_edges": 2000,
        "layout": "force",
        "engine": ENGINE,
    }
    parameters.update(overrides)
    return get_producer_overview_graph(session, run, **parameters)


def _positions(nodes) -> dict[str, tuple[float, float]]:
    return {str(node.id): (float(index), float(index)) for index, node in enumerate(nodes)}


def _key(graph) -> str:
    return layout_graph_hash(
        [(node.id, node.type) for node in graph.nodes],
        [(edge.source, edge.target) for edge in graph.edges],
    )


def test_force_layout_is_a_cache_miss_then_a_hit(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None

        miss = _overview(session, run)
        assert miss.layout is None
        assert miss.meta.layout_key == _key(miss)

        node_ids = [node.id for node in miss.nodes]
        node_count, layout_key = put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=miss.meta.layout_key,
            positions=_positions(miss.nodes),
        )
        assert node_count == len(node_ids)
        assert layout_key == miss.meta.layout_key

        layout = _overview(session, run).layout
        assert layout is not None
        assert layout.algorithm == "force"
        assert layout.cached is True
        assert {node.id for node in layout.nodes} == set(node_ids)


def test_put_is_idempotent(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        graph = _overview(session, run)
        node_ids = [str(node.id) for node in graph.nodes]

        put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=graph.meta.layout_key,
            positions={node_id: (float(index), 0.0) for index, node_id in enumerate(node_ids)},
        )
        updated = {node_id: (10.0 + index, 20.0) for index, node_id in enumerate(node_ids)}
        put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=graph.meta.layout_key,
            positions=updated,
        )

        cached = get_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=graph.meta.layout_key,
            required_ids=node_ids,
        )
        assert cached == updated


def test_positions_outside_the_run_are_rejected(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        try:
            put_cached_layout(
                session,
                run=run,
                engine=ENGINE,
                layout_key="0" * 64,
                positions={"00000000-0000-0000-0000-000000000000": (0.0, 0.0)},
            )
        except PositionsOutsideRunError:
            pass
        else:
            raise AssertionError("expected PositionsOutsideRunError")


def test_invalid_layout_key_is_rejected(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        with pytest.raises(ValueError):
            put_cached_layout(
                session,
                run=run,
                engine=ENGINE,
                layout_key="not-a-key",
                positions={},
            )


def test_degenerate_layouts_are_rejected_and_ignored(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        graph = _overview(session, run)
        layout_key = graph.meta.layout_key
        assert layout_key is not None
        node_ids = [str(node.id) for node in graph.nodes]

        with pytest.raises(InvalidPositionsError):
            put_cached_layout(
                session,
                run=run,
                engine=ENGINE,
                layout_key=layout_key,
                positions={node_id: (0.0, 0.0) for node_id in node_ids},
            )

        session.add(
            GraphLayoutCache(
                id=uuid.uuid4(),
                analysis_run_id=run.id,
                engine=ENGINE,
                params_hash=layout_key,
                node_count=len(node_ids),
                positions={node_id: [0.0, 0.0] for node_id in node_ids},
            )
        )
        session.commit()
        assert _overview(session, run).layout is None

        put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=layout_key,
            positions=_positions(graph.nodes),
        )
        layout = _overview(session, run).layout
        assert layout is not None
        assert layout.cached is True


def test_a_limited_layout_does_not_poison_the_full_graph(
    seeded_session_factory, network_analysis_run
):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        full = _overview(session, run)
        limited = _overview(session, run, producer_limit=5)
        assert full.meta.layout_key != limited.meta.layout_key

        put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=limited.meta.layout_key,
            positions=_positions(limited.nodes),
        )

        assert _overview(session, run).layout is None
        assert _overview(session, run, producer_limit=5).layout is not None


def test_equivalent_parameters_share_the_cached_layout(
    seeded_session_factory, network_analysis_run
):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        full = _overview(session, run, album_limit=0)
        put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=full.meta.layout_key,
            positions=_positions(full.nodes),
        )

        hit = _overview(session, run, album_limit=500)
        assert hit.layout is not None
        assert hit.layout.cached is True


def test_incomplete_positions_are_not_served(seeded_session_factory, network_analysis_run):
    with seeded_session_factory() as session:
        run = session.get(AnalysisRun, network_analysis_run)
        assert run is not None
        graph = _overview(session, run)
        node_ids = [str(node.id) for node in graph.nodes]

        put_cached_layout(
            session,
            run=run,
            engine=ENGINE,
            layout_key=graph.meta.layout_key,
            positions={node_ids[0]: (1.0, 1.0)},
        )

        assert (
            get_cached_layout(
                session,
                run=run,
                engine=ENGINE,
                layout_key=graph.meta.layout_key,
                required_ids=node_ids,
            )
            is None
        )
