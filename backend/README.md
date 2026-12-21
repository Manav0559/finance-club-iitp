# Club API and PostgreSQL

The public site reads published entries. [Club studio](../README.md#run-the-club-through-studio) is served behind session checks from `backend/studio/`. The public static directory contains no staff dashboard. The master manages the club and wing accounts. Editors work in a single wing. Public entry points never accept an editor identity from the request body.

## Local preview

Use Node 22 or later and the pnpm version pinned at the project root. Run these commands there.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Visit [the site](http://127.0.0.1:8787/) and [the studio](http://127.0.0.1:8787/api/studio). At the first start the server writes random **local-only** login details to `backend/.data/login.json`. The PGlite database lives under `backend/.data/pg`. Both files stay outside the static site and are ignored by Git. Do not share the data directory. Use fictional registration data during development, especially in a synced workspace.

- `PORT` changes the local preview port.
- `DEV_EMAIL` and `DEV_PASSWORD` together override the local editor account.
- `DEV_DB_PATH` sets a separate PGlite path. Use `:memory:` for a temporary database. Run only one server per disk database.
- `REGISTER_LIMIT` sets the maximum registration attempts per client IP per 15 minutes. The default is 120 for shared campus networks. Each 15-minute interval allows six login attempts per email and address, 60 total logins, 360 submissions and 600 result lookups per address. Render currently shares one address bucket across visitors. Successful requests also count.

## Server configuration

Render runs `node backend/render.mjs` with `DATABASE_URL` supplied by its internal PostgreSQL service. `/healthz` checks database availability. Leaving both master credentials unset runs the Render preview in read-only mode. Configure the exact frontend origin and both credentials to enable Studio and participation. Keep the frontend and API version together. Browser calls use same-origin `/api/*` paths via the Vercel rewrite.

The Next.js route calls `createApp(pool, env)` from `api.mjs`. The function returns a Fetch handler that takes a Request and an IP address supplied by the server. Requests with no trusted address use a shared throttle bucket. Verify how the hosting proxy forwards client addresses before opening registration.

Set these server-side variables separately for each deployed environment.

| Name | Value |
| --- | --- |
| `ADMIN_EMAIL` | Master sign-in email |
| `ADMIN_PASSWORD_HASH` | Run `pnpm hash-password` interactively. Enter a unique 16–256 character password. Store only the resulting `scrypt-v1:…` string as the hash. |
| `ALLOWED_ORIGIN` | One HTTPS origin, including the scheme. The Next.js route can also use `AMPLIFY_APP_URL`. |
| `REGISTER_LIMIT` | Optional positive integer override for the registration limit |
| `UPLOAD_BUDGET_MIB` | Optional total budget for stored file payloads in MiB, default 256. Leave space for other tables and database overhead. |

Keep credentials in server secrets. Never use the local preview password on a deployed branch. The studio uses a four-hour HttpOnly, SameSite=Strict cookie scoped to `/api` with Secure on HTTPS. The API also supports explicit bearer tokens for client compatibility. Cookie mutations require the configured origin. PostgreSQL stores session fingerprints. Signing out deletes the session. Rotating the master email or hash invalidates all sessions. Wing passwords are hashed with scrypt. Editing or disabling a wing account invalidates its sessions. Deleting an account cascades to sessions and preserves wing content.

The [initial migration](../migrations/20261219093000_club.sql) creates the private `club` schema. The [wing migration](../migrations/20261219150000_wings.sql) adds the accounts, categories and submission tables. Existing entries remain club-wide, and historical event durations default to one hour until edited. Render and PGlite apply the ordered, repeatable SQL files during startup. Keep applied migrations intact and add timestamped SQL files for changes. For Amplify use the [PostgreSQL connector](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html) and [migration workflow](https://docs.aws.amazon.com/amplify/latest/userguide/backend-data.html).

For standalone Next.js testing only, the server can use `DATABASE_URL` with a pre-migrated database. The automated Docker test supplies this connection for its disposable local instance.

## Test commands

| Run from the project root | What it verifies |
| --- | --- |
| `pnpm test` | Isolated PGlite tests for session lifetime, credential rotation, rate limits, input validation, visibility, capacity, seat retention, roster privacy, check-in and deletion |
| `pnpm test:browser` | Browser checks against the in-memory database and local site assets |
| `pnpm build` then `pnpm test:postgres` | Render and Next servers and the SQL migrations on disposable PostgreSQL 17. Requires Docker and Chrome. Tests simultaneous requests for the last seat. |

PGlite serializes transactions. The separate PostgreSQL test exercises row locking with concurrent clients. After connecting a cloud environment, test a draft, publication, signup, check-in and withdrawal using fictional data there. Confirm the site origin, database permissions and session expiry before inviting students.

## Event data

Registration stores the lead’s name, normalized email, creation time, attendance flag, optional team name and size and a fingerprint of the private code. A unique event/email index prevents repeat registration with the same address. The site does not verify email ownership or send mail. Set a club retention policy before collecting real attendee details. Unpublishing an event keeps the roster private and blocks new signups. Deleting the event permanently removes its roster, submitted work, decisions and attachments.

## Files and results

- Submission and registration windows are independent. The registration code is returned only at signup for submission-enabled events or when an authorised reviewer reissues it. It travels in the `X-Receipt` header. Anyone with the code can use its privileges, so do not log that header or put codes in URLs.
- The server accepts PDF, PPT, PPTX, DOCX, XLSX, CSV, TXT, JPG, PNG and ZIP from the configured list. Participants can also supply an HTTPS link if enabled. File uploads use binary request bodies, with a per-submission limit of 1–10 MiB and up to 10 MiB for each organiser attachment. One resource and one results file can be stored per event. For large decks, enable HTTPS links and ensure reviewers can access them.
- PostgreSQL stores binary files as `bytea`. A transaction checks the total file budget before commit. This counts payload bytes only. Monitor actual disk use, exports and retention separately. Keep a backup and test restoring it before collecting real work.
- The server checks extensions and basic file signatures and serves files as attachments. No antivirus or deep document scanning is included. Treat participant files and links as untrusted. Check submissions in an isolated environment or scan them before opening. See the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- Reviewers can see submitted work, contact data and private scores. Unreleased announcements and results attachments stay off public endpoints. After release, participant codes reveal individual decisions. Only deliberately entered ranked display names appear in the generated public list. Organisers must check that their announcement, public links and published documents contain no unintended personal data.
