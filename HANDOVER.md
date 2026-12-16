# Handover (2026-12-16)

## Where things stand

A whole-repo audit found 19 problems. All 19 are fixed, and `AUTH_MANAGER_PLAN.md` (roles and permissions) is implemented.
Everything is committed on `develop` in the hub and the submodules. **Nothing is pushed.** `pahtecatl` is unchanged.

`AUTH_MANAGER_PLAN.md` is still untracked: decide whether to commit or delete it.

## Unpushed commits

| Repo | Commits (newest first) |
| --- | --- |
| zacatzontli | `f979874` `9318369` `6c45a7a` |
| tepoztecatl | `6d15e72` `9c1f628` |
| yacatecuhtli | `56abc59` `f13c9af` `aa7d3e4` `d2d29d6` |
| huitzilopochtli | `238488c` `1b08dfd` `7609009` `a4aac0d` |
| tezcatlipoca | `edb9a4d` `8f99959` `1071405` |
| hub | pointer and Compose commits up to `073e7b6`, then this file |

Push the submodules before the hub, or the hub points at commits nobody else has (`/submodule-sync`).

## Roles and permissions

- Catalog and roles: `zacatzontli/api/utils/permissions.js`. The other services check the same strings.
- zacatzontli writes `auth::<user_id>` to Redis (`REDIS_URL`, 12h) on sign-in, sign-up and role change, and removes it
  when the user is deleted. The APIs answer 401 without the key and 403 without the permission.
- Enforcement: sales `routes/web.php`, storage `secured_application_controller.rb`, finance `RoutePermissions.java`.
  A new route or resource has to be listed there.
- Admins assign roles on the Users screen (`PUT /api/users/:id/role`). Nobody can change their own role.

Choices made for this: `ADMIN_EMAIL` names the first admin, existing users become Guest, procurement owns suppliers and
purchases, sales owns clients and delivery addresses, both managers can edit products and merchandise, and a Guest can
change their own name and password.

## Before deploying

1. Run on the auth database (production does not migrate itself):
   `ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'Guest';`
2. Set `REDIS_URL` on all four APIs and `ADMIN_EMAIL` on auth. That user is promoted again on every restart.
3. The sales migration adding unique codes fails if duplicates exist: check `products.code`, `purchases.code`,
   `sales.code` and `legal_document_code` in `clients` and `suppliers` first.
4. The Docker images now default to production, so a deployment that relied on the old defaults needs production
   secrets. Finance listens on 9703.
5. Signed-in users have to sign in again, and everyone except the admin starts as Guest.

## Open items

- [ ] Push.
- [ ] Click through the UI in a browser. It has unit tests and a build, nothing more.
- [ ] Check writes per role on the running stack. The stack probe only did reads; service tests cover writes in part.
- [ ] Set up TLS for Redis (`rediss://`) if production needs it. Not tried in any service.
- [ ] Add `REDIS_URL` and `ADMIN_EMAIL` to the `.env.example` files (Claude is not allowed to read them).
- [ ] `.claude/skills/stack-smoke-test/SKILL.md` is out of date: it says sales has no login, the UI calls Heroku,
      and it does not list `redis`.
- [ ] The sales error handler still sends the exception message of a 500 to non-JSON clients. Noticed while fixing
      finding 18, not changed.
- [ ] `shortcut:` comments mark known limits (`git grep "shortcut:"` in each submodule): the UI loads whole lists,
      the user list is not paginated, auth opens a Redis connection per write.

## How to check

| Service | Command | Last result |
| --- | --- | --- |
| zacatzontli | `npm test` (includes lint) | 23 passing |
| tezcatlipoca | `npx vitest run`, `npx eslint src` | 12 passing, clean |
| huitzilopochtli | `bash .claude/scripts/phpunit.sh` | 65 passing |
| tepoztecatl | rspec and rubocop in Docker (see its `CLAUDE.md`) | 130 passing, clean |
| yacatecuhtli | `mvn test -Dskip.npm` in `maven:3.9-eclipse-temurin-25` | exit 0 |
| hub | `node .claude/scripts/check-stack-config.cjs` | 0 errors |

## Test stack

A copy of the stack is running as Compose project `ometeotl-smoke` with its own volumes. UI: http://localhost:9700.
Admin `john.doe@example.com` / `P@ssw0rd1`, Guest `jane.doe@example.com` / `P@ssw0rd2` (development seed users;
the role probe changed Jane's role, so set it again on the Users screen).

It holds the usual ports. Stop it before `docker-compose up`: `docker compose -p ometeotl-smoke down`
(add `-v` to also delete its test data).
