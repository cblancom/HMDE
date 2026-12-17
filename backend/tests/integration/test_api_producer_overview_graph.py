from __future__ import annotations

from collections import Counter

import pytest

from hmde.services import producers as producers_service


def _overview(api_client, run_id, **params):
    query = {"analysis_run": str(run_id)}
    query.update(params)
    return api_client.get("/api/v1/graph/producers", params=query)


def test_overview_bands_view_uses_shared_band_nodes(api_client, network_analysis_run) -> None:
    response = _overview(api_client, network_analysis_run, view="bands")
    assert response.status_code == 200
    body = response.json()
    assert body["meta"]["scope"] == "overview"
    assert body["meta"]["view"] == "bands"
    assert body["meta"]["analysis_run_id"] == str(network_analysis_run)
    assert body["meta"]["limits"] == {
        "producer_limit": 0,
        "band_limit": 0,
        "album_limit": 0,
        "max_nodes": 1000,
        "max_edges": 2000,
    }
    assert {node["type"] for node in body["nodes"]} <= {"producer", "band"}
    assert body["edges"]
    assert all(edge["layer"] == "producer_band" for edge in body["edges"])

    node_ids = [node["id"] for node in body["nodes"]]
    assert len(node_ids) == len(set(node_ids))
    pairs = [(edge["source"], edge["target"]) for edge in body["edges"]]
    assert len(pairs) == len(set(pairs))

    target_counts = Counter(edge["target"] for edge in body["edges"])
    assert target_counts.most_common(1)[0][1] >= 2

    producer_only_ids = {
        node["id"]
        for node in body["nodes"]
        if node["type"] == "producer" and "band" not in node["roles"]
    }
    assert all(
        not (edge["source"] in producer_only_ids and edge["target"] in producer_only_ids)
        for edge in body["edges"]
    )


def test_overview_albums_view_keeps_album_nodes(api_client, network_analysis_run) -> None:
    response = _overview(api_client, network_analysis_run, view="albums")
    assert response.status_code == 200
    body = response.json()
    assert body["meta"]["view"] == "albums"
    assert {node["type"] for node in body["nodes"]} <= {"producer", "album"}
    assert body["edges"]
    assert all(edge["layer"] == "producer_album" for edge in body["edges"])
    album_nodes = [node for node in body["nodes"] if node["type"] == "album"]
    assert album_nodes
    assert all(
        "year" in node["attributes"] and "decade" in node["attributes"] for node in album_nodes
    )


def test_overview_isolated_toggle_and_top_k(api_client, network_analysis_run) -> None:
    visible = _overview(api_client, network_analysis_run, view="bands", include_isolated="true")
    hidden = _overview(api_client, network_analysis_run, view="bands", include_isolated="false")
    assert visible.status_code == 200
    assert hidden.status_code == 200
    assert visible.json()["meta"]["include_isolated"] is True
    assert hidden.json()["meta"]["include_isolated"] is False
    assert (
        hidden.json()["meta"]["selected_producers"] < visible.json()["meta"]["selected_producers"]
    )

    top = _overview(
        api_client,
        network_analysis_run,
        view="bands",
        producer_limit=5,
        producer_sort="album_count",
        order="desc",
    )
    assert top.status_code == 200
    meta = top.json()["meta"]
    assert meta["selected_producers"] == 5
    assert meta["matched_producers"] > meta["selected_producers"]
    assert meta["truncated"] is True


def test_overview_band_and_album_limits_are_explicit(api_client, network_analysis_run) -> None:
    limited = _overview(
        api_client,
        network_analysis_run,
        view="bands",
        band_limit=2,
        max_nodes=5000,
        max_edges=5000,
    )
    assert limited.status_code == 200
    body = limited.json()
    assert body["meta"]["limits"]["band_limit"] == 2
    assert body["meta"]["returned_bands"] <= 2
    assert body["meta"]["omitted_bands"] >= 0
    assert body["meta"]["truncated"] is True

    limited_albums = _overview(
        api_client,
        network_analysis_run,
        view="albums",
        album_limit=2,
        max_nodes=5000,
        max_edges=5000,
    )
    assert limited_albums.status_code == 200
    album_meta = limited_albums.json()["meta"]
    assert album_meta["limits"]["album_limit"] == 2
    assert album_meta["returned_albums"] <= 2
    assert album_meta["truncated"] is True


def test_overview_album_filters_and_caps(api_client, network_analysis_run) -> None:
    filtered = _overview(api_client, network_analysis_run, view="albums", decade="1990s")
    assert filtered.status_code == 200
    body = filtered.json()
    assert body["meta"]["matched_producers"] > 0
    assert body["edges"]
    nodes = {node["id"]: node for node in body["nodes"]}
    assert all(nodes[edge["target"]]["attributes"]["decade"] == "1990s" for edge in body["edges"])

    node_capped = _overview(
        api_client, network_analysis_run, view="bands", max_nodes=10, max_edges=1000
    )
    assert node_capped.status_code == 200
    assert len(node_capped.json()["nodes"]) <= 10
    assert node_capped.json()["meta"]["truncated"] is True

    edge_capped = _overview(
        api_client, network_analysis_run, view="albums", max_nodes=1000, max_edges=5
    )
    assert edge_capped.status_code == 200
    assert len(edge_capped.json()["edges"]) == 5
    assert edge_capped.json()["meta"]["truncated"] is True


def test_overview_layouts_are_optional_and_deterministic(api_client, network_analysis_run) -> None:
    default = _overview(api_client, network_analysis_run, view="albums")
    assert default.status_code == 200
    assert default.json().get("layout") is None

    bipartite = _overview(api_client, network_analysis_run, view="albums", layout="bipartite")
    assert bipartite.status_code == 200
    body = bipartite.json()
    layout = body["layout"]
    assert layout["algorithm"] == "bipartite"
    assert {item["id"] for item in layout["nodes"]} == {node["id"] for node in body["nodes"]}
    nodes = {node["id"]: node for node in body["nodes"]}
    producer_ids = {node_id for node_id, node in nodes.items() if node["type"] == "producer"}
    target_ids = {node_id for node_id, node in nodes.items() if node["type"] == "album"}
    positions = {item["id"]: (item["x"], item["y"]) for item in layout["nodes"]}
    assert all(
        positions[producer][0] < positions[target][0]
        for producer in producer_ids
        for target in target_ids
    )
    assert (
        layout
        == _overview(api_client, network_analysis_run, view="albums", layout="bipartite").json()[
            "layout"
        ]
    )

    community = _overview(api_client, network_analysis_run, view="bands", layout="community")
    assert community.status_code == 200
    community_layout = community.json()["layout"]
    assert community_layout["algorithm"] == "community"
    assert {item["id"] for item in community_layout["nodes"]} == {
        node["id"] for node in community.json()["nodes"]
    }


def test_overview_layout_failure_keeps_the_graph(
    api_client, network_analysis_run, monkeypatch
) -> None:
    def fail(*args, **kwargs):
        raise RuntimeError("layout failed")

    monkeypatch.setattr(producers_service, "compute_community_layout", fail)
    response = _overview(api_client, network_analysis_run, view="bands", layout="community")
    assert response.status_code == 200
    assert response.json()["layout"] is None


def test_overview_rejects_invalid_parameters(api_client, network_analysis_run) -> None:
    assert _overview(api_client, network_analysis_run, view="mixed").status_code == 422
    assert _overview(api_client, network_analysis_run, producer_limit=1001).status_code == 422
    assert _overview(api_client, network_analysis_run, max_nodes=0).status_code == 422
    assert _overview(api_client, network_analysis_run, max_edges=5001).status_code == 422
    assert _overview(api_client, network_analysis_run, band_limit=-1).status_code == 422
    assert _overview(api_client, network_analysis_run, album_limit=-1).status_code == 422
    assert _overview(api_client, network_analysis_run, decade="1980").status_code == 422
    assert _overview(api_client, network_analysis_run, layout="mixed").status_code == 422

    missing = api_client.get(
        "/api/v1/graph/producers",
        params={"analysis_run": "00000000-0000-0000-0000-000000000000"},
    )
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Analysis run not found"


@pytest.mark.parametrize("view", ["bands", "albums"])
def test_overview_default_run(api_client, network_analysis_run, view: str) -> None:
    response = api_client.get("/api/v1/graph/producers", params={"view": view})
    assert response.status_code == 200
    assert response.json()["meta"]["analysis_run_id"] == str(network_analysis_run)


def test_overview_force_layout_cache_round_trip(api_client, network_analysis_run) -> None:
    params = {
        "analysis_run": str(network_analysis_run),
        "view": "bands",
        "max_nodes": 5000,
        "max_edges": 5000,
    }
    miss = api_client.get(
        "/api/v1/graph/producers", params={**params, "layout": "force", "engine": "d3-force"}
    )
    assert miss.status_code == 200
    assert miss.json()["layout"] is None

    body = miss.json()
    positions = {node["id"]: [float(index), 0.0] for index, node in enumerate(body["nodes"])}
    layout_key = body["meta"]["layout_key"]
    assert isinstance(layout_key, str)
    payload = {
        "analysis_run_id": str(network_analysis_run),
        "engine": "d3-force",
        "layout_key": layout_key,
        "positions": positions,
    }
    saved = api_client.post("/api/v1/graph/producers/layouts", json=payload)
    assert saved.status_code == 200
    assert saved.json()["node_count"] == len(positions)
    assert saved.json()["layout_key"] == layout_key

    hit = api_client.get(
        "/api/v1/graph/producers", params={**params, "layout": "force", "engine": "d3-force"}
    )
    assert hit.status_code == 200
    layout = hit.json()["layout"]
    assert layout["algorithm"] == "force"
    assert layout["cached"] is True
    assert {item["id"] for item in layout["nodes"]} == set(positions)

    other_engine = api_client.get(
        "/api/v1/graph/producers", params={**params, "layout": "force", "engine": "cose"}
    )
    assert other_engine.status_code == 200
    assert other_engine.json()["layout"] is None


def test_force_layout_write_rejects_foreign_and_invalid_payloads(
    api_client, network_analysis_run
) -> None:
    base = {
        "analysis_run_id": str(network_analysis_run),
        "engine": "d3-force",
        "layout_key": "0" * 64,
    }
    foreign = api_client.post(
        "/api/v1/graph/producers/layouts",
        json={**base, "positions": {"00000000-0000-0000-0000-000000000000": [0, 0]}},
    )
    assert foreign.status_code == 409

    missing_run = api_client.post(
        "/api/v1/graph/producers/layouts",
        json={
            **base,
            "analysis_run_id": "00000000-0000-0000-0000-000000000000",
            "positions": {},
        },
    )
    assert missing_run.status_code == 404

    bad_engine = api_client.post(
        "/api/v1/graph/producers/layouts",
        json={**base, "engine": "spring", "positions": {}},
    )
    assert bad_engine.status_code == 422

    bad_key = api_client.post(
        "/api/v1/graph/producers/layouts",
        json={**base, "layout_key": "nope", "positions": {}},
    )
    assert bad_key.status_code == 422

    empty_positions = api_client.post(
        "/api/v1/graph/producers/layouts",
        json={**base, "positions": {}},
    )
    assert empty_positions.status_code == 422

    identical_positions = api_client.post(
        "/api/v1/graph/producers/layouts",
        json={
            **base,
            "positions": {
                "11111111-1111-1111-1111-111111111111": [0, 0],
                "22222222-2222-2222-2222-222222222222": [0, 0],
            },
        },
    )
    assert identical_positions.status_code == 422
