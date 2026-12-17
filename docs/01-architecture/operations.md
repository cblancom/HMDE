# Operations and local development

- **Status:** Reference
- **Date:** 2026-12-17

Development, data-pipeline and troubleshooting notes extracted from the
project README. The canonical, verified command list for the active v0.3.0
corpus lives in [`AGENTS.md`](../../AGENTS.md) ("Canonical commands"). This
document keeps the pipeline walkthrough, local development and
troubleshooting.

## 1. Local development

Start PostgreSQL first:

```bash
docker compose up -d db
```

### Backend

```bash
cd backend
uv sync
uv run --env-file ../.env uvicorn hmde.main:app --reload --port 8001
```

Without `--env-file`, pass `DATABASE_URL` explicitly:

```bash
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run uvicorn hmde.main:app --reload --port 8001
```

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

Vite runs on `http://127.0.0.1:5173` and proxies `/health` and `/api` to
`http://localhost:8001` by default. Inside Compose it targets `http://api:8000`.

### OpenAPI types

The committed `openapi.json` is the API contract snapshot. Regenerate it from
the backend, then generate the ignored frontend types:

```bash
cd backend
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.openapi --output ../openapi.json

cd ../frontend
npm run generate:api
```

`npm run dev`, `npm run typecheck` and `npm run build` regenerate
`src/api/schema.d.ts` automatically. Do not edit that file by hand.

## 2. E2 seed data

E2 uses the historical versioned fixture set `e2-v0.1.0`: 14 bands, 41 albums,
247 recordings and 859 credits, all from 1980–2000. It is loaded explicitly; it
is not part of the migrations and will not be rewritten by corpus versions.

```bash
cd backend
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.seed.loader --fixtures ../data/fixtures/e2
```

The loader is idempotent and makes no network calls. Re-running it updates the
same deterministic records and adds a new `fixture_load` audit row without
duplicating entities.

## 3. MusicBrainz ingestion (E3)

E3 ingests the active seed list directly from MusicBrainz.
`data/seed-list.json` is an active-version pointer to the v0.3.0 corpus
(509 bands, 1960–2026); `data/seed-lists/v0.1.0.json` remains the immutable
42-band historical archive. Set a meaningful User-Agent with contact details
before a live run:

```bash
cd backend
MUSICBRAINZ_USER_AGENT="HMDE/0.1 (you@example.com)" \
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.etl.musicbrainz ingest \
    --seed-list ../data/seed-list.json \
    --raw-root ../data/raw/musicbrainz \
    --output ../data/ingestions/musicbrainz
```

The command writes immutable raw responses under `data/raw/musicbrainz/`, a
versioned NDJSON dataset under `data/ingestions/musicbrainz/<dataset_version>/`,
and `coverage.json`/`report.md` inside that directory. It records every
execution in `ingest_run`, respects the one-request-per-second limit and does
not modify the canonical E2 tables or the API contract.

Reuse cached responses without network access:

```bash
MUSICBRAINZ_USER_AGENT="HMDE/0.1 (you@example.com)" \
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.etl.musicbrainz ingest \
    --seed-list ../data/seed-list.json \
    --cache-only
```

Force fresh requests and a new dataset version when source data changes:

```bash
MUSICBRAINZ_USER_AGENT="HMDE/0.1 (you@example.com)" \
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.etl.musicbrainz ingest \
    --seed-list ../data/seed-list.json \
    --refresh
```

With Docker Compose, set `MUSICBRAINZ_USER_AGENT` in `.env` and use the
`ingest` profile:

```bash
docker compose --profile ingest run --rm ingest
```

For cache-only inside Compose, override the service command:

```bash
docker compose --profile ingest run --rm ingest \
  uv run --frozen python -m hmde.etl.musicbrainz ingest \
  --seed-list /data/seed-list.json --raw-root /data/raw/musicbrainz \
  --output /data/ingestions/musicbrainz --cache-only
```

Exit codes: `0` completed, `2` completed with band failures, `1` fatal
configuration or execution error.

## 4. Normalization (E4)

Normalizes the active dataset into canonical PostgreSQL entities, album-level
taxonomy classifications, band aggregates and dataset membership. It does not
call MusicBrainz, change the API contract or modify the frontend. See
[`AGENTS.md`](../../AGENTS.md) for the exact v0.3.0 command and run identifiers.

```bash
cd backend
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.normalization run \
    --dataset ../data/ingestions/musicbrainz/<dataset_version> \
    --taxonomy ../data/taxonomy.json \
    --tag-map ../data/classifications/tag-map-v0.3.0.json \
    --overrides ../data/classifications/manual-overrides-v0.3.0.json \
    --seed-list ../data/seed-list.json \
    --output ../data/normalization
```

The command writes versioned JSON/Markdown reports under
`data/normalization/<run_id>/`, records a `normalization_run`, and exits with
`0` completed, `2` completed with review, or `1` fatal error. `--dry-run`
validates inputs without writing canonical rows.

## 5. Data quality (E5)

Measures the normalized corpus without changing it. It checks structural
invariants, completeness and coverage, persists findings/exceptions/metrics,
and writes JSON/Markdown reports. See [`AGENTS.md`](../../AGENTS.md) for the
v0.3.0 run identifiers.

```bash
cd backend
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run python -m hmde.quality run \
    --normalization-run <normalization_run_id> \
    --rules ../data/quality/rules-v0.2.0.json \
    --exceptions ../data/quality/exceptions-v0.3.0.json \
    --output ../data/quality --strict
```

The full-corpus run is a batch operation because the dataset and raw cache are
not in Git. CI runs structural checks against fixtures. Exit codes are `0` pass,
`2` advisory findings, `3` blocked by an unexcepted blocking finding, and `1`
fatal error.

## 6. Exploratory analysis (E6)

Produces a report-only EDA over explicit normalized and quality runs, writing
versioned JSON/Markdown reports under `data/analysis/<analysis_version>/`
without modifying the database. See [`AGENTS.md`](../../AGENTS.md) for the
v0.3.0 command and report identifiers.

## 7. Producer network analysis (E7)

Builds persisted, producer-centric graph layers over explicit normalized and
quality runs, writing `analysis_run`, node/edge/metric/community rows and
versioned reports under `data/network/<analysis_version>/`. See
[producer network analysis](../03-data/network-analysis.md) and
[`AGENTS.md`](../../AGENTS.md) for the v0.3.0 command.

## 8. Test database

Integration tests require an isolated `hmde_test` database. Create it once with
the Compose database running:

```bash
docker compose exec db createdb -U hmde hmde_test
```

If it already exists, `createdb` reports that and the database can be reused.

## 9. Tests and quality

### Backend

Unit tests run without PostgreSQL; integration tests are skipped when
`TEST_DATABASE_URL` is absent.

```bash
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

Full suite with the test database:

```bash
cd backend
uv run --env-file ../.env pytest
```

Or with explicit variables:

```bash
cd backend
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
TEST_DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde_test \
  uv run pytest
```

### Frontend

```bash
cd frontend
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
```

### Continuous integration

`.github/workflows/ci.yml` runs migration checks, OpenAPI drift detection,
backend tests with a PostgreSQL service and the full frontend checks on push
and pull request.

## 10. Migrations

With Docker Compose:

```bash
docker compose exec api uv run alembic upgrade head
docker compose exec api uv run alembic current
docker compose exec api uv run alembic downgrade base
docker compose exec api uv run alembic upgrade head
```

From the host:

```bash
cd backend
DATABASE_URL=postgresql+psycopg://hmde:hmde_dev@localhost:5434/hmde \
  uv run alembic upgrade head
```

`0001_baseline` is an empty reversible baseline. `0002_catalog_v0` adds the E2
catalog tables and `0003_credit_target_restrict` tightens credit target delete
rules. `0004`–`0008` add ingestion, normalization, quality, analytical graph and
layout-cache tables.

## 11. Troubleshooting

### A port is already in use

Change `API_PORT`, `WEB_PORT` or `DB_PORT` in `.env` and restart:

```bash
docker compose up -d
```

The default host ports are `8001`, `5173` and `5434` to avoid collisions with
other local projects.

### The API reports that `DATABASE_URL` is missing

Copy `.env.example` to `.env` and run the backend from `backend/` with
`--env-file ../.env`, or pass `DATABASE_URL` explicitly.

### `/health` returns 503

PostgreSQL is unavailable. Check the database service:

```bash
docker compose ps
docker compose logs db
docker compose start db
```

### Integration tests are skipped

Create `hmde_test` and set `TEST_DATABASE_URL`:

```bash
docker compose exec db createdb -U hmde hmde_test
cd backend
uv run --env-file ../.env pytest
```

### The frontend cannot reach the API

Check that the API is healthy and that the proxy target is correct:

```bash
curl http://127.0.0.1:8001/health
```

Inside Compose, `VITE_API_PROXY_TARGET` must be `http://api:8000`. Outside
Compose, the default is `http://localhost:8001`.

### The frontend shows a blank screen after dependency changes

`docker compose up -d --build` does not recreate the `web` service because it
uses the published `node:20-alpine` image and runs `npm ci` only when the
container is created. The old `node_modules` can then miss newly added packages
and Vite shows `Failed to resolve import`.

Recreate the web container so `npm ci` runs again:

```bash
docker compose up -d --force-recreate web
docker compose logs -f web
```

Wait for `VITE ready`, then hard-refresh the browser with `Ctrl+Shift+R`. Verify
the dependency exists:

```bash
docker compose exec web ls node_modules/@fontsource-variable
```

If Vite still fails, remove only the frontend dependency volume and recreate the
service:

```bash
docker compose down
docker volume rm hmde_frontend_node_modules
docker compose up -d
```

Do not use `docker compose down -v` unless you explicitly want to delete
PostgreSQL data.

Healthchecks of `/` can still return `200` while Vite fails to transform a
module. Check `docker compose logs web` for the actual browser-side error.

### A container is unhealthy

```bash
docker compose ps
docker compose logs api
docker compose logs web
docker compose logs db
```

### `npm ci` fails

Use Node.js 20 and ensure `frontend/package-lock.json` exists. Do not edit the
lockfile manually.

## 12. MusicBrainz spike

The disposable feasibility spike can be run with:

```bash
python3 spike/spike_musicbrainz.py
```

It requires network access and respects MusicBrainz's one-request-per-second
limit. See [`spike/README.md`](spike/README.md).
