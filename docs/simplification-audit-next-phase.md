# Simplification audit next phase plan

Close the four partially-done audit findings. Start no remaining item until each partial closes or receives a recorded verdict.

## Status corrections measured on 2026-12-14

- PR #290 merged at 13:20 EST on 2026-12-14. The canvas state "PR #290 ready" is stale.
- PR #289 closed at 19:12 EST on 2026-12-13 with no merge. The canvas state "dead grid files deleted" is stale. The five files exist in `main` today under `packages/ui/src/components/reui/data-grid/`.
- PR #289 has no human comment. Measured with `gh pr view 289`. The only comments are from railway-app and github-actions bots.
- The PR #289 branch still exists as `origin/feature/grid-dead-files-delete-bf48`. Its head commit is `c956716`. The diff deletes 4,686 lines and touches no file changed by PR #280 or PR #290. Verified with `git diff --stat origin/main...origin/feature/grid-dead-files-delete-bf48`.

## Re-verification of each partial on current main

### Hand-rolled lucide icon cache

- `apps/web/src/components/categories/lucideIconCache.ts` has 70 lines. It owns a module-level `Map`, an inflight-load `Map`, and a listener set.
- `CachedLucideIcon.tsx` has 56 lines. It subscribes with `useSyncExternalStore` and triggers loads in `useLayoutEffect`.
- `usePreloadLucideIcons.ts` has 10 lines. Three callers import it. They are `TransactionsTable.tsx`, `RecentTransactionsCard.tsx`, and `CategoriesList.tsx`.
- Four components import `CachedLucideIcon`. They are `LucideIconPicker.tsx`, `CategoryRow.tsx`, `transactionColumnFactories.tsx`, and `useTransactionFilterOptions.tsx`.
- The installed `lucide-react` version is 1.90.0. It exports `DynamicIcon` from `lucide-react/dynamic`. The prop `name` takes a kebab-case `IconName`. The prop `fallback` takes a zero-argument component. Measured in `DynamicIcon.mjs` and `dynamic.d.ts` in the installed package.
- `DynamicIcon` loads the icon in an effect per mounted instance. It logs an error for an unknown name and renders the fallback. A known-name check in our wrapper prevents the error path.
- The picker virtualizes the icon grid. It mounts about 36 icons at once. Measured in `LucideIconPicker.tsx`.

### Whole-collection subscription per edit

- `useImportReviewSession.ts` subscribes to the whole rows collection, the whole selection collection, and the whole evaluations map at the review root.
- The same file caches merged row objects by source identity. Lines 113 to 165 reuse the merged object when the row source, selection entry, and evaluation status are unchanged.
- Cell editors do not read the session rows array. They read one row through `useImportReviewRow.ts`. That hook uses `findOne` queries per row id.
- An isolation test exists at `ImportDraftReviewTable.isolation.test.tsx`. It spies on `useImportReviewRow`.
- No render-count measurement records unrelated row renders during one edit on current main. The item stays open until the probe in P3 runs.

### Verified dead exports and dependencies

- PR #281 removed the first sample. The remainders sit in two places.
- The dead grid files are the largest remainder. They total 4,665 lines across five files.
- The icon cache files are the second remainder. P2 removes them.
- `SortableOverlay` in `packages/ui/src/components/reui/sortable.tsx` has zero importers. The canvas tracks it under remaining items. This plan leaves it to the small-deletes item in the remaining queue.

### Speculative generality

- `apps/api/src/services/clerkRoleMapping.ts` has 15 lines. Two call sites in `clerkDbMirror.ts` use it. The database enum `MEMBER_ROLE_VALUES` contains only `admin`. Measured in `packages/types/src/enums.ts`.
- `apps/web/src/lib/money/money-locale.tsx` has 36 lines. `AppAuthShell.tsx` mounts `MoneyLocaleProvider` once with no `value` prop. Production always gets the defaults `en-CA` and `CAD` from `packages/utils/src/currency.ts`.
- No household setting field stores locale or currency. A grep over validators and household services found no such field.
- App callers of `formatCurrency` pass only cents. The only caller that passes a custom locale is `PercentInput.locale.test.tsx`. Measured with grep over `apps/web/src` and `packages`.

## Landing order and dependency graph

All four units branch from trunk. No unit stacks on another. File sets do not overlap, so the operator can swap P1 and P2 order without a rebase conflict. The order below proves each deletion on its own before the next starts.

1. P1. Delete the dead grid files and the orphaned dependencies. Closes the dead-exports partial together with P2.
2. P2. Replace the icon cache with `DynamicIcon`. Closes the icon-cache partial.
3. P3. Measure whole-collection subscription cost. Closes the item with evidence or opens a scoped fix plan. No code lands unless the probe fails.
4. P4. Adjudicate speculative generality. The clerk mapping verdict needs no PR. The currency deletion needs a product decision before its branch starts.

The org-bound data-access workstream and the offline/PWA workstream stay independent. This phase touches neither.

## P1. Delete dead grid files

- [ ] Depends on nothing. Branch from current `main` with a new `feature/<name>-bf48` branch.
- [ ] Files. Delete `data-grid-cell-selection.tsx` (2,383 lines), `data-grid-table-virtual.tsx` (1,304), `data-grid-table-dnd-rows.tsx` (739), `data-grid-column-filter.tsx` (178), and `data-grid-column-visibility.tsx` (61) under `packages/ui/src/components/reui/data-grid/`. Edit `packages/ui/package.json` to drop `@dnd-kit/modifiers` and `@tanstack/react-virtual`. Regenerate `pnpm-lock.yaml`.
- [ ] Source material. Reuse the deletion content from commit `c956716` on `origin/feature/grid-dead-files-delete-bf48`. Rebase or cherry-pick onto current `main`. Create a fresh branch name for the new PR.
- [ ] One change. Delete dead files and their orphaned dependencies. Edit no live grid file.
- [ ] Result you see. The ui package loses 4,665 lines. Builds and screens stay unchanged.
- [ ] Unit check. Run `pnpm turbo typecheck`, `pnpm turbo lint`, and tests for `@ploutizo/ui` and the web app.
- [ ] Live check. Open the import review table with a draft that has rows. Pass when rows render. Open the transactions table. Pass when paging and sorting respond.
- [ ] Perf box. Metric is total lines under `packages/ui/src/components/reui/data-grid/`. Probe is `wc -l packages/ui/src/components/reui/data-grid/*.tsx`. Baseline measured today is 11,164 lines. Target is 6,499 lines. Fail when the importer grep below returns a hit or when typecheck fails.
- [ ] Importer check. Run a repo-wide grep for each deleted file name and for `@dnd-kit/modifiers` and `@tanstack/react-virtual` under `packages/ui/src`. Pass when both return zero hits in ui source.

## P2. Replace the icon cache with DynamicIcon

- [ ] Depends on nothing. Land after P1 so each deletion proves separately.
- [ ] Files. Delete `apps/web/src/components/categories/lucideIconCache.ts` and `usePreloadLucideIcons.ts`. Rewrite `CachedLucideIcon.tsx` as a thin wrapper over `DynamicIcon` from `lucide-react/dynamic`. Rewrite `CachedLucideIcon.test.tsx` for the wrapper. Remove the hook call from `TransactionsTable.tsx`, `RecentTransactionsCard.tsx`, and `CategoriesList.tsx`. Remove the hook mock from the three `TransactionsTable` test files. Keep `lucideIconNames.ts` unchanged. It holds the known-name check and the Pascal-case conversion the picker and stored category values need.
- [ ] Data shape. Stored `category.icon` values are Pascal-case strings. The wrapper converts one value to kebab case. It validates the kebab name against `iconNames`. It passes the typed `IconName` to `DynamicIcon`. Null or unknown names render the `Tag` fallback. The picker contract stays unchanged.
- [ ] One change. Swap the hand-rolled cache, store subscription, and preload hook for the library component. Keep the `Tag` fallback behavior for unknown names. Pass a `fallback` component to `DynamicIcon` that renders a blank box at the requested size. `DynamicIcon` calls the fallback with no props. The wrapper closure supplies size and class name.
- [ ] Trade accepted. Lists stop warming icons before row paint. Each mounted icon loads itself. The module cache deduplicates the underlying import. Icons may pop in per row during first load.
- [ ] Result you see. Category icons appear in the transactions table, the categories settings list, and the icon picker grid.
- [ ] Unit check. The rewritten test passes for two cases. An unknown name renders `Tag`. A known name renders `DynamicIcon` with the kebab name. Existing picker tests pass. Mock `DynamicIcon` in tests to avoid real async icon loads.
- [ ] Live check 1. Open the transactions table. Pass when category icons replace blank boxes after load settles and no blank box persists.
- [ ] Live check 2. Open settings categories. Pass when each row shows its icon.
- [ ] Live check 3. Open the icon picker and scroll the grid. Pass when icons load per row with no layout shift in the fixed-size buttons.
- [ ] Live check 4. Use a category with an unknown stored icon name. Pass when the row shows the `Tag` fallback and the console shows no `DynamicIcon` error.
- [ ] Perf box. Metric is hand-rolled lines removed. Probe is `grep -rn "lucideIconCache\|usePreloadLucideIcons" apps/web/src`. Baseline today returns hits in three callers and the cache modules. Target is zero hits. Fail when the build adds a new large icon chunk. The `dynamicIconImports` map is already in the graph today through the cache and the names module. Compare web build assets before and after. Pass when no asset grows by more than the deleted modules.
- [ ] Review gate. This PR changes a visible loading behavior. The operator reviews the live checks before merge.

## P3. Measure whole-collection subscription cost

- [ ] Depends on nothing. Run the probe on current `main` before any fix discussion.
- [ ] Files. The probe adds a render counter to the existing isolation test harness only. A fix, if justified, touches `useImportReviewSession.ts` and possibly `importReviewEvaluations.ts`. The fix shape comes from probe data. This plan does not pre-commit a fix.
- [ ] One change. Measure first. The measurement is the deliverable for this unit.
- [ ] Probe. Render the review table with a 200-row draft through the existing harness. Edit one cell. Count renders of each unrelated row scope during the edit.
- [ ] Pass predicate. Zero unrelated row scopes re-render. One session root render does not fail the predicate.
- [ ] Exit A. The probe passes. Close the partial as done by PR #285 and PR #287. Record the probe output and the isolation test result in the canvas. Land no code PR.
- [ ] Exit B. The probe fails. Write a short amendment that names the measured hot path. Then scope one fix PR to that path only.
- [ ] Unit check. The existing isolation test passes before and after the probe.
- [ ] Live check. Edit one cell in a 200-row import draft on a real screen. Pass when other rows do not flicker or remount and the edited input stays responsive.
- [ ] Perf box. Metric is unrelated row-scope renders per edit. Probe is the render counter in the test harness. Baseline is measured on trunk in this step. The fail number is 1 or more unrelated row-scope renders for a single-cell edit.

## P4. Adjudicate speculative generality

### Clerk role mapping verdict

- [ ] Verdict. Keep `clerkRoleMapping.ts`. Land no PR.
- [ ] Reason. The Clerk webhook role string crosses a system boundary in `clerkDbMirror.ts`. The mapping file concentrates that translation in one pure function. The warning for an unknown role is the only signal that Clerk sent a role outside the single-value enum. Deleting the file saves 15 lines and deletes that signal.
- [ ] Record the verdict in the canvas. Move the sub-item to done with this rationale.

### Currency and locale deletion

- [ ] Depends on a product decision. Decide whether a per-household currency or locale setting belongs on the roadmap. No run settles this question. This plan recommends treating the household as single-currency `CAD` and `en-CA` for now. Re-adding variation later is one PR when a real setting exists.
- [ ] Files if the decision is go. Delete `apps/web/src/lib/money/money-locale.tsx`. Remove the provider from `AppAuthShell.tsx`. Update `CurrencyInput.tsx`, `PercentInput.tsx`, and `HouseholdSettingsForm.tsx` to stop reading context. Remove the locale and currency parameters from the formatting functions in `packages/utils/src/currency.ts`. Keep the fraction-digits option. Delete or rewrite `PercentInput.locale.test.tsx`. Update `currency.test.ts` cases that pass locale arguments.
- [ ] One change. Remove variation that production never uses. Keep default formatting output byte-identical.
- [ ] Result you see. Amounts render in the same `$` format on the transactions page, the settle dialog, and household settings.
- [ ] Unit check. `currency.test.ts` passes with unchanged expected output for the default locale.
- [ ] Live check. Compare rendered amounts on the transactions page and the settle dialog against the pre-change build. Pass when every amount string matches.
- [ ] Perf box. Metric is context-layer lines removed. Probe is `grep -rn "useMoneyLocale\|MoneyLocaleProvider" apps/web/src`. Target is zero hits. Fail when any default-locale output string changes in `currency.test.ts`.

## After the partials close

Update the canvas after each PR lands. Move each closed partial to done with its probe or grep evidence. Then resume the remaining queue in the order the canvas already suggests. That order is the merchant regex precompile, the household query wrapper shrink, the live grid diet, and the small deletes. This plan does not detail those items.

## What stays unproven

- The reason PR #289 closed. No human comment exists on the PR. P1 reuses its deletion content without assuming a reason.
- Whole-collection render counts. P3 runs the probe before any verdict.
- Picker scroll behavior under `DynamicIcon`. P2 live check 3 settles it.
- Currency roadmap intent. P4 gates on the operator decision.

## Verification for this plan change

- Run `pnpm exec prettier --check docs/simplification-audit-next-phase.md`.
- Confirm `git diff --stat` shows only this file.
- No code changes ship with this plan. The turbo gates run per PR in P1 through P4.
