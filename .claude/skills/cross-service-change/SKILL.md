---
name: cross-service-change
description: Plan and coordinate a feature, fix or refactor that spans more than one Huasteka service (submodule), e.g. a new field that goes from a backend API to the UI, a new endpoint consumed by another service, or an auth/contract change. Use when a request touches two or more of zacatzontli, tepoztecatl, yacatecuhtli, huitzilopochtli, pahtecatl, tezcatlipoca, or when it is unclear which services are affected.
argument-hint: <description of the change>
---

# Coordinate a change across services

The change: `$ARGUMENTS`

## 1. Map the change to services

| Domain / concern | Submodule | Gateway prefix | UI client code (tezcatlipoca) | Response shape |
|---|---|---|---|---|
| Auth, users, tokens | `zacatzontli` | `/auth` | `src/services/authentication.js` | plain JSON |
| Storage / inventory | `tepoztecatl` | `/storage` | `src/services/tepoztecatl/` | JSON:API-ish `{ id, attributes }` |
| Finance | `yacatecuhtli` | `/finance` | `src/services/yacatecuhtli/` | flat objects |
| Sales / purchases | `huitzilopochtli` | `/sales` | `src/services/huitzilopochtli/` | JSON:API (`data`/`included`) |
| Routing between services | `pahtecatl` | n/a | n/a | n/a |
| UI | `tezcatlipoca` | n/a | n/a | n/a |
| Ports, env, DBs, k8s | hub (this repo) | n/a | n/a | n/a |

List the affected submodules. For each one, read its `CLAUDE.md` and list its `.claude/skills/` (e.g. `yacatecuhtli/.claude/skills/new-domain-module`, `tezcatlipoca/.claude/skills/new-resource`). Those skills are the source of truth for how code is written in that service. Follow them; don't re-derive conventions.

If the scope is ambiguous (which service owns a new concept, or whether the UI is in scope), ask before writing code.

## 2. Write the contract first

Before editing, write down in your plan, for every interface that crosses a service boundary:
- method and path **as the owning service sees it** (`/api/...`) and **as the gateway exposes it** (`/<prefix>/api/...`)
- request body and response body in that service's response shape (see the table), status codes, and error format
- auth: which token is sent. Storage and finance verify zacatzontli JWTs locally (shared secret). Sales uses its own hashed API tokens.
- any DB migration, and whether it is backwards compatible with the currently deployed code

Every worker gets this contract, so they implement against the same thing.

## 3. Prepare branches

Submodules can be on a detached HEAD (check the SessionStart status or `git submodule status`). Commits made on a detached HEAD are easy to lose. Before editing a submodule, make sure it is on a branch. If it isn't, create a branch with the **same name in every touched submodule** (e.g. `feature/<slug>`), starting from the commit the hub points to, unless the user says otherwise.

## 4. Implement, in dependency order

1. Backends that own data (migrations, then models, then endpoints). Independent backends can be done in parallel with the `submodule-worker` agent, one agent per submodule, if the user wants agents used; give each the contract and its submodule name.
2. `pahtecatl`, only if a new service or prefix is needed (follow `pahtecatl/.claude/skills/add-gateway-service`).
3. `tezcatlipoca` last, against the finished backend contract.
4. Hub files (`docker-compose.yml`, `k8s/`, `db-migration/init.sh`) if infra changed. Then run `node .claude/scripts/check-stack-config.cjs`.

Edits inside a submodule trigger that submodule's own hooks (formatters, linters, migration guards) through the hub's forwarder. Fix what they report.

## 5. Verify

- Each touched submodule's own test command (see its `CLAUDE.md`).
- If the change crosses the network (UI to backend, gateway routing), use the `stack-smoke-test` skill to check the real path through the gateway.
- For non-trivial changes, run the `stack-reviewer` agent on the combined diff to catch contract mismatches between services.

## 6. Hand off

Report per submodule: branch, files changed, test result, and anything assumed about the contract. Don't commit or push unless asked. When asked, use the `submodule-sync` skill: commit inside each submodule first, push them, then commit the pointer bump in the hub.
