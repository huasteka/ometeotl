# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

Ometeotl is the orchestration repo for the Huasteka stack. It holds no application code. Each service is a **git submodule** with its own language, toolchain, tests and `CLAUDE.md`. For build, test or lint commands inside a service, read that submodule's `CLAUDE.md`. This repo contains only the Docker Compose stack, the Kubernetes manifests, the DB bootstrap script and helper shell scripts.

| Submodule | Role | Stack | Compose service | Host port → container |
|---|---|---|---|---|
| `tezcatlipoca` | UI | Vue 3 / Vite | `app-view` | 9700 → 8080 |
| `zacatzontli` | Auth API (issues tokens) | Node 14 / Sails 1.4 | `app-auth` | 9701 → 1337 |
| `tepoztecatl` | Storage/inventory API | Ruby 2.7 / Rails 6.0 | `app-storage` | 9702 → 3000 |
| `yacatecuhtli` | Finance API | Java 25 / Spring Boot 4.2 | `app-finance` | 9703 → 9703 |
| `huitzilopochtli` | Sales API | PHP 7.4 / Lumen 6 | `app-sales` | 9704 → 9704 |
| `pahtecatl` | API gateway | Rust / Salvo | `app-gateway` | 9705 → 9705 |
| (image) | Database | PostgreSQL 18 | `postgres-db` | 5432 |

## Commands

```sh
git submodule update --init --recursive   # fetch all services after cloning
docker-compose up --build                 # build and run the whole stack
docker-compose up --build app-sales       # one service (and its depends_on)
./docker-create-images.sh                 # build + push images to Docker Hub (murilocosta/huasteka-<submodule>)
```

The compose volume `shared-disk` is a bind mount to `/tmp/docker-volume`, and that directory must exist on the host. `db-migration/init.sh` creates the databases `app_auth`, `app_storage`, `app_finance` and `app_sales`. It runs only when the Postgres data directory is empty, so a new database means wiping the volume. PostgreSQL 18 keeps its data in a version subdirectory, so volumes mount at `/var/lib/postgresql` (not `.../data`). Data written by 9.3 is not picked up: wipe it in dev, or dump it with the old server and restore it into the new one.

Kubernetes (`k8s/*.yaml`, one file per service: ConfigMap + Deployment + Service) uses the pushed Docker Hub images, not local builds. The `k8s-*.sh` scripts are notes, not reusable scripts: they expect `huasteka-stack-kubeconfig.yaml` in the repo root (not committed) and hard-code pod names, which you must look up with `kubectl get pods` first. Migrations are not run automatically in k8s. Run them by hand in the pods (`php artisan migrate` for sales, `bundle exec rake db:migrate` for storage). In k8s, every service shares the single `morning_star` database. In Compose, each service has its own database.

## Architecture

- **Request flow**: the gateway (`pahtecatl`, `:9705`) is the intended single entry point, but the UI does not use it yet. `tezcatlipoca/src/config.js` hard-codes one Heroku URL per backend. The gateway routes `/<name>/<rest>` to the backend configured as `[proxies.<name>]` and strips the prefix, so `/sales/api/foo` becomes `app-sales:9704/api/foo`. The names are `auth`, `finance`, `sales` and `storage`. Proxy targets are in `pahtecatl/config/default.toml` (localhost ports 9701–9704, for running services natively) and `development.toml` (Compose/k8s service hostnames and container ports). `APP_ENV` defaults to `development`. Adding a new backend requires code changes in the gateway; see `pahtecatl/CLAUDE.md`.
- **Auth**: Zacatzontli issues JWTs. Storage and Finance check the `Authorization` header on their own and read only the user id. Nothing calls the auth service at request time, so token signing secrets must match across services. Sales (Huitzilopochtli) uses its own hashed API tokens instead (see its `CLAUDE.md`).
- **Ports must agree in three places**: `docker-compose.yml`, `k8s/*.yaml`, and `pahtecatl/config/development.toml` (which uses *container* ports: auth 1337, storage 3000).

## Claude Code setup (hub)

This repo is the place to coordinate work across services. `.claude/` contains:

- **Hook forwarding** (`.claude/hooks/forward-submodule-hooks.cjs`). Claude Code only loads `.claude/settings.json` from the directory it starts in. When you work from here, edits under `<submodule>/` still run that submodule's own PreToolUse/PostToolUse hooks (rustfmt, ESLint, Ruby/PHP syntax checks, migration guards that block edits to existing migrations). On Stop, the forwarder runs each submodule's Stop hooks (yacatecuhtli runs its test suite), but only for submodules with uncommitted changes. When a forwarded hook blocks, its message is prefixed with `[<submodule>]`. Fix the cause; don't work around it.
- **SessionStart** prints each submodule's branch or detached HEAD, uncommitted and unpushed work, and whether the checkout differs from the hub's pointer.
- **`node .claude/scripts/check-stack-config.cjs`** cross-checks `.gitmodules`, compose, k8s, gateway TOML, `init.sh` and `docker-create-images.sh`. Run it after touching any of them.
- **Skills:** `/cross-service-change` (plan contract-first, dependency order, per-submodule branches), `/submodule-sync` (status, pull, commit-then-bump pointers), `/stack-smoke-test` (compose up and probes through the gateway), `/add-stack-service`.
- **Agents:** `submodule-worker` (one scoped task in one submodule, following its `CLAUDE.md` and skills) and `stack-reviewer` (read-only review of contracts and config across services).
- **Permissions:** publishing images (`docker-create-images.sh`, `docker push`), `kubectl apply/delete`, the UI deploy scripts and force-pushes are denied. Other `kubectl`, `git push` and `git submodule update` commands ask first. Kubeconfig and `.env` files are not readable.

Each submodule's skills (e.g. `yacatecuhtli` `new-domain-module`, `tezcatlipoca` `new-resource`, `pahtecatl` `add-gateway-service`) are the source of truth for writing code in that service. Read and follow them when working inside it.

## Working with submodules

- Changes inside a service are committed and pushed in that submodule's own repo (`github.com/huasteka/<name>`). Then commit the updated submodule pointer here, as the existing "Update submodules with latest changes" commits do.
- Adding a new service touches: `.gitmodules`, `docker-compose.yml` (on network `shared-vpc`, and in the gateway's `depends_on` if it is proxied), a new `k8s/<service>.yaml`, `docker-create-images.sh`, `db-migration/init.sh` (if it needs a DB), the gateway config/code, and the README's System section.
- Known gaps: `docker-create-images.sh` does not build `tezcatlipoca`, and `k8s/` has no manifest for the UI.
