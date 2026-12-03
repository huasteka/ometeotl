---
name: add-stack-service
description: Add a new service (submodule) to the Huasteka stack, wiring it into git submodules, Docker Compose, Kubernetes, the database bootstrap, the image build script, the API gateway and the README. Use when asked to add, register or integrate a new microservice in ometeotl.
argument-hint: <submodule-name> <git-url> [compose-name] [port]
---

# Add a service to the stack

Arguments: `$ARGUMENTS`. You need the submodule name, its git URL (`git@github.com:huasteka/<name>.git`), the compose service name (`app-<role>`), the container port, a free host port (the next after 9705 by convention), whether it needs a database, and whether it goes behind the gateway (and with which prefix). Ask for anything missing.

Use an existing service of the same kind as the template for every file. `app-finance` / `yacatecuhtli` is the simplest (same port on host and container).

1. **Submodule:** `git submodule add <url> <name>` (ask first, since it clones). It must have a `Dockerfile` at its root.
2. **`docker-compose.yml`:** a new service with `build.context: ./<name>`, `ports: "<host>:<container>"`, `networks: [shared-vpc]`, `depends_on: [postgres-db]` if it uses the DB, and DB env vars pointing at `postgres-db`. Add it to `app-gateway.depends_on` if it is proxied.
3. **Database:** add `CREATE DATABASE app_<role>;` to `db-migration/init.sh`. Existing volumes won't run it again; tell the user to create the DB by hand or recreate the volume.
4. **Kubernetes:** `k8s/<compose-name>.yaml` copied from a sibling: ConfigMap (env), Deployment (`image: murilocosta/huasteka-<name>`, `containerPort`), and a NodePort Service (`port` = host port, `targetPort` = container port). In k8s every service uses the shared `morning_star` DB from `postgres-db.yaml`.
5. **Images:** add the `docker build --no-cache ./<name> -t murilocosta/huasteka-<name>:latest` and `docker push` pair to `docker-create-images.sh`. Don't run it.
6. **Gateway** (if proxied): follow `pahtecatl/.claude/skills/add-gateway-service/SKILL.md`. Put `target_service = "http://<compose-name>"` with the **container** port in `development.toml`, and `127.0.0.1` with the **host** port in `default.toml`. Routing is not generic, so the Rust code changes too.
7. **UI** (if it consumes it): `tezcatlipoca/src/config.js` and a `src/services/<name>/` client.
8. **Docs:** the README's "System" section (language, framework, Docker image) and the service table in `CLAUDE.md`.
9. **Verify:** `node .claude/scripts/check-stack-config.cjs` must report no errors. Then `docker compose config -q`, then the `stack-smoke-test` skill for the new service plus `app-gateway`.

Changes inside `pahtecatl` and `tezcatlipoca` are committed in those submodules. See the `submodule-sync` skill.
