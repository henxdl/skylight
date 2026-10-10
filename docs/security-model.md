# Security model

This is for picking a mode, not for developers. For key sizes, iteration counts and wire formats, see
[`docs/security.md`](./security.md). If this file ever disagrees with the code, trust the code.

Skylight signs into Skyward for you, so at some point it holds your real Skyward username and password. The
three modes below are three answers to one question: who else could open that login, and when?

## Guest mode

No account and no stored login. You type your Skyward login, Skylight uses it once to fetch your grades,
and shows them to you. The server keeps no guest data afterward, so there is nothing to delete later.

Guest mode is not fully stateless, though. The server keeps short-lived rate-limit counters (about 15 minutes)
keyed by a SHA-256 hash of the username, not the username itself, and it adds anonymous daily counts for
usage statistics. Those counts are keyed by a random per-period value that is deleted at rollup.

Your password passes through the server's memory on every sign-in: guest, signup and login alike. The
guarantees here assume the deployed code matches this repository, since the server is what
handles the password.

"Remember this device" is a choice about your device, not the server. It caches your grades (never your
password) in the browser's local storage so the page loads faster. That data stays on the device, and the
server doesn't see it again after the first fetch.

## Tier 1: "Saved & encrypted"

You create a Skylight username and password. Your Skyward login is encrypted and stored, but the key that
decrypts it is never stored. It's rebuilt from your Skylight password each time you sign in and exists only
for that session.

This is where the operator's guarantee is strongest. Whoever gets the database (a leak, a stolen backup, a
rogue employee) gets ciphertext. Without your Skylight password, nobody can turn it back into your Skyward
login, including the person running the server. There is no operator override under any configuration.

The limit is while you're signed in. The key lives in your session (an encrypted cookie), which is how the
server shows you your grades. A server compromised badly enough to watch live sessions could see what you
see during that time, as with any site you're logged into. It also means no key is lying around for a
background job to check Skyward while you're away.

## Tier 2: "Background alerts"

Everything in tier 1, plus scheduled checks for new grades and push notifications with Skylight closed. This
is the one mode with a real trade-off.

Checking Skyward every 15 minutes with nobody signed in means something has to be able to open your login
unattended. So a second copy of your encryption key is created and locked with a secret that only the server
holds. It isn't derived from your password. The background job uses that copy. Your password-derived key
still works as in tier 1, and the server-held copy is an addition.

In practice: someone who got both the database and that server-side secret could decrypt tier 2 users'
logins without a password. In tier 1, having the database gets them nothing. The operator's server is also
able to decrypt your login at any time, signed in or not. Background checks need that capability, so the two
can't be separated.

Turning background alerts off deletes the server-held key copy immediately and puts you back to tier 1's
guarantee. The two copies are independent, so nothing else about your account changes. Tier 2 is opt-in
because it weakens what the encryption alone guarantees in exchange for a feature. Neither choice is
"correct". The signup and settings pages show you the trade-off before you choose.

## Side by side

|                                                | Guest | Tier 1         | Tier 2                    |
| ---------------------------------------------- | ----- | -------------- | ------------------------- |
| Skyward login stored?                          | No    | Yes, encrypted | Yes, encrypted (two ways) |
| Server can decrypt it while you're signed out? | N/A   | No             | Yes, by design            |
| Database leak alone exposes your login?        | No    | No             | No                        |
| Database leak _and_ server secret together?    | No    | No             | Yes                       |
| Background checks / push alerts                | No    | No             | Yes                       |

## What none of this protects against

Skyward is the ceiling. Anyone with your Skyward username and password can see everything Skylight shows by
signing into Skyward directly, and nothing on Skylight's side changes that.

Encryption also only protects data at rest on the server. Malware on your computer, a keylogger, or someone
holding your unlocked phone sees whatever you see, in any tier.

This hasn't been independently audited. Skylight is a small open-source project (PolyForm Noncommercial 1.0.0) with no
affiliation to Skyward, Qmlativ, or any school district. The source is the real evidence for everything here,
so read it.

Forgotten passwords hit the same trade-off. There's no email, so identity is proven by signing into Skyward
again. On tier 1, the old encrypted data can't be opened without the old password, so it's discarded. On
tier 2, the server-held key recovers it, so a reset keeps your history.

## If you want the strongest guarantee

Use guest mode or tier 1. In both, nobody (including whoever runs the server) can open your stored Skyward
login without your password. Guest mode goes further and stores nothing. Move to tier 2 only if background
alerts are worth extending that trust to the operator. You can go back to tier 1 whenever you like, which
deletes the server's key copy right away.

Every mode still asks you to trust that the server runs the code in this repository, since your password
passes through it at sign-in. If you don't want to trust the operator at all, run your own copy and be the
operator yourself. [`deploy.md`](./deploy.md) walks through it on a free Cloudflare account.
