# Skylight

![Skylight: live grades, what-if scores, GPA and alerts for Plano ISD Skyward](apps/web/static/og.png)

Skylight is a faster, cleaner way to check your grades in Skyward. You sign in with your normal Plano ISD
Skyward login, and Skylight shows your grades, GPA and attendance on one screen. It works on your
phone and your computer.

It's free, it's open source, and it isn't made by Skyward or Plano ISD.

**Use it at [getskylight.one](https://getskylight.one).**

## Is it safe?

Giving a website your school login should make you a little nervous. Here's what actually happens to it.

**If you make an account, your login is locked with your Skylight password.** Your Skyward login is
encrypted, and the key to unlock it is never saved anywhere. It's rebuilt from your Skylight password each
time you sign in. If someone stole the whole database, they'd get scrambled data they can't open, and I
can't open it either.

**You can keep my server from storing your login.** Turn on browser-only login in Settings and your Skyward
login stays in your browser, as long as your Skylight and Skyward passwords match. The server keeps only a
hash of your password.

**Push notifications are the one trade-off.** To check for new grades while you're away, turning on push
makes my server keep its own copy of your key, so it's less private than the default. Turn off push everywhere
near the bottom of Settings any time, which deletes that copy.

**You can check all of this yourself.** The code is public so nobody has to take these claims on faith.

**If you don't trust me, run your own copy.** You can host Skylight yourself on a free Cloudflare
account, so your login only ever touches a server you control. [`docs/deploy.md`](docs/deploy.md) walks
through it.

A few limits:

- Your password passes through my server when you sign in. That's how it reaches Skyward.
- Anyone who already has your Skyward password can see your grades in Skyward itself. Skylight can't
  change that.

For more detail:

- [`docs/security-model.md`](docs/security-model.md): the three modes compared, in plain language.
- [`docs/security.md`](docs/security.md): the technical details, enough to check every claim against the code.

## Why use it instead of Skyward?

**You open the page and your grades are there.** Signing into Skyward means going through ClassLink, a
district sign-in page, and a few redirects before you get to a menu, and then you still have to click into
each class. With a Skylight account you sign in once. After that you open the page and you're looking at
every class and every grade.

**You don't have to keep checking.** Turn on alerts and Skylight checks Skyward for you and sends a
notification as soon as a new grade posts. You can stop refreshing the gradebook and just wait for it.

**It answers "what do I need on the final?"** Type in a score you haven't gotten yet and see your new
average, without a spreadsheet.

**It shows your GPA now, not just at the end of the semester.** Skylight works out your weighted, unweighted
and rank GPA from your current grades, so you can see where you stand mid-semester and how this year
compares to past ones.

**It works properly on a phone.**

## What you get

- **Your grades, right away.** Every class and every assignment.
- **What-if scores.** Type in a score for a test or course you haven't taken and see what it does to your grade.
- **GPA.** Weighted, unweighted and ranked GPA, plus your past years.
- **Attendance.** Absences and tardies, and a warning when you're close to losing an exam exemption.
- **Alerts.** Notifications when a new grade posts, even with Skylight closed.
- **Incognito.** One tap hides your grades and GPA behind a blur, or swaps in believable fake numbers, so you
  can open Skylight around other people. Hover or tap a grade to peek at it.
- **Built for your phone too.** Phones get their own layout made for small screens, not a squeezed version
  of the desktop page. Add Skylight to your home screen and it opens like an app.
- **Themes.** 19 themes, from dark and OLED black to light, high contrast and a handful of colors.

## Screenshots

All screenshots use a made-up student and fake grades.

| Home                               | Grades                                 |
| ---------------------------------- | -------------------------------------- |
| ![Home](docs/screenshots/home.png) | ![Grades](docs/screenshots/grades.png) |

| What-if                                  | GPA                              |
| ---------------------------------------- | -------------------------------- |
| ![What-if](docs/screenshots/what-if.png) | ![GPA](docs/screenshots/gpa.png) |

| Incognito                                    | Light theme                                |
| -------------------------------------------- | ------------------------------------------ |
| ![Incognito](docs/screenshots/incognito.png) | ![Light theme](docs/screenshots/theme.png) |

## Who it's for

Plano ISD students with a Skyward login. Other districts aren't supported yet.

## For developers

Skylight is a pnpm monorepo. The web app is SvelteKit on Cloudflare Pages, with a small separate Worker that
runs the background checks.

| Folder               | What's in it                                                            |
| -------------------- | ----------------------------------------------------------------------- |
| `apps/web`           | The website, the app and its API                                        |
| `apps/cron`          | The Worker that triggers background grade checks                        |
| `packages/core`      | All the logic: Skyward sign-in and parsing, grade math, GPA, encryption |
| `packages/ports`     | The interfaces core depends on (storage, rate limiting)                 |
| `packages/adapter-*` | Implementations of those interfaces for Cloudflare, Node and SQL        |
| `tools/capture`      | A dev tool that records redacted real Skyward responses for tests       |

Run it locally:

```sh
pnpm install
pnpm dev
```

Other docs:

- [`docs/deploy.md`](docs/deploy.md): running your own copy on Cloudflare.
- [`docs/sso-chain.md`](docs/sso-chain.md): how signing into Skyward works behind the scenes.
- [`docs/qmlativ-data-access.md`](docs/qmlativ-data-access.md): how grade data is read from Skyward.

## License

Skylight Source License 1.0.0. Noncommercial use and changes for your own use are allowed. Distribution is not, and any deployment is for your personal use only, not hosted for others. See [`LICENSE`](LICENSE).

Skylight is not affiliated with Skyward, Qmlativ, or any school district.

<sub>© 2026 henxdl</sub>
