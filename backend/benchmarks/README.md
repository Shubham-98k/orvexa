# Local feed benchmark

Run from `backend` after installing dependencies with `npm ci`.

## Isolated fixture

```powershell
node benchmarks/feedBenchmark.js --fixture
```

This starts an ephemeral HTTP server bound to 127.0.0.1. It runs the real feed
controller, ranking and interaction controller with 900 deterministic in-memory
items and an in-memory interaction store. It does not use PostgreSQL, the
production authentication middleware or the browser. Results measure this
fixture only.

Each phase makes 20 sequential GETs to
`/api/feed?filter=for-you&page=1&limit=20`. The tracking-on phase sends one
impression POST for the first post in each successful page. This emulates
tracking traffic; GET itself has no tracking switch. GET latency includes
reading and parsing the response body. POST latency and errors are reported
separately. All GET attempts, including failures, are in the denominator for
the one-second success percentage. Percentiles use nearest rank. The off phase
runs first, so cache and startup effects can bias the comparison.

## Local PostgreSQL API

Start the project's local PostgreSQL service and apply migrations using the
repository's Compose setup. Configure both database URLs in `backend/.env` to
the local `orvexa_dev` database before starting the backend. Use a local test
account with published posts and a valid token. Never point the local backend
at a shared database for this benchmark.

```powershell
# From the repository root
docker compose up -d db
docker compose run --rm migrate up
```

Start the backend in a separate terminal with the local database configuration.
In the benchmark terminal, set `BENCHMARK_BEARER_TOKEN` to the local test
account's token and run from `backend`.

```powershell
node benchmarks/feedBenchmark.js --base http://127.0.0.1:5001/api --confirm-local-db
```

The confirmation means the operator has verified the API and database are local
and isolated. Only HTTP on 127.0.0.1 is accepted, redirects are rejected, and
the token is read from the environment without being printed. Tracking-on
creates interaction rows in the local database.

## Separate performance target

```powershell
node benchmarks/feedBenchmark.js --base http://127.0.0.1:5001/api --confirm-local-db --target
```

This runs 50 concurrent closed-loop readers for 15 minutes with tracking
traffic enabled. Each reader waits for its GET and subsequent tracking POST
before requesting another page. Readers share the local test account. The
target is at least 95% of all GET attempts succeeding within 1000 ms.
The script reports the achieved percentage and whether it met the target.
This is a different experiment from the 20-request comparison.

## Staging cards

Vite staging builds disable tracking by default. Set
`VITE_FEED_TRACKING_ENABLED=false` explicitly in the staging build variables
to keep it disabled. No staging traffic is needed for this benchmark.
