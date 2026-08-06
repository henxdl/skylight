# Skylight

Skylight is an unofficial grade tracker for Skyward. You give it your school login and it signs in
for you, then shows your grades, GPA, attendance and schedule in a faster interface than the portal. It also
has GPA what-if calculations, exam-exemption tracking, and optional background checks that send push-notifications you when a
grade changes.

## Why this is open source

Skylight requires your actual school login, and that login can see everything about a student. This is a scary thing to
take on faith, so the source is public. You can check how the login is handled, what gets encrypted and how, what the person running an instance could do even with
full database access, and where the guarantees change between modes.

If you'd rather not read the code, read these:

- **[`docs/security-model.md`](docs/security-model.md)**: what each mode protects.
- **[`docs/security.md`](docs/security.md)**: the engineering detail (key derivation, encryption, sessions, rate limiting), enough to check the claims against the code.

## What it does

- Grades, GPA (including rank-eligible and unweighted views), and a what-if calculator
- Attendance tracking, including exam-exemption risk for the courses it applies to
- Schedule and class detail, taken from the same portal data the school shows you
- Optional background sync: tier-2 accounts are checked on a schedule and notified (push or in-app) when
  something changes, with no tab left open
- A guest mode that stores nothing on the server, for anyone who doesn't want an account

## How it's built

A pnpm workspace monorepo:

- **`apps/web`**: the SvelteKit app and its API, deployed as Cloudflare Pages + Pages Functions.
- **`apps/cron`**: a small separate Worker that runs the scheduled background sync (Pages has no native cron
  triggers).
- **`packages/core`**: the logic. Skyward auth and parsing, GPA/grade calculation, encryption, push and rate
  limiting, written against small interfaces (ports) instead of Cloudflare or Node APIs directly.
- **`packages/adapter-cloudflare`**, **`packages/adapter-node`**, **`packages/adapter-sql`**: implementations
  of those ports, so the core isn't tied to one platform.
- **`packages/ports`**: the interfaces (`AccountStore`, `RateLimiter`, etc.).
- **`tools/capture`**: a dev tool that signs into a real district portal and records redacted fixtures, so
  the parsing code was built against real data.

[`docs/sso-chain.md`](docs/sso-chain.md) covers how the Skyward authentication chain works, and
[`docs/qmlativ-data-access.md`](docs/qmlativ-data-access.md) covers how grade data is pulled from the portal.

## Running your own instance

[`docs/deploy.md`](docs/deploy.md) has the full setup: the Cloudflare resources to create, the secrets to
generate, and the request-limit quirks of the free plan.

For local development:

```sh
pnpm install
pnpm dev
```

## License

PolyForm Noncommercial 1.0.0. See [`LICENSE`](LICENSE).

Skylight is not affiliated with Skyward, Qmlativ, or any school district. It's an independent client built
against portal behavior that anyone with a student login can observe.
