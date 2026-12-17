# ADR-0009 — Shared force-layout position cache with a write endpoint

- **Status:** Accepted
- **Date:** 2026-12-14
- **Deciders:** Cristian, project architecture

## Context

The global producer overview (`/graph`) supports a client-side "Force" layout with three engines (d3-force, CoSE, fCoSE). Force layouts are non-deterministic and expensive: CoSE exceeds 30 s on the full album view and d3-force runs an unbounded simulation. The settled positions exist only in the browser, so every reader repeats the same computation on every visit.

The owner wants the settled positions to be reused when the underlying data has not changed, and shared across readers. The data does not change when the serving analysis run (`analysis_run_id`) is the same.

This requires persisting positions that are computed in the browser, which implies a write path into the database. ADR-0006 states the API is public and read-only and that "any write feature, account or private data requires a new ADR and a security review." This ADR records that decision.

## Decision

- Add a `graph_layout_cache` table that stores settled force-layout positions keyed by `(analysis_run_id, engine, layout_key)`, where `layout_key` is the hash of the rendered layout graph returned in `meta.layout_key`.
- Add a **public write endpoint** `POST /api/v1/graph/producers/layouts` that upserts settled positions for one rendered graph (`layout_key` + `positions`).
- The write endpoint is a **derived-data cache only**: it never mutates canonical entities, credits, normalization, quality, analysis or graph evidence. Deleting the cache must not change any read response.
- The endpoint is idempotent (last write wins on the unique key), validated at the server (analysis run exists and is completed, engine in an allowlist, finite coordinates, ids inside the run's node universe, size within 5,000 nodes), and stores settled positions in Cytoscape model coordinates (rounded, not rescaled) so a restored layout keeps the same spacing relative to node sizes; `preset` + `fit` handles viewport size.
- The cache is scoped to the serving analysis run: only entries for a completed run are read, and only the latest completed run is served. Entries for deleted runs are removed via `ON DELETE CASCADE`.
- No authentication is introduced. Abuse surface is limited by validation, size caps and optional rate limiting at deployment.

## Consequences

**Positive:**

- Force layouts become reusable across readers and visits when the data is unchanged.
- The cache is bounded and evictable: it is populated lazily, scoped by analysis run, and derived data only.

**Negative:**

- The API is no longer strictly read-only; it now accepts one write for cache purposes.
- Validation requires recomputing the node set for the submitted configuration on each write (write frequency is low).
- Deployment rate limiting must cover this endpoint.

**Review condition:**

Accepted together with the approval of SPEC-020. The security review of the write endpoint covers validation, size caps, idempotency, CORS `POST` on the cache path only and no domain mutation.

## Alternatives considered

| Alternative | Reason for rejection |
|---|---|
| Browser-local cache (localStorage/IndexedDB) | Positions would not be shared across readers; chosen only as a fallback, not the primary. |
| Server-side deterministic force (networkx spring) | Not the same algorithm as d3-force/CoSE/fCoSE; would mislabel cached layouts. |
| No cache | Keeps the read-only surface but retains the repeated expensive simulation. |

## References

- [ADR-0006 — Public read-only API in v0.1](ADR-0006-read-only-api.md)
- [SPEC-020 — Shared force-layout position cache](../../../specs/020-force-layout-cache/spec.md)
