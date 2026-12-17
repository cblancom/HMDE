"""Graph API routes."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from hmde.api.dependencies import get_analysis_run, resolve_analysis_run
from hmde.db.session import get_db
from hmde.models import AnalysisRun
from hmde.schemas.api import (
    ProducerOverviewGraphResponse,
    ProducerOverviewLayoutCacheRequest,
    ProducerOverviewLayoutCacheResponse,
)
from hmde.services.layout_cache import (
    LayoutCacheError,
    PositionsOutsideRunError,
    put_cached_layout,
)
from hmde.services.producers import get_producer_overview_graph

router = APIRouter(prefix="/api/v1/graph", tags=["graph"])


@router.get("/producers", response_model=ProducerOverviewGraphResponse)
def get_producer_overview_graph_endpoint(
    db: Annotated[Session, Depends(get_db)],
    run: Annotated[AnalysisRun, Depends(get_analysis_run)],
    view: Literal["albums", "bands"] = "bands",
    producer_limit: Annotated[int, Query(ge=0, le=1000)] = 0,
    band_limit: Annotated[int, Query(ge=0, le=5000)] = 0,
    album_limit: Annotated[int, Query(ge=0, le=5000)] = 0,
    producer_sort: Literal["album_count", "band_count", "betweenness", "name"] = "album_count",
    order: Literal["asc", "desc"] = "desc",
    decade: Annotated[str | None, Query(pattern=r"^\d{4}s$")] = None,
    subgenre: Annotated[str | None, Query(max_length=50)] = None,
    include_isolated: bool = True,
    include_evidence: bool = False,
    max_nodes: Annotated[int, Query(ge=1, le=5000)] = 1000,
    max_edges: Annotated[int, Query(ge=1, le=5000)] = 2000,
    layout: Literal["bipartite", "community", "force"] | None = None,
    engine: Literal["d3-force", "cose", "fcose"] | None = None,
) -> ProducerOverviewGraphResponse:
    return get_producer_overview_graph(
        db,
        run,
        view=view,
        producer_limit=producer_limit,
        band_limit=band_limit,
        album_limit=album_limit,
        producer_sort=producer_sort,
        order=order,
        decade=decade,
        subgenre=subgenre,
        include_isolated=include_isolated,
        include_evidence=include_evidence,
        max_nodes=max_nodes,
        max_edges=max_edges,
        layout=layout,
        engine=engine,
    )


@router.post("/producers/layouts", response_model=ProducerOverviewLayoutCacheResponse)
def put_producer_overview_layout_endpoint(
    db: Annotated[Session, Depends(get_db)],
    body: ProducerOverviewLayoutCacheRequest,
) -> ProducerOverviewLayoutCacheResponse:
    run = resolve_analysis_run(db, body.analysis_run_id)
    try:
        node_count, layout_key = put_cached_layout(
            db,
            run=run,
            engine=body.engine,
            layout_key=body.layout_key,
            positions=body.positions,
        )
    except LayoutCacheError as error:
        status = 409 if isinstance(error, PositionsOutsideRunError) else 422
        raise HTTPException(status_code=status, detail=str(error)) from error
    return ProducerOverviewLayoutCacheResponse(
        layout_key=layout_key,
        node_count=node_count,
    )
