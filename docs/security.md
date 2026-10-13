# Accounts, storage tiers and security

The technical reference for how Skylight stores and protects logins, for developers and anyone reviewing the
code. For the plain-language version, read [`security-model.md`](./security-model.md).

Skylight signs students into Skyward with their real school login. The design follows from one constraint:
hold as few secrets as possible, and make the ones you hold useless to anyone with only the database.

## Storage tiers

| Tier                     | Skyward login stored | Grades cached    | Background checks   | Notes                                                                                                         |
| ------------------------ | -------------------- | ---------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Guest**                | no                   | this device only | while a tab is open | No account. The last sync is kept in `localStorage`, never the password, which stays in tab memory.           |
| **1: Saved & encrypted** | yes, encrypted       | yes, encrypted   | while a tab is open | The server can read the data only while the user is signed in.                                                |
| **2: Background alerts** | yes, encrypted       | yes, encrypted   | yes, on a schedule  | Adds a server-held copy of the data key so background checks can run unattended. Strictly weaker than tier 1. |

Tiers are switched in Settings. The data key is rewrapped; nothing is lost or regenerated.

## Envelope encryption

```
PBKDF2-HMAC-SHA256(password, salt, 600 000) -> master   (six chained rounds of 100 000, since Workers caps one call there)
  HKDF(master, "auth") -> verifier   stored; checked in constant time at login
  HKDF(master, "kek")  -> KEK        never stored; exists only inside the sealed session cookie

DEK  = 32 random bytes per user
wrapUser = AES-GCM(KEK, DEK)                          stored for every account
wrapSrv  = AES-GCM(HKDF(MASTER_KEK, userId), DEK)     stored only for tier 2

credential / snapshot / activity blobs = AES-GCM(DEK, json, aad = "<kind>:<userId>")
```

The session is a sealed cookie: AES-GCM under a key derived from `SESSION_SECRET` via HKDF, `HttpOnly`,
`SameSite=Lax`, and `Secure` with the `__Host-` prefix in production. Expiry is inside the sealed payload,
and a database row backs each session so it can be revoked on logout or password change. A session lasts
30 days and slides: once it is a day old, the next signed-in request moves both expiries 30 days out under the
same session id, so an idle session lapses after 30 days and revoking the row still ends it.

For tier 1, a stolen database alone is useless without the user's password. A stolen database plus the
server's own secrets is _still_ useless, since neither contains the KEK. For tier 2, the server can open the
DEK with `MASTER_KEK`, so someone with both the database and that secret could recover those users' Skyward
logins. That's why tier 2 is shown with a plain-language warning before you choose it. It protects against a
database dump, not a full server compromise.

Every ciphertext is bound to its owner and kind through AAD, so rows can't be swapped between users (a test
covers this). Changing a password rewraps the same DEK and revokes every other session. Rotating
`MASTER_KEK` only touches `wrapSrv`, not user data. Deleting an account hard-deletes its rows in `users`,
`user_keys`, `blobs`, `settings`, `sessions` and `audit_log`. Nothing is soft-deleted.

## Identity and password reset

There's no email verification. An account is verified by logging into Skyward: signup runs the real login
chain once (about ten requests) and refuses to create the account if it fails. A working school login is
better proof of identity than an inbox, and the app needs it anyway.

The account is linked to its student through `skyward_hash = HMAC-SHA256(IDENTITY_SECRET-derived key,
lowercased Skyward username)`. The raw username is never stored, and because the hash is keyed, a leaked
database can't be brute-forced offline against it. The column is `UNIQUE`, so there is one account per
student, enforced by the database.

Password reset works like signup: the user signs into Skyward again. The server finds the account by that
hash, sets the new password, revokes every session and signs the user in. What survives depends on tier,
because the data key was derived from the forgotten password:

| Tier | On reset                                                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | The old encrypted copy can't be opened, so it's discarded and rebuilt from Skyward with a fresh key. The login is stored again, but activity history is lost. |
| 2    | The server-wrapped key still opens the old data key, so nothing is lost, including activity history.                                                          |

Updating a stored Skyward login later goes through the same check. The new login has to work _and_ hash to
the account's existing value, so nobody can attach someone else's credentials to an account.

The trade-off: anyone who knows a student's Skyward login can reset their Skylight password. They could
already see everything Skylight shows by signing into Skyward, so this inherits an existing hole instead of
opening a new one. Tier 1 data is wiped on a reset rather than exposed, but Skylight's ceiling is always
Skyward's own security.

## Web Push

Notifications with the browser closed use Web Push (RFC 8030), VAPID (RFC 8292) and payload encryption
(RFC 8291), implemented on WebCrypto in `packages/core/src/push`. Tier 2 only, since the background job is
what finds the changes.

The browser subscribes with the server's public VAPID key and sends its endpoint and keys to
`/app/api/push/subscribe`. The service worker (`static/app/sw.js`, scoped to `/app/`) only shows the
notification. It has no fetch handler and caches nothing.

Each message is encrypted to the subscribing browser, so the relay (Google, Microsoft, Mozilla or Apple)
can't read it. The encryption is checked against the RFC 8291 test vector. Subscriptions are accepted only
for the real push services (`fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.push.apple.com`,
`*.notify.windows.com`), so a malicious subscription can't make the server POST to an arbitrary address.
Subscriptions the push service reports as gone (HTTP 404/410) are deleted, as are all of a user's
subscriptions when they leave tier 2 or delete their account. A failed push never fails the sync that
triggered it. This has been tested end to end through Microsoft's push service in Edge: subscribe, encrypted
delivery and display all worked.

## Abuse controls

Rate limiting goes through the `RateLimiter` port (a D1 table on Cloudflare, in-memory in dev). It covers logins per
username and per IP, signups per IP, account changes per user, and the credential-taking sync, per IP and
per Skyward username. The sync limit matters most: without it, the sync endpoint would be an open
password-guessing proxy aimed at the school's login system. Login counters are keyed by a SHA-256 hash of the username, so the raw name is never stored as a key.

Every state-changing `/app/api/*` call requires a same-origin `Origin` header plus `SameSite=Lax` cookies,
which covers CSRF. The cron endpoint is the exception and authenticates with its own bearer secret.
Response headers include a strict CSP with per-request nonces (`script-src 'self'`), `nosniff`,
`Referrer-Policy: no-referrer`, COOP, a restrictive Permissions-Policy, `frame-ancestors 'none'`, HSTS in
production, and `Cache-Control: no-store` on the API.

Error logging records only an error _kind_, never a message, since messages can carry response text that
shouldn't be logged. `packages/core/src/util/redact.ts` scrubs SAML assertions, cookies and tokens from the
capture tool's output. Login takes the same time whether or not the username exists (a key derivation always
runs) and returns one generic error either way.

## Configuration

| Name                                    | Where               | Purpose                                                                                                                                                                          |
| --------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB`                                    | D1 binding          | Accounts, keys, encrypted blobs. `store.migrate()` creates the tables on first start.                                                                                            |
| `SESSION_SECRET`                        | secret, required    | Seals session cookies. Use at least 32 random characters. Rotating it signs everyone out.                                                                                        |
| `IDENTITY_SECRET`                       | secret, recommended | Keys the Skyward-username hash (falls back to `SESSION_SECRET` if unset). Rotating it breaks password reset for every existing account, so keep it separate and stable once set. |
| `MASTER_KEK`                            | secret, optional    | Enables tier 2. Losing it makes tier-2 background data unreadable until each user signs in again.                                                                                |
| `CRON_SECRET`                           | secret, optional    | Enables `POST /app/api/cron` (send as `Authorization: Bearer <secret>`).                                                                                                         |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | secret, optional    | Enable Web Push. Changing either one invalidates every existing push subscription.                                                                                               |
| `VAPID_SUBJECT`                         | var, optional       | A `mailto:` contact address shown to push services.                                                                                                                              |

Generate all of these with `pnpm secrets` (it prints the values and writes nothing to disk), then set each
with `wrangler secret put NAME`. In local dev, any missing secret (including a VAPID pair) is generated once
into `apps/web/.data/dev-secrets.json` (gitignored), and the local database is `apps/web/.data/skylight.db`.
There's no migration history yet, so after pulling a schema change, delete that file.

## Background sync

`POST /app/api/cron` runs `runBackgroundSync`. For each tier-2 user it opens their vault with the server key,
signs into Skyward, diffs the result against the stored snapshot, and saves the new snapshot and whatever
changed. Any scheduler can call it: a Cloudflare cron trigger, Vercel cron, a plain crontab. Each user costs
about 25 subrequests, so the job caps users per run (20 by default) to stay inside platform limits.

Changes are written to the user's activity feed and, if enabled, pushed to their devices. They also show up
as a desktop notification if a tab happens to be open.

## Caching

Account lookups go through a small per-instance cache so D1 isn't read on every request. It caches three
things per user: the user row, the key wraps and the settings blob. All three hold only hashes and
ciphertext (verifier, salt, `wrapUser`, `wrapSrv`), so a cached copy is no more sensitive than the
database.

It never caches sessions, encrypted blobs, Skyward credentials or push subscriptions, so revoking a session
or opening a vault always reads the source of truth. The cache lives in instance memory with a 5-second TTL
and every write path clears it. Another instance can still serve a stale row for up to that TTL, which is
why it's short. Concurrent misses on the same key share one database read, and a read that started
before a write can't repopulate the cache with stale data afterward. Unknown users are never cached, so
probing random usernames can't fill it. Local dev skips the cache.

## Optional AI overview

The AI overview is opt-in per request. It sends course names and grades to Cloudflare Workers AI, using the
Workers AI binding in your own account. It never sends your name, photo, or login. The response is discarded
if it contains a number that cannot be traced back to the data sent.
