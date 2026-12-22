# Club API and PostgreSQL

The public site reads published entries. [Club studio](../README.md#run-the-club-through-studio) is served behind session checks from `backend/studio/`. The public static directory contains no staff dashboard. The master manages the club and wing accounts. Each user has one optional role with separate view and edit permissions for each wing. The master account is reserved. Public entry points never accept an editor identity from the request body.

## Local preview

Use Node 22 or later and the pnpm version pinned at the project root. Run these commands there.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Visit [the site](http://127.0.0.1:8787/) and [the studio](http://127.0.0.1:8787/api/studio). At the first start the server writes random **local-only** login details to `backend/.data/login.json`. The PGlite database lives under `backend/.data/pg`. Both files stay outside the static site and are ignored by Git. Do not share the data directory. Use fictional registration data during development, especially in a synced workspace.

- `PORT` changes the local preview port.
- `DEV_PASSWORD` overrides the local key for the `master` username.
- `DEV_DB_PATH` sets a separate PGlite path. Use `:memory:` for a temporary database. Run only one server per disk database.
- `REGISTER_LIMIT` sets the maximum registration attempts per client IP per 15 minutes. The default is 120 for shared campus networks. Each 15-minute interval allows six login attempts per username and address, 60 total logins, 360 submissions and 600 result lookups per address. Render currently shares one address bucket across visitors. Successful requests also count.

## Server configuration

Render runs `node backend/render.mjs` with `DATABASE_URL` supplied by its internal PostgreSQL service. `/healthz` checks database availability. Leaving the master key hash unset runs the Render preview in read-only mode. Configure the exact frontend origin and a key hash to enable Studio and participation. Keep the frontend and API version together. Browser calls use same-origin `/api/*` paths via the Vercel rewrite.

The Next.js route calls `createApp(pool, env)` from `api.mjs`. The function returns a Fetch handler that takes a Request and an IP address supplied by the server. Requests with no trusted address use a shared throttle bucket. Verify how the hosting proxy forwards client addresses before opening registration.

Set these server-side variables separately for each deployed environment.

| Name | Value |
| --- | --- |
| `MASTER_KEY_HASH` | Run `pnpm hash-password` interactively. Enter a unique 16–256 character password. Store only the resulting `scrypt-v1:…` string as the hash. |
| `ALLOWED_ORIGIN` | One HTTPS origin, including the scheme. The Next.js route can also use `AMPLIFY_APP_URL`. |
| `REGISTER_LIMIT` | Optional positive integer override for the registration limit |
| `UPLOAD_BUDGET_MIB` | Optional total budget for stored file payloads in MiB, default 256. Leave space for other tables and database overhead. |

Keep credentials in server secrets. Never use the local preview password on a deployed branch. The studio uses a four-hour HttpOnly, SameSite=Strict cookie scoped to `/api` with Secure on HTTPS. The API also supports explicit bearer tokens for client compatibility. Cookie mutations require the configured origin. PostgreSQL stores session fingerprints. Signing out deletes the session. Rotating the master hash invalidates all sessions. Wing passwords are hashed with scrypt. Editing or disabling a wing account invalidates its sessions. Deleting an account cascades to sessions and preserves wing content.

The [initial migration](../migrations/20261219093000_club.sql) creates the private `club` schema. The [wing migration](../migrations/20261219150000_wings.sql) adds the accounts, categories and submission tables. Existing entries remain club-wide, and historical event durations default to one hour until edited. Render and PGlite apply the ordered, repeatable SQL files during startup. Keep applied migrations intact and add timestamped SQL files for changes. For Amplify use the [PostgreSQL connector](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html) and [migration workflow](https://docs.aws.amazon.com/amplify/latest/userguide/backend-data.html).

The [role and recovery migration](../migrations/20261221190000_roles_recovery.sql) assigns each previous editor a unique username, preserves their wing in a named role and expires their old sessions. The master can see the previous email under **People & roles**, choose a shorter username and issue a new key. Existing password hashes are retained until changed. For master sign-in use `master`. A configured `MASTER_KEY_HASH` takes precedence over the legacy `ADMIN_PASSWORD_HASH`. Remove the legacy secret after rotation. Staff login no longer uses email. Event registration still uses it.

The server generates temporary keys on account creation and reset. The database retains only their hash. Expired keys and disabled accounts cannot sign in. Until setup is complete, only session details, password setup and sign-out are available to the member through the staff API. Editing permissions, removing a role, resetting a key or disabling an account invalidates affected sessions. The master activity feed records names, actions and subjects, without passwords, private registration codes or file bodies.

## Recovery and storage

Hidden and deleted entries are excluded by server queries, including direct file and participation endpoints. Soft deletion keeps the parent and its related records together. Replaced files, previous text and earlier submissions are held in `club.history`. Restoring a version preserves the version being replaced. File and submission history counts toward the upload budget. Database time controls the 336-hour window. Recovery ends at the cutoff. The service removes expired items on requests at most once per minute per handler and hourly on a running Render server. If the service sleeps, cleanup resumes when it wakes. A master-only permanent deletion erases the entry and all attached history immediately from the active database. Backups follow the host's retention settings.

For standalone Next.js testing only, the server can use `DATABASE_URL` with a pre-migrated database. The automated Docker test supplies this connection for its disposable local instance.

## Test commands

| Run from the project root | What it verifies |
| --- | --- |
| `pnpm test` | Isolated PGlite tests for session lifetime, credential rotation, rate limits, input validation, visibility, capacity, seat retention, roster privacy, check-in and deletion |
| `pnpm test:browser` | Browser checks against the in-memory database and local site assets |
| `pnpm build` then `pnpm test:postgres` | Render and Next servers and the SQL migrations on disposable PostgreSQL 17. Requires Docker and Chrome. Tests simultaneous requests for the last seat. |

PGlite serializes transactions. The separate PostgreSQL test exercises row locking with concurrent clients. After connecting a cloud environment, test a draft, publication, signup, check-in and withdrawal using fictional data there. Confirm the site origin, database permissions and session expiry before inviting students.

## Event data

Registration stores the lead’s name, normalized email, creation time, attendance flag, optional team name and size and a fingerprint of the private code. A unique event/email index prevents repeat registration with the same address. The site does not verify email ownership or send mail. Set a club retention policy before collecting real attendee details. Unpublishing an event keeps the roster private and blocks new signups. Trashing the event retains these records for 14 days unless the master permanently deletes it earlier.

## Files and results

- Submission and registration windows are independent. The registration code is returned only at signup for submission-enabled events or when an authorised reviewer reissues it. It travels in the `X-Receipt` header. Anyone with the code can use its privileges, so do not log that header or put codes in URLs.
- The server accepts PDF, PPT, PPTX, DOCX, XLSX, CSV, TXT, JPG, PNG and ZIP from the configured list. Participants can also supply an HTTPS link if enabled. File uploads use binary request bodies, with a per-submission limit of 1–10 MiB and up to 10 MiB for each organiser attachment. One resource and one results file can be stored per event. For large decks, enable HTTPS links and ensure reviewers can access them.
- PostgreSQL stores binary files as `bytea`. A transaction checks the total file budget before commit. This counts payload bytes only. Monitor actual disk use, exports and retention separately. Keep a backup and test restoring it before collecting real work.
- The server checks extensions and basic file signatures and serves files as attachments. No antivirus or deep document scanning is included. Treat participant files and links as untrusted. Check submissions in an isolated environment or scan them before opening. See the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- Reviewers can see submitted work, contact data and private scores. Unreleased announcements and results attachments stay off public endpoints. After release, participant codes reveal individual decisions. Only deliberately entered ranked display names appear in the generated public list. Organisers must check that their announcement, public links and published documents contain no unintended personal data.

## Invitation-only website reviews

In Club Studio, the master opens Feedback and copies the private invitation. The URL fragment contains the invitation key, which is submitted in the X-Receipt header to open the form and again to send a report. Keep links and QR codes out of public pages, repositories, screenshots and logs. Pause suspends submissions. Resume retains the same link. Replace link revokes previous copies, including printed QR codes. Anyone with a working link can submit without signing in.

Only the master can read reports, download screenshots, change status or export filtered rows to Excel. Refresh to see new reports. Resolved reports remain in PostgreSQL. Screenshots are compressed in the browser and count toward both a 32 MiB review quota and the shared upload budget. The workbook contains text and ratings with an attachment indicator, not screenshot bytes. Treat downloads as untrusted and redact identifying details before sharing. Both the form and Studio are served through the existing Vercel /api rewrite by Render. The migration preserves the current invitation on redeploy.
