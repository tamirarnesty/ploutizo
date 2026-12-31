# Engineering Standards

## Tenant-scoped foreign keys

Enforced by `packages/db/scripts/check-fk-contracts.js` (runs in `@ploutizo/db` lint, outside vitest) over `packages/db/drizzle/*.sql`: composite `(parent_id, org_id) -> parent(id, org_id)` FKs, column-specific `ON DELETE SET NULL (parent_id)`, and `UNIQUE (id, org_id)` on composite-FK parents. Baseline violations are grandfathered by name in the script (shrinking list). `sql-only-constraints.test.ts` additionally pins the SQL-only FKs Drizzle cannot declare.

## Adding a data function

Every household query in `apps/api` lives in `apps/api/src/data/`, one module
per table or feature. A handle carries the household, so a function never takes an `orgId`.

1. Add the function to the module it belongs to, or create `src/data/<name>.ts`. Take
   an `OrgDb` first, or an `OrgTx` if it must run inside a transaction.
2. Open the handle with `openOrgDb` and filter with a helper from
   `src/data/scope.ts`. If none fits, add one there.
3. Call it from a service with `withOrgDb(ctx)`, or inside
   `withOrgTx(ctx, async (o) => ...)` when several writes must succeed or fail
   together. Pass that same `o` to every call in the block.
4. Test it against Postgres with two households seeded
   (`src/__tests__/data.ts`), and check that only the caller's rows come back or
   change.

```ts
export const findTag = async (o: OrgDb, id: string) => {
  const { exec, orgId } = openOrgDb(o);
  const rows = await exec.select().from(tags).where(tagInOrg(orgId, id));
  return rows.at(0) ?? null;
};
```

This needs no config change. The package exports and lint keep database access
inside the data modules, and an inline disable comment has no effect.
Only code that writes system tables uses `systemDb`; the files allowed to are
listed in `apps/api/eslint.config.js`.

## Interface text

Write text the way it reads on screen, in JSX and in strings alike:

- Type the character itself, never an HTML entity: `Couldn't`, not
  `Couldn&apos;t`. Entities only work in JSX; in a string they show up literally.
- Use straight quotes and apostrophes (`"`, `'`), not curly ones.
- In JSX, put a character that can't be typed there in a string: `{'<'}`.
- Escape a character that can't be seen: `{'\u00A0'}`.

## Failures on a page

| What fails | What shows it |
| ---------- | ------------- |
| A request | The area that reads the query, with `LoadError` or its own message. Loaders use `loadForPage`, so a failed request never fails the page |
| One area, unexpectedly | `AreaBoundary` around each independent area: a card, a table, a settings section, the content of a dialog or sheet |
| A page, unexpectedly | `PageError`, the router's default. The sidebar and top bar stay |
| The frame itself, or a page without it, like sign-in | `ErrorBoundary`, full screen, set as the route's `errorComponent` |

A boundary only catches what its children throw while drawing, so work out an
area's data in the component inside it, not in the page around it.

## Page files

A page can be split into files that sit side by side. Copy Merchant rules in
`apps/web/src/components/settings`:

| File | What goes in it |
| ---- | --------------- |
| `MerchantRulesSettings.model.ts` | A hook that reads the page's data and offers the actions on it. The only one of these files that uses the data-access hooks |
| `MerchantRulesSettings.view.tsx` | What the page draws, from the model it's given. Simple screen state, such as whether a dialog is open, stays here |
| `MerchantRulesSettings.tsx` | The component the route uses. It passes the model to the view |

- The model returns one type with a `status`: `loading`, `failed` or `ready`.
  Only `ready` carries the data, so a failed load can't pass for an empty list.
- `failed` means the first load failed (`hasLoadFailed`). Data that loaded
  earlier stays `ready` when a refresh fails.
- The view handles every status. Lint stops it importing from
  `lib/data-access` or TanStack Query.
- Add a controller file only for a screen with real interaction state, such as
  a selection or steps that depend on each other. Merchant rules has none.

## Error messages

1. Never fail silently, and don't say "saved" or "deleted" until the server
   agrees.
2. Say what failed, then what to do. Mention the connection only when the
   request may not have got through.
3. Never show raw error text, codes or field ids.
4. Put the message where the person is looking: a field's error under the
   field, a form's error beside its Save button, a list's error where the list
   would be.
5. Use a toast only when there is no such place, through `showFailureToast`. An
   error toast stays until it's dismissed. A list change passes its words to
   `useOptimisticListMutation` as `failureMessage`.
6. One failure, one message.
7. Offer "Try again" as a button wherever trying again can work, and keep the
   button in place while it tries.
8. Keep what is already there: typed values, and data that loaded earlier.
9. A failed load or search never looks like an empty one.
10. Errors are announced to screen readers, and colour is never the only sign.
    Use "Couldn't" and "Try again", with no "please", "sorry" or jokes.

## UI library composition and customization

`@ploutizo/ui` (shadcn, ReUI, and thin wrappers over libraries)
is the default toolset for product UI. **Compose** exported primitives and their
documented capabilities; do not rebuild the same surfaces by hand.

This applies in **`apps/web`** and in **`packages/ui`** whenever you build or
change UI that imports from `@ploutizo/ui` — feature components, shared app
widgets, and higher-level primitives inside the UI package (for example
`date-range-picker`, `command`, ReUI filters).

### shadcn composition (normative)

shadcn-derived exports in `@ploutizo/ui` follow the **Composition** trees and
subcomponents documented on [shadcn/ui](https://ui.shadcn.com/docs/components).
Before you wire a primitive, open its component page (and types in
`packages/ui`) and match that structure — root, children, slots, and documented
`data-slot` / `asChild` / `render` patterns.

| Rule | Meaning |
| ---- | ------- |
| **Use the documented tree** | Put the parts the docs name inside the root they belong to (`Dialog` → `DialogContent` → `DialogHeader`; `InputGroup` → `InputGroupInput` + `InputGroupAddon`; `Field` → `FieldLabel` + control). |
| **Use group subcomponents, not siblings** | Do not swap in a standalone primitive where the registry exposes a group-specific one (`Input` + absolutely positioned icon instead of `InputGroup` + `InputGroupInput` + `InputGroupAddon`). |
| **Do not reimplement the shell** | Borders, focus rings, disabled states, roles, and spacing that subcomponents apply stay on those subcomponents — not duplicated on wrapper `div`s or raw HTML. |
| **Respect document order when docs require it** | Some groups (for example input-group addons and focus) depend on DOM order and `align`; follow the page, do not reorder for convenience. |
| **ReUI and forks** | ReUI blocks under `packages/ui/src/components/reui/` and Ploutizo forks still compose underlying shadcn primitives the same way; use [ReUI](https://reui.io) / inline APIs when the surface is ReUI-specific. |

ReUI-only or engine-wrapped surfaces (for example `DataGrid`) follow that wrapper’s documented composition the same way
— read **its** page and types, then compose; do not bypass to the underlying
engine when a wrapper exists.

General workflow:

1. **Find the library entry point** — component, hook, or config type from
   `@ploutizo/ui` (shadcn component page, ReUI API, or underlying library docs
   when needed).
2. **Match documented composition** — slots, subcomponents, and props the
   registry already exposes (`SelectContent`, `InputGroupInput`, `Field`,
   `DataGrid` props, form field APIs, and so on).
3. **Customize through the narrowest supported extension** — prefer targeted
   props over replacing whole UI trees.
4. **Extend `packages/ui` only when the gap is product-agnostic** — a typed prop
   or behavior any feature might need, with no domain copy or money/date rules
   baked in.
5. **Keep domain in the app** — formatters, labels, validation messages, and
   business rules live in `apps/web` or shared domain packages (`@ploutizo/utils`,
   types, validators), wired in at the usage site.

### Do not hand-roll what the library already provides

- Do not duplicate layout, accessibility, or styling that a composed primitive
  already implements (tooltips, legends, dialogs, tables, empty states, input
  group chrome).
- Do not bypass the library to talk to the underlying engine when a wrapper
  exists (for example a raw TanStack Table next to `DataGrid`).
- If the docs place a subpart in a specific tree (title inside the dialog
  header, addon after `InputGroupInput`), follow that
  structure. Siblings or parallel DOM often break sizing, focus, or theming.

### Enforced by lint

`apps/web` lint fails on:

- `ploutizo/no-raw-controls`: raw form controls, `<table>` parts, `<dialog>`,
  and `role="dialog"` on an HTML element.
- `shadcn/no-raw-colors` and `shadcn/no-arbitrary-values`, from
  [`@shadcn/lint`](https://github.com/shadcn-ui/lint): palette, `white` and
  `black` colour classes, undeclared colour tokens, and arbitrary colours,
  gradients, shadows or blurs. Use the tokens in `packages/ui/src/styles/globals.css`.
- `ploutizo/no-inline-colours`: hex or colour-function values in JSX `style`,
  `color`, `fill`, `stroke` and `stopColor`; palette, `white` and `black`
  colours in Tailwind's variable shorthand, such as `bg-(--color-red-500)`.

Test files are exempt from the rules above.

`apps/web` and `packages/ui` lint, test files included, also fails on:

- `ploutizo/no-html-entities`: HTML entities in JSX text and attributes. See
  [Interface text](#interface-text).

Every package lints with `--max-warnings 0`, so a warning fails CI.

### How to customize (in order)

| Step | When | Examples |
| ---- | ---- | -------- |
| **Usage-site props** | Default looks need small tweaks | `className`, `variant`, `size` |
| **Shared config objects** | Repeated labels, colors, keys | column defs, theme tokens (`var(--color-*)`) |
| **Library extension points** | One field or region changes | A column's `cell` renderer; not a replacement for the whole row unless the whole row is custom |
| **Fork `packages/ui`** | No hook exists; any feature could use it | New optional prop on a primitive; document the fork at the prop/site of change |
| **New app component** | Orchestration only | Wire data fetching + library pieces; no reimplemented primitive UI |

Read each component’s **types and upstream docs** before choosing a prop. Many
“custom UI” needs are satisfied by a formatter or key the library already
documents.

**Avoid the wrong extension:**

- Props that **replace an entire subtree** when you only need one part.
- **Pre-formatted domain values in data** passed to scales or geometry (strings
  instead of numbers) — format at **display edges** (axis, tooltip, cells) so
  math and library behavior stay correct.

Use the **same domain formatter** everywhere a value is shown (axis + tooltip +
grid) so the product stays consistent.

### Charts

Charts use [TanStack Charts](https://tanstack.com/charts/latest)
(`@tanstack/charts`) through `DashboardChart` in
`apps/web/src/components/dashboard/chart`. The server draws every chart in full,
and nothing may move when the browser takes over.

The server can't know a card's size, so geometry follows its box instead of being
measured:

| Concern | How |
| ------- | --- |
| Plot | `margin: 0` and `guides: false`. Lines use `renderStretchedSvg`; bars use `renderProportionalSvg`, which keeps corners and patterns unstretched |
| Axis labels | HTML placed by percentage (`xLabels`, `yAxis`), never SVG text, which would stretch |
| Label density | Container queries (`bucketLabelVisibility`, `amountLabelVisibility`), never a measurement |
| Bar thickness | Shares of the row (`categoryBarLayout`), not pixels |
| Definition | Built from props alone in `useMemo`: no `window`, clock or random values |

Product rules:

| Concern | How |
| ------- | --- |
| Tooltip | The library's `tooltip` with `portal` and structured `content`; `DashboardChart` draws it with `ChartTooltipCard`. `content` is also what a screen reader hears |
| Pointer and keyboard targets | One mark owns interaction, one point per bucket or row; wrap the others in `decorative` |
| Legend | `legend` on `DashboardChart`, only when there is a prior period. When each row has its own colour it explains the treatment (solid vs faded neutral), not a hue |
| Prior period | The current series' colour, faded (`fadedColour` in `dashboardChartColour.ts`), plus dashed (`6 4`, butt caps) for lines |
| In-progress buckets | The same fade, dotted (`0 5`, round caps) so it never reads as prior; one `FADED_OPACITY` for every de-emphasised mark |
| Missing values | `null` in data, not `0`: the line breaks, and the tooltip leaves the series out |
| Amounts and dates | Numeric in data; format in axis labels, tooltip `content` and `table` with the same formatter |
| Exact values | `table` on `DashboardChart` is required: the same figures for screen readers |
| Loading / refetch | No spinner. `placeholderData` keeps the previous chart, dimmed, until new data arrives; a skeleton only when there is none; empty state only after the fetch settles. Reference: `DashboardOverviewMetricCard` |

## Testing

- Tests exist to stop features from regressing. Don't write a test whose job is to enforce a convention or to check what a lint rule reports; put that rule in types, lint, or a checker script. Lint rules prove themselves by running on the codebase with `--max-warnings 0`, and lint fails when a test file imports ESLint or oxlint.
