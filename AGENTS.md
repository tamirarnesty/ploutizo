# Ploutizo — Agent Instructions

- Do not preserve backward compatibility. Remove obsolete paths instead of adding compatibility layers, fallbacks, or migrations.
- Choose the simplest implementation that fully meets the current requirements. Avoid speculative abstractions, configuration, and indirection.
- Grow the system in layers. Start from the smallest version that works end to end. Keep components modular and concerns clearly separated.
- Prefer established, well-maintained libraries; lean on dependencies already in the project before writing your own implementation or adding packages. Check a library's documentation and types before assuming it lacks a capability.
- Make architectural decisions for the long term. Do not accept a stopgap meant to be replaced later.

Read the guide for the area a task touches, before changing it:

| Guide | Covers |
| --- | --- |
| [apps/web/AGENTS.md](apps/web/AGENTS.md) | Pages and areas, failures, error messages, interface text, showing a change working |
| [apps/web/src/components/dashboard/AGENTS.md](apps/web/src/components/dashboard/AGENTS.md) | Charts |
| [packages/ui/AGENTS.md](packages/ui/AGENTS.md) | Composing and customizing UI components, in the web app too |
| [apps/api/AGENTS.md](apps/api/AGENTS.md) | Adding a data function |
| [packages/db/AGENTS.md](packages/db/AGENTS.md) | Household foreign keys |
| [eslint/AGENTS.md](eslint/AGENTS.md) | Adding a lint rule |
| [GLOSSARY.md](GLOSSARY.md) | Shared domain vocabulary; [docs/agents/domain.md](docs/agents/domain.md) explains how to consume it |

Issues are tracked in Linear. Dev servers, secrets, and test credentials: see `package.json` scripts, `lefthook.yml`, `.env.example` files, and the seed scripts.

Production's Railway settings are in [.railway/railway.ts](.railway/railway.ts). To change one, edit it there, then the user runs `railway config plan` and `railway config apply`. Variables and domains stay in Railway's dashboard.

In a cloud session, run the app with `scripts/cloud/start.sh dev` (or `prod` to build the API and web app and run the builds). To show a visible change working, with pictures and a video, use `pnpm evidence`: see [apps/web/AGENTS.md](apps/web/AGENTS.md).

Integration tests: `pnpm --filter api test:integration`, locally and in CI. Each run builds its own Postgres database from the migrations and drops it afterwards. It never uses `apps/api/.env`. Cloud sessions have Postgres installed: start it with `service postgresql start`. Elsewhere, install `psql` and start the same image as CI:

```bash
docker run --rm -d -p 5432:5432 -e POSTGRES_USER=ploutizo -e POSTGRES_PASSWORD=ploutizo -e POSTGRES_HOST_AUTH_METHOD=password postgres:16
```

Browser checks run against the app already up on :3000, seeded: `pnpm --filter web test:e2e` on the production builds of the API and web app (nothing moves while a page loads) and `pnpm --filter web test:e2e:hydration` on the development build.

## Testing

Tests exist to stop features from regressing. Enforce a convention with types,
lint or a checker script, not a test, and don't test what a lint rule reports.

## Before commit/push

Run the workspace quality gates from the root (Lefthook runs lint/typecheck/format:check on commit; CI also runs tests and build):

```bash
pnpm turbo format
pnpm turbo format:check
pnpm turbo lint
pnpm turbo typecheck
pnpm test
```
