from __future__ import annotations

from uuid import UUID

import pytest

from hmde.services.layout_cache import (
    InvalidPositionsError,
    _decode_positions,
    layout_graph_hash,
)

A = UUID(int=1)
B = UUID(int=2)


def test_graph_hash_is_order_independent() -> None:
    nodes = [(A, "producer"), (B, "album")]
    edges = [(A, B)]
    assert layout_graph_hash(nodes, edges) == layout_graph_hash(list(reversed(nodes)), edges)


def test_graph_hash_changes_with_the_node_set() -> None:
    assert layout_graph_hash([(A, "producer")], []) != layout_graph_hash(
        [(A, "producer"), (B, "album")], []
    )


def test_graph_hash_changes_with_node_type_and_edges() -> None:
    baseline = layout_graph_hash([(A, "producer"), (B, "album")], [(A, B)])
    assert baseline != layout_graph_hash([(A, "producer"), (B, "producer")], [(A, B)])
    assert baseline != layout_graph_hash([(A, "producer"), (B, "album")], [])


def test_graph_hash_normalizes_case_and_accepts_uuid_objects() -> None:
    assert layout_graph_hash([(str(A).upper(), "producer")], []) == layout_graph_hash(
        [(A, "producer")], []
    )


def test_decode_positions_canonicalizes_ids() -> None:
    assert _decode_positions({str(A).upper(): [1, 2.5]}) == {str(A): (1.0, 2.5)}


@pytest.mark.parametrize(
    "value",
    [[1], [1, 2, 3], "1,2", [float("nan"), 0], [float("inf"), 0], [None, 0]],
)
def test_decode_positions_rejects_invalid_pairs(value: object) -> None:
    with pytest.raises(InvalidPositionsError):
        _decode_positions({str(A): value})


def test_decode_positions_rejects_invalid_ids() -> None:
    with pytest.raises(InvalidPositionsError):
        _decode_positions({"not-a-uuid": [0, 0]})
