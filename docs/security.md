# Accounts, storage tiers and security

The technical reference for how Skylight stores and protects logins, for developers and anyone reviewing the
code. For the plain-language version, read [`security-model.md`](./security-model.md).

Skylight signs students into Skyward with their real school login. The design follows from one constraint:
hold as few secrets as possible, and make the ones you hold useless to anyone with only the database.

## Storage tiers

| Tier                | Skyward login stored | Grades cached    | Background checks   | Notes                                                                                                         |
| ------------------- | -------------------- | ---------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| **1: Default**      | yes, encrypted       | yes, encrypted   | while a tab is open | The server can read the data only while the user is signed in.                                                |
| **2: With push on** | yes, encrypted       | yes, encrypted   | yes, on a schedule  | Adds a server-held copy of the data key so background checks can run unattended. Strictly weaker than tier 1. |

New accounts start on tier 1. Enabling push moves an account to tier 2 after a warning and a password check, and Turn off push everywhere near the bottom of Settings moves it back. The data key is rewrapped; nothing is lost or regenerated.

## Offline copy

Account users (not device-only grades) also get an encrypted copy of the last snapshot, activity and what-ifs in IndexedDB (`skylight-offline`, `lib/offlineCache.ts`), so an installed app opens offline. It is written after each successful sync and read only when the server is unreachable (a fetch error, a timeout or `navigator.onLine === false`; any HTTP reply counts as reachable).

| Part | Format                                                                                        |
| ---- | --------------------------------------------------------------------------------------------- |
| Key  | AES-GCM 256, generated on the device, `extractable: false`, stored as a `CryptoKey` in IndexedDB |
| Data | `v1.<iv>.<ct>`, AAD `offline:<username hash>:snap` or `offline:<username hash>:activity`     |

It is cleared on sign out, account delete, switching accounts, a 401 from the server, and turning on device-only grades. Writing for a different user wipes the store and makes a new key.

**What it protects against:** someone copying the browser's storage files to another machine, since the key can't be exported. **What it does not:** anything that can run code in the page (XSS, an extension) or anyone using the unlocked device can still decrypt it.

The service worker (`static/app/sw.js`) caches the app shell for offline boot: `/_app/immutable/*` cache-first, icons and the manifest stale-while-revalidate, and navigations network-first with the last `/app` HTML as the fallback. `/app` renders with `ssr = false`, so that HTML holds no user data. Nothing under `/app/api/` and no non-GET request is ever cached. Registering at scope `/` needs the `Service-Worker-Allowed: /` header from `apps/web/_headers`.

## Push device names

Each push subscription gets a short label like "Chrome on Android" (`deviceLabel` in `core/src/push/devices.ts`), derived from the User-Agent at subscribe time. The raw User-Agent is never stored. Labels live in `push_labels`, keyed by endpoint. The client device list never includes endpoints, which are capabilities: each device is identified by base64url of the first 16 bytes of SHA-256(endpoint), and removal only matches against the signed-in user's own subscriptions.

## Envelope encryption

```
PBKDF2-HMAC-SHA256(password, salt, 600 000) -> master   (six chained rounds of 100 000, since Workers caps one call there)
  HKDF(master, "auth") -> verifier   stored; checked in constant time at login
  HKDF(master, "kek")  -> KEK        never stored; exists only inside the sealed session cookie

DEK  = 32 random bytes per user
wrapUser = AES-GCM(KEK, DEK)                          stored for every account
wrapSrv  = AES-GCM(HKDF(MASTER_KEK, userId), DEK)     stored only for tier 2

credential / snapshot / activity / checkpoint blobs = AES-GCM(DEK, json, aad = "<kind>:<userId>")
```

The `checkpoint` blob exists only for tier 2. See [Sign-in checkpoints](#sign-in-checkpoints).

The snapshot also holds the newest 20 Skyward inbox rows: sender, subject and a preview of about 125 characters.
They get the same treatment as grades: encrypted under the DEK at rest.

Full messages are never stored. The rest of the inbox, a message's full text and its attachments are read from
Skyward when the user asks and passed straight to the browser, which holds rows and opened messages in tab memory
only. Attachments are streamed through unread. Opening a message counts as opening it in Skyward, so an unread
message becomes read there.

The session is a sealed cookie: AES-GCM under a key derived from `SESSION_SECRET` via HKDF, `HttpOnly`,
`SameSite=Lax`, and `Secure` with the `__Host-` prefix in production. Expiry is inside the sealed payload,
and a database row backs each session so it can be revoked on logout or password change. A session lasts
30 days and slides: once it is a day old, the next signed-in request moves both expiries 30 days out under the
same session id, so an idle session lapses after 30 days and revoking the row still ends it.

For tier 1, a stolen database alone is useless without the user's password. A stolen database plus the
server's own secrets is _still_ useless, since neither contains the KEK. For tier 2, the server can open the
DEK with `MASTER_KEK`, so someone with both the database and that secret could recover those users' Skyward
logins. That's why tier 2 is shown with a plain-language warning before it is turned on. It protects against a
database dump, not a full server compromise.

Every ciphertext is bound to its owner and kind through AAD, so rows can't be swapped between users (a test
covers this). Changing a password rewraps the same DEK and revokes every other session. Rotating
`MASTER_KEK` only touches `wrapSrv`, not user data. Dropping to tier 1 deletes the stored checkpoint. Deleting an account hard-deletes its rows in `users`,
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

## Browser-only login

A tier 1 account whose Skylight password is the same as its Skyward password can turn on browser-only login in Settings. The server then deletes the stored `credential` blob, and the browser keeps the Skyward login in `localStorage` (`skylight:local-login`) instead. There is no new column or flag: an account is in this mode exactly when it has no credential blob (`AccountService.localLogin`).

Turning it on or off verifies the Skylight password, requires tier 1, requires the Skyward password to equal the Skylight one, and runs a real Skyward login that has to hash to the account's `skyward_hash`. Turning it off stores the login again. Both are audited as `local-login-on` and `local-login-off`.

While it is on, `/app/api/sync` and the inbox routes expect `username` and `password` in the body next to `useStored`. The server checks the username against `skyward_hash`, uses the login in memory for that one request, and applies the per-IP and per-username sync limits. It is never stored or logged. Changing the password, switching to tier 2 and updating a stored login are refused (`local-login`) until the setting is off. A password reset stores the login again, which turns the mode off.

What it removes: a Skyward login at rest on the server, in any form.

What it does not remove: the server still sees the password in transit at sign-in and on every sync, so a compromised live server can still capture it. The browser copy is plain text in `localStorage`, readable by anything that can run in the page (XSS), by browser extensions, and by anyone with the device. Tier 2 can't use it, because background sync needs a stored login.

## Device-only grades

A tier 1 account can turn on device-only grades in Settings. The server sets `noStore: true` in the account's settings row (server-only: the settings route never takes it from the client) and deletes the `snapshot`, `activity` and `checkpoint` blobs. Turning it on verifies the Skylight password and requires tier 1. Turning it off verifies the password and clears the flag. Both are audited as `no-store-on` and `no-store-off`. Switching to tier 2 is refused (`no-store`) while it is on.

While it is on, `/app/api/sync` takes the browser's last snapshot as `previous` (validated server-side), diffs against it, and passes `store: false` to `syncIntoVault`, which then never reads or writes the snapshot, activity or checkpoint blobs. The browser keeps the snapshot and activity in `localStorage` (`skylight:acct-snapshot`, `skylight:acct-activity`). `/app/api/data` returns nothing because nothing is stored.

What the server still keeps: the account row (username, `skyward_hash`, salt, password verifier, tier), the user-wrapped DEK, the settings row, sessions, the audit log, and the encrypted `credential` blob unless browser-only login is also on.

What it changes in practice: very little. The stored copy was already sealed under a key only the password unwraps, so a database leak alone could not read it. The costs are that a new device or a cleared browser starts empty, activity history no longer follows the account, and push notifications can't be used. The browser copy is plain JSON in `localStorage`.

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

## Phone sign-in (QR handoff)

A signed-in browser can sign the same account in on a phone without typing anything. `POST /app/api/handoff` (session required, 20 per account per 15 minutes) makes a random 16-byte id and a random 32-byte one-time key, and returns both with the expiry. The desktop shows them as a QR code for `/app/handoff#<id>.<key>`. The key is in the URL fragment, so the browser never sends it in a request, and the phone page removes it from the address bar and history before doing anything else.

The server seals `{ sid, kek }` of the desktop session with AES-256-GCM under the one-time key, with AAD `handoff:<id hash>:<user id>`, and stores only that ciphertext, the user id, the expiry (2 minutes) and a used flag in the `handoffs` table. The row is keyed by a SHA-256 hash of the id. **The key is never stored**, so a database leak alone can't open a pending handoff.

`POST /app/api/handoff/redeem` with `{ id, key }` needs no session. It looks the row up by the id hash, refuses it if it is used or expired, decrypts with the given key, and checks that the desktop session is still live (signing out on the computer cancels a pending code). It then claims the row with a single `UPDATE ... SET used = 1, ciphertext = '' WHERE used = 0 AND expires_at > now RETURNING`, so of two redeems racing for the same code only one gets a row back. The winner gets a brand new session for the phone through the normal session path, audited as `handoff`. The emptied row stays until it expires so the desktop can read its state, and expired rows are deleted on the next create through an index on `expires_at`.

Every failure (unknown id, wrong or malformed key, used, expired, desktop signed out) returns the same generic error. Only failures count toward a per-IP limit (20 per 15 minutes), so a classroom on one school IP can all scan at once. `GET /app/api/handoff?id=` returns `waiting`, `used` or `expired` to the account that made it, and `expired` for anyone else's id, so the desktop can close the code once the phone is in.

The limit: the QR code is a bearer token for 2 minutes. Anyone who can see or photograph the screen in that window can scan it first and get a session for the account. The desktop closes the code as soon as it reads `used`, and the session it hands out can be ended like any other by changing the password.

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
signs into Skyward (resuming from the stored checkpoint when it can), diffs the result against the stored
snapshot, and saves the new snapshot, the new checkpoint and whatever changed. Any scheduler can call it: a
Cloudflare cron trigger, Vercel cron, a plain crontab. A full sign-in is about 17 subrequests and a resumed
one is 1, so the job caps users per run (20 by default) to stay inside platform limits.

Changes are written to the user's activity feed and, if enabled, pushed to their devices. They also show up
as a desktop notification if a tab happens to be open.

## Sign-in checkpoints

A full sign-in walks ClassLink, ADFS, ClassLink's IdP and Skyward's STS, about 17 requests. To avoid paying
that on every sync, Skylight keeps a **checkpoint**: the session cookies the last sync ended with, so the next
one can resume. It never contains the password or any ADFS cookie.

| Part      | Contents                                                     | Trusted for                   | Resume cost                                  |
| --------- | ------------------------------------------------------------ | ----------------------------- | -------------------------------------------- |
| Skyward   | Cookies scoped to the Skyward host, plus when they were used | 15 minutes after the last use | 1 request (validate)                         |
| ClassLink | Cookies scoped to `classlink.com`, plus when they were used  | 1 hour after the last use     | about 6 requests (IdP select, STS, validate) |

Skyward ends an idle session after about 20 minutes, so 15 minutes leaves margin. ClassLink's lifetime isn't
documented and nothing captured shows it, so an hour is a conservative guess (`CLASSLINK_TTL_MS`). A part past
its window is skipped without spending a request on it.

Resuming always falls back: Skyward session, then ClassLink session, then the stored or typed password. A
dead checkpoint never fails a sync and never counts as a wrong password. A student signing into Skyward
themselves ends Skylight's session, which shows up mid-sync as an HTTP 401. When that happens after sign-in
succeeded, the sync signs in again once from the next checkpoint down, on the same request budget, and then
gives up.

Where the checkpoint lives depends on the tier:

- **Tier 2.** Stored as the `checkpoint` blob: AES-GCM under the user's DEK with AAD
  `checkpoint:<userId>`, exactly like the stored credentials. Background runs and the user's own syncs share
  it, and every sync overwrites it. It's deleted when a sync finds the session dead, when the user drops to
  tier 1, and with the account.
- **Tier 1.** Nothing is stored. The sync response carries the checkpoint sealed with AES-GCM
  under `HKDF(SESSION_SECRET, "checkpoint")`, with an expiry one hour out inside the ciphertext. The AAD binds
  it to its owner: `checkpoint:user:<userId>`. The page holds it in
  memory, never in `localStorage` or `sessionStorage`, sends it back with the next sync (continuation runs and
  the 5-minute checks), and drops it on sign-out or when the tab closes. A blob that fails to open is ignored
  and the sync signs in from scratch.

What this adds for an attacker:

- **The database alone** holds tier-2 checkpoints as ciphertext, the same as everything else.
- **The database and `MASTER_KEK`** already open tier-2 passwords. The checkpoint adds only a Skyward session
  that is live while background checks keep running (each check every 15 minutes refreshes its idle timer)
  and a ClassLink session of unknown lifetime.
- **`SESSION_SECRET` and a sealed blob** taken from a tier-1 response would open a Skyward session
  for up to about 20 minutes after its last use and a ClassLink session for as long as ClassLink honours it.
  Neither reveals the password. Whoever holds `SESSION_SECRET` can already forge session cookies, so this is
  not a new class of compromise.

A Skyward or ClassLink session reaches what the student's own login reaches, so treat a leaked checkpoint like
a short-lived copy of the login, not like the password.

The inbox routes use the same checkpoints and the same fallback. Every tier resumes as a sync does, with one
difference for tier 2: an inbox call writes the stored checkpoint only when it minted a new session. Minting
one ends the old session anyway, and a call that reused the session writes nothing, so it can't put a stale copy
over one a background run just saved. Tier 1 gets a fresh sealed blob back with each reply.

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
