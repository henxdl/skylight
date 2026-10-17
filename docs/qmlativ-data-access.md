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

## Assignment list

The student assignment list shows every assignment in every class on one screen, so it can stand in
for opening each grade bucket. Code: `packages/core/src/skyward/assignment-list.ts` and
`packages/core/src/skyward/parse/assignment-list.ts`.

- **Screen.** `POST /Gradebook/StudentAssignment/StudentAccessAssignmentList`, then follow the 302.
  It needs no student id, unlike the grade grid's drill-downs.
- **Browses.** The page carries three grid configs: `StudentUpcomingAssignments-…`,
  `StudentMissingAssignments-…` and `StudentPastAssignments-…`, all served by
  `/Gradebook/Assignment/GetBrowse`. Skylight fetches only past and upcoming. Overdue work already
  appears in past, so the missing grid adds nothing.
- **Request cost.** Four requests: the screen post, its redirect, and two browses
  (`ASSIGNMENT_LIST_COST`).

### Columns

Each data cell is `<td id="{browse}_row{r}_col{c}" data-field-value="…">`. Columns are mapped by the
header's `data-field-name` and `data-column-index`, so a reordered grid still parses. The captured
layout, used only when the header is missing:

| Col | `data-field-name` (suffix)     | Meaning                                                                   |
| --- | ------------------------------ | ------------------------------------------------------------------------- |
| 0   | `DueDate`                      | ISO date and time, e.g. `2026-10-26T00:00:00.0000000`                     |
| 1   | `…AttachmentCount`             | Holds `<a id="AttachmentDisplay-{id}" data-id="{id}">`, the assignment id |
| 2   | `Name`                         | Assignment name                                                           |
| 3   | `…CourseOrTransferDescription` | Course description                                                        |
| 4   | `Section.Code`                 | Section code                                                              |
| 5   | `…StaffNameToUse`              | Teacher                                                                   |
| 6   | `Category.Description`         | Category                                                                  |
| 8   | `…PointsEarned`                | Points earned, blank when ungraded, non-numeric text is kept raw          |
| 9   | `CecsSafeMaxScoreDisplay`      | Max score                                                                 |
| 10  | `CecsSafeWeightDisplay`        | Per-assignment weight multiplier, not the category weight                 |
| 11  | `…AttemptCountDisplay`         | Carries `data-StudentSectionID`, blank on some rows                       |

Column 7 is a grades column the screen hides (`RenderGradesColumn: "False"` in the browse config). The grid also renders a frozen copy of the first
four columns after the main body, so each of those cells appears twice. The first copy is used.

Parsing is a single linear scan over the `td` tags rather than a DOM build. The past grid is about
half a megabyte by late October and keeps growing, and a full parse of it cost far more worker CPU
than the scan.

### Filter caveat

The screen has a "Filter By" selector,
`<sky-filteroptionselector data-name="DateRangeModeAssignment" data-selected="…">`, with the values
`Current` (current term) and `AllYear`. The choice is stored per account and decides what the
browses return. **Skylight never changes it.** It reports the value it found
(`AssignmentList.filter`), so a caller seeing `Current` knows earlier terms are not in the list.
