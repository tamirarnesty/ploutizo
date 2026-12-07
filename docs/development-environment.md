# Development environment

Guidance for local development and Cursor Cloud agents.

## Services

| Service         | Port | Start command           |
| --------------- | ---- | ----------------------- |
| Web (Vite SPA)  | 3000 | `pnpm --filter web dev` |
| API (Hono/Node) | 8080 | `pnpm --filter api dev` |

After changing `apps/web/src/pwa/logo.svg`, run `pnpm --filter web pwa:icons` to regenerate `public/pwa/` PNGs, `public/favicon.ico`, and `public/manifest.json` from `src/pwa/pwa-brand.ts`.

Both can be started together with `pnpm turbo dev` from the workspace root. Turborepo runs them concurrently.

Use `pnpm dev:host` from the repo root when a phone or tablet on the same network should open the app. `pnpm dev` stays on loopback and does not accept those origins.

Vite prints a Network URL. Open that host, for example `http://192.168.1.42:3000`. The page and the API share it: the web app is port 3000, and in dev a loopback `VITE_API_URL` is rewritten to `http://192.168.1.42:8080`. The API already listens on every interface; `dev:host` sets `ALLOW_LAN_DEV_ORIGINS=1`, which is the only switch that allows `http://<private-ipv4>:3000`. Production never sets that variable, and `NODE_ENV=production` disables it even if the variable is present. If Clerk sign-in fails, add the same origin in the Clerk dashboard.

## Required secrets (env vars)

Three `.env` files must exist — see `.env.example` in `apps/web/`, `apps/api/`, and the repo root. Key secrets:

- `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY` / `CLERK_PUBLISHABLE_KEY` — Clerk auth (cloud service, no local substitute)
- `DATABASE_URL` — Neon serverless Postgres connection string (cloud service, no local DB)
- `CLERK_WEBHOOK_SECRET` — Clerk webhook signing secret (API only)
- `APP_ENV` — deployment environment for telemetry (`local` / `preview` / `production`); do not infer from `NODE_ENV`
- `POSTHOG_PROJECT_TOKEN` — optional; when set, API OTel traces/logs export to PostHog (local still mirrors structured console output)

Without real Clerk keys both servers start but return 500 on all routes (Clerk middleware fails). Without a real `DATABASE_URL` the API cannot reach the database.

## Lint, typecheck, test, format

All commands run via Turborepo from the workspace root:

```bash
pnpm turbo lint          # ESLint across all apps/packages
pnpm turbo typecheck     # tsc --noEmit in dependency order
pnpm test                # vitest run in all apps/packages (all mocked — no secrets needed)
pnpm test:integration    # API integration tests against DATABASE_URL from apps/api/.env
pnpm turbo format:check  # Prettier check across all apps/packages
pnpm turbo format        # Prettier write + eslint --fix across all apps/packages
```

## Clerk webhook tunnel (svix)

For Clerk webhooks to reach the local API during development, run svix in a separate terminal **after** the API is started:

```bash
svix listen http://localhost:8080/webhooks/clerk
```

The Clerk dashboard webhook endpoint is set to `https://play.svix.com/in/c_DXiiPoSOVJFMDsOp1h5EKOWjg6z/`. Install the svix CLI first (`curl -sL https://github.com/svix/svix-webhooks/releases/download/v1.92.2/svix-cli-installer.sh | bash`, then add `$HOME/.svix/bin` to `PATH`).

Webhooks are only needed when testing flows that trigger Clerk events: sign-up, login/logout, org (household) creation/update, member invite/join/leave, profile/name changes, and membership role updates. The Clerk dashboard endpoint must subscribe to every event in `HANDLED_CLERK_WEBHOOK_EVENTS` (`apps/api/src/services/clerkWebhookEvents.ts`).

### Seed the `cloud-environments` Neon branch

```bash
pnpm --filter api seed:cloud-environments
```

Copy `apps/api/.env.cloud-environments.example` to `apps/api/.env.cloud-environments` and point `DATABASE_URL` at the Neon **cloud-environments** branch (direct compute URL). Clerk keys can match local dev.

Default is idempotent: it reuses Ada/Alan and the canonical `Cloud Env Seed Household`, and skips ledger writes if the fixture accounts already exist. Pass `--variant` after `--` to create a separate copy of the same fixture (`pnpm --filter api seed:cloud-environments -- --variant`). `--keep-running` leaves the API (default port 18080) and svix tunnel up.

The Homebrew `svix listen` mints a Play URL that may differ from the Clerk dashboard relay. Member rows still sync via `householdGuard` when the script authenticates as both users.

## Test credentials

Use Clerk test email mode ([docs](https://clerk.com/docs/guides/development/testing/test-emails-and-phones.md)):

- **Email:** `cursor+clerk_test@example.com`
- **Verification code:** `424242` (persistent, no real email sent)

## Gotchas

- **Node version:** Must be `>=22.22.2` (`.node-version` specifies 22.23.4). `jsdom` and `tsup` reject older 22.x releases. The API dev script uses `node --env-file=.env`, which requires Node >=20.6.
- **Package manager:** pnpm 12.14.0 (`packageManager` field). Use `corepack enable && corepack prepare pnpm@12.14.0 --activate` to match.
- **No Docker required:** All external services (Neon DB, Clerk auth) are cloud-hosted. No local containers needed.
- **Never run `npx tsc` at repo root** — it emits JS files. Always use `pnpm turbo typecheck`.
- **Lefthook pre-commit hooks** run lint, typecheck, and format:check in parallel. Installed via the `prepare` script.
- **Tests are fully mocked** — `pnpm test` runs without requiring secrets or external services.
- **Cloud agent .env creation:** Secrets are injected as environment variables. Create `apps/web/.env` and `apps/api/.env` from those env vars before starting dev servers (see `.env.example` files for required keys).
- **`drizzle-kit push` requires TTY:** Run `pnpm db:push` inside a tmux session (not piped) — it uses interactive prompts for column conflict resolution. Cannot be run non-interactively.
- **Turbo `dev` uses TUI mode:** `pnpm turbo dev` opens a terminal UI. To verify servers started, use `curl` against `localhost:3000` and `localhost:8080/health` rather than parsing turbo output.
- **PR preview databases:** `.github/workflows/pr-preview-database.yml` creates `ploutizo-pr-{N}` from staging only for ready PRs or drafts labelled `wip`. It replaces Clerk keys with `CLERK_TEST_*` (test instance) and sets `DATABASE_URL` to Neon `preview/pr-{N}`, a child of durable schema-only `preview-seed`. Drafts without `wip` delete any Railway auto-copy and get no Neon branch. Close, convert-to-draft without `wip`, and removing `wip` from a draft delete both. At 10 Neon branches the workflow fails closed and does not copy staging or keep its `DATABASE_URL` or Clerk keys. Recreate `preview-seed` (schema-only from production, load `financial_institutions` from `packages/db/drizzle/0002_financial_institution_catalog.sql`, record only production’s `drizzle.__drizzle_migrations` hashes, run remaining checkout migrations, then `pnpm --filter api seed:cloud-environments`) or re-provision a PR branch with **Actions → PR Preview Database → Run workflow**. Jobs that hold `RAILWAY_API_TOKEN`, `NEON_API_KEY`, or `CLERK_TEST_SECRET_KEY` run `.github/scripts` from the base ref. Add `RAILWAY_API_TOKEN` (account-scoped), `CLERK_TEST_SECRET_KEY`, and `CLERK_TEST_PUBLISHABLE_KEY`. Set `RAILWAY_PROJECT_ID`, `RAILWAY_API_SERVICE_ID`, and `RAILWAY_WEB_SERVICE_ID` — `NEON_PROJECT_ID` and `NEON_API_KEY` are added by the Neon integration.
- **PR preview networking:** Production publishes `ploutizo.app` and `api.ploutizo.app` only. Railway gives a PR environment a public URL when the base service has a Railway-provided domain, so those previews would otherwise deploy with no hostname, and the web build would keep production's `VITE_API_URL`. `.github/workflows/pr-preview-networking.yml` creates or reuses `ploutizo-pr-{N}` for ready or `wip` PRs after the database job succeeded for that head, sets Clerk test keys, then assigns `web-ploutizo-pr-{N}.up.railway.app` and `api-ploutizo-pr-{N}.up.railway.app`. It rebuilds web when `VITE_API_URL` or Clerk publishable keys change, and sets `VITE_API_URL` to that API only when both hostnames match. Teardown is owned by the database workflow. The web app also maps a preview page host to the matching API host at runtime. The API allowlists `https://web-ploutizo-pr-{N}.up.railway.app`.
