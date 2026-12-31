# UI library

`@ploutizo/ui` (shadcn, ReUI, and thin wrappers over libraries) is the default
toolset for product UI. This guide covers `apps/web` too.

## Compose what exists

Before you use a component, open its [shadcn/ui](https://ui.shadcn.com/docs/components)
or [ReUI](https://reui.io) page and its types here, and match the documented tree.

- **Put each part inside the root it belongs to**, in the documented order:
  `Dialog` → `DialogContent` → `DialogHeader`; `Field` → `FieldLabel` + control.
  Order and `align` affect sizing, focus and theming.
- **Use the group's own parts:** `InputGroup` + `InputGroupInput` +
  `InputGroupAddon`, not `Input` with an icon placed over it.
- **Leave the shell to the component:** borders, focus rings, disabled states,
  roles and spacing.
- **Reuse what the library has** for tooltips, legends, dialogs, tables and empty
  states. Don't build a second one by hand.
- **Use the wrapper, not the engine under it:** `DataGrid`, not a raw TanStack
  Table beside it.

## Customize, in this order

1. **Props where it's used:** `className`, `variant`, `size`.
2. **Shared config:** column definitions, theme tokens (`var(--color-*)`).
3. **An extension point for the one part that changes:** a column's `cell`, not
   the whole row.
4. **An optional prop in `packages/ui`**, only when any feature could use it.
   Explain the fork where it's made.
5. **A new app component**, to wire data to library parts.

Formatters, labels, validation messages and business rules stay in `apps/web` or
the shared domain packages.

Pass raw values to charts and tables, and format them where they are shown:
axis, tooltip, cell. Use the same formatter in each place.

Take colours from the tokens in `src/styles/globals.css`. Lint enforces that, and
the ban on raw controls, only in `apps/web`, so check both yourself here.
