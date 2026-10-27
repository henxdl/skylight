# Reading grade data out of Skyward Qmlativ

How Skylight reads grades and attendance from Skyward once it's signed in. This is developer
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

## Request cost per sync

Cloudflare's free plan allows 50 subrequests per worker invocation, so a sync runs on a budget
(`DEFAULT_REQUEST_BUDGET`, 46) and a cold sync is split over several runs. What a run spends:

| Step             | Requests | When                                                                   |
| ---------------- | -------- | ---------------------------------------------------------------------- |
| Sign-in          | 17       | Every run (the classlink, adfs and sts chain in `docs/sso-chain.md`)   |
| Grade grid       | 3        | Every run: screen post, redirect, `GetBrowse`                          |
| Assignment list  | 4        | First sync, when the grid moved, or when the last read is an hour old  |
| Attendance       | 3 or 4   | When the last successful read is `ATTENDANCE_MAX_AGE_MS` (4 hours) old |
| Academic history | 2        | When the last sync was more than a day ago                             |
| Grade level      | 2        | When the last sync was more than a day ago, or none is saved           |
| Profile photo    | 1 or 2   | When the last sync was more than a day ago, or on an older `PHOTO_REV` |
| Grade bucket     | 3 or 5   | Per changed nine-weeks, 5 when the category weights are read too       |
| Assignment popup | 2        | Per flagged assignment, at most `MAX_DETAIL_LOOKUPS` per nine-weeks    |
| Inbox            | 3        | When the unread badge moved, or the last read is 4 hours old           |

**A quiet sync costs 20 requests: sign-in and the grid.** It is 23 when attendance is due, 3 more when
the inbox is due and 4 more when the hourly list read is due. Attendance is 4 requests only when its
legend has to be read again. The inbox runs after the buckets, so grades get the budget first.
The class schedule is not read at all. Each class's period comes from its grade grid label
(`Period 3 - Year`, read by `periodOf`). `tools/capture/src/count-requests.ts` measures these numbers
against a real account.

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

## Messages

The My Messages screen is a Vue browse, a different protocol from `GetBrowse`. Code:
`packages/core/src/skyward/messages.ts` and `packages/core/src/skyward/parse/messages.ts`.

- **Screen.** `POST /MessageCenter/Message/MyMessages`, then follow the 302. The tabs (Inbox, Sent
  Replies, Trash) are all this screen.
- **Config.** There is no `browseList` entry. The page holds
  `<div id="MyMessagesInboxList" data-skyvue="{…}">`, HTML-escaped JSON with `hashes` and `features`.
- **List.** `POST /SkySys/VueData/GetData/?w=…&p=…` with the same headers as `GetBrowse`. The form comes
  from the config: `dataSourceType`, `identifierField`, `dataSourceParameters` and
  `dataSourceParametersHash`, `dataSourceFields` and `dataSourceFieldsHash`, `filterTypeIdentifier`,
  `filterType` and `filterTypeHash`, `pagingTypeIdentifier`, `pagingType`, `pagingPage` and
  `pagingIdentifierValue`. The hashes are server-issued. Send the JSON unchanged.
- **Paging.** Infinite scroll with a page size of 20. `pagingPage=first` with a blank identifier gets the
  newest page. `pagingPage=next` with `pagingIdentifierValue` set to the last row's `MessageID` gets the rows
  after it, and works on a freshly loaded screen, so the cursor is all a later call needs. A short page ends
  the list. Syncs read only the first page. The inbox route reads up to 3 pages a call
  (`fetchMessageList`) and hands back a cursor for the rest.
- **Request cost.** Three requests for a sync: the screen post, its redirect and `GetData`
  (`MESSAGES_COST`). The inbox route adds 1 to resume the session and 1 for each extra page.
- **Unread badge.** Every page header carries
  `#MessageNotificationContainer .notificationBubble[data-count]`. The grade grid page already has it, so
  an unchanged badge skips the inbox read without spending a request.

### Reply format

`GetData` replies in columns, not rows. Each field is one array, and `$repeat` holds how many rows a
list has:

```json
{
  "values": { "$repeat": [2], "MessageID": [2, 1], "Subject": ["…", "…"] },
  "nonPageableValues": { "RecordCount": [] }
}
```

`$nullable`, when present, is a run-length mask starting with a run of nulls. It has one slot per row and
one per field in the row, and a null takes no place in its column. `expandVueData` follows Skyward's own
decoder. The inbox replies captured so far carry no mask.

| Field              | Meaning                                                           |
| ------------------ | ----------------------------------------------------------------- |
| `MessageID`        | Row id, descending                                                |
| `From`             | Sender                                                            |
| `Subject`          | Subject                                                           |
| `TruncatedContent` | First 125 characters then `...`, plain text with line breaks      |
| `CreatedTime`      | Local time with no zone, 6 or 7 fraction digits                   |
| `IsRead`           | Drives the unread dot                                             |
| `IsHighPriority`   | Priority flag                                                     |
| `HasAttachments`   | Attachment flag, the files are not in the list                    |
| `HasReplies`       | The recipient replied                                             |
| `IsHidden`         | Moved to Trash, the Inbox filter already excludes these           |
| `MessageTypeID`    | Keys the screen's icon map                                        |
| `RepliedToName`    | The account's own name on the Inbox tab. Skylight doesn't read it |

Skyward renders these as text, so Skylight does too. Upstream text never goes through `{@html}`.

### Full message

`GET /MessageCenter/Message/Details/{id}?renderType=contentOnly`. The first reply is a 302 that adds `p` and `w`,
so it costs 2 requests, and neither the screen nor a CSRF header is needed first. The page is about 26 KB. An opened
message costs 3 requests: resume the session, then those 2. `parseMessageDetail` reads it with parser events and
builds no tree.

| `data-automation-id`                      | Holds                                            |
| ----------------------------------------- | ------------------------------------------------ |
| `messageSubject`                          | Subject                                          |
| `myMessageHeaderDate`                     | `M/D/YYYY h:mm AM`, the district's local time    |
| `myMessageHeaderFrom`                     | `From: …`                                        |
| `myMessageHeaderTo`                       | `To: …`                                          |
| `myMessageHeaderNamesOfCarbonCopiedUsers` | `Cc: …`                                          |
| `messageContent`                          | The body, see below                              |

A rich text body is an iframe with the HTML in its `srcdoc`. A plain text body is a `<p>` right on the page, with `<br/>` line breaks, and most messages in a real inbox are this kind. Either way the body is staff-written, and Skyward shows the HTML kind in a sandboxed iframe. Skylight does not pass it on:
`parseMessageBody` reduces it to plain data (`BodyBlock`: paragraphs, headings, lists, quotes and text runs marked
bold, italic, underline or link) and the page builds elements from that. Only `http`, `https` and `mailto` links
survive. Scripts, styles, frames and event handlers are dropped, and images are counted but not shown.

### Attachments

Each one is an `a.AttachmentDownloadButton` on the Details page. Its `onclick` carries an attachment id, which is
not the message id, and its text is the name and size. `GET /MessageCenter/MessageMaster/AttachmentDownloadMediaMyMessages/{id}`
redirects to the same path with `mediaVerificationToken`, `p` and `w`, and that reply is the file with a
`Content-Disposition: attachment` header. That's 2 requests plus the session resume. The redirect is followed only on
Skyward's own origin. Skylight streams the file to the browser unread and always sends it as a download of type
`application/octet-stream`, so an uploaded HTML file can't run on Skylight's origin.

### Read state

**A sync or a list read never opens a message. Only an explicit open does.** The full body comes from `Details`,
and opening one is expected to mark it read in Skyward. The screen's client marks a row read locally and fetches
`Details`. It has a `MarkAsUnread` post and no mark-read post, so `Details` itself has to set the flag on the
server. This is inferred from the client code. It has not been observed, because the only test would change a real
account's state, so live checks open only messages that are already read. Skylight never calls `MarkAsUnread` or
`ToggleHidden`.
