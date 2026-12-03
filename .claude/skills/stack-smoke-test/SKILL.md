---
name: stack-smoke-test
description: Bring up the Docker Compose stack (or part of it) and check that requests reach each service directly and through the pahtecatl gateway. Use to verify a cross-service change end to end, or when asked to run, start or test the whole stack.
argument-hint: "[service ...]  e.g. app-gateway app-sales"
---

# Stack smoke test

Services: `$ARGUMENTS` (default: the whole stack). Compose service names: `app-view`, `app-gateway`, `app-auth`, `app-storage`, `app-finance`, `app-sales`, `postgres-db`.

## 1. Preconditions

- Docker is running (`docker ps`).
- The Postgres volume is a bind mount to `/tmp/docker-volume`, which must exist on the Docker host. If `up` fails with a mount error, tell the user to create it.
- `db-migration/init.sh` only runs on an empty data dir. If a service fails because its database is missing, say so. Don't wipe the volume without asking.
- If infra files changed, first run `node .claude/scripts/check-stack-config.cjs` and `docker compose config -q`.

## 2. Start

```sh
docker compose up -d --build $ARGUMENTS
docker compose ps
```

Builds are slow (Maven, Cargo, Bundler). Run the `up` in the background if it might take more than a couple of minutes. A service that exits or restarts: `docker compose logs --tail=100 <service>`.

## 3. Probe

Wait until a service answers before calling it broken (Spring Boot and Rails take a while to boot; retry for about 60s).

Directly (host ports):

| Service | Probe | Healthy answer |
|---|---|---|
| app-auth | `curl -s -X POST localhost:9701/api/auth/sign-in -H 'content-type: application/json' -d '{"email":"john.doe@example.com","password":"P@ssw0rd1"}'` | 200 with `token` (dev seed from `zacatzontli/config/bootstrap.js`) |
| app-storage | `curl -i localhost:9702/` | redirect to apidoc |
| app-finance | `curl -i localhost:9703/` | 200 (public root) |
| app-sales | `curl -i localhost:9704/` | 200 apidoc page |
| app-view | `curl -i localhost:9700/` | 200 |

Through the gateway (`localhost:9705/<prefix>/...`, prefix stripped): repeat the probes as `/auth/api/auth/sign-in`, `/storage/`, `/finance/`, `/sales/`. Also call one protected endpoint per backend without a token (e.g. `/finance/api/...`) and expect **401**.

How to read the results:
- `502` from the gateway: routing works but the upstream is unreachable (wrong host or port in `pahtecatl/config/development.toml`, or the service is down).
- `404` from the gateway: no route for that prefix.
- `401` with a zacatzontli token on storage or finance: the JWT secrets differ between services. That is configuration, not a code bug. Report it.
- Sales doesn't accept zacatzontli JWTs. It uses its own API tokens (`php artisan user:token`).

Note: the UI (`tezcatlipoca/src/config.js`) currently calls hard-coded Heroku URLs, not the gateway. A UI check in the browser doesn't exercise the local stack unless that config was changed.

## 4. Report and clean up

Give a table of each probe, its status, and the verdict. For failures, include the relevant log lines. Leave the stack running unless the user asks to stop it (`docker compose down` asks for confirmation; never add `-v` without asking, because it deletes the database).
