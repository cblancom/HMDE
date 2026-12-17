# SDD specifications

- **Status:** Active index
- **Version:** 0.17
- **Date:** 2026-11-20

This directory contains the active Specification-Driven Development work. The long-term stage plan lives in [`docs/00-vision/roadmap.md`](../docs/00-vision/roadmap.md). This index tracks capability boundaries, spec status and dependencies.

## Capability map

| Module id | Responsibility | Depends on |
|---|---|---|
| `platform` | Repository, environment, configuration, database foundation, CI, logging | — |
| `catalog` | Artists, albums, editions, recordings, credits and roles | `platform` |
| `ingestion` | Source clients, raw layer, source records and ingestion runs | `platform` |
| `normalization` | Identity resolution, role mapping and provenance | `catalog`, `ingestion` |
| `quality` | Data-quality rules, coverage metrics and quarantine | `normalization` |
| `analytics` | Graph construction, metrics and communities | `normalization`, `quality` |
| `api` | Read-only HTTP contract and subgraphs | `catalog`, `analytics` |
| `web` | Entity explorer and graph visualization | `api` |

Build order: `platform → catalog → ingestion → normalization → quality → analytics → api → web`. Catalog and ingestion may advance in parallel after the platform foundation; the API may start with fixtures before analytics is complete.

## Spec index

E0, E1 and E2 are complete. `001-foundations` and `002-seed-band-explorer` are validated. SPEC-003 and SPEC-004 are validated. SPEC-005 is validated for E4 normalization, identity, album taxonomy and provenance. Remote CI run 42535752532 passed. SPEC-006 is validated for E5 data quality and validation. Remote CI run 42545153696 passed. SPEC-007 is validated for E6 exploratory analysis and metric definition. Remote CI run 42548567359 passed. SPEC-008 is validated for E7 producer-centric graph and network analysis; remote CI run 42738375416 passed. SPEC-009 is validated for E8; remote CI run 42741669410 passed. SPEC-010 is validated for E9; remote CI run 42747146170 passed. E10 closed on 2026-11-14. SPEC-011, SPEC-012 and SPEC-013 are validated from the recorded local automated, headless and build evidence; the owner accepted that evidence and remote CI was not run for the closure. `/graph` provides the global producer overview with shared band/album nodes, an additive read-only overview endpoint, a 1,000-node cap and an isolated-producer toggle; the producer ego graph remains the drill-down. The workspace has producer and band indexes, equal-height scrollable panels, a dynamic light-to-dark year scale, node-type detail panels, a persisted collapsible navigation rail, full-width layout and collapsible graph panels. SPEC-013 adds server-generated NetworkX bipartite and E7 Louvain community cluster layouts, the Force/Bipartite/Community selector, the producer top-k selector, static physics controls and the client-side d3-force/CoSE/fCoSE engine selector. A legibility revision was attempted and reverted; revision 3 is deferred. SPEC-017 and SPEC-018 are separate E10 follow-up specs and remain outside this closure. SPEC-014 is implemented locally for E11 integration, QA and performance; remote CI run 43895517746 passed and documentation closure is pending. It adds a 26-test Playwright Chromium suite, axe scans on nine routes, a reproducible performance probe, a security and dependency review and a 38-table backup/restore drill. The QA report is [docs/01-architecture/qa-report.md](../docs/01-architecture/qa-report.md). SPEC-016 is implemented locally for E13: a 510-band ceiling, all 453 candidates verified, 452 accepted and Hellhammer excluded, for 509 verified bands in batches of 151/151/150. The v0.3.0 seed list is active and the pointer resolves it; T-004 is complete. T-005A completed the canonical 509-band dataset `mb-20261119T004940Z-9d5e75fdc1b9`; normal and cache-only runs share the same version, entity MBIDs are unique and 7 multi-artist release groups are excluded. T-006 completed normalization run `ed8e7e12-c181-4041-ba39-42b2bf655453`: 509 active memberships, 0 classification quarantines and 900 review cases recorded. T-007 completed quality run `288b11ac-9a90-4b4f-bf58-fdd50e1a51ad`: 0 blocking, 1,089 medium/advisory findings and 77 metrics. T-008 completed EDA `eda-bd2ef42a54786c67` and network `net-78a54051ff047f86`, with 4,217 producer–album edges, 1,700 producer–band edges and 325 communities. T-009 kept the graph cap with explicit truncation and passed E2E/axe, with one documented view-switch acknowledgement exception. T-010 completed the local regression and documentation. SPEC-016 is implemented locally; T-011 remote CI and validation remain pending authorization. SPEC-019 is validated (revision 2) for full-corpus graph visibility and band/album limits: 509 bands, 27 Playwright/axe tests, stable graph selection, hidden out-of-subgraph producers and documented All-albums/view-switch/CoSE performance exceptions. E12 is paused by the owner.

| Order | Spec | Stage | Primary module | Scope | Depends on | Status |
|---|---|---|---|---|---|---|
| 001 | [`001-foundations`](001-foundations/spec.md) | E1 | `platform` | Repository, environment, configuration, health, migrations baseline, test harnesses, CI | — | Validated |
| 002 | [`002-seed-band-explorer`](002-seed-band-explorer/spec.md) | E2 | `catalog` | Data model v0, seed fixtures, read API, band explorer, mini-graph | 001 | Validated |
| 003 | [`003-musicbrainz-ingestion`](003-musicbrainz-ingestion/spec.md) | E3 | `ingestion` | Source client, raw layer, ingestion runs, seed-list extraction | 002 | Validated |
| 004 | [`004-corpus-v0-2`](004-corpus-v0-2/spec.md) | E3 | `ingestion` | 15-band corpus v0.2 seed list, 1960–2026 period and new E3 dataset | 003 | Validated |
| 005 | [`005-normalization-identity`](005-normalization-identity/spec.md) | E4 | `normalization` | Canonical entities, album-level taxonomy, role mapping, credit scope, provenance, dataset lifecycle | 004 | Validated |
| 006 | [`006-data-quality`](006-data-quality/spec.md) | E5 | `quality` | Quality rules, coverage reports, low-confidence review | 005 | Validated |
| 007 | [`007-eda-metrics`](007-eda-metrics/spec.md) | E6 | `analytics` | Exploratory analysis and metric definitions | 006 | Validated |
| 008 | [`008-network-analysis`](008-network-analysis/spec.md) | E7 | `analytics` | Producer–album and producer–band snapshots, support-aware metrics and communities | 007 | Validated |
| 009 | [`009-read-api`](009-read-api/spec.md) | E8 | `api` | Read API v1, filters, pagination, subgraphs, precomputed metrics | 002, 005, 008 | Validated |
| 010 | [`010-entity-explorer`](010-entity-explorer/spec.md) | E9 | `web` | Band, album and producer exploration UI | 009 | Validated |
| 011 | [`011-graph-visualization`](011-graph-visualization/spec.md) | E10 | `web`, `api` | Global producer overview, ego graph drill-down, force physics and accessible fallback | 008, 009, 010 | Validated |
| 012 | [`012-graph-overview-refinements`](012-graph-overview-refinements/spec.md) | E10 | `web` | Producer/band index, equal-height scrollable panels, dynamic year scale, node detail panel, collapsible rail and panels | 011 | Validated |
| 013 | [`013-graph-layout-modes`](013-graph-layout-modes/spec.md) | E10 | `api`, `web` | Bipartite and community layouts for the global overview with a Force/Bipartite/Community selector; revision 3 legibility redesign deferred; revision 4 adds a d3-force/CoSE/fCoSE engine selector | 008, 011, 012 | Validated |
| 014 | [`014-integration-qa`](014-integration-qa/spec.md) | E11 | `platform` | Playwright critical flows, deterministic E2E data, performance, accessibility, security and backup-restore review | 010, 011, 012, 013 | Implemented |
| 015 | `015-release-v0.1` | E12 | `platform` | Deployment, attribution, runbooks and release (paused by owner) | 014 | Pending |
| 016 | [`016-corpus-expansion`](016-corpus-expansion/spec.md) | E13 | `ingestion` | 510-band ceiling; 452 of 453 candidates verified, 509 verified bands, batches 151/151/150 and v1 validation | 014 | Implemented |
| 017 | [`017-graph-coreness-radial-layouts`](017-graph-coreness-radial-layouts/spec.md) | E10 follow-up | `web` | Coreness and Rings client-side layouts with a Rings metric selector | 011, 013 | Plan/tasks in review |
| 018 | [`018-orthogonal-edge-routing`](018-orthogonal-edge-routing/spec.md) | E10 follow-up | `web` | Global curved/orthogonal edge-routing toggle for the overview | 011, 013 | Plan/tasks in review |
| 019 | [`019-full-corpus-graphs`](019-full-corpus-graphs/spec.md) | E13 follow-up | `api`, `web` | Full-corpus band visibility, numeric band/album/producer limits, stable selection and limits across all graph views | 016 | Validated (revision 3) |
| 020 | [`020-force-layout-cache`](020-force-layout-cache/spec.md) | E13 follow-up | `api`, `web` | Shared force-layout position cache keyed by the rendered graph, automatic settle capture, visibility toggles without re-layout (role, isolated, album decade/subgenre), stable page shell and catalog limit dropdowns | 019, 013, 011 | Implemented |

The index is updated when a spec is created, approved, implemented or validated. A spec that is split or superseded keeps its number and is marked accordingly.

## Spec lifecycle

| Status | Meaning |
|---|---|
| `Draft` | Being written; not ready for planning |
| `In clarification` | Open questions must be resolved before `plan.md` |
| `Spec approved` | Spec content approved; plan and tasks not yet approved |
| `Plan/tasks in review` | Plan and tasks drafted; awaiting approval |
| `Approved` | Spec, plan and tasks approved; implementation may start |
| `In implementation` | Work in progress |
| `Implemented` | Code and migration work are complete |
| `Validated` | Acceptance criteria have recorded evidence |
| `Superseded` | Replaced by another spec or versioned revision |

`Implemented` does not mean `Validated`.

Specs may be revised while in draft, clarification or approval. After validation, a behavior change requires a new spec or an explicit versioned revision with a changelog.

## Workflow and gates

1. **Specify:** write `spec.md` with context, requirements and acceptance criteria.
2. **Clarify:** resolve ambiguities and edge cases. No `plan.md` while blocking questions remain.
3. **Plan:** write `plan.md` with architecture, components, data/API impact, tests and risks.
4. **Tasks:** write `tasks.md` with dependencies, verification and expected evidence.
5. **Approve:** the human approves spec, plan and tasks.
6. **Implement:** one task or a small related group at a time.
7. **Validate:** execute checks, record evidence in `tasks.md`, update the spec result and this index.

Do not implement a feature whose spec or tasks are not approved. Do not change scope silently; update the spec first.

## Granularity

- One spec is one cohesive, verifiable capability.
- It may touch database, ETL, API and UI when they form one vertical slice.
- Split when acceptance criteria can be shipped and verified independently, or when the spec cannot be reviewed in one sitting.
- There is no hard page or acceptance-criteria limit. As a heuristic, 5–12 acceptance criteria is reasonable; more is a signal to consider splitting.
- Do not create specs per layer ("the table", "the endpoint", "the screen") when they form one capability.

## Naming convention

```
specs/
  001-foundations/
    spec.md
    plan.md
    tasks.md
  002-seed-band-explorer/
  ...
```

The directory uses a three-digit sequence and a short English kebab-case name. The document ID is `SPEC-NNN`. Numbers are never reused.

Templates are in [`_template/`](_template/).

## Traceability

- Functional requirements: `FR-NNN`.
- Non-functional requirements: `NFR-NNN`.
- Business rules: `BR-NNN`.
- Acceptance criteria: `AC-NNN`.
- `plan.md` maps requirements to plan sections.
- `tasks.md` maps requirements to tasks and records verification evidence.
- Every acceptance criterion has at least one test, check or explicit manual verification.

## Next step

E0–E10 are complete and validated through SPEC-013. E11 (`014-integration-qa`) is implemented locally and remote CI run 43895517746 passed; documentation closure and the required-check setting remain. SPEC-014 covers Playwright critical flows, a deterministic E2E dataset, performance probes, WCAG 2.1 AA checks, a security review and a backup restore drill; the evidence is in the [QA report](../docs/01-architecture/qa-report.md). E12 (`015-release-v0.1`) is paused by the owner. E13 (`016-corpus-expansion`) is implemented locally with a 510-band ceiling; 452 of 453 candidates are verified, Hellhammer is excluded, and the verified corpus is 509 bands in approved batches of 151/151/150. The v0.3.0 seed list is active. T-005A completed the canonical 509-band dataset `mb-20261119T004940Z-9d5e75fdc1b9`; normal and cache-only runs share the same version, entity MBIDs are unique and 7 multi-artist release groups are excluded. T-006 completed normalization run `ed8e7e12-c181-4041-ba39-42b2bf655453`: 509 active memberships, 0 classification quarantines and 900 review cases recorded. T-007 completed quality run `288b11ac-9a90-4b4f-bf58-fdd50e1a51ad`: 0 blocking, 1,089 medium/advisory findings and 77 metrics. T-008 completed EDA `eda-bd2ef42a54786c67` and network `net-78a54051ff047f86`, with 4,217 producer–album edges, 1,700 producer–band edges and 325 communities. T-009 kept the graph cap with explicit truncation and passed E2E/axe, with one documented view-switch acknowledgement exception. T-010 completed the local regression and documentation. SPEC-016 is implemented locally; T-011 remote CI and validation remain pending authorization. It depends on E11, not E12. SPEC-017 and SPEC-018 remain separate follow-ups and are not part of the E11 scope.

SPEC-019 is validated for full-corpus graph visibility and band/album limits; see the [spec](019-full-corpus-graphs/spec.md) and [tasks](019-full-corpus-graphs/tasks.md).
