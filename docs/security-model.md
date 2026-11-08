# Security model

I wrote this to help you pick a mode. It isn't meant for developers. For key sizes, iteration counts and wire
formats, see [`docs/security.md`](./security.md). If this file ever disagrees with the code, trust the code.

Skylight signs into Skyward for you, so at some point it holds your real Skyward username and password. The
three modes below are three answers to one question: who else could open that login, and when?

## Guest mode

No account and no stored login. You type your Skyward login, Skylight uses it to fetch your grades,
and shows them to you. My server keeps no guest data afterward, other than feedback you choose to send, so
there is nothing to delete later.

Guest mode is not fully stateless, though. The server keeps short-lived rate-limit counters (about 15 minutes)
keyed by a SHA-256 hash of the username, not the username itself, and it adds anonymous daily counts for
usage statistics. Those counts are keyed by a random per-period value that is deleted at rollup.

Your password passes through the server's memory on every sign-in: guest, signup and login alike. That's
how it reaches Skyward. The guarantees here assume the deployed code matches this repository.

Guest mode keeps your last sync on your device. It caches your grades (never your password) in the
browser's local storage so the page loads faster, and the server doesn't see that copy. While the tab is open,
the page holds your password in memory and checks for new grades every 5 minutes, each check going through
the server like the first fetch. Closing the tab forgets the password.

## Tier 1: the default

You create a Skylight username and password. Your Skyward login is encrypted and stored, but the key that
decrypts it is never stored. It's rebuilt from your Skylight password each time you sign in and exists only
for that session.

**Without your Skylight password, nobody can turn the stored data back into your Skyward login, including
me.** Whoever gets the database (a leak, a stolen backup) gets ciphertext. I have no override for this in
any configuration.

The one window is while you're signed in. The key lives in your session (an encrypted cookie), which is how
the server shows you your grades. A server compromised badly enough to watch live sessions could see what
you see during that time, as with any site you're logged into. It also means there's no key around for a
background job to check Skyward while you're away.

## Tier 2: with push notifications on

Everything in tier 1, plus checks for new grades every 15 minutes and push notifications with Skylight
closed.

To check Skyward while you're signed out, the server needs a way to open your login on its own. So turning
push on makes a second copy of your encryption key, locked with a secret that only the server holds. Your
password-derived key still works exactly as in tier 1.

What changes is that a database leak alone is still not enough, but a leak of the database together with
that server secret would be. The secret is stored separately from the database as an encrypted Cloudflare
secret, not in the database or the code. It also means my server can open your login when it runs a check,
since that's the whole point of the feature.

Turning push off everywhere deletes the server-held copy right away and puts you back on tier 1. Nothing else about
your account changes. New accounts start on tier 1. Tier 2 turns on when you enable push, after a warning
that explains this, and Turn off push everywhere near the bottom of Settings turns it off.

## Staying signed in to Skyward between checks

Signing into Skyward from scratch takes about 17 requests through ClassLink and your district's login page.
To skip most of that, Skylight keeps the Skyward and ClassLink session cookies from your last sync and tries
them first next time. They never include your password. If Skyward has ended the session (it does after about
20 minutes idle, or when you sign into Skyward yourself), Skylight falls back to ClassLink's session, then to
your password, and the sync carries on.

- **Guest and tier 1:** my server stores none of this. It hands the sessions back to your page locked with a
  server key, so the page can't read them, and they expire after an hour. The page keeps them in memory only
  and forgets them when you sign out or close the tab. A guest's copy only works together with the same
  Skyward username and password.
- **Tier 2:** they're stored encrypted next to your Skyward login, with the same key and the same protection.
  Because checks run every 15 minutes, the stored Skyward session usually stays live while push is on.

Someone who could open these would get a Skyward or ClassLink session, which shows what your login shows,
but not your password. For tier 2, anyone able to open them could already open your stored login.

## Browser-only login

If your Skylight password is the same as your Skyward password, tier 1 accounts can turn on browser-only login in Settings. My server then deletes your stored Skyward login, and your browser keeps it instead and sends it with each sync.

This trades one risk for another. A leaked database can no longer contain your login in any form, but the copy in your browser is plain text. Anything that can read your browser's storage can read it: an extension, a script injected into the page, or anyone using your device.

It does not hide your password from my server. The server still receives it when you sign in and on every sync, uses it for that request and doesn't keep it. A server compromised badly enough to watch live requests could capture it. Tier 2 can't use this setting, because background checks need a stored login.

## Device-only grades

Tier 1 accounts can also stop my server from keeping your grades and activity. Once it's on, the server deletes the encrypted copies and your browser keeps them instead. The server still keeps your account (username, a hash of your Skyward username, the password verifier and your wrapped key), your settings, and your encrypted Skyward login unless browser-only login is on too.

This adds almost no protection. The stored copy was already encrypted with a key only your password unlocks. In exchange, a new device or a cleared browser starts empty, your activity history stays on one device, and push notifications can't be used.

## Side by side

|                                                | Guest | Tier 1         | Tier 2                    |
| ---------------------------------------------- | ----- | -------------- | ------------------------- |
| Skyward login stored?                          | No    | Yes, encrypted | Yes, encrypted (two ways) |
| Server can decrypt it while you're signed out? | N/A   | No             | Yes, to run checks        |
| Database leak alone exposes your login?        | No    | No             | No                        |
| Database leak _and_ server secret together?    | No    | No             | Yes                       |
| Background checks / push alerts                | No    | No             | Yes                       |

## What none of this protects against

Skyward is the ceiling. Anyone with your Skyward username and password can see everything Skylight shows by
signing into Skyward directly, and nothing I do on Skylight's side changes that.

Encryption also only protects data at rest on the server. Malware on your computer, a keylogger, or someone
holding your unlocked phone sees whatever you see, in any tier.

Skylight is a small open-source project I run on my own (PolyForm Noncommercial 1.0.0), with no affiliation
to Skyward, Qmlativ, or any school district. The source is the real evidence for everything here, so read
it.

Forgotten passwords follow the same split. There's no email, so you prove who you are by signing into
Skyward again. On tier 1, the old encrypted data can't be opened without the old password, so it's
discarded. On tier 2, the server-held key recovers it, so a reset keeps your history.

## If you want the strongest guarantee

Use guest mode or tier 1. In both, nobody, including me, can open your stored Skyward login without your
password. Guest mode goes further and stores nothing. Tier 2 is there if you want push notifications, and you can go
back to tier 1 whenever you like, which deletes the server's key copy right away.
