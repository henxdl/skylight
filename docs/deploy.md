# Deploying your own instance

Skylight runs on Cloudflare: a Pages project (SvelteKit app + Pages Functions), a D1 database, a KV
namespace, Workers AI, and a small second Worker for the scheduled background sync. This guide assumes your
own Cloudflare account. There's no shared infrastructure, so you set all of it up yourself.

## What you're creating

| Resource             | Binding      | Purpose                                                                                                                                       |
| -------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages project        | -            | The SvelteKit app and its API routes                                                                                                          |
| Worker (`apps/cron`) | -            | Runs on a schedule; lists users due for a background check and calls the app once per user                                                    |
| D1 database          | `DB`         | Accounts, keys, encrypted blobs, push subscriptions. Tables are created on first start, no migration step needed                              |
| KV namespace         | `RATE_LIMIT` | Rate-limit counters                                                                                                                           |
| Workers AI           | `AI`         | Powers the optional, opt-in AI grade overview                                                                                                 |
| Secrets              | -            | `SESSION_SECRET`, `IDENTITY_SECRET`, `MASTER_KEK`, `CRON_SECRET`, `VAPID_*`. See [`docs/security.md`](./security.md) for what each one does |

## First-time setup

```sh
pnpm install

cd apps/web
pnpm exec wrangler d1 create skylight               # copy the returned id into wrangler.jsonc
pnpm exec wrangler kv namespace create RATE_LIMIT   # same, into wrangler.jsonc
pnpm exec wrangler pages project create skylight    # pick your own project name; it must be globally unique

pnpm secrets                                         # generates fresh secrets, prints them, writes nothing to disk
pnpm exec wrangler pages secret bulk .prod-secrets.local --project-name <your-project-name>
# then delete .prod-secrets.local locally. It's gitignored, but don't leave it lying around either

pnpm deploy:web
```

**Save the generated secrets somewhere durable (a password manager) before you move on.** They can't be
recovered if you lose them:

- Losing `MASTER_KEK` makes every tier-2 user's background-sync data unreadable until they sign in again.
- Losing `IDENTITY_SECRET` breaks password reset for every existing account.

Then the cron worker:

```sh
cd apps/cron
../web/node_modules/.bin/wrangler deploy
../web/node_modules/.bin/wrangler secret put CRON_SECRET   # same value you generated above
```

By default the cron worker reaches the app through a Cloudflare **service binding** (`APP`). That only works
when both are on the same account and the binding is configured in `apps/cron/wrangler.jsonc`. To use a
public URL instead, remove the binding and set `TARGET_URL` to your Pages app's address.

## Redeploying

```sh
pnpm deploy:web                      # build, then wrangler pages deploy
pnpm --filter @skylight/cron deploy  # cron worker (you'll rarely need this one)
```

## Request limits and syncing

Read this before filing a bug about missing data.

Cloudflare's free plan caps a single invocation at **50 subrequests** (1000 on paid). A full first sync of a
typical course load needs about 57, and signing in alone takes 17. On the free plan, if attendance,
schedule or history come back empty, this is why: they're fetched last and get cut off.

How the app handles it:

- Sync has a **request budget** (46 by default; raise `SUBREQUEST_BUDGET` on a paid plan). It fetches the
  cheap screens first, then grade detail, and stops before the ceiling.
- Whatever didn't fit is flagged `incomplete` on that snapshot. The client runs again automatically (up to
  4 passes), and each later pass **skips anything unchanged** from the last snapshot. A cold first sync
  takes two runs, and a routine refresh is one run of about 25 requests.
- The cron worker has the same ceiling but can't spread one user across invocations, so it processes **one
  student per invocation**.

## Local development

```sh
pnpm install
pnpm dev
```

Local dev never touches Cloudflare. It uses a SQLite file at `apps/web/.data/`, generates dev secrets into
`apps/web/.data/dev-secrets.json` on first run, and leaves the AI binding off, since calling it would hit
Cloudflare's real service. Set `SKYLIGHT_DEV_AI=1` to use it locally anyway.

## Gotchas

- **PBKDF2 is capped at 100,000 iterations per call on Workers** (`NotSupportedError` above that). The app
  needs 600,000 total, so it runs six chained rounds. See `packages/core/src/crypto/kdf.ts` if you change
  the KDF parameters.
- **A Worker can't call another Worker's public `*.workers.dev` URL on the same account** (Cloudflare
  returns error 1042). That's why the cron worker uses a service binding by default.
- **Workers AI models get deprecated with little warning.** If the AI overview starts failing, check the
  error first (the endpoint logs the underlying model-service message), then pick a current model with
  `wrangler ai models list`.
- The AI overview only receives course names and grades, never your name, photo or login. Its response is
  discarded if it states any number that can't be traced back to those facts (`numbersAreGrounded` in the
  source).
- The first request after a deploy or secret change can briefly 500 while the new version rolls out. Retry
  in a few seconds.

## Operating it

```sh
pnpm exec wrangler pages deployment tail --project-name <your-project-name> --format pretty
pnpm exec wrangler d1 execute skylight --remote --command "SELECT count(*) FROM users"
curl -X POST https://<your-cron-worker>.workers.dev -H "authorization: Bearer $CRON_SECRET"   # trigger the schedule manually
```

If a deploy goes bad, roll back from the Pages dashboard (Deployments → Rollback). Set `VAPID_SUBJECT` to a
real `mailto:` address you monitor, because push services use it to contact you about problems with your
subscriptions.

## Running somewhere other than Cloudflare

Only three places know about Cloudflare: `apps/web/src/lib/server/container.ts`, `svelte.config.js` and the
`wrangler.jsonc` files. To move off it, swap the SvelteKit adapter, write a new backend for the
`AccountStore` and `RateLimiter` ports (both small interfaces, see `packages/ports`), set up your own
database and cache in place of D1/KV, and point your scheduler at `POST /app/api/cron`. The separate cron
worker exists only because Pages has no native cron triggers.
