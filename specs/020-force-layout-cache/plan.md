# Technical plan — SPEC-020

- **Status:** Implemented
- **Spec:** [spec.md](spec.md)
- **Tasks:** [tasks.md](tasks.md)
- **ADRs:** [ADR-0009](../../docs/01-architecture/adr/ADR-0009-shared-layout-cache.md)
- **Module:** `api`, `web`

## 1. Solution summary

Persist settled force-layout positions in PostgreSQL so they are reused across readers when the serving analysis run has not changed. The browser computes the force layout as today; when it settles, the client serializes the settled positions in their Cytoscape model coordinates (rounded) and posts them once to a new public, validated write endpoint. A subsequent `GET /api/v1/graph/producers?layout=force&engine=…` returns the cached positions, which the client applies with Cytoscape `preset` + `fit`, skipping the simulation.

The cache key is `(analysis_run_id, engine, layout_key)`. `layout_key` hashes the rendered graph (node ids with their display type plus edge endpoints) and is returned in `meta.layout_key`, so equivalent configurations share a layout and filtered graphs cannot collide. Display filters are excluded because they only change visibility. Visibility toggles (`role`, isolated producers) become hide/show operations over the already-positioned full graph, so they never re-run the layout. Band, album and producer limits become fixed dropdown catalogs, which bounds the intentional configuration space.

The static server layouts (`bipartite`, `community`) are not cached: they are deterministic and cheap, as confirmed by the owner.

## 2. Architecture and data flow

```text
Browser                                      API                                  PostgreSQL
  │                                            │                                      │
  │ GET /graph/producers?layout=force&engine=X  │                                      │
  ├───────────────────────────────────────────►│  lookup (analysis_run_id, X, hash)    │
  │                                            ├─────────────────────────────────────►│
  │                                            │◄───────────── hit / miss ─────────────┤
  │◄── layout {algorithm:"force",cached:true} ─┤                                      │
  │        or layout:null (miss)                │                                      │
  │                                            │                                      │
  │  miss → run Force → settle (layoutstop /    │                                      │
  │         movement heuristic) → serialize     │                                      │
  │                                            │                                      │
  │  POST /graph/producers/layouts             │                                      │
  ├───────────────────────────────────────────►│  validate + recompute node set       │
  │                                            ├─────────────────────────────────────►│
  │                                            │  upsert (last write wins)            │
  │◄────────────────────── 200/201 ────────────┤◄─────────────────────────────────────┤
```

- **Hit:** render `preset` + `fit`, frozen; filters only hide/show.
- **Miss:** run Force over the full element set; after settle, capture once, serialize the model coordinates, POST, then apply the current visibility.
- **Reheat/Resume/drag:** local only; never POST; never overwrite the cache.

## 3. Components and responsibilities

| Component or path | Responsibility |
|---|---|
| `backend/src/hmde/models/layout_cache.py` | `GraphLayoutCache` SQLAlchemy model. |
| `backend/src/hmde/models/__init__.py` | Export `GraphLayoutCache`. |
| `backend/alembic/versions/0008_layout_cache.py` | Create `graph_layout_cache` + index + unique constraint; drop on downgrade. |
| `backend/src/hmde/services/layout_cache.py` | `params_hash`, engine validation, `get_cached_layout`, `put_cached_layout`, node-set recompute helper. |
| `backend/src/hmde/services/producers.py` | Extract node-selection into a shared helper; call `get_cached_layout` in `_overview_layout_payload` for `layout=force`. |
| `backend/src/hmde/schemas/api.py` | Extend `ProducerOverviewGraphLayout` (`algorithm` + `cached`); add request schema for POST. |
| `backend/src/hmde/api/routes/graph.py` | Extend GET (`layout=force`, `engine`); add POST `/layouts`. |
| `frontend/src/api/producerGraph.ts` | Add `engine` + `layout=force` to GET; add `postLayoutCache`; regenerate types from OpenAPI. |
| `frontend/src/components/GraphLimitField.tsx` / `ProducerOverviewControls.tsx` | Replace free-text with catalog dropdowns. |
| `frontend/src/graph/adapter.ts` | Accept `algorithm="force"`/`cached`; compute full-graph degree/size; return a `visibility` set. |
| `frontend/src/components/ProducerGraph.tsx` | Apply cached positions via `preset`; settle detection; `onSettled` capture; hide/show instead of rebuild. |
| `frontend/src/pages/ProducerOverviewPage.tsx` | Wire `engine` into the query; request `layout=force`; POST on settle; drive visibility. |
| `specs/020-force-layout-cache/` | This spec, plan and tasks. |

## 4. Technical decisions and alternatives

### 4.1 Decision

- **Server-side DB cache (Option B)** with a public write endpoint, per the owner's choice, recorded in ADR-0009.
- **Capture on settle**, automatic: finite engines on `layoutstop`; d3-force on a movement-settle heuristic (sample positions every ~450 ms; settled when the maximum displacement stays below ~0.4 px for 3 consecutive samples and the layout has spread beyond a minimal extent). Samples are ignored while `document.hidden` (animation frames are paused in background tabs, so unchanged positions there do not mean settled). A degenerate capture is skipped.
- **Positions stored in model coordinates** (rounded, not rescaled) so restored layouts keep the same node spacing relative to node sizes as fresh ones; `preset` + `fit` handles viewport size. The layout graph key is versioned so changing the stored coordinate space invalidates older rows.
- **Visibility as hide/show** over the full element set; node size and degree computed from the full graph so toggles never change geometry.
- **Catalog dropdowns** bound the configuration space and make pre-seeding deterministic.

### 4.2 Alternatives considered

| Alternative | Reason for rejection |
|---|---|
| Browser-local cache | Not shared across readers; kept only as a conceptual fallback. |
| Server-side deterministic force | Not the same algorithm as d3-force/CoSE/fCoSE. |
| Persist on manual freeze | The owner wants automatic capture when the simulation stops iterating. |
| Cache the static layouts | Deterministic and cheap; caching adds a lookup without a real gain. |

## 5. Data model and migrations

New table `graph_layout_cache`:

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `analysis_run_id` | UUID FK → `analysis_run.id` | `ON DELETE CASCADE`, NOT NULL |
| `engine` | String(20) NOT NULL | check `IN ('d3-force','cose','fcose')` |
| `params_hash` | String(64) NOT NULL | layout graph hash returned as `layout_key` |
| `node_count` | Integer NOT NULL | |
| `positions` | JSONB NOT NULL | `{ "<entity_id>": [x, y] }` settled model coordinates, rounded |
| `created_at` | timestamptz NOT NULL | `now()` |
| `updated_at` | timestamptz NOT NULL | `now()`, onupdate |

Constraints/indexes: `UNIQUE (analysis_run_id, engine, params_hash)` named `uq_graph_layout_cache_key`; index on `analysis_run_id`.

Alembic revision `0008` (down_revision `0007`). Downgrade drops the table. The migration applies from an empty database and is reversible.

## 6. API contract

### GET `/api/v1/graph/producers` (extension)

- `layout`: `Literal["bipartite", "community", "force"] | None = None`.
- `engine`: `Literal["d3-force", "cose", "fcose"] | None = None` (meaningful only with `layout=force`).

`ProducerOverviewGraphLayout` becomes:

- `algorithm: Literal["bipartite", "community", "force"]`
- `cached: bool = False`
- `nodes: list[ProducerOverviewGraphLayoutNode]`

Behavior for `layout=force`: `meta.layout_key` is always set; hit → `layout {algorithm:"force", cached:true, nodes}`; miss → `layout=null`.

### POST `/api/v1/graph/producers/layouts`

Request `ProducerOverviewLayoutCacheRequest`:

- `analysis_run_id: UUID`
- `engine: Literal["d3-force","cose","fcose"]`
- `layout_key: str` (64-character lowercase hex digest from `meta.layout_key`)
- `positions: dict[str, tuple[float, float]]`

Response: `200` with `{layout_key, node_count, cached: true}`.

Validation and errors: run missing/not completed → `404`/`409`; engine out of allowlist → `422`; invalid `layout_key` → `422`; empty or non-finite positions → `422`; `nodes > 5000` → `422`; position keys outside the run's node universe → `409`.

## 7. Frontend impact

- **API client** (`producerGraph.ts`): send `layout: 'force'` and `engine` when Force is selected; add `postLayoutCache`; types from regenerated OpenAPI.
- **Query key**: include `engine` (only when `layout=force`) so different engines cache separately.
- **Adapter** (`adapter.ts`): accept `algorithm="force"` and `cached`; compute `degreeById` and node sizes from the full edge set (not the filtered set); return a `visibility` map (`visibleNodeIds`, `visibleEdgeIds`) derived from `role`/`hideIsolated` using the existing filtering semantics.
- **ProducerGraph**: on a cached/static graph, apply preset positions and stay frozen; on a miss, run Force over all elements, settle, then call `onSettled(positions)` once. On visibility change, iterate nodes and edges with `cy.batch()` and `.hide()/.show()`; hide an edge when either endpoint is hidden. Do not rebuild elements or re-run layout.
- **Page**: request `layout=force`; on settle, POST `{analysis_run_id, engine, layout_key, positions}`; keep `role` and the isolated toggle as visibility state. In the Albums view `decade`/`subgenre` are also visibility state and never enter the graph request; in the Bands view they stay server filters over the producer set. `band_limit` enters the request only for the Bands view and `album_limit` only for the Albums view, so changing the inactive selector triggers no request or relayout. The shell stays mounted across every filter change: `keepPreviousData` keeps the previous response while a new key loads, only the graph column shows an updating status, and an update error keeps the previous graph with an inline notice. "Reheat"/"Resume"/drag do not POST.
- **Catalog dropdowns**: `GraphLimitField` becomes a `<select>` (or a small `LimitSelect`) for Band, Album and Producers with the catalog values; `parseTargetLimit`/`parseProducerLimit` validate against the catalog with fallback to defaults.

## 8. Error handling and consistency

- Cache miss is not an error; it falls back to running Force.
- POST is idempotent (upsert on the unique key); concurrent writes are last-write-wins.
- A POST that fails validation returns the documented `4xx` and stores nothing; this includes positions whose nodes are all identical.
- A stored degenerate row is a cache miss on GET, so the next load recomputes and overwrites it.
- The cache is derived data; any inconsistency resolves on the next settle or by clearing the table.
- Visibility toggles applied before settle are deferred until the graph is fixed.

## 9. Security and trust boundaries

- The write endpoint is public and unauthenticated (per ADR-0009). CORS allows `GET` and `POST`; `POST` is accepted only on the cache path. It accepts only finite coordinates for an existing completed run and an allowlisted engine.
- The server rejects positions whose ids fall outside the run's node universe (persisted graph nodes plus active dataset bands) and counts above `max_nodes`, preventing stale or foreign positions. The exact node set for the submitted configuration is not recomputed; the GET only exposes cached entries for the ids it selects.
- Size is bounded by `max_nodes`; coordinates are finite numbers.
- No domain data is mutated. Deployment rate limiting should cover this endpoint (existing infrastructure).

## 10. Observability

- No new logs beyond FastAPI defaults. The POST response returns `node_count` and `params_hash` for traceability.
- The `graph_layout_cache` table is self-describing (`created_at`, `updated_at`, `node_count`).

## 11. Testing strategy

| Level | What is tested | Evidence |
|---|---|---|
| Unit (backend) | layout graph key determinism and sensitivity; coordinate decoding; engine allowlist | `backend/tests/unit` |
| Integration (backend) | table CRUD, upsert idempotency, hit/miss, invalidation by run, validation branches | `backend/tests/integration` |
| Contract | GET extension and POST schema via OpenAPI | `backend/tests/contract` |
| Frontend | catalog dropdowns, URL parsing, adapter force/cached, settle detection, no-POST on drag/reheat, visibility without re-layout | `frontend/src/**/*.test.ts(x)` |
| End-to-end | capture→cache→reload flow; filter toggle; axe on `/graph` | `frontend/e2e` |
| Manual/perf | warmed full-album view < 1,500 ms | performance probe |

Verification commands (backend): `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest`. Frontend: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run generate:api`, `npm run test:e2e`, `npm run test:perf`.

## 12. Deployment and reversibility

- One additive migration `0008`; downgrade drops the table. No data restoration required (derived data).
- No new environment variables or dependencies.
- Rollback is simply reverting the deployment; the read API is unaffected without the cache.

## 13. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Write endpoint abuse | Validation, size caps, idempotency, deployment rate limiting. |
| Stale/foreign positions stored | Server recomputes and compares the node set; rejects mismatches. |
| Cache growth | Lazy population, `analysis_run_id` scoping, `ON DELETE CASCADE`; optional TTL later. |
| Visibility refactor regressions | Keep existing filtering semantics in `adaptOverviewGraph`; regression tests for counts and selection stability. |
| d3-force settle heuristic flakiness | Conservative threshold + consecutive-sample window; unit tests with mocked timing. |

## 14. Traceability requirements → plan → tasks

| Requirement | Plan section | Tasks |
|---|---|---|
| FR-001 | §5 | T-001, T-002 |
| FR-002 | §4, §6 | T-003 |
| FR-003 | §6 | T-005 |
| FR-004 | §6 | T-006 |
| FR-005 | §4, §7 | T-011 |
| FR-006 | §2, §7 | T-011, T-012 |
| FR-007 | §7 | T-010, T-012 |
| FR-008 | §7 | T-009 |
| FR-009 | §5, §6 | T-004, T-006 |
| NFR-001 | §4 | T-014 |
| NFR-002 | §9 | T-004, T-006 |
| NFR-003 | §4 | T-011 |
| NFR-004 | §6 | T-005, T-008 |
| NFR-005 | §7 | T-009, T-014 |
| AC-001..AC-009 | — | tasks below |

## 15. Approval and next step

This plan must be approved together with `tasks.md` before implementation starts. The first task is T-001 (model), followed by the migration in T-002.
