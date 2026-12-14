# Simplification audit next phase plan

Close the partially-done audit findings in three sequential units. Start no remaining queue item until each partial closes or receives a recorded verdict.

## Settled decisions and status on 2026-12-14

- PR #290 merged at 13:20 EST on 2026-12-14.
- PR #289 closed unmerged on 2026-12-13. Dead grid deletion is excluded from the audit by operator decision on 2026-12-14. Delete no grid file.
- Clerk role mapping verdict is keep. Touch no `clerkRoleMapping` code. `apps/api/src/services/clerkRoleMapping.ts` concentrates the webhook boundary translation in one pure function and preserves the unknown-role warning signal.
- Currency and locale deletion is approved. Remove the unused `MoneyLocaleProvider` context and locale/currency parameters while keeping default `en-CA` `CAD` output byte-identical.

## Re-verification of each partial on current main

### Hand-rolled lucide icon cache

- `apps/web/src/components/categories/lucideIconCache.ts` has 70 lines. It owns a module-level `Map`, an inflight-load `Map`, and a listener set.
- `CachedLucideIcon.tsx` has 56 lines. It subscribes with `useSyncExternalStore` and triggers loads in `useLayoutEffect`.
- `usePreloadLucideIcons.ts` has 10 lines. Three callers import it: `TransactionsTable.tsx`, `RecentTransactionsCard.tsx`, and `CategoriesList.tsx`.
- Four components import `CachedLucideIcon`: `LucideIconPicker.tsx`, `CategoryRow.tsx`, `transactionColumnFactories.tsx`, and `useTransactionFilterOptions.tsx`.
- The installed `lucide-react` version is 1.90.0. It exports `DynamicIcon` from `lucide-react/dynamic`. The prop `name` takes a kebab-case `IconName`. The prop `fallback` takes a zero-argument component.
- `DynamicIcon` loads the icon in an effect per mounted instance. It logs an error for an unknown name and renders the fallback. A known-name check in our wrapper prevents the error path.
- The picker virtualizes the icon grid and mounts about 36 icons at once.

### Whole-collection subscription per edit

- `useImportReviewSession.ts` subscribes to the whole rows collection, the whole selection collection, and the whole evaluations map at the review root.
- The same file caches merged row objects by source identity, reusing the merged object when the row source, selection entry, and evaluation status are unchanged.
- Cell editors do not read the session rows array. They read one row through `useImportReviewRow.ts`, which uses `findOne` queries per row id.
- An isolation test exists at `ImportDraftReviewTable.isolation.test.tsx`, but it stubs `useImportReviewRow` and does not exercise `useImportReviewSession`.
- Exit A is not available from the isolation harness alone. The P2 probe must mount the real `useImportReviewSession` and drive its real edit path.

### Speculative generality

- `apps/api/src/services/clerkRoleMapping.ts` stays untouched under the recorded keep verdict.
- `apps/web/src/lib/money/money-locale.tsx` has 36 lines. `AppAuthShell.tsx` mounts `MoneyLocaleProvider` once with no `value` prop. Production always gets the defaults `en-CA` and `CAD` from `packages/utils/src/currency.ts`.
- No household setting field stores locale or currency.
- Production callers passing locale, currency, or currency placeholders are `CurrencyInput.tsx`, `PercentInput.tsx`, `HouseholdSettingsForm.tsx`, and `apps/web/src/components/dashboard/dashboardFormat.ts` (`formatWholeCurrency`).

## Landing order and dependency graph

1. P1. Replace the icon cache with `DynamicIcon`.
2. P2. Probe real-session row isolation at 200 rows. If the probe fails, stop and revert P2 test additions before starting P3.
3. P3. Delete the unused money locale surface (only after P2 passes).

The org-bound data-access workstream and the offline/PWA workstream stay independent. This phase touches neither.

## P1. Replace the icon cache with DynamicIcon

- [x] Done. Landed in commit `cfc276b`.
- [ ] Depends on nothing.
- [ ] Files. Delete `apps/web/src/components/categories/lucideIconCache.ts` and `usePreloadLucideIcons.ts`. Rewrite `CachedLucideIcon.tsx` body only as a thin wrapper over `DynamicIcon` from `lucide-react/dynamic`, keeping the component name, props contract (`name: string | null`, `size = 16`, `className`), `memo`, and `displayName`. Rewrite `CachedLucideIcon.test.tsx` for the wrapper. Remove preload imports, memos, and calls from `TransactionsTable.tsx`, `RecentTransactionsCard.tsx`, and `CategoriesList.tsx`. Remove `usePreloadLucideIcons` mocks from the three `TransactionsTable` test files. Keep `lucideIconNames.ts`, `LucideIconPicker.tsx`, `CategoryRow.tsx`, `transactionColumnFactories.tsx`, and `useTransactionFilterOptions.tsx` unchanged.
- [ ] Data shape. Stored `category.icon` values are Pascal-case strings. Convert with `toLucideIconName(pascalToKebab(name))`. Null or unknown results render `Tag`. Otherwise render `DynamicIcon` with `name`, `size`, `className`, `aria-hidden`, and `fallback` as a zero-argument closure rendering a blank sized `span` at `size` and `className`, because `DynamicIcon` calls `fallback` with no props.
- [ ] One change. Swap the hand-rolled cache, store subscription, and preload hook for the library component while keeping `Tag` fallback behavior and sized loading placeholder unchanged.
- [ ] Trade accepted. Lists stop warming icons before row paint. Each mounted icon loads itself. The module cache deduplicates the underlying import. Icons may pop in per row during first load.
- [ ] Result you see. Category icons appear in the transactions table, the categories settings list, and the icon picker grid.
- [ ] Unit check. Rewritten `CachedLucideIcon.test.tsx` verifies known `ShoppingCart` renders stubbed `DynamicIcon` with `shopping-cart` and no `Tag`, unknown name renders `Tag` without calling `console.error`, null renders `Tag`, and the fallback slot span has the requested size and className. Touched web tests and web typecheck pass.
- [ ] Perf box. Metric is hand-rolled lines removed. Probe is `grep -rn "lucideIconCache\|usePreloadLucideIcons" apps/web/src`. Target is zero hits.

## P2. Probe real-session row isolation at 200 rows

- [ ] Depends on P1. Run the probe before starting P3.
- [ ] Files. Add the probe only to `apps/web/src/lib/data-access/imports/useImportReviewSession.test.tsx`. No production edits.
- [ ] Probe. Mount the real `useImportReviewSession` inside `HouseholdHookWrapper` against a 200-row draft (`draft_probe_200`, rows `row_0` to `row_199`) using the existing `fetchImportDraft` and `fetchUpdateImportDraftRows` mocks. Render one real `ImportReviewRowScope` per row id wrapping a probe child that reads `useImportReviewRowScope`, increments a per-row counter in a no-deps `useEffect`, and renders `row.reviewDescription`. Wait for 200 rows, settle, snapshot counters and `session.rows` element identities. Drive the real edit path with `session.updateRow` on `row_100` under fake timers and advance `REVIEW_PERSISTENCE_PACE_WAIT_MS`.
- [ ] Pass predicate. All three hold: sum of counter deltas for rows other than `row_100` is exactly 0, `session.rows` elements are reference-identical at every other index, and the edited row shows the new description with at least 1 delta.
- [ ] Exit A. The probe passes. Close the partial as verified by real-session measurement. Commit the probe test and proceed to P3. Exit A is not available from `ImportDraftReviewTable.isolation.test.tsx` alone.
- [ ] Exit B. The probe fails. Revert only the P2 test additions, keep the P1 commit, do not start P3, and report Exit B with the measured deltas and identity churn counts.
- [ ] Unit check. The new probe test, the full `useImportReviewSession.test.tsx` file, and `ImportDraftReviewTable.isolation.test.tsx` all pass.
- [ ] Perf box. Metric is unrelated row-scope renders per single-row edit on the real session. Fail threshold is 1 or more unrelated renders or any unrelated `session.rows` identity churn.

### P2 outcome on 2026-12-14

- [x] Done after Exit B diagnosis and fix. Fix landed in commit `7443b5f`.
- Exit B measured numbers. The first probe recorded 199 of 199 unrelated renders and 199 of 199 identity churn. All of it landed at the 100ms first publish. The optimistic point recorded 0 unrelated renders and 0 identity churn. The drain recorded 0 additional unrelated renders and 0 additional identity churn.
- Root cause. The evaluations map is empty until the first rederive publishes after an edit. That publish creates evaluation objects for all 200 rows at once. Two consumers keyed on raw evaluation presence or object identity instead of effective values. The merged row cache compared the cached status against `evaluation?.status`. The per-row hook memo depended on the whole evaluation object.
- Fix. `useImportReviewSession.ts` now caches and compares with `merged.status` and `merged.invalidReason`, the values actually stored in the merged row. `useImportReviewRow.ts` now memoizes an effective row from the row and selection entry, derives merged status and invalid reason from that effective row, and memoizes the return on those merged primitives. Absent evaluation and matching evaluation return the identical effective row object.
- Probe rerun. The probe in `useImportReviewSession.test.tsx` drives two edits to `row_100` on the real session with a clean settle and an autosave saved assertion between edits. Edit 1 recorded 0 unrelated render delta, 199 of 199 unchanged identities, and updated edited text. Edit 2 recorded the same 0 unrelated render delta, 199 of 199 unchanged identities, and updated edited text.
- Harness note. The probe mock returns a fresh `updatedAt` per PATCH. A fixed timestamp made the second confirm a no-op write in the harness and the edited text reverted even though the confirm log showed the patch, attempted, live, server, and next texts all carrying the new value. Monotonic timestamps made the second edit stick. That separated the mock artifact from the product path.
- Unit check. The full `useImportReviewSession.test.tsx` file and `ImportDraftReviewTable.isolation.test.tsx` passed together with 25 tests.

## P3. Delete unused money locale surface

- [x] Done. Landed in commit `9e58749`. The grep probe for `useMoneyLocale` and `MoneyLocaleProvider` in `apps/web/src` returns zero hits.
- [ ] Depends on P2 passing (Exit A). Approved by operator decision on 2026-12-14.
- [ ] Files. Delete `apps/web/src/lib/money/money-locale.tsx` and `PercentInput.locale.test.tsx`. Unwrap `MoneyLocaleProvider` in `AppAuthShell.tsx`. Remove `locale` and `currency` parameters from every exported `packages/utils/src/currency.ts` function that takes them, keeping fraction digits positional (`formatCurrency(cents, fractionDigits?)`, `formatCurrencyInput(cents, fractionDigits?)`) and `getCurrencySymbol()` zero-argument. Make locale and currency private module constants and remove `DEFAULT_CURRENCY` and `DEFAULT_MONEY_LOCALE` exports and re-exports from `packages/utils/src/index.ts`. Update all four production callers: `CurrencyInput.tsx`, `PercentInput.tsx`, `HouseholdSettingsForm.tsx`, and `apps/web/src/components/dashboard/dashboardFormat.ts`.
- [ ] Dashboard whole-dollar requirement. `formatWholeCurrency` in `apps/web/src/components/dashboard/dashboardFormat.ts` becomes `formatCurrency(amountCents, { maximumFractionDigits: 0 })` and its whole-dollar output must stay unchanged.
- [ ] One change. Remove variation that production never uses while keeping default `en-CA` `CAD` formatting output byte-identical.
- [ ] Unit check. `packages/utils/src/currency.test.ts` keeps every remaining expected string byte-identical with only call arguments updated, `fr-CA` cases removed, and locale-aware describe titles renamed. Utils tests, web currency component tests, dashboard chart usages, and web typecheck pass with no missed caller.
- [ ] Perf box. Metric is context-layer lines removed. Probe is `grep -rn "useMoneyLocale\|MoneyLocaleProvider" apps/web/src`. Target is zero hits.

## After the partials close

Move each closed partial to done with its probe or grep evidence. Resume the remaining queue in order: merchant regex precompile, household query wrapper shrink, live grid diet, and small deletes.

## Verification for this plan change

- Run `pnpm exec prettier --check docs/simplification-audit-next-phase.md`.
- Confirm `git diff --stat` shows only this file.
