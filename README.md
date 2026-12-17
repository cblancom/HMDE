# Heavy Metal Data Explorer (HMDE)

**Explore who produced, recorded, mixed and mastered heavy metal.** HMDE is a
public, read-only explorer of the professional relationships behind the music:
which producers, engineers and studios worked on which albums and bands, and
how those people connect across decades and subgenres. Every credit is
traceable to its source, with an explicit confidence level, so a documented
fact is never confused with an inferred one or a gap in the data.

![Global producer–album network](assets/screenshots/overview-albums.png)

## What you can do

- **Browse the ledger.** Search and filter bands, albums and producers
  (`/bands`, `/albums`, `/producers`) by decade, subgenre and role, or search
  across everything at once (`/search`).
- **Explore the global network.** `/graph` shows every producer and the bands
  or albums they shaped as a shared-node network, with server-generated
  **Bipartite** and **Community** layouts plus interactive **Force** physics
  (d3-force, CoSE, fCoSE).

  <table><tr><td width="42%"><img src="assets/screenshots/overview-albums-config.png" alt="Global overview configuration" width="100%"></td><td><img src="assets/screenshots/overview-albums.png" alt="Global producer–album network" width="100%"></td></tr></table>

  The same view over bands:

  <table><tr><td width="42%"><img src="assets/screenshots/overview-bands-config.png" alt="Band overview configuration" width="100%"></td><td><img src="assets/screenshots/overview-bands.png" alt="Global producer–band network" width="100%"></td></tr></table>
- **Drill into one producer or band.** The producer ego graph
  (`/producers/:id/graph`) shows a single producer's albums or bands, and the
  band detail graph shows the producers behind one band.

  <table><tr><td width="42%"><img src="assets/screenshots/producer-graph-config.png" alt="Producer graph configuration" width="100%"></td><td><img src="assets/screenshots/producer-graph.png" alt="Producer ego graph (album view)" width="100%"></td></tr></table>
- **Read the credits with evidence.** Album pages list every credited
  contributor with their role, supporting-recording counts and confidence.

  ![Album detail with credits](assets/screenshots/album-detail.png)
- **See who sits at the center.** Producer rankings surface the most prolific
  contributors and their betweenness in the collaboration network.

  ![Producer rankings](assets/screenshots/producers.png)

## Current data

The active corpus is **v0.3.0**: 509 bands spanning **1960–2026**, sourced from
MusicBrainz and normalized with a curated subgenre taxonomy.

| Measure | Count |
|---|---|
| Bands | 509 |
| Classified albums | 4,826 |
| Producer–album edges | 4,217 |
| Producer–band edges | 1,700 |
| Communities | 325 |

For the full breakdown see [Analysis v0.3.0](docs/03-data/analysis-v0.3.0.md), and browse
the complete corpus as Markdown: [bands](docs/03-data/bands-v0.3.0.md),
[albums](docs/03-data/albums-v0.3.0.md) and
[producers](docs/03-data/producers-v0.3.0.md).

## Technology

- **Backend** — Python, FastAPI, Pydantic v2, synchronous SQLAlchemy 2.0, Alembic.
- **Database** — PostgreSQL.
- **Data pipeline** — versioned ingestion → normalization → quality → analysis → network (httpx, Pandas, NetworkX).
- **Frontend** — React, TypeScript, Vite, TanStack Query, React Router, Cytoscape.js with d3-force/CoSE/fCoSE, Plotly.

See the [architecture overview](docs/01-architecture/overview.md) for the full
stack and [ADR index](docs/01-architecture/adr/README.md) for key decisions.

## Quick start

```bash
cp .env.example .env
docker compose up --build -d
docker compose exec api uv run alembic upgrade head
docker compose exec api uv run python -m hmde.seed.loader --fixtures /data/fixtures/e2
docker compose ps
```

The first startup applies the schema and loads the deterministic E2 fixture set
so you can explore immediately.

| Service | URL |
|---|---|
| Web shell | http://127.0.0.1:5173 |
| API | http://127.0.0.1:8001 |
| API health | http://127.0.0.1:8001/health |
| OpenAPI docs | http://127.0.0.1:8001/docs |
| PostgreSQL | `127.0.0.1:5434` |

All published ports bind to `127.0.0.1`. Stop the stack without deleting data
with `docker compose down` (`down -v` deletes the PostgreSQL volume and is not
part of the normal flow).

The full v0.3.0 corpus is loaded with the versioned data pipeline; see
[Operations and local development](docs/01-architecture/operations.md) and
[AGENTS.md](AGENTS.md) for the exact commands.

## Status

The application is implemented and validated through SPEC-019 (full-corpus
graph viewing); SPEC-020 (shared force-layout cache, stable overview shell and
catalog limits) is implemented locally with validation pending one performance
probe. Production deployment (E12) is paused. See the
[roadmap](docs/00-vision/roadmap.md) and the
[SDD index](specs/README.md) for the current state.

## License

Code is licensed under the [MIT License](LICENSE). Curated data files under
`data/` are licensed under
[CC BY 4.0](LICENSE-DATA). Data derived from MusicBrainz inherits its
public-domain (CC0) dedication.

## Documentation

| Document | Purpose |
|---|---|
| [`constitution.md`](constitution.md) | Stable principles and governance |
| [`AGENTS.md`](AGENTS.md) | Operational instructions, current state and boundaries |
| [`specs/README.md`](specs/README.md) | Capability map and spec index |
| [`docs/00-vision/vision.md`](docs/00-vision/vision.md) | Problem, users and research questions |
| [`docs/00-vision/scope.md`](docs/00-vision/scope.md) | MVP boundaries and dataset |
| [`docs/00-vision/roadmap.md`](docs/00-vision/roadmap.md) | Long-term stage plan |
| [`docs/01-architecture/overview.md`](docs/01-architecture/overview.md) | Architecture and stack |
| [`docs/01-architecture/operations.md`](docs/01-architecture/operations.md) | Local development, data pipeline and troubleshooting |
| [`docs/01-architecture/frontend.md`](docs/01-architecture/frontend.md) | Frontend routes, graph views, accessibility and verification |
| [`docs/01-architecture/qa-report.md`](docs/01-architecture/qa-report.md) | E2E, performance, accessibility, security and restore evidence |
| [`docs/01-architecture/adr/README.md`](docs/01-architecture/adr/README.md) | Architecture decisions |
| [`docs/03-data/analysis-v0.3.0.md`](docs/03-data/analysis-v0.3.0.md) | v0.3.0 corpus breakdown |
| [`docs/03-data/sources.md`](docs/03-data/sources.md) | Source evaluation |
| [`docs/03-data/api-v1.md`](docs/03-data/api-v1.md) | Read-only API v1 |

## Repository layout

```text
constitution.md     Stable project principles
AGENTS.md           Operational instructions for agents
specs/              Active SDD specs, templates and index
docs/               Reference documentation
backend/            Backend application
frontend/           React application
assets/             README screenshots
compose.yaml        Development services
infra/              Dockerfiles and container assets
data/               Seed list, taxonomy and local raw data
spike/              Disposable MusicBrainz research
```

## SDD workflow

1. Specify the capability in `spec.md`.
2. Clarify open questions.
3. Design the solution in `plan.md`.
4. Break it down in `tasks.md`.
5. Implement incrementally.
6. Validate with evidence.
7. Update the spec index and operational state.

A feature is not implemented before its spec, plan and tasks are approved. See
[`AGENTS.md`](AGENTS.md) for the operational workflow.

## Language

All project content is written in English. Conversation with the project owner
may be in Spanish.
