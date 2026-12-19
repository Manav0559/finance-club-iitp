# Club API and PostgreSQL

The public site reads published entries. One club editor account can publish articles, create and close events, review registrations and mark attendance. Reports support a text body and an optional external HTTPS file link. The editor must give readers access to that linked file.

## Local preview

Use Node 22 or later and the pnpm version pinned at the project root. Run these commands there.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Visit [the site](http://127.0.0.1:8787/) and [the editor](http://127.0.0.1:8787/admin.html). At the first start the server writes random **local-only** login details to `backend/.data/login.json`. The PGlite database lives under `backend/.data/pg`. Both files stay outside the static site and are ignored by Git. Do not share the data directory. Use fictional registration data during development, especially in a synced workspace.

- `PORT` changes the local preview port.
- `DEV_EMAIL` and `DEV_PASSWORD` together override the local editor account.
- `DEV_DB_PATH` sets a separate PGlite path. Use `:memory:` for a temporary database. Run only one server per disk database.
- `REGISTER_LIMIT` sets the maximum registration attempts per client IP per 15 minutes. The default is 120 for shared campus networks. The login limit is six attempts per IP in 15 minutes. Successful requests also count.

## Server configuration

The Next.js route calls `createApp(pool, env)` from `api.mjs`. The function returns a Fetch handler that takes a Request and an IP address supplied by the server. Requests with no trusted address use a shared throttle bucket. Verify how the hosting proxy forwards client addresses before opening registration.

Set these server-side variables separately for each deployed environment.

| Name | Value |
| --- | --- |
| `ADMIN_EMAIL` | Editor sign-in email |
| `ADMIN_PASSWORD_HASH` | Run `pnpm hash-password` interactively. Enter a unique 16–256 character password. Store only the resulting `scrypt-v1:…` string as the hash. |
| `ALLOWED_ORIGIN` | One HTTPS origin, including the scheme. The Next.js route can also use `AMPLIFY_APP_URL`. |
| `REGISTER_LIMIT` | Optional positive integer override for the registration limit |

Keep credentials in server secrets. Never use the local preview password on a deployed branch. The editor sends an opaque bearer token. The database retains only the token fingerprint. A session expires after four hours and logout removes it. Rotating the email or password hash and restarting the server invalidates previous sessions.

The deployed route uses the [Amplify PostgreSQL connector](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html). The database schema lives in [the initial migration](../migrations/20261219093000_club.sql). The private schema `club` keeps the tables outside the public Data API. The server controls publication and roster access. Keep applied migrations unchanged. Add new timestamped SQL files in `migrations/` following [Amplify migration guidance](https://docs.aws.amazon.com/amplify/latest/userguide/backend-data.html). The local PGlite helper currently runs the initial migration on startup. Include future migrations in that helper when adding them.

For standalone Next.js testing only, the server can use `DATABASE_URL` with a pre-migrated database. The automated Docker test supplies this connection for its disposable local instance.

## Test commands

| Run from the project root | What it verifies |
| --- | --- |
| `pnpm test` | Isolated PGlite tests for session lifetime, credential rotation, rate limits, input validation, visibility, capacity, seat retention, roster privacy, check-in and deletion |
| `pnpm test:browser` | Browser checks against the in-memory database and local site assets |
| `pnpm build` then `pnpm test:postgres` | Production Next server and the SQL migration on disposable PostgreSQL 17. Requires Docker and Chrome. Tests simultaneous requests for the last seat. |

PGlite serializes transactions. The separate PostgreSQL test exercises row locking with concurrent clients. After connecting a cloud environment, test a draft, publication, signup, check-in and withdrawal using fictional data there. Confirm the site origin, database permissions and session expiry before inviting students.

## Event data

Registration stores a name, normalized email, creation time and attendance flag. A unique event/email index prevents repeat registration with the same address. The site does not verify email ownership or send mail. Set a club retention policy before collecting real attendee details. Unpublishing an event keeps the roster private and blocks new signups. Deleting the event permanently removes its roster.
