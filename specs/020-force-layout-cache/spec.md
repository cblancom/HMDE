# SPEC-020 — Shared force-layout position cache

- **Status:** Implemented
- **Stage:** E13 follow-up
- **Iteration:** v0.3.2
- **Module:** `api`, `web`
- **Date:** 2026-12-14
- **Depends on:** [SPEC-019](../019-full-corpus-graphs/spec.md) (full-corpus graph viewing and limits), [SPEC-013](../013-graph-layout-modes/spec.md) (force layout and engine selector), [SPEC-011](../011-graph-visualization/spec.md)
- **ADRs:** [ADR-0009](../../docs/01-architecture/adr/ADR-0009-shared-layout-cache.md), [ADR-0006](../../docs/01-architecture/adr/ADR-0006-read-only-api.md)
- **Plan:** [plan.md](plan.md)
- **Tasks:** [tasks.md](tasks.md)
- **Conventions:** [Engineering conventions](../../docs/01-architecture/conventions.md)
- **Owner:** Cristian

## Revision history

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-14 | Initial draft |
| 2 | 2026-12-14 | Implementation: the write endpoint validates that submitted ids belong to the analysis run's node universe and that `node_count` stays within `max_nodes` (instead of recomputing the exact node set); CORS now allows POST for the cache path. Validation evidence pending. |
| 3 | 2026-12-17 | Cache key is the rendered graph (node ids with display type plus edge endpoints) returned as `meta.layout_key`; the POST sends `layout_key` and `positions` only. In the Albums view the decade and subgenre filters are visibility toggles that neither refetch nor relayout the graph. The overview shell stays mounted on every filter change; only the canvas shows the updating state. |
| 4 | 2026-12-17 | Cached positions keep the settled Cytoscape model coordinates (rounded) instead of being rescaled into a fixed `[0,1000]` box, which crushed large layouts relative to node sizes; the layout graph key is versioned so rows from the old coordinate space are ignored. View-scoped graph selectors: Band limit only affects the Bands view and Album limit only the Albums view, so changing the inactive selector triggers no request and no relayout. |
| 5 | 2026-12-17 | Degenerate layouts (every node at the same point) can no longer be stored or served: capture requires the layout to have actually spread, the d3-force settle sampler ignores hidden-document samples, the write endpoint rejects identical positions and the GET treats a stored degenerate row as a miss so the next settle rewrites it. |

## 1. Context and problem

The global producer overview (`/graph`) offers a client-side "Force" layout with three engines (d3-force, CoSE, fCoSE). These layouts are non-deterministic and expensive: on the full album view (3,719 nodes / 4,217 edges) CoSE does not complete within 30 s, fCoSE completes in about 34 s, and d3-force runs an unbounded simulation that the reader must wait to settle before the graph is usable.

The settled positions exist only in the browser, so every reader repeats the same computation on every visit, even though the underlying data has not changed. The owner wants the settled positions to be:

- **persisted** so they are not recomputed when the database has not changed;
- **shared** across readers (different users and devices);
- **captured automatically** when the simulation stops iterating, not when the reader manually freezes it;
- **never contaminated** by manual node dragging.

A secondary pain is that toggling the existing display filters (`role`, "Show isolated producers") currently rebuilds the element set and restarts the simulation. When the force graph is fixed, the owner wants to toggle filters without recomputing positions, to inspect the network without losing the layout.

Finally, the owner wants the free-text band/album/producer limit inputs replaced by fixed dropdown catalogs so the set of intentional configurations is bounded and predictable, which also bounds the cache key space.

## 2. Users and actors

- **Primary user:** the owner or any public reader exploring the corpus in Force mode.
- **Developer/agent:** implements the cache model, endpoints, capture, visibility toggling and catalog controls.
- **System actor:** the read-only API now also accepts one derived-data write for the layout cache; PostgreSQL remains the source of truth for domain data.

There are no user accounts. The cache write endpoint is public and validated.

## 3. User stories and flows

### US-001 — Reuse a settled force layout

As a reader, I want a force layout that was already settled for a given graph to load instantly, so that I do not wait for the simulation again.

**Expected flow:**

1. Open `/graph` with Layout = Force and a given engine and structural limits.
2. If a cached layout exists for this analysis run, engine and configuration, the positions load and the graph renders frozen (preset + fit) without running the simulation.
3. The metadata indicates the layout came from the cache.

### US-002 — Seed the cache automatically

As a reader, I want the layout to be saved automatically when the simulation settles, so that the next reader benefits without an explicit action.

**Expected flow:**

1. Open a Force graph with no cached layout.
2. The simulation runs and settles (finite engines: `layoutstop`; d3-force: a movement-settle heuristic).
3. The settled positions are normalized and posted once to the cache.
4. Later readers of the same configuration receive the cached positions.

### US-003 — Toggle filters over a fixed layout

As a reader, I want to toggle `role` and "Show isolated producers" without the layout recomputing, so that I can compare subsets over a stable picture.

**Expected flow:**

1. The Force graph is settled and fixed.
2. Toggling `role` or the isolated-producer switch hides/shows existing nodes and edges.
3. Node positions and sizes do not change; the layout does not restart.

### US-004 — Choose limits from a catalog

As a reader, I want band, album and producer limits as dropdown options, so that I pick among a bounded, meaningful set of sizes.

**Expected flow:**

1. The Band limit, Album limit and Producers fields are dropdowns with fixed options plus "All".
2. The chosen value is stored in the URL and survives refresh/back navigation.

## 4. Functional requirements

### FR-001 — Layout cache table

Add a `graph_layout_cache` table that stores settled force positions keyed by `(analysis_run_id, engine, params_hash)`, where `params_hash` is the versioned layout graph key. Positions are stored as a map of entity id to `[x, y]` in the settled Cytoscape model coordinates (rounded, not rescaled), plus a `node_count` and timestamps. The table has a unique constraint on `(analysis_run_id, engine, params_hash)`.

**Verification:** Alembic migration applies from an empty database and downgrades; model unit tests.

### FR-002 — Layout graph key

The cache key is `(analysis_run_id, engine, layout_key)` where `layout_key` is the hash of the rendered layout graph: each node id with its display type plus each edge endpoint pair, as returned by the overview response. Hashing the rendered graph instead of the request parameters means equivalent configurations share a layout (for example a band or album limit above the corpus total) and a filtered graph can never reuse or overwrite a full-graph layout. Display/visibility filters (`role`, `hide_isolated`, and `decade`/`subgenre` in the Albums view) do not change the response graph and therefore do not change the key.

**Verification:** unit tests for hash determinism and sensitivity to nodes, types and edges; integration tests that a limited layout does not poison the full graph and that equivalent parameters share a layout.

### FR-003 — Cached positions in the GET response

Extend `GET /api/v1/graph/producers` so `layout` accepts `"force"`, plus a new `engine` query parameter. When `layout=force`:

- `meta.layout_key` always carries the rendered graph key;
- on a cache hit, the response returns a `layout` payload with `algorithm="force"` and `cached=true`;
- on a miss, the response returns `layout=null`.

**Verification:** API tests for hit and miss; OpenAPI and TypeScript types regenerated.

### FR-004 — Cache write endpoint

Add `POST /api/v1/graph/producers/layouts`. The body carries `analysis_run_id`, `engine`, the `layout_key` returned by the GET response and the settled `positions`. The server validates that the run exists and is completed, the engine is allowlisted, `layout_key` is a 64-character lowercase hex digest, positions are non-empty, finite and canonical UUID ids that belong to that run's node universe (graph nodes plus active dataset bands), the count fits 5,000 nodes and the positions are not all identical (a multi-node layout whose nodes never spread), then upserts idempotently. It never mutates domain data.

**Verification:** API tests for create, idempotent update, validation errors and no domain mutation.

### FR-005 — Automatic capture on settle

The client captures positions when the simulation stops iterating:

- CoSE/fCoSE: on `layoutstop`;
- d3-force: when a movement-settle heuristic fires (periodic sampling; maximum displacement below a threshold for a consecutive window).

A capture requires the layout to have actually spread: with more than one node, at least one axis must span more than a minimal model-space distance. The d3-force sampler ignores samples while the document is hidden (animation frames are paused there) and neither freezes nor captures a layout whose nodes have not spread. Capture produces a single POST.

**Verification:** frontend unit tests with mocked Cytoscape timing; E2E capture flow.

### FR-006 — No manual persistence

Manual interactions never overwrite the shared cache:

- node dragging is never persisted;
- "Reheat" and "Resume physics" are ephemeral and do not overwrite the cached entry once it exists.

**Verification:** frontend unit test that a drag or reheat does not issue a POST.

### FR-007 — Visibility toggles without re-layout

When the Force graph is fixed, toggling `role`, the isolated-producer switch and (in the Albums view) the `decade` and `subgenre` filters hides/shows existing elements without rebuilding the element set or re-running the layout. Node positions and sizes remain stable across these toggles. In the Albums view the decade and subgenre filters are applied on the client and never issue a graph request; in the Bands view they remain server-side filters over the producer set.

Changing any filter never replaces the page with a full-page loading state. The shell (controls, index, details and toolbar) stays mounted; while a server request is in flight the previous graph remains and only the graph column shows an updating status. A failed update keeps the previous graph and shows an inline notice.

**Verification:** frontend unit tests that toggling the decade in the Albums view makes no new graph request and no layout restart, and that a pending server filter change keeps the shell and shows the updating status; Playwright album decade toggle and cache checks.

### FR-008 — Catalog limit dropdowns

Replace the free-text numeric inputs for Band limit, Album limit and Producers with dropdowns offering fixed values:

- Band limit: `All (0), 50, 100, 250, 500`;
- Album limit: `All (0), 100, 250, 500, 1000, 1500, 2000`;
- Producers: `All (0), 50, 100, 250, 500, 1000`.

The selected value is stored in the URL. URL parsing validates against the catalog and falls back to the default when a value is no longer valid.

**Verification:** frontend unit tests for catalog rendering and URL parsing; Playwright control check.

### FR-009 — Invalidation and pruning

A new analysis run yields a new `analysis_run_id` and therefore a cache miss. Entries for a deleted run are removed via `ON DELETE CASCADE`. Entries are only read for the serving (latest completed) analysis run. A stored row whose positions are all identical is treated as a miss, so the next settled layout overwrites it.

**Verification:** integration test that a new run id produces a miss; migration review.

### FR-010 — Graph selectors versus display filters

The overview controls have two roles:

- **Display filters** hide or show existing elements over the loaded graph and never refetch or re-run the layout: `role`, the isolated-producer switch, and, in the Albums view, `decade` and `subgenre`.
- **Graph selectors** determine which graph or layout is rendered: `view` (Bands/Albums), `band_limit`, `album_limit`, `producer_limit`, `producer_sort`, `order`, `layout` (Force/Bipartite/Community) and the Force engine. Changing a selector may request a new graph and run a layout when that graph and engine are not cached; the page shell remains mounted and only the graph canvas shows the updating state.

`band_limit` applies only to the Bands view and `album_limit` only to the Albums view. Changing the selector that does not apply to the active view triggers no request and no layout change; the value stays in the URL for the other view.

**Verification:** unit tests for view-scoped request keys and for the display filters; Playwright checks.

## 5. Non-functional requirements

### NFR-001 — Cache-hit performance

A cache hit must skip the force simulation entirely and render the overview via `preset` + `fit`. On the local reference environment the settled graph must be interactive in under 1,500 ms on the full album view.

**Verification:** performance probe on a warmed cache.

### NFR-002 — Write endpoint safety

The write endpoint must validate: the analysis run exists and is completed, the engine is in the allowlist, `layout_key` matches a 64-character lowercase hex digest, positions are non-empty, finite, not all identical and unique canonical UUID ids inside that run's node universe, and the count does not exceed 5,000 nodes. It is idempotent.

**Verification:** API tests for each validation branch.

### NFR-003 — Viewport independence and faithful spacing

Cached positions are stored in the settled Cytoscape model coordinates (rounded, not rescaled) so a restored layout keeps the same node spacing relative to node sizes as a freshly settled one. Viewport independence comes from restoration via `preset` followed by `fit`. The layout graph key is versioned so a change in the stored coordinate space invalidates older rows.

**Verification:** unit test for position serialization that preserves coordinates; layout graph key unit tests; round-trip fit check.

### NFR-004 — Compatibility

The API change is additive. Existing consumers that omit `layout` or send `layout=bipartite|community` keep the current behavior and response shape. OpenAPI and TypeScript types are regenerated.

**Verification:** OpenAPI diff review; existing contract tests.

### NFR-005 — Accessibility

The catalog dropdowns and the visibility toggles remain keyboard-accessible and axe-clean on the overview route.

**Verification:** axe scan on `/graph`.

## 6. Business rules

- **BR-001:** The cache is derived data, not domain data. Deleting it must not change any read response.
- **BR-002:** One entry per `(analysis_run_id, engine, layout_key)`; last write wins. The key hashes the rendered graph, never the request parameters.
- **BR-003:** Only the settled layout is persisted; manual drags are never persisted.
- **BR-004:** Only the latest completed analysis run is served; other runs' entries are not read.
- **BR-005:** The API remains permissive for backward compatibility (any integer within existing ranges); only the UI restricts inputs to the catalog values.

## 7. Edge cases and errors

- **No completed analysis run:** existing `503` behavior on GET; `404/409` on POST.
- **Cache miss:** GET returns `layout=null`; the client runs Force and seeds the cache on settle.
- **POST with a mismatched node set:** rejected (HTTP 409), not stored.
- **POST with non-finite or out-of-range coordinates:** HTTP 422.
- **POST for a run that is not completed:** HTTP 409.
- **Concurrent POSTs for the same key:** idempotent upsert, last write wins.
- **Cache table emptied:** the app still works; layouts recompute and re-seed.
- **Filter toggled while the simulation is running:** the toggle is applied only after settle, or is disabled until the graph is fixed.
- **Invalid URL limit value (outside the catalog):** falls back to the default and renders the dropdown consistently.

## 8. Out of scope

- Caching the server-generated static layouts (`bipartite`, `community`): they are deterministic and cheap; the owner confirmed they are not cached.
- New filters (year range, decade/subgenre as client-side visibility): deferred.
- Pre-seeding/warm-up tooling beyond the organic first-visit capture.
- A server-side force algorithm.
- Authentication or per-user cache scoping.
- Changing the producer ego graph or band detail graph layout behavior in this iteration (the cache targets the global overview).

## 9. Acceptance criteria

| ID | Criterion | Evidence |
|---|---|---|
| AC-001 | `POST` then `GET` with the same `(analysis_run_id, engine, structural params)` returns `layout.algorithm="force"` with `cached=true`. | API integration test |
| AC-002 | A cache miss returns `layout=null` and the client runs Force. | API test + frontend test |
| AC-003 | A different `analysis_run_id` for the same params produces a miss. | API integration test |
| AC-004 | Toggling `role` or the isolated-producer switch after settle does not restart the layout or rebuild elements. | Vitest + Playwright |
| AC-005 | Dragging a node or pressing Reheat does not issue a cache write. | Vitest |
| AC-006 | Band, Album and Producers fields are dropdowns with exactly the catalog values; URL parsing validates against the catalog. | Vitest + Playwright |
| AC-007 | Migration `0008` applies from an empty database and downgrades cleanly. | Alembic upgrade/downgrade |
| AC-008 | OpenAPI and TypeScript types are regenerated; existing consumers keep current behavior. | OpenAPI diff, contract tests |
| AC-009 | A warmed full-album Force view settles interactively under 1,500 ms. | Performance probe |
| AC-010 | In the Albums view, changing decade or subgenre issues no graph request and keeps the fixed layout status. | Vitest, Playwright |
| AC-011 | While a server-side filter change is loading, the overview shell stays mounted, the previous graph remains and only the canvas area shows the updating status. | Vitest |
| AC-012 | Cache keys hash the rendered graph: equivalent parameters share a layout, a limited layout never serves the full graph, and a decade-filtered response cannot poison the unfiltered cache. | Backend unit and integration tests |
| AC-013 | Cached positions keep the settled model coordinates (not rescaled); the layout graph key is versioned. | Component and unit tests |
| AC-014 | Changing Band limit in the Albums view (or Album limit in the Bands view) triggers no graph request and no layout change; active selectors update only the canvas area while the shell stays mounted. | Vitest |
| AC-015 | A degenerate layout (all nodes at one point) is neither captured nor stored; the write endpoint rejects it; an already stored degenerate row is ignored so the next load recomputes and overwrites it. | Vitest, backend integration tests |

## 10. Assumptions and open questions

### Assumptions

- The v0.3.0 reference counts are 509 bands / 2,275 graph albums / 1,444 producers; the album view is 3,719 nodes / 4,217 edges.
- The cache targets the global producer overview only; the producer ego graph and band detail graph are out of scope for this iteration.
- The force simulation runs over the full element set (visibility filters do not hide nodes during simulation); filters apply only after settle.
- "Reheat" and "Resume physics" remain available but ephemeral (confirmed 2026-12-14).
- The overview cache key is the rendered graph hash, not the request parameters (revision 3, 2026-12-17).
- In the Albums view, decade and subgenre are client-side visibility toggles; in the Bands view they stay server-side filters because they select which producers belong to the graph (revision 3, 2026-12-17).
- Band and album limits are view-scoped graph selectors: `band_limit` applies to the Bands view and `album_limit` to the Albums view (revision 4, 2026-12-17).
- Cached force positions are stored in model coordinates; `preset` + `fit` handles viewport size (revision 4, 2026-12-17).

### Open questions

| Question | Blocking? | Owner | Resolution |
|---|---|---|---|
| Should a stale run's POST be stored or rejected? | No | Cristian | Rejected if the run is not completed; non-latest completed runs may be stored but are never served. |
| Warm-up tooling for favorite configurations | No | Cristian | Deferred; organic first-visit capture is the seeding mechanism. |

## 11. Validation result

- **Date:** —
- **Verdict:** Not validated (implementation complete; AC-009 performance probe pending)
- **Evidence:** `tasks.md` validation table

## 12. References

- [SPEC-019 — Full-corpus graph viewing and limits](../019-full-corpus-graphs/spec.md)
- [SPEC-013 — Graph layout modes](../013-graph-layout-modes/spec.md)
- [QA report](../../docs/01-architecture/qa-report.md)
- [Analysis v0.3.0](../../docs/03-data/analysis-v0.3.0.md)
- [ADR-0009 — Shared force-layout position cache](../../docs/01-architecture/adr/ADR-0009-shared-layout-cache.md)
- [ADR-0006 — Public read-only API](../../docs/01-architecture/adr/ADR-0006-read-only-api.md)
