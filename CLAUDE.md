# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

Ometeotl is the orchestration repo for the Huasteka stack. It holds no application code. Each service is a **git submodule** with its own language, toolchain, tests and `CLAUDE.md`. For build, test or lint commands inside a service, read that submodule's `CLAUDE.md`. This repo contains only the Docker Compose stack and the DB bootstrap script.

| Submodule         | Role                     | Stack                     | Compose service | Host port → container |
| ----------------- | ------------------------ | ------------------------- | --------------- | --------------------- |
| `tezcatlipoca`    | UI                       | Vue 3 / Vite              | `app-view`      | 9700 → 8080           |
| `zacatzontli`     | Auth API (issues tokens) | Node 24 / Sails 1.5       | `app-auth`      | 9701 → 1337           |
| `tepoztecatl`     | Storage/inventory API    | Ruby 4.0 / Rails 8.1      | `app-storage`   | 9702 → 3000           |
| `yacatecuhtli`    | Finance API              | Java 25 / Spring Boot 4.2 | `app-finance`   | 9703 → 9703           |
| `huitzilopochtli` | Sales API                | PHP 8.3 / Lumen 11        | `app-sales`     | 9704 → 9704           |
| `pahtecatl`       | API gateway              | Rust / Salvo              | `app-gateway`   | 9705 → 9705           |
| (image)           | Database                 | PostgreSQL 19             | `postgres-db`   | 5432 (localhost only)  |
| (image)           | Sessions and permissions | Redis 8        | `redis`         | 6379 (localhost only)  |
| (image)           | Message broker           | RabbitMQ 4.4              | `rabbitmq`      | 5672, 15672 (UI), localhost only |

## Commands

```sh
git submodule update --init --recursive   # fetch all services after cloning
docker-compose up --build                 # build and run the whole stack
docker-compose up --build app-sales       # one service (and its depends_on)
```

Data lives in the named volumes `postgres-data` and `rabbitmq-data`. Don't bind-mount data directories from the host: it is very slow on Windows. `db-migration/init.sh` creates the databases `app_auth`, `app_storage`, `app_finance` and `app_sales`. It runs only when the Postgres data directory is empty, so a new database means wiping the volume. PostgreSQL 18 and newer keep their data in a version subdirectory, so the volume mounts at `/var/lib/postgresql` (not `.../data`). Data written by an older major version is not picked up: wipe it in dev, or dump it with the old server and restore it into the new one.

Compose runs the storage and sales migrations when those services start. RabbitMQ (user and password `root`) is in the stack but no service uses it yet.

Each service repo runs its own CircleCI pipeline, which uploads coverage to Codecov with the `codecov/codecov` orb. The token is the `CODECOV_TOKEN` variable set in CircleCI, never in a file. Work happens on the `develop` branch of every repo; `main` is the default branch on GitHub.

## Architecture

- **Request flow**: the gateway (`pahtecatl`, `:9705`) is the intended single entry point, but the UI does not use it yet. `tezcatlipoca/src/config.js` has one URL per backend: Heroku by default, or `VITE_<SERVICE>_URL` at build time (Compose sets the localhost ports). The gateway routes `/<name>/<rest>` to the backend configured as `[proxies.<name>]` and strips the prefix, so `/sales/api/foo` becomes `app-sales:9704/api/foo`. The names are `auth`, `finance`, `sales` and `storage`. Proxy targets are in `pahtecatl/config/default.toml` (localhost ports 9701–9704, for running services natively) and `development.toml` (Compose service hostnames and container ports). `APP_ENV` defaults to `development`. Adding a new backend is config only in the gateway; see `pahtecatl/CLAUDE.md`.
- **Auth**: Zacatzontli issues JWTs. Storage, Finance and Sales check the `Authorization` header on their own and read only the user id. Each user has a role whose permissions (`<system>.<object>.<action>`) zacatzontli writes to Redis as `auth::<user_id>` on sign-in and role change; the other services read it (`REDIS_URL`) and answer 401 without it, 403 without the permission. The catalog is `zacatzontli/api/utils/permissions.js`. Nothing calls the auth service at request time, so token signing secrets must match across services (`JWT_SECRET_KEY`; Finance's `prod` profile reads `APPLICATION_JWT_SECRET_KEY`).
- **Ports must agree in two places**: `docker-compose.yml` and `pahtecatl/config/development.toml` (which uses *container* ports: auth 1337, storage 3000).

## Claude Code setup (hub)

This repo is the place to coordinate work across services. `.claude/` contains:

- **Hook forwarding** (`.claude/hooks/forward-submodule-hooks.cjs`). Claude Code only loads `.claude/settings.json` from the directory it starts in. When you work from here, edits under `<submodule>/` still run that submodule's own PreToolUse/PostToolUse hooks (rustfmt, ESLint, Ruby/PHP syntax checks, migration guards that block edits to existing migrations). On Stop, the forwarder runs each submodule's Stop hooks (yacatecuhtli runs its test suite), but only for submodules with uncommitted changes. When a forwarded hook blocks, its message is prefixed with `[<submodule>]`. Fix the cause; don't work around it.
- **SessionStart** prints each submodule's branch or detached HEAD, uncommitted and unpushed work, and whether the checkout differs from the hub's pointer.
- **`node .claude/scripts/check-stack-config.cjs`** cross-checks `.gitmodules`, compose, gateway TOML and `init.sh`. Run it after touching any of them.
- **Skills:** `/cross-service-change` (plan contract-first, dependency order, per-submodule branches), `/submodule-sync` (status, pull, commit-then-bump pointers), `/stack-smoke-test` (compose up and probes through the gateway), `/add-stack-service`.
- **Agents:** `submodule-worker` (one scoped task in one submodule, following its `CLAUDE.md` and skills) and `stack-reviewer` (read-only review of contracts and config across services).
- **Permissions:** `docker push`, `kubectl apply/delete`, the UI deploy scripts and force-pushes are denied. Other `kubectl`, `git push` and `git submodule update` commands ask first. Kubeconfig files are not readable.

Each submodule's skills (e.g. `yacatecuhtli` `new-domain-module`, `tezcatlipoca` `new-resource`, `pahtecatl` `add-gateway-service`) are the source of truth for writing code in that service. Read and follow them when working inside it.

## Working with submodules

- Changes inside a service are committed and pushed in that submodule's own repo (`github.com/huasteka/<name>`). Then commit the updated submodule pointer here, as the existing "Update submodules with latest changes" commits do.
- Adding a new service touches: `.gitmodules`, `docker-compose.yml` (on network `shared-vpc`, and in the gateway's `depends_on` if it is proxied), `db-migration/init.sh` (if it needs a DB), the gateway config, and the README's System section.
