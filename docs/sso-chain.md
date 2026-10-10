# The Skyward SSO chain

How Skylight signs into Plano ISD's Skyward over plain HTTP, following the same ClassLink and district
sign-in pages a browser does. This is developer reference; you don't need it to use or host Skylight.

Implementation: `packages/core/src/skyward/auth/classlink-adfs.ts`
Tests (fixture-driven, no network): `packages/core/src/skyward/auth/classlink-adfs.test.ts`
District config: `packages/core/src/skyward/districts/plano.ts`

## Why this exists

Every public Skyward scraper targets the legacy **Family/Student Access** product on
`wsEAplus`: a `skyporthttp.w` POST returning a caret-delimited token blob
(`dwd`/`wfaacl`/`encses`/`sessionid`), then scraping `sfgradebook001.w`. None of that
applies here.

Confirmed live, anonymously:

```
GET https://skyward.iscorp.com/PlanoISDTXSky/Home/StudentAccess/Home
  -> 302 https://skyward.iscorp.com/PlanoISDTXSkySTS/Session/Signin
          ?area=Home&controller=StudentAccess&action=Home
```

The `…SkySTS` security-token service, `/{Area}/{Controller}/{Action}` routing, and
BEM-namespaced CSS identify this as **Skyward Qmlativ**, Skyward's modern ASP.NET
Core product. It sits behind a district-configured SAML identity provider (in this
case, ClassLink).

## The chain

Ten sequential round trips. Cookies carry the entire state; there is no
`Authorization` header anywhere in this flow.

```
 1. GET  tenant-management-service.classlink.io/login/v3.0/authenticate
         ?code=<tenant>&loginWith=saml
      -> 302 to ADFS idpinitiatedsignon.aspx, carrying a SAMLRequest

 2. GET  that ADFS URL
      -> HTML login form + MSISSamlRequest cookie

 3. POST credentials to the form's action, on ADFS
      -> MSISAuth cookie (issued only on a correct password)

 4. GET  the ADFS URL again, now carrying MSISAuth
      -> HTML auto-submit form containing a SAMLResponse
         (ADFS asserting identity to ClassLink)

 5. POST that SAMLResponse to ClassLink's tenant-management-service
      -> upgrades the clsession established in step 0 to authenticated

 6. GET  ClassLink IdP's module-select URL for this district's Skyward tile
      -> redirect chain down to an lpssotoken URL

 7. GET  that lpssotoken URL
      -> HTML auto-submit form containing a *second* SAMLResponse
         (ClassLink asserting identity, this time to Skyward)

 8. POST that SAMLResponse to Skyward SkySTS's AuthenticateSAMLResponse
      -> HTML auto-submit relay form + PreventSameSiteRedirect cookie

 9. POST that relay form's SAMLResponse to its own action
      -> the real session cookies, including SessionID<District>Sky

10. GET  the app's Home action, to confirm the session actually works
```

Step 0 (not numbered above, but implemented as the first request in
`#loginViaAdfs`) is an anonymous `GET` to `launchpad.classlink.com/<tenant path>`.
That's where ClassLink actually issues `clsession`, scoped with
`Domain=classlink.com`, which is what makes it valid later on `idp.classlink.com`
too. Step 5 doesn't mint a new session: it upgrades this one.

## Resuming a session

`AuthStart` is a discriminated union (`packages/core/src/skyward/session.ts`) so the
chain can start from three different places:

- `{ from: 'credentials', ... }`: the full ten-hop chain.
- `{ from: 'classlink', cookies, credentials? }`: resumes with a stored
  `clsession`, skipping steps 1–5. If it turns out to be dead (ClassLink bounces
  back to its own launchpad login instead of continuing toward Skyward's IdP token
  flow), and credentials were supplied, it falls back to the full chain
  automatically.
- `{ from: 'skyward', session, credentials? }`: resumes with a full stored
  session and just re-validates it (step 10 only), falling back the same way.

Resumed cookies are loaded with `CookieJar#loadFrom`, which preserves their original
domain/path/hostOnly scoping, not `CookieJar#set`, which always mints a fresh
host-only cookie. That distinction matters: `clsession` is
`Domain=classlink.com`-scoped. Reconstructing it as host-only for whatever
string happened to be in its `domain` field would silently narrow it back to a
single host and break the resume.

## Two traps this implementation specifically avoids

**`headers.get('set-cookie')` vs `headers.getSetCookie()`.** The former folds every
`Set-Cookie` header on a response into one comma-joined string. That becomes
unparseable the moment an `Expires=Wed, 01 Jan...` value (itself containing a comma)
is involved. `CookieJar#storeFromResponse` uses `getSetCookie()`, the only correct
way to read multiple cookies off one response.

**Validating a session by substring-matching the word "StudentAccess" in a
redirect target.** This is what the prior implementation did, and it's wrong: an
_unauthenticated_ request to `/Home/StudentAccess/Home` redirects to
`.../Session/Signin?area=Home&controller=StudentAccess&action=Home`, whose query
string contains that exact word. `ClassLinkAdfsProvider#redirectsIntoApp` instead
checks the redirect's _path prefix_ against the app path, and explicitly excludes
anything under the STS path (`appPath` and `stsPath` share a string prefix, so this
needs a real boundary check, not a bare `startsWith`).

## District configuration

Everything above is generic. Only `packages/core/src/skyward/districts/plano.ts`
is Plano-specific (ClassLink tenant code, ADFS host, IdP module selector, Skyward
host/app-path/STS-path/session-cookie-name). A second district means writing a
second config object and, if its SSO broker differs, a second `AuthProvider`
implementation. The rest of the app only ever calls `provider.authenticate()` and
`provider.validate()`.
