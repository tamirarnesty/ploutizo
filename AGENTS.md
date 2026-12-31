# Ploutizo — Agent Instructions

- Do not preserve backward compatibility. Remove obsolete paths instead of adding compatibility layers, fallbacks, or migrations.
- Choose the simplest implementation that fully meets the current requirements. Avoid speculative abstractions, configuration, and indirection.
- Grow the system in layers. Start from the smallest version that works end to end. Keep components modular and concerns clearly separated.
- Prefer established, well-maintained libraries; lean on dependencies already in the project before writing your own implementation or adding packages. Check a library's documentation and types before assuming it lacks a capability.
- Make architectural decisions for the long term. Do not accept a stopgap meant to be replaced later.

Domain guidance (read when a task touches the area):

| Document | Purpose |
| --- | --- |
| [docs/STANDARDS.md](docs/STANDARDS.md) | Normative rules: tenancy FKs, adding a data function, interface text, failures on a page, error messages, UI library composition |
| [GLOSSARY.md](GLOSSARY.md) | Shared domain vocabulary; [docs/agents/domain.md](docs/agents/domain.md) explains how to consume it |

Issues are tracked in Linear. Dev servers, secrets, and test credentials: see `package.json` scripts, `lefthook.yml`, `.env.example` files, and the seed scripts.

In a cloud session, run the app with `scripts/cloud/start.sh dev` (or `prod` for the production build).

Integration tests: `pnpm --filter api test:integration`, locally and in CI. Each run builds its own Postgres database from the migrations and drops it afterwards. It never uses `apps/api/.env`. Cloud sessions have Postgres installed: start it with `service postgresql start`. Elsewhere, install `psql` and start the same image as CI:

```bash
docker run --rm -d -p 5432:5432 -e POSTGRES_USER=ploutizo -e POSTGRES_PASSWORD=ploutizo -e POSTGRES_HOST_AUTH_METHOD=password postgres:16
```

Browser checks run against the app already up on :3000, seeded: `pnpm --filter web test:e2e` on the production build (nothing moves while a page loads) and `pnpm --filter web test:e2e:hydration` on the development build.

## Before commit/push

Run the workspace quality gates from the root (Lefthook runs lint/typecheck/format:check on commit; CI also runs tests and build):

```bash
pnpm turbo format
pnpm turbo format:check
pnpm turbo lint
pnpm turbo typecheck
pnpm test
```
