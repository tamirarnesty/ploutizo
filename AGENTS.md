# Ploutizo — Agent Instructions

- Do not preserve backward compatibility. Remove obsolete paths instead of adding compatibility layers, fallbacks, or migrations.
- Choose the simplest implementation that fully meets the current requirements. Avoid speculative abstractions, configuration, and indirection.
- Grow the system in layers. Start from the smallest version that works end to end. Keep components modular and concerns clearly separated.
- Prefer established, well-maintained libraries; lean on dependencies already in the project before writing your own implementation or adding packages. Check a library's documentation and types before assuming it lacks a capability.
- Make architectural decisions for the long term. Do not accept a stopgap meant to be replaced later.
- Use arrow functions for components, helpers, and handlers in TypeScript/React.

Domain guidance (read when a task touches the area):

| Document | Purpose |
| --- | --- |
| [docs/STANDARDS.md](docs/STANDARDS.md) | Normative rules: tenancy FKs, UI library composition |
| [docs/adr/](docs/adr/) | Architecture decisions (tenancy, imports, telemetry, access, navigation) |
| [docs/development-environment.md](docs/development-environment.md) | Dev servers, env secrets, Clerk webhooks, test credentials |
| [docs/agents/domain.md](docs/agents/domain.md) + `GLOSSARY.md` | Domain vocabulary and ADR conventions |
| [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) | Linear issue tracking |

## Before commit/push

Run the workspace quality gates from the root (Lefthook runs lint/typecheck/format:check on commit; CI also runs tests and build):

```bash
pnpm turbo format
pnpm turbo format:check
pnpm turbo lint
pnpm turbo typecheck
pnpm test
```
