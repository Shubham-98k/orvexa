# Orvexa Engineering Instructions

These instructions apply to every AI coding tool and contributor working in this repository.

## Project architecture and environments

- Orvexa is a React/Vite frontend and an Express/Node.js backend with PostgreSQL and Socket.IO.
- The backend uses raw, parameterized SQL through `pg`. Do not add an ORM such as Prisma, Drizzle, TypeORM, Sequelize, or Mongoose.
- Keep database connection and pool behavior isolated in `backend/src/db/client.js`; do not scatter connection setup across routes or repositories.
- Each developer uses an isolated local PostgreSQL 16 database managed by the root `docker-compose.yml`. The Compose service is available to the host at `localhost:5433`; its database is `orvexa_dev` and its local credentials are `dev` / `dev`.
- Local backend settings belong in the ignored `backend/.env`; use `backend/.env.example` as the template. Keep local `DATABASE_URL` and `DIRECT_URL` pointed at the local Docker database. Never put shared Neon credentials in a developer's ordinary local `.env`.
- Shared staging maps GitHub `staging` -> Render `orvexa-staging` -> Neon `staging`. Production maps GitHub `main` -> Render `orvexa-prod` -> Neon `production`. Set each Render service's database secrets for its matching environment.
- The current deployment remains Express/Node.js. A future move to Cloudflare Workers may use `@neondatabase/serverless`; preserve the isolated database client boundary to support that later migration.
- Do not infer that staging validation authorizes production changes. Production releases, data migrations, and cutovers require the team's established review and approval.

## Database and migrations

- PostgreSQL schema is managed as immutable, timestamped dbmate SQL migrations. The repository's canonical migration directory is `backend/migrations/`, mounted inside the Compose dbmate container at `/db/migrations`. Do not create a parallel `db/migrations/` history.
- Never edit, rename, or delete an existing migration file. Add a new migration instead.
- Create migrations with `docker compose run --rm migrate new <short_snake_case_name>`.
- Put forward SQL under `-- migrate:up` and rollback SQL under `-- migrate:down`.
- Apply local migrations with `docker compose run --rm migrate up`; check them with `docker compose run --rm migrate status`.
- If a Neon schema or migration-history mismatch is discovered, stop and ask before creating a baseline or attempting reconciliation. Do not assume a baseline is safe.
- Never suggest manually creating or altering tables, columns, or indexes in the Neon dashboard. Make schema changes through reviewed migrations and dbmate.
- Prefer additive and reversible migrations. Before rollback or destructive schema/data changes, verify the down migration is safe for existing data and use the team's review process.

## Git branches and releases

- Never commit or push directly to `main` or `staging`.
- Fetch with `git fetch origin` and create each work branch from `origin/staging` using `feature/<name>`, `fix/<name>`, or `chore/<name>`. Never base development work on `main`.
- Before each commit, run `git fetch origin && git rebase origin/staging` on the work branch. Use `--autostash` when needed, resolve conflicts, and verify the changes before committing.
- Open work pull requests against `staging` and validate them there. Reserve `main` for reviewed promotions from `staging`.
- Do not commit agent-generated Markdown reference files, feature summaries, implementation notes, or setup guides. Put those details in the PR description or chat. Update existing project instructions when requested.
- Promote `staging` to `main` using a standard merge commit. Never rebase or squash the `staging` -> `main` promotion.

## Local setup

- Start the local database and apply migrations with `docker compose up -d`.
- Check service health with `docker compose ps` and migration state with `docker compose run --rm migrate status`.
- Stop services with `docker compose down`. `docker compose down -v` deletes the local database volume and its data; use it only when intentionally resetting local data.
- Keep local database changes isolated from shared Neon environments. Never point local startup or migration commands at staging or production.
