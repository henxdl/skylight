# Security model

I wrote this to help you pick a mode. It isn't meant for developers. For key sizes, iteration counts and wire
formats, see [`docs/security.md`](./security.md). If this file ever disagrees with the code, trust the code.

Skylight signs into Skyward for you, so at some point it holds your real Skyward username and password. The
three modes below are three answers to one question: who else could open that login, and when?

## Guest mode

No account and no stored login. You type your Skyward login, Skylight uses it to fetch your grades,
and shows them to you. My server keeps no guest data afterward, other than feedback you choose to send, so
there is nothing to delete later.

Guest mode is not fully stateless, though. My server keeps short-lived rate-limit counters (about 15 minutes)
keyed by a SHA-256 hash of the username, not the username itself, and it adds anonymous daily counts for
usage statistics. Those counts are keyed by a random per-period value that is deleted at rollup.

Your password passes through my server's memory on every sign-in: guest, signup and login alike. That's
how it reaches Skyward. The guarantees here assume the deployed code matches this repository.

Guest mode keeps your last sync on your device. It caches your grades (never your password) in the
browser's local storage so the page loads faster, and my server doesn't see that copy. While the tab is open,
the page holds your password in memory and checks for new grades every 5 minutes, each check going through
my server like the first fetch. Closing the tab forgets the password.

## Tier 1: "Saved & encrypted"

You create a Skylight username and password. Your Skyward login is encrypted and stored, but the key that
decrypts it is never stored. It's rebuilt from your Skylight password each time you sign in and exists only
for that session.

**Without your Skylight password, nobody can turn the stored data back into your Skyward login, including
me.** Whoever gets the database (a leak, a stolen backup) gets ciphertext. I have no override for this in
any configuration.

The one window is while you're signed in. The key lives in your session (an encrypted cookie), which is how
my server shows you your grades. If my server were compromised badly enough to watch live sessions, the
attacker could see what you see during that time, as with any site you're logged into. It also means there's
no key around for a background job to check Skyward while you're away.

## Tier 2: "Background alerts"

Everything in tier 1, plus checks for new grades every 15 minutes and push notifications with Skylight
closed.

To check Skyward while you're signed out, my server keeps its own copy of your encryption key, locked with a
secret only my server holds. That secret is an encrypted Cloudflare secret, kept apart from the database and
the code. Your password-derived key still works exactly as in tier 1.

The trade-off is that my server can open your login when it runs a check, so tier 2 is less private than
tier 1.

Switching back to tier 1 in Settings deletes my server's copy right away. Nothing else about your account
changes. New accounts start on tier 2, and the signup and settings pages explain it before you choose.

## Side by side

|                                                | Guest | Tier 1         | Tier 2                    |
| ---------------------------------------------- | ----- | -------------- | ------------------------- |
| Skyward login stored?                          | No    | Yes, encrypted | Yes, encrypted (two ways) |
| My server can open it while you're signed out? | N/A   | No             | Yes, to run checks        |
| Database leak alone exposes your login?        | No    | No             | No                        |
| Database leak _and_ my server's secret?        | No    | No             | Yes                       |
| Background checks / push alerts                | No    | No             | Yes                       |

## What none of this protects against

Skyward is the ceiling. Anyone with your Skyward username and password can see everything Skylight shows by
signing into Skyward directly, and nothing I do on Skylight's side changes that.

Encryption also only protects data at rest on my server. Malware on your computer, a keylogger, or someone
holding your unlocked phone sees whatever you see, in any tier.

Skylight is a small open-source project I run on my own (PolyForm Noncommercial 1.0.0), with no affiliation
to Skyward, Qmlativ, or any school district. The source is the real evidence for everything here, so read
it.

Forgotten passwords follow the same split. There's no email, so you prove who you are by signing into
Skyward again. On tier 1, the old encrypted data can't be opened without the old password, so it's
discarded. On tier 2, my server's copy of the key recovers it, so a reset keeps your history.

## If you want the strongest guarantee

Use guest mode or tier 1. In both, nobody, including me, can open your stored Skyward login without your
password. Guest mode goes further and stores nothing on my server. Tier 2 is there if you want alerts, and you can go
back to tier 1 whenever you like, which deletes my server's copy of your key right away.
