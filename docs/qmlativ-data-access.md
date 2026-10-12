# Reading grade data out of Skyward Qmlativ

How Skylight reads grades, attendance and schedules from Skyward once it's signed in. This is developer
reference; you don't need it to use or host Skylight.

Plain HTTP is enough: no browser, no jsdom, no JS execution, no Cloudflare-hostile dependency. Working
reference: `tools/capture/src/get-browse.ts`.

## How it works

Once authenticated (`docs/sso-chain.md`), each screen is two calls:

1. **Navigate.** `POST /{app}/{Module}/{Object}/{Screen}` (e.g. `/Grading/StudentSection/StudentAccess`),
   follow the 302. The landing page URL carries a page-instance pair `?w=…&p=…` (`w` = window,
   `p` = page load). The HTML carries everything else needed.
2. **Fetch the data grid.** The table is not in the landing HTML. The page's own JS fires
   `POST /{routeModule}/{routeObject}/GetBrowse?w=…&p=…` and gets `{"html": "<table…>"}`, a
   JSON-wrapped HTML fragment. Our existing `htmlparser2` + `css-select` tooling parses it.
   Confirmed real content: course names (`data-coursedescription`), per-period grades under
   `NW1 NW2 SE1 S1 NW3 NW4 SE2 S2 FIN`, and per-cell drill-down links
   (`Gradebook/ProgressReport/GradeBucketBreakdownStudentAccess`) into category/assignment detail.

### What `GetBrowse` needs

- **`X-CSRF-TOKEN` = the page's `sessionGuidHash`.** Read straight out of the bundle:
  `e.headers["X-CSRF-TOKEN"] = le`, with `le = skyward.global.sessionGuidHash`. It is server-issued
  data embedded in the landing HTML (regex `sessionGuidHash["']?\s*[:=]\s*["']([^"']+)`). It is
  **not** a cookie and **not** a random client nonce. This single value was the entire gate.
- `X-Requested-With: XMLHttpRequest`, `Accept: application/json, text/javascript, */*; q=0.01`,
  `Content-Type: application/x-www-form-urlencoded; charset=UTF-8`, `Referer` = the landing URL.
  No `Upgrade-Insecure-Requests` (navigation-only).
- **The form body** (~55 fields): the page embeds each grid's config as
  `skyward.browse.browseList['StudentGrades-…'] = { … }`. Serialise its properties the way
  Skyward's jQuery would (booleans as `true`/`false`, objects via `JSON.stringify`, absent as `''`,
  plus `timestamp = Date.now()`). `requestDataHash` / `queryParameterDataHash` are server-issued
  values in that config. Copy them verbatim. Verified byte-identical to what Skyward's own client
  sends (same session, character-for-character, modulo `timestamp`).
- Cookies: only Skyward's own three (`SessionID…`, `LoginHistoryIdentifier-…`, `PreventSameSiteRedirect`).
