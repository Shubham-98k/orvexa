# Contributing to Orvexa

## Branch and release flow

The shared branches are `staging` and `main`. Do all work on a branch created from `main`:

- `feature/<name>` for a feature
- `fix/<name>` for a bug fix
- `chore/<name>` for maintenance
- `hotfix/<name>` only for an urgent production fix

### Before you open a PR

Stay on your `feature/*`, `fix/*` or `chore/*` branch. Commit your work and check that `git status` shows a clean working tree. Before pushing, run these commands. Repeat them if time has passed since your last push and you're about to open the PR.

```sh
git fetch origin
git log --oneline HEAD..origin/main
git rebase origin/main
```

The log shows commits on `main` that your branch is missing. The rebase replays your commits on top of those changes so you can catch conflicts locally.

1. If Git pauses, run `git status`, resolve each conflict, stage each resolved file with `git add <file>` and run `git rebase --continue`. Repeat until complete. Use `git rebase --abort` to return to the pre-rebase state if needed.
2. Rerun your tests and try the affected flow even if Git found no conflicts.
3. Push your branch and open the PR against `staging`. If you already pushed and the rebase rewrote commits, check for teammates' changes before using `git push --force-with-lease origin HEAD` on your own branch.

### Release

Use the staging environment for review. Once staging is approved, promote `staging` to `main` with a normal merge commit. Do not rebase or squash the staging to main promotion. Never commit or push directly to either shared branch.

## Local PostgreSQL, MinIO and migrations

Follow the [local setup guide](README.md#local-development) for environment files and app startup. Compose builds MinIO and creates a private `orvexa-media-local` bucket automatically. Keep `MEDIA_STORAGE=minio` in the development backend and use the local API. Cloudflare credentials belong only on Render.

Each developer gets an isolated PostgreSQL 16 database in Docker. The root Compose file mounts the canonical migrations from `backend/migrations/`; do not make a second migration directory.

```sh
docker compose up -d
docker compose ps -a
docker compose run --rm migrate status
```

Compose starts `postgres:16-alpine` with database `orvexa_dev`, user `dev`, and password `dev`, then applies migrations after PostgreSQL passes its health check. Check that `db` and `minio` are healthy and both `migrate` and `minio-init` exit with code 0. Stop with `docker compose down` to preserve the `pgdata` and `miniodata` volumes. Adding `-v` deletes the database and all local uploads.

Create and apply schema changes only through dbmate:

```sh
docker compose run --rm migrate new <short_snake_case_name>
docker compose run --rm migrate up
docker compose run --rm migrate status
```

Never edit an existing migration. Add a new migration with forward SQL under `-- migrate:up` and rollback SQL under `-- migrate:down`. The backend reads `DATABASE_URL` from `backend/.env`; keep it pointed at your local Docker database while developing. Do not put Neon credentials in a developer's ordinary local `.env`.

## Shared environment mapping

| Git branch | Render service | Neon branch | Purpose |
| --- | --- | --- | --- |
| `staging` | `orvexa-staging` | `staging` | Shared validation before release |
| `main` | `orvexa-prod` | `production` | Live production |

Set `DATABASE_URL` in each Render service to that environment's Neon connection string. Deployments apply committed dbmate migrations; developers should not make schema changes by editing tables in the Neon dashboard.

## If staging breaks

1. Stop merging into `staging` and identify the code change or migration that caused the issue.
2. For an application-only regression, create a revert commit on a new branch from `main` (or the appropriate release base), open a PR into `staging`, and redeploy the reverted staging build. Do not force-push or reset the shared branch.
3. For a schema issue, prefer a new corrective migration. Run a dbmate rollback only when the migration's down SQL is safe for the data already written. Avoid destructive rollbacks that drop user data.
4. If staging data itself must be restored, coordinate a reset of the Neon `staging` branch to its last known-good restore point using Neon branch recovery controls. This discards staging data created after that point; confirm the target and impact with the team first. Reapply the checked-in migrations with the normal staging deployment/`dbmate up` process. Never reset Neon `production` as part of staging recovery.
5. Verify the staging service and key user flows before resuming merges. Record any data loss and the recovery point in the incident notes.
