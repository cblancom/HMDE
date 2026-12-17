# Tasks — SPEC-020

- **Status:** Implemented
- **Spec:** [spec.md](spec.md)
- **Plan:** [plan.md](plan.md)

## 1. Execution order

```text
T-001 ─► T-002 ─► T-003 ─► T-004 ─► T-005 ─► T-006 ─► T-007 ─► T-008
                                                                ├──► T-009
                                                                └──► T-010 ─► T-011 ─► T-012 ─► T-013 ─► T-014
```

## 2. Tasks

### T-001 — Add the GraphLayoutCache model

- **Requirements:** FR-001.
- **Dependencies:** none.
- **Description:** `GraphLayoutCache` model with `analysis_run_id` FK `ON DELETE CASCADE`, engine check constraint, unique `(analysis_run_id, engine, params_hash)` and a run index. Exported from `hmde.models`.
- **Done when:** the model imports and its constraints are defined.
- **Verification:** `uv run python -c "from hmde.models import GraphLayoutCache"`, `uv run ruff check .`.
- **Files:** `backend/src/hmde/models/layout_cache.py`, `backend/src/hmde/models/__init__.py`.
- **Evidence:** Done. Import and ruff pass.

### T-002 — Create the Alembic migration

- **Requirements:** FR-001, AC-007.
- **Dependencies:** T-001.
- **Description:** Additive revision `0008` (down_revision `0007`) creating `graph_layout_cache`. Downgrade drops it.
- **Done when:** applies and downgrades.
- **Verification:** `DATABASE_URL=…/hmde_test uv run alembic upgrade head`, `downgrade 0007`, `upgrade head`.
- **Files:** `backend/alembic/versions/0008_layout_cache.py`.
- **Evidence:** Done on `hmde_test`: upgrade 0007→0008, downgrade 0008→0007, upgrade to head (`0008 (head)`). `hmde_e2e` upgraded. The dev database was not downgraded (destructive) and keeps its data; `hmde` needs the same additive `upgrade head` on its next deploy.

### T-003 — Implement cache-key canonicalization

- **Requirements:** FR-002.
- **Dependencies:** T-001.
- **Description:** `layout_params_hash` over the structural parameters and an `ENGINES` allowlist; display-only fields excluded.
- **Done when:** unit tests cover determinism, structural changes and position decoding.
- **Verification:** `uv run pytest tests/unit/test_layout_cache.py`.
- **Files:** `backend/src/hmde/services/layout_cache.py`, `backend/tests/unit/test_layout_cache.py`.
- **Evidence:** Done. 13 unit tests pass.

### T-004 — Implement cache get/put service with validation

- **Requirements:** FR-004, FR-009, NFR-002, NFR-003.
- **Dependencies:** T-003.
- **Description:** `get_cached_layout` and `put_cached_layout`; validation covers engine allowlist, terminal run, finite coordinates, ids inside the run's node universe (graph nodes plus active dataset bands) and `node_count <= max_nodes`; idempotent upsert.
- **Done when:** integration tests cover miss, hit, idempotency and rejection.
- **Verification:** `TEST_DATABASE_URL=… uv run pytest tests/integration/test_api_graph_layout_cache.py`.
- **Files:** `backend/src/hmde/services/layout_cache.py`, `backend/tests/integration/test_api_graph_layout_cache.py`.
- **Evidence:** Done. 3 integration tests pass. The exact node set is not recomputed (see spec revision 2).

### T-005 — Extend the GET endpoint and schema for the force cache

- **Requirements:** FR-003, NFR-004.
- **Dependencies:** T-004.
- **Description:** `layout=force` and `engine` on `GET /api/v1/graph/producers`; `ProducerOverviewGraphLayout` gains `force` and `cached`.
- **Done when:** hit returns `cached=true` and miss returns `layout=null`.
- **Verification:** `TEST_DATABASE_URL=… uv run pytest tests/integration/test_api_producer_overview_graph.py`.
- **Files:** `backend/src/hmde/schemas/api.py`, `backend/src/hmde/api/routes/graph.py`, `backend/src/hmde/services/producers.py`.
- **Evidence:** Done. Covered by `test_overview_force_layout_cache_round_trip`.

### T-006 — Add the POST layouts endpoint

- **Requirements:** FR-004, FR-009, NFR-002.
- **Dependencies:** T-004, T-005.
- **Description:** `POST /api/v1/graph/producers/layouts` with validation and idempotent upsert; returns `200` with `params_hash`, `node_count`, `cached`.
- **Done when:** create, idempotent update and the 404/409/422 branches are tested.
- **Verification:** `uv run pytest tests/integration/test_api_producer_overview_graph.py tests/unit/test_openapi.py`.
- **Files:** `backend/src/hmde/schemas/api.py`, `backend/src/hmde/api/routes/graph.py`, `backend/src/hmde/main.py`.
- **Evidence:** Done. Foreign ids → 409, unknown run → 404, bad engine → 422. The read-only OpenAPI guard now allows the single cache POST path. CORS allows `POST` for the cache path.

### T-007 — Backend regression and OpenAPI regeneration

- **Requirements:** NFR-004, AC-008.
- **Dependencies:** T-006.
- **Description:** Full backend suite, lint, format check and `openapi.json` regeneration.
- **Done when:** all gates pass and the schema is regenerated.
- **Verification:** `uv run ruff check . && uv run ruff format --check . && uv run pytest`; `uv run python -m hmde.openapi --output ../openapi.json`.
- **Files:** `openapi.json`.
- **Evidence:** Done. 248 passed, 116 skipped (unit run without `TEST_DATABASE_URL`); `openapi.json` regenerated.

### T-008 — Frontend API client and types

- **Requirements:** FR-003, NFR-004.
- **Dependencies:** T-007.
- **Description:** Regenerated types; `engine` and `layout=force` in the overview request; `postLayoutCache`; query key includes `engine` only for force.
- **Done when:** `generate:api`, `typecheck` and tests pass.
- **Verification:** `npm run generate:api && npm run typecheck`.
- **Files:** `frontend/src/api/producerGraph.ts`, `frontend/src/api/schema.d.ts`.
- **Evidence:** Done.

### T-009 — Catalog limit dropdowns

- **Requirements:** FR-008, NFR-005.
- **Dependencies:** T-008.
- **Description:** Band, Album and Producers are dropdowns with the agreed catalogs; URL parsing validates against the catalog with fallback to defaults.
- **Done when:** catalogs render and parsing validates/falls back.
- **Verification:** `npm run test -- ProducerOverviewControls` and page tests.
- **Files:** `frontend/src/graph/limits.ts`, `frontend/src/components/ProducerOverviewControls.tsx`, `frontend/src/pages/ProducerOverviewPage.tsx`.
- **Evidence:** Done. Catalog and fallback tests pass.

### T-010 — Adapter: force/cached layout and visibility

- **Requirements:** FR-007.
- **Dependencies:** T-008.
- **Description:** `AdaptedGraphLayout` accepts `force` plus `cached`; exported `overviewVisibility` computes visible node/edge sets and counts from the display filters; `adaptOverviewGraph` keeps its behaviour.
- **Done when:** unit tests confirm cached force positions map to elements and visibility matches filter semantics.
- **Verification:** `npm run test -- adapter`.
- **Files:** `frontend/src/graph/adapter.ts`, `frontend/src/graph/adapter.test.ts`.
- **Evidence:** Done. 13 adapter tests pass; the overview page now keeps a stable adapted graph and applies visibility separately.

### T-011 — ProducerGraph: cached preset, settle detection and capture

- **Requirements:** FR-005, FR-006, NFR-001, NFR-003.
- **Dependencies:** T-010.
- **Description:** Cached/static positions apply via `preset`; finite engines capture on `layoutstop`; d3-force captures when the sampled drift stays under threshold for three samples and then freezes. Reheat/resume/drag never capture. Visibility uses a `graph-hidden` class over the existing elements. CoSE/fCoSE teardown detaches the canvas instead of destroying a running core.
- **Done when:** tests cover capture once, no capture after reheat, settle sampling and visibility toggling without rebuild.
- **Verification:** `npm run test -- ProducerGraph` and `npm run test -- normalizePositions`.
- **Files:** `frontend/src/components/ProducerGraph.tsx`, `frontend/src/graph/normalizePositions.ts`, `frontend/src/graph/styles.ts`, tests.
- **Evidence:** Done. 19 component tests and 3 normalization tests pass.

### T-012 — Page wiring and visibility without re-layout

- **Requirements:** FR-005, FR-006, FR-007.
- **Dependencies:** T-011.
- **Description:** Overview requests `layout=force&engine`, posts settled positions once, passes visibility to the graph and filters the index, tables and counts by the visible sets.
- **Done when:** a filter toggle keeps the adapted graph identity and a settle posts once.
- **Verification:** `npm run test -- ProducerOverviewPage`.
- **Files:** `frontend/src/pages/ProducerOverviewPage.tsx`, page tests.
- **Evidence:** Done. 17 page tests and 2 stability tests pass.

### T-013 — Frontend regression suite

- **Requirements:** NFR-004, NFR-005.
- **Dependencies:** T-012.
- **Description:** Lint, typecheck, tests and build.
- **Done when:** all gates pass.
- **Verification:** `npm run lint && npm run typecheck && npm run test && npm run build`.
- **Files:** affected tests.
- **Evidence:** Done. 137 tests across 29 files pass; lint, typecheck and build clean.

### T-014 — End-to-end, performance and documentation

- **Requirements:** AC-009, NFR-001, NFR-005.
- **Dependencies:** T-013.
- **Description:** E2E for the catalog controls, engine selection, cache write and filter toggle over a fixed layout; axe on `/graph`; performance probe; docs.
- **Done when:** E2E/axe pass and the warmed view measures under 1,500 ms (or a documented exception).
- **Verification:** `cd frontend && CI=1 npx playwright test --workers=1`; `npm run test:perf`.
- **Files:** `frontend/e2e/graph.spec.ts`, `specs/README.md`, `AGENTS.md`, `docs/01-architecture/qa-report.md`.
- **Evidence:** E2E: 28 passed with one worker, including the new cache/filter test and axe on `/graph`. Performance probe **not run**: it needs the local stack rebuilt with the new API and a forced full-album warm-up. AC-009 remains open.


## 2b. Revision 2 tasks (2026-12-17)

### T-015 — Key the force cache by the rendered graph

- **Requirements:** FR-002, BR-002, AC-012.
- **Dependencies:** T-004, T-005.
- **Description:** Replace the parameter hash with `layout_graph_hash` over node ids with display type plus edge endpoints; return it as `meta.layout_key`; require every cached node id on read so a partial row is a miss.
- **Done when:** unit tests cover determinism and sensitivity; integration tests cover equivalent parameters sharing a layout and a limited layout never serving the full graph.
- **Verification:** `uv run pytest tests/unit/test_layout_cache.py tests/integration/test_api_graph_layout_cache.py`.
- **Files:** `backend/src/hmde/services/layout_cache.py`, `backend/src/hmde/services/producers.py`, `backend/src/hmde/schemas/api.py`, tests.
- **Evidence:** Passed. 12 unit tests and 7 integration tests.

### T-016 — Simplify the layout cache write contract

- **Requirements:** FR-004, NFR-002.
- **Dependencies:** T-015.
- **Description:** The POST accepts `{analysis_run_id, engine, layout_key, positions}`; the server validates the key format, the node universe and the 5,000-node cap. OpenAPI and TypeScript types regenerated.
- **Done when:** route tests cover the new body and all validation branches; types regenerated.
- **Verification:** `uv run pytest tests/integration/test_api_producer_overview_graph.py`; `npm run generate:api`.
- **Files:** `backend/src/hmde/api/routes/graph.py`, `backend/src/hmde/schemas/api.py`, `frontend/src/api/producerGraph.ts`, `openapi.json`.
- **Evidence:** Passed. Foreign ids → 409; unknown run → 404; bad engine/key/empty → 422.

### T-017 — Apply decade and subgenre as visibility in the Albums view

- **Requirements:** FR-007, AC-010.
- **Dependencies:** T-015.
- **Description:** In the Albums view the overview graph request and query key exclude `decade`/`subgenre`; the filters drive `overviewVisibility`. In the Bands view they remain server filters.
- **Done when:** toggling the decade in the Albums view makes no graph request and keeps the fixed layout status; a unit test proves the visible set changes.
- **Verification:** `npm run test -- ProducerOverviewPage`; Playwright album decade test.
- **Files:** `frontend/src/pages/ProducerOverviewPage.tsx`, page tests, `frontend/e2e/graph.spec.ts`.
- **Evidence:** Passed. Unit test asserts no new graph request and the visible counts change; Playwright asserts no graph request, counts change and the frozen/static status persists.

### T-018 — Keep the overview shell mounted on filter changes

- **Requirements:** FR-007, AC-011.
- **Dependencies:** T-017.
- **Description:** Keep previous data while a graph query key changes, render the updating status in the graph column only, keep the previous graph on update error with an inline notice, and keep previous band index data.
- **Done when:** a pending server filter change leaves controls, heading and previous graph mounted and shows "Updating graph…"; no full-page loading message appears.
- **Verification:** `npm run test -- ProducerOverviewPage`.
- **Files:** `frontend/src/pages/ProducerOverviewPage.tsx`, page tests.
- **Evidence:** Passed. `keeps the page shell while a server filter change is loading`.

### T-019 — Regression across suites and docs

- **Requirements:** AC-008, NFR-004.
- **Dependencies:** T-016, T-018.
- **Description:** Backend, frontend, E2E and axe suites; documentation revision.
- **Done when:** all suites pass and docs reflect the revision.
- **Verification:** `cd backend && uv run ruff check . && uv run ruff format --check . && TEST_DATABASE_URL=… uv run pytest`; `cd frontend && npm run lint && npm run typecheck && npm run test && npm run build && CI=1 npx playwright test --workers=1`.
- **Files:** `specs/020-force-layout-cache/`, `AGENTS.md`, `docs/01-architecture/adr/ADR-0009-shared-layout-cache.md`.
- **Evidence:** Backend 367 tests passed (with `hmde_test`); frontend 139 tests passed; 29 Playwright/axe tests passed twice with one worker; build passed.

## 2c. Revision 3 tasks (2026-12-17)

### T-020 — Keep settled layout coordinates instead of rescaling them

- **Requirements:** NFR-003, FR-005, AC-013.
- **Dependencies:** T-019.
- **Description:** Replace `normalizePositions` (which mapped positions into `[80,920]` on both axes) with `serializePositions` that rounds the settled model coordinates. Large layouts were crushed relative to node sizes after a cache hit. Bump `LAYOUT_KEY_VERSION` in `layout_graph_hash` so rows from the old coordinate space are ignored.
- **Done when:** capture tests expect the raw simulation coordinates; unit tests cover serialization; the versioned key invalidates older rows.
- **Verification:** `npm run test -- ProducerGraph serializePositions`; `uv run pytest tests/unit/test_layout_cache.py`.
- **Files:** `frontend/src/graph/serializePositions.ts`, `frontend/src/components/ProducerGraph.tsx`, `frontend/src/components/ProducerGraph.test.tsx`, `backend/src/hmde/services/layout_cache.py`.
- **Evidence:** Passed. `serializePositions` keeps and rounds coordinates; capture test expects `[0,0]` and `[500,250]`.

### T-021 — View-scoped limit selectors and canvas-only updating notice

- **Requirements:** FR-010, AC-014.
- **Dependencies:** T-019.
- **Description:** Include `band_limit` in the overview query key and request only for the Bands view and `album_limit` only for the Albums view. Move the `Updating graph…` notice out of the flex graph column so it never squeezes the canvas.
- **Done when:** changing the inactive limit selector issues no graph request; the active selector updates the canvas while the shell stays mounted.
- **Verification:** `npm run test -- ProducerOverviewPage`.
- **Files:** `frontend/src/pages/ProducerOverviewPage.tsx`, `frontend/src/pages/ProducerOverviewPage.test.tsx`.
- **Evidence:** Passed. `sends only the limit that applies to the active view`; `keeps the page shell while a server filter change is loading`.

### T-022 — Regression and documentation for revisions 3 and 4

- **Requirements:** NFR-004, AC-008.
- **Dependencies:** T-020, T-021.
- **Description:** Run backend, frontend and E2E suites and update the spec, plan and documentation.
- **Done when:** all suites pass and docs reflect the revision.
- **Verification:** backend `uv run ruff check .`, `uv run ruff format --check .`, `TEST_DATABASE_URL=… uv run pytest`; frontend `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `CI=1 npx playwright test --workers=1`.
- **Files:** `specs/020-force-layout-cache/`, `AGENTS.md`, `docs/01-architecture/adr/ADR-0009-shared-layout-cache.md`.
- **Evidence:** Backend 367 tests passed with `hmde_test`; frontend 139 tests passed; 29 Playwright/axe tests passed; build passed.

## 2e. Revision 4 tasks (2026-12-17)

### T-023 — Reject and ignore degenerate layouts

- **Requirements:** FR-004, FR-009, NFR-002, AC-015.
- **Dependencies:** T-022.
- **Description:** `put_cached_layout` rejects multi-node positions that all share one coordinate; `get_cached_layout` treats such a stored row as a miss so the next load recomputes and overwrites it.
- **Done when:** integration tests cover the rejected write, the ignored stored row and the self-heal rewrite; API tests reject identical positions with 422.
- **Verification:** `uv run pytest tests/integration/test_api_graph_layout_cache.py tests/integration/test_api_producer_overview_graph.py`.
- **Files:** `backend/src/hmde/services/layout_cache.py`, backend tests.
- **Evidence:** Passed. 8 cache integration tests and overview API tests pass; dev DB row for `d3-force` 1,944 nodes (all coordinates 0) now returns `layout: null`.

### T-024 — Guard client capture against hidden tabs and unspread layouts

- **Requirements:** FR-005, AC-015.
- **Dependencies:** T-022.
- **Description:** Ignore d3-force settle samples while `document.hidden`, require model-space spread before considering a layout settled, and refuse to capture identical positions (also for finite engines).
- **Done when:** component tests show no capture and no freeze while the document is hidden, and no capture for a layout whose nodes never spread.
- **Verification:** `npm run test -- ProducerGraph`.
- **Files:** `frontend/src/components/ProducerGraph.tsx`, `frontend/src/components/ProducerGraph.test.tsx`.
- **Evidence:** Passed. 21 component tests.

### T-025 — Regression and docs for the degenerate-layout guard

- **Requirements:** NFR-004.
- **Dependencies:** T-023, T-024.
- **Description:** Run suites and update spec, plan, tasks and AGENTS.
- **Done when:** all suites pass and docs reflect the revision.
- **Verification:** backend `uv run ruff check .`, `uv run ruff format --check .`, `TEST_DATABASE_URL=… uv run pytest`; frontend `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `CI=1 npx playwright test --workers=1`.
- **Files:** `specs/020-force-layout-cache/`, `AGENTS.md`.
- **Evidence:** Backend 368 tests passed; frontend 141 tests passed; 29 Playwright/axe tests passed; build passed.

## 3. Coverage matrix

### Functional requirements

| Requirement | Tasks |
|---|---|
| FR-001 | T-001, T-002 |
| FR-002 | T-003 |
| FR-003 | T-005, T-008 |
| FR-004 | T-004, T-006 |
| FR-005 | T-011, T-012 |
| FR-006 | T-011, T-012 |
| FR-007 | T-010, T-012, T-017, T-018 |
| FR-008 | T-009 |
| FR-009 | T-004, T-006 |
| FR-010 | T-017, T-018, T-021 |

### Non-functional requirements

| Requirement | Tasks |
|---|---|
| NFR-001 | T-011, T-014 |
| NFR-002 | T-004, T-006 |
| NFR-003 | T-011 |
| NFR-004 | T-005, T-007, T-008, T-013 |
| NFR-005 | T-009, T-013, T-014 |

## 4. Validation evidence

| Criterion | Result | Evidence |
|---|---|---|
| AC-001 | Pass | `test_overview_force_layout_cache_round_trip`: POST then GET returns `algorithm=force`, `cached=true` |
| AC-002 | Pass | Same test: miss returns `layout=null`; page tests run force on a miss |
| AC-003 | Pass | Cache rows are keyed by `analysis_run_id`; integration tests with distinct runs miss |
| AC-004 | Pass | `ProducerGraph` visibility test (no rebuild, no layout restart); page stability tests; Playwright toggling isolated producers over a fixed force layout |
| AC-005 | Pass | `does not overwrite the cached layout after a reheat`; capture tests assert a single callback |
| AC-006 | Pass | Controls catalog tests, page fallback test and Playwright select assertions |
| AC-007 | Pass | Alembic upgrade/downgrade on `hmde_test` |
| AC-008 | Pass | `openapi.json` regenerated, types regenerated, contract and OpenAPI tests pass |
| AC-009 | Pending | Performance probe not run (local stack not rebuilt); needs a warmed full-album force view measurement |
| AC-010 | Pass | Page unit test and Playwright album decade toggle: no graph request, counts update, layout status stays fixed |
| AC-011 | Pass | `keeps the page shell while a server filter change is loading` |
| AC-012 | Pass | `test_a_limited_layout_does_not_poison_the_full_graph`, `test_equivalent_parameters_share_the_cached_layout`, unit hash tests |
| AC-013 | Pass | `serializePositions` unit test and `captures settled positions once for finite engines` expect raw model coordinates; versioned key invalidates old rows |
| AC-014 | Pass | `sends only the limit that applies to the active view`; pending selector change keeps the shell and shows `Updating graph…` |
| AC-015 | Pass | `test_degenerate_layouts_are_rejected_and_ignored`, API 422 check, `does not capture settled positions while the document is hidden`, `does not capture or freeze a layout whose nodes never spread` |

## 5. Notes

- A cache row created by an earlier run makes a later E2E load a cache hit; the Playwright test accepts either a fresh settle or an existing cached layout and then asserts the reload is static.
- The write endpoint is the only non-GET operation; `test_openapi_exposes_read_only_operations_only` allows `POST` only on `/api/v1/graph/producers/layouts`.
- Follow-up: measure AC-009 on the rebuilt stack and close validation.
