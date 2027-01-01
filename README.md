# ploutizo

ploutizo (Greek: "to enrich") is a personal finance tracker for households.

Local setup: see the scripts in `package.json` and `.env.example` files. Agent instructions: [AGENTS.md](AGENTS.md).

## Adding components

To add components to your app, run the following command at the root of your `web` app:

```bash
pnpm dlx shadcn@latest add button -c apps/web
```

This will place the ui components in the `packages/ui/src/components` directory. They follow the same lint rules as the rest of the code: run `pnpm lint:fix` to convert their functions to arrow functions, then `pnpm format`.

## Using components

To use the components in your app, import them from the `ui` package.

```tsx
import { Button } from "@ploutizo/ui/components/button";
```
