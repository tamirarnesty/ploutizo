# Stack and conventions

## Stack

- **Framework:** TanStack Start + TanStack Router (React SPA, not RSC)
- **UI:** shadcn/ui + ReUI components from `packages/ui`
- **Data fetching:** TanStack Query (all server state)
- **Forms:** TanStack Form + Zod (`useAppForm` composition hook from `packages/ui`)
- **Styling:** Tailwind CSS v4
- **Database:** Neon serverless (`@neondatabase/serverless` WebSocket Pool) + Drizzle ORM
- **Browser persistence:** WA-SQLite on OPFS. See [Browser persistence](#browser-persistence) and [ADR 0009](adr/0009-browser-persistence-scope.md).
- **Auth:** Clerk (org-based tenancy)
- **API:** Hono (`apps/api`)
- **Telemetry:** Vendor-neutral `@ploutizo/telemetry` contract (typed catalog + flat operation-scoped attributes, correlation IDs, local adapters). Callers omit sensitive fields; the package does not runtime-sanitize attribute bags. Web and API adapters implement the contract separately — see [ADR 0006](adr/0006-cross-stack-telemetry.md).

## Critical constraints

- **React SPA** (TanStack Start/Router) — NOT Next.js. No RSC patterns, server actions, `React.cache()`, `next/dynamic`, `"use server"`.
- React 19 project. Pass `ref` as a regular prop — no `forwardRef` in new/refactored components in `apps/web`. Shadcn components in `packages/ui` may retain it.
- All data fetching in `apps/web` uses TanStack Query hooks from `apps/web/src/lib/data-access/`. Never add raw `fetch()` calls to components. All API requests go through `apiFetch` (with a response schema) or `apiSend`, never raw `fetch()` — see [Response contracts](#response-contracts).
- Form state always uses `useAppForm` from `@ploutizo/ui/components/form` (TanStack Form + Zod). Never use `useState` for form field values.
- `packages/db` uses `@neondatabase/serverless` WebSocket Pool (not postgres.js). Set `neonConfig.webSocketConstructor` before constructing the Pool.
- Client-side preferences in `apps/web` must use Zustand stores in `@/lib/prefs/` for localStorage-backed prefs and `@/lib/prefs/sessionPref` for ephemeral sessionStorage prefs. Never call `localStorage`/`sessionStorage` directly in components or hooks. Exception: theme via next-themes. Key naming: `ploutizo:{feature}:{preference}`. Household data that survives a reload uses the OPFS database in [Browser persistence](#browser-persistence).
- Exception: a preference the server must read for the first render (so SSR matches the client) is a cookie, read with `createIsomorphicFn` (`getCookie` on the server, `document.cookie` on the client) and written from one module per feature. Example: the dashboard period in `@/lib/dashboard-period/cookie.ts`.
- API middleware order is invariant: **CORS → request telemetry → Clerk → tenant guard** (see `apps/api/src/index.ts`). Request telemetry owns `X-Request-Id` and one wide `api.request.complete` record per request.

## Browser persistence

Household data that must survive a reload lives in one OPFS database per **signed-in member** and **active household**. The access working set owns that connection ([ADR 0007](adr/0007-access-snapshot-and-household-principal.md), [ADR 0009](adr/0009-browser-persistence-scope.md)).

- Packages are pinned: `@tanstack/browser-db-sqlite-persistence` 0.2.37 and `@journeyapps/wa-sqlite` 1.5.0. Do not take the 1.0.0-rc persistence line.
- Open with `openBrowserWASQLiteOPFSDatabase`. That uses `OPFSCoopSyncVFS`. Do not send COOP or COEP, and do not require `crossOriginIsolated` or `SharedArrayBuffer`.
- The database opens in the browser only. `syncBrowserPersistence` returns without opening while `import.meta.env.SSR` is true, and it does not run until Clerk has loaded. A loading render looks signed out and must not wipe the file.
- Vite excludes `@tanstack/browser-db-sqlite-persistence` from `optimizeDeps`. Prebundling rewrites the published OPFS worker URL. The SSR build externalizes the package so the worker stays out of the server bundle. `wa-sqlite`'s postinstall stays disabled; the published worker vendors its wasm.
- The file is `ploutizo-offline/<signed-in member id>/<active household id>.sqlite`. Ids that are not `[A-Za-z0-9_-]` do not get a database.
- Switching signed-in member or active household closes the connection and opens the other file. The previous file stays, so returning to that household can hydrate again. It is never opened for a different member or household.
- Sign-out, and a session that resolves as signed out, deletes the whole `ploutizo-offline` directory after the connection closes. That includes every household visited on this origin.
- `BrowserCollectionCoordinator` is created with the database path as `dbName`. Two tabs on the same member and household share one file and one leader. There is no installed-app branch.
- Collections opt in by passing `await currentBrowserPersistence()` to `persistedCollectionOptions` as `persistence`, with a stable `id` and a `schemaVersion`. `null` means there is no active household or this browser cannot open OPFS; do not invent a second database. Import review stays online-only.
- A collection does not close the database. On working-set replacement, register `trackBrowserPersistenceRelease` synchronously from `working-set-cleanup.ts` with the promise that resolves after live-query subscribers leave and `collection.cleanup()` finishes.

## Response contracts

Every API response the web reads is validated at runtime against a Zod schema.

- **`apiFetch(path, schema, options?)`** (`apps/web/src/lib/queryClient.ts`) requires a schema and returns its parsed output (`z.output<typeof schema>`); unknown keys are stripped. There is no untyped or generic-cast variant.
- **`apiSend(path, options?)`** is for calls whose body the caller does not use, including 204s. It resolves to `void` and never reads the body.
- **Schemas live in `@ploutizo/validators`**, in the domain file beside that domain's request schemas (`categorySchema` in `categories.ts`, `importDraftSchema` in `imports.ts`, …). They describe the wire exactly: ISO-8601 instants (`isoTimestampSchema`), `yyyy-MM-dd` calendar dates (`z.iso.date()`), integer cents, enums from the shared `*_VALUES` tuples, and `z.string()` for ids (orgs, invitations, and bank references are not UUIDs).
- **Envelopes:** wrap `{ data }` bodies with `dataEnvelope(schema)`; model bare bodies (`{ accounts }`, list pages, the import-draft `kind` union) as their own schema.
- **One source of truth for types:** response types are `z.infer` exports from `@ploutizo/validators`; do not declare parallel interfaces in `apps/web` or `@ploutizo/types`. Exception: wire types that `@ploutizo/utils` consumes (`MemberIdentity`, `ImportDraftRow`, `ImportReviewRow`, `MatchTargetFact`, `ImportRowSnapshot` and its parts) stay as interfaces in `@ploutizo/types`, because validators depends on utils. Their schemas call `assertSchemaOutput<typeof schema, Interface>()`, which fails typecheck when either side drifts — including an interface field the schema would silently strip.
- **Contract failures:** a body that fails its schema throws `ApiResponseContractError` (web-local; `kind: 'malformed'`, method, path, status, Zod issues). It is deterministic, so the working-set `QueryClient` retry policy (`shouldRetryApiRequest`) does not retry it, and `classifyApiOutcome` treats it as reportable for Error Tracking ([ADR 0006](adr/0006-cross-stack-telemetry.md)). The path and issues are diagnostics only — never put them in telemetry attributes or UI; `getApiErrorMessage` returns the caller's generic fallback for it.
- **One name per field:** the web and the API must use the same schema field and query-param names. Do not invent a parallel name for the same value (for example `amountSum` vs `amountSumCents`, or `search` vs `description`). When a UI change and an API change land as stacked PRs, land the shared `@ploutizo/validators` schema first and point both PRs at it.
- **Never default a missing money total to `0`.** A missing or still-loading response is not a verified `$0.00`. Omit the figure until the parsed response is present. A loaded empty set can still show `$0.00`.

## Base components

- **Default:** Prefer usage-site overrides (`className`, wrappers, exposed props such as `DataGrid`’s `onRowClick`) before editing shadcn-generated files or `packages/ui/src/components/reui/`.
- **Shadcn-generated files:** Do not edit for one-off needs; override at the usage site instead. Edit only for an **app-wide consistency change** (every consumer should get it, e.g. the calendar today indicator) and record it as a fork bullet below stating what changed and why, so it can be re-merged after CLI regen. Keep such edits to the smallest surface: restyle through existing slots (`classNames`, variants) rather than renaming props or adding attributes.
- **Calendar (Ploutizo fork):** `calendar.tsx` restyles the `today` slot so the current day shows a muted cell, semibold number and a small dot (`[&>button]:after:*`, dot follows the button's text colour so it stays visible on selected days). Nothing else differs from the shadcn file. Re-merge after CLI regen.
- **`use-mobile` (Ploutizo fork):** `packages/ui/src/hooks/use-mobile.ts` reads the viewport with `useSyncExternalStore` (server snapshot `false`) instead of effect + state. `apps/web/src/hooks/use-mobile.ts` re-exports it because shadcn's `sidebar.tsx` imports `@/hooks/use-mobile`, which resolves into `apps/web` under the web tsconfig. Markup that differs by breakpoint should use CSS (`md:`), not this hook; reserve it for behaviour at interaction time.
- **Menu destructive styling (Ploutizo fork):** Popover shells (`dropdown-menu`, `select`, `combobox`, `context-menu` content) do not use global `**:data-[variant=destructive]` overrides. Use per-item `variant="destructive"` on `DropdownMenuItem` / `ContextMenuItem`. Re-merge intentionally after shadcn CLI regen.
- **Frosted menu popovers (Ploutizo fork):** `bg-popover/70` with `backdrop-blur` on a `::before` at `-z-1` let sharp table content show through the tint while the blur sat underneath, so shells looked inconsistently translucent over busy backgrounds. Shells now use `bg-popover/80 backdrop-blur-2xl backdrop-saturate-150` on the popup (no `::before` blur layer). Re-merge intentionally after shadcn CLI regen.
- **`DataGrid.renderRowContextMenu`:** The viewport trigger uses `select-text` so users can still select cell text; right-click/long-press opens app row actions and suppresses the native browser menu inside the table trigger. Document product tradeoffs in the PR when adding a grid context menu.
- **ReUI (`packages/ui/src/components/reui/`):** Edits are allowed for **product-agnostic** grid/primitive capabilities (typed public props, no app-specific copy or domain types). Document the API briefly at the prop/site of change and add a bullet under **Ploutizo fork capabilities** in [docs/research/tanstack-table-v9-reui-grid-migration.md](research/tanstack-table-v9-reui-grid-migration.md) so registry reinstalls can re-merge.
- **Chart (`packages/ui/src/components/chart.tsx`):** Ploutizo fork adds `ChartTooltipContent` `valueFormatter` (value-only tooltip formatting) and `indicatorColor` (per-item dot colour, `(item) => string | undefined`, falling back to `color`, the item's fill, then its series colour) and keeps shadcn's `function` declarations (vendored file, exempt from the arrow-function rule). Re-merge intentionally after shadcn CLI regen. Composition and customization: [STANDARDS.md § UI library composition](STANDARDS.md#ui-library-composition-and-customization).
- **Skeleton (`packages/ui/src/components/skeleton.tsx`):** Ploutizo edit adds `aria-hidden="true"` so loading placeholders are hidden from assistive tech app-wide. Re-merge intentionally after shadcn CLI regen.
- **SidebarInset (`packages/ui/src/components/sidebar.tsx`):** Ploutizo edit drops shadcn's `md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2` so the inset does not gain a left margin when the sidebar collapses to icons. Re-merge intentionally after shadcn CLI regen.
- **Sidebar (`packages/ui/src/components/sidebar.tsx`):** Ploutizo fork makes the desktop wrapper `relative h-full` and the container `absolute inset-y-0` instead of `fixed inset-y-0 h-svh`, so the column tracks the safe-area padded shell rather than the layout viewport. Re-merge intentionally after shadcn CLI regen.
- **Dialog (`packages/ui/src/components/dialog.tsx`):** Ploutizo fork sizes the close control to `size-11` and gives `DialogHeader` `pe-12` so titles clear a 44px target. Re-merge intentionally after shadcn CLI regen.
- **Field (`packages/ui/src/components/field.tsx`):** Ploutizo fork widens `FieldError`'s `errors` prop to `readonly unknown[]` and extracts plain strings or `{ message: string }` objects so TanStack Form `field.state.meta.errors` can be passed directly without casts. Re-merge intentionally after shadcn CLI regen.
- **Sheet (`packages/ui/src/components/sheet.tsx`):** Ploutizo fork sizes the close control to `size-11` at `top-2 right-2` and gives `SheetHeader` `pe-14` so titles clear a 44px target. Re-merge intentionally after shadcn CLI regen.
- **Date range picker (`packages/ui/src/components/date-range-picker.tsx`):** Ploutizo composition of `Popover` + `Calendar` (range mode) + `Button`, not a shadcn registry file. Edits to the pending range stay local until Apply; Cancel or dismiss discards them. Used by the dashboard period selector only.
- **Transactions date filter:** `TransactionDateEditor` composes `Calendar` (single or range from the operator). Operator labels and typed-date parsing live in `apps/web/src/components/transactions/transactionDateFilter.ts`. "Today" comes from `useToday` (`packages/ui/src/hooks/use-today.ts`) so labels, presets, and the Today button follow the day rollover in long-lived tabs.
- **Active filter chips (`packages/ui/src/components/active-filter-chips.tsx`):** Generic, id-typed chip row (`{ id, label, summary }`) with remove, select and clear-all callbacks; the transactions filter bar supplies the chips from its filter config.
- Leave a comment explaining any non-obvious override at usage sites.
- **Sheet width:** `SheetContent` applies `sm:max-w-sm` (384px) on left and right sides. A caller `className` such as `w-[560px]` or `sm:w-[440px]` sets width only and does not override that max-width, so the sheet still renders at 384px. To actually widen a sheet, also set a matching `sm:max-w-[…]`. Changing visible sheet width is a product decision; do not "fix" it opportunistically.

## Build and type checking

- Never invoke tools directly via `npx` (e.g. `npx tsc`, `npx vitest`, `npx jest`). Always go through package scripts so the correct flags and config are used.
- Every app/package exposes the shared quality scripts (`lint`, `lint:fix`, `format`, `format:check`, `typecheck`, `test`) so root `pnpm turbo …` tasks propagate across the workspace.
- Type checking: `pnpm turbo typecheck` (runs `tsc --noEmit` in all packages in dependency order). Never run `npx tsc` from the repo root — it emits JS files.
- Tests: `pnpm test` or `pnpm --filter <package> test`.
