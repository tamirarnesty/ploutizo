---
status: accepted
---

# Org-bound data access

ADR 0003 centralized household scope in `scope.ts` predicates and checks, and set the convention that helpers take `orgId` first. That convention still depends on every caller remembering to pass the right `orgId` and every helper remembering to filter by it. This ADR supersedes that convention for new code: org scope is carried by an opaque handle instead of a bare string.

## Decision

- `householdGuard` mints one `OrgContext` per authenticated request from the household principal's active household and stores it on the request context (`c.get('org')`). The principal stays the identity; the `OrgContext` carries no identity.
- `@ploutizo/db/org` is the owner module for org-bound handles. `withOrgDb(ctx)` returns an `OrgDb` over the shared pool; `withOrgTx(ctx, fn)` runs `fn` inside one `db.transaction` and hands it an `OrgTx`. Neither handle exposes `select`/`insert`/`execute`.
- Data modules live in `apps/api/src/data/**` as plain per-table modules. They are the only place allowed to call `openOrgDb(o)` to reach the executor and org id, and each data function binds the org itself (scope predicates from `scope.ts` until it moves behind the same boundary).
- System access goes through `systemDb` from `@ploutizo/db/system`, allowed only from `householdGuard`, the webhook and Clerk mirror services, and tests. `closeDb` is exported there too.
- Enforcement is package `exports` (`./org`, `./system`; no `./client`) plus `no-restricted-imports` in `apps/api/eslint.config.js` under the non-suppressible `noInlineConfig` setup. The safe path is the default path.

## Consequences

- New data access takes `OrgDb`/`OrgTx`, never a bare `orgId` string threaded through services and routes.
- `legacyOrgDb(orgId, exec?)` is a temporary bridge for not-yet-migrated services; it wraps an existing executor without opening a transaction and is import-allowlisted only until Stage 3 removes it.
- ADR 0003 stays accepted for the predicate/ownership-check model and existing code; its "helpers take `orgId` first" convention no longer applies to new code.
- Tags are the pilot (`apps/api/src/data/tags.ts`); remaining aggregates migrate stage by stage behind the same boundary.
