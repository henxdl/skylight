# Running your own copy

This guide is for anyone who wants their Skyward login to only ever touch a server they control. You don't
need to be a developer, but you will type some commands into a terminal. Plan on about 30 minutes.

When you run your own copy, the server is yours. Wherever [`security-model.md`](./security-model.md) says
"me" or "my server", read it as you.

## What you need

- A free [Cloudflare](https://dash.cloudflare.com/sign-up) account.
- [Node.js](https://nodejs.org) 22 or newer.
- [Git](https://git-scm.com), to download the code.
- A password manager, or somewhere safe to keep a few secret keys.

The free Cloudflare plan is enough for a handful of students. See [Request limits](#request-limits-and-syncing)
for what it changes.

## Step 1: download the code

```sh
git clone https://github.com/henxdl/skylight.git
cd skylight
corepack enable        # turns on pnpm, which ships with Node
pnpm install
```

## Step 2: sign into Cloudflare

```sh
cd apps/web
pnpm exec wrangler login
```

A browser window opens. Approve it, then come back to the terminal.

## Step 3: create the database

```sh
pnpm exec wrangler d1 create skylight
```

This prints a `database_id`. Open `apps/web/wrangler.jsonc` and replace the existing `database_id` with yours.
The tables are created automatically the first time the app starts.

## Step 4: create the site

Pick a name for your site. It becomes your address, `https://<name>.pages.dev`, so it has to be unique
across all of Cloudflare.

```sh
pnpm exec wrangler pages project create <name>
```

Then open `apps/web/package.json` and change both `--project-name skylight` to `--project-name <name>`.

## Step 5: generate your secret keys

Go back to the top folder of the project and generate a fresh set of keys:

```sh
cd ../..
pnpm secrets > apps/web/.prod-secrets.local
```

Open `apps/web/.prod-secrets.local` and change `VAPID_SUBJECT` to `mailto:` followed by an email address you
check. Push notification services use it to contact you if something goes wrong.

**Copy the whole file into your password manager now.** The keys can't be recovered if you lose them:

- Losing `MASTER_KEK` makes push notifications stop working for every user until they sign in again.
- Losing `IDENTITY_SECRET` breaks password reset for every existing account.

Upload them to Cloudflare, then delete the local file:

```sh
cd apps/web
pnpm exec wrangler pages secret bulk .prod-secrets.local --project-name <name>
rm .prod-secrets.local
```

[`security.md`](./security.md) explains what each key does.

## Step 6: deploy

```sh
cd ../..
pnpm deploy:web
```

Open `https://<name>.pages.dev/app`. You should see the Skylight sign-in page. The first request after a
deploy can fail for a few seconds while Cloudflare rolls out the new version, so refresh if it does.

At this point guest mode and accounts work. The next step is only needed for push notifications.

## Step 7 (optional): push notifications

Push notifications need a second small program that runs every 15 minutes and asks your site to check each
user for new grades.

Open `apps/cron/wrangler.jsonc` and set `TARGET_URL` to your site's address, with no trailing slash
(`https://<name>.pages.dev`). Then deploy it and give it the same `CRON_SECRET` from your password manager:

```sh
cd apps/cron
../web/node_modules/.bin/wrangler deploy
../web/node_modules/.bin/wrangler secret put CRON_SECRET
```

## Optional settings

- **AI overview.** The app has an opt-in AI summary of your grades, using Cloudflare Workers AI. To turn it
  off, delete the `"ai"` line from `apps/web/wrangler.jsonc`. It only ever receives course names and grades,
  never a name, photo or login, and it throws away any answer that states a number it wasn't given
  (`numbersAreGrounded` in the source).
- **Location pinning.** Both `wrangler.jsonc` files pin the app to run near Plano ISD's sign-in server
  (`dirsync.pisd.edu`). Leave it as is for Plano.
- **Service binding.** If the cron worker and the site are on the same Cloudflare account, you can add a
  service binding named `APP` to `apps/cron/wrangler.jsonc` and the worker will call the site directly
  instead of over the public internet. It still needs `TARGET_URL` set.

## Updating

Pull the latest code and deploy again. Your database and keys are kept.

```sh
git pull
pnpm install
pnpm deploy:web
pnpm --filter @skylight/cron deploy   # only if apps/cron changed
```

If an update goes wrong, roll back from the Cloudflare dashboard: your Pages project, Deployments, then
Rollback on the last good one.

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

## Platform limits

- **PBKDF2 is capped at 100,000 iterations per call on Workers** (`NotSupportedError` above that). The app
  needs 600,000 total, so it runs six chained rounds. See `packages/core/src/crypto/kdf.ts` if you change
  the KDF parameters.
- **A Worker can't call another Worker's public `*.workers.dev` URL on the same account** (Cloudflare
  returns error 1042). The cron worker calls the Pages address, which isn't affected, or a service binding.
- **Workers AI models get deprecated with little warning.** If the AI overview starts failing, check the
  error first (the endpoint logs the underlying model-service message), then pick a current model with
  `wrangler ai models list`.

## Operating it

```sh
pnpm exec wrangler pages deployment tail --project-name <name> --format pretty
pnpm exec wrangler d1 execute skylight --remote --command "SELECT count(*) FROM users"
curl -X POST https://<your-cron-worker>.workers.dev -H "authorization: Bearer $CRON_SECRET"   # trigger the schedule manually
```

## When Skylight is down

Status is worked out from real failures, so there is nothing to switch on and nothing to clean up afterward.

- **Marketing pages and the app shell stay up.** They are static. Only `/app/api/*` depends on the database.
- **API failures return a 503** with `code: "unavailable"`, a `reason` and, when it is known, a `retryAt` and a
  `Retry-After` header. Reasons are `db-quota`, `db` and `unknown`. D1's daily limits reset at 00:00 UTC, so
  `db-quota` computes its return time from that rule. The other reasons have no estimate.
- **`GET /app/api/status`** returns `{ ok, reason?, retryAt?, notice? }` and doesn't need the app's services. It
  reads one row from `users`, at most every 30 seconds per isolate. D1 lets a query that reads no rows through
  while the read limit is in force, so `SELECT 1` or a lookup that matches nothing would not detect that block.
  Enforcement also has short gaps where reads succeed, so a `db-quota` failure holds for five minutes after the
  last failed read or the reset time, whichever comes first, and a passing read doesn't end it. The check can't see
  a block on writes alone, so it also reports any failure a real request hit in the same isolate, for 60 seconds
  or for the `db-quota` hold. Isolates don't share this, and a new isolate that starts in a gap can report
  `ok: true`, so treat a single `ok: true` as a hint. `/app/api/auth/me` remains the main signal for the app.
- **The app** shows the outage on the sign-in pages and in place of the dashboard. Anyone with data already on
  screen keeps it, with a small banner, and syncing pauses. It retries by itself and clears the message on the
  next success. With a known return time, clients spread their retries over the three minutes after it.

### Posting a notice

The `NOTICE` variable shows a plain text banner to everyone, whether or not anything is failing. It needs no code
change. Add it in the Cloudflare dashboard under your Pages project, Settings, Variables and Secrets, for the
Production environment, or from a terminal:

```sh
cd apps/web
pnpm exec wrangler pages secret put NOTICE --project-name <name>
```

**A change applies from the next deployment.** Cloudflare's docs say to redeploy after changing bindings and to
set secrets before the deployment that uses them. Projects deployed with `wrangler pages deploy` have no Retry
button, so run `pnpm deploy:web` again. The same goes for clearing a notice.

To make a notice clear itself, start the value with an ISO time and a pipe. Past that time it is ignored, with no
redeploy:

```text
2030-01-01T06:00Z|Skyward is down for maintenance tonight.
```

Notices are capped at 300 characters and shown as plain text.

## Running somewhere other than Cloudflare

Only three places know about Cloudflare: `apps/web/src/lib/server/container.ts`, `svelte.config.js` and the
`wrangler.jsonc` files. To move off it, swap the SvelteKit adapter, write a new backend for the
`AccountStore` and `RateLimiter` ports (both small interfaces, see `packages/ports`), set up your own
database in place of D1, and point your scheduler at `POST /app/api/cron`. The separate cron worker exists
only because Pages has no native cron triggers.
