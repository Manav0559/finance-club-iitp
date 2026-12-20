# Finance Club, IIT Patna

The public site, searchable roadmap, publications, event registration and club editor run on one origin. The landing page uses the club's 3D candlestick mark, independently animated glass cubes and a reduced-motion mode. A theme switch works across pages.

## Temporary Vercel and Render deployment

Use branch `codex/vercel-render-deploy`. The Render blueprint in [render.yaml](render.yaml) runs the API on Node 24 with a private PostgreSQL 17 database in Singapore. The service checks the idempotent initial schema at startup. Deploy new backend commits manually on Render. Check [database readiness](https://iitp-finance-club-api.onrender.com/healthz) and [public entries](https://iitp-finance-club-api.onrender.com/api/posts).

Vercel serves the files built by `node scripts/vercel.mjs`. [vercel.json](vercel.json) routes `/api/*` to that Render service and sets response headers. For a standalone dashboard or CLI upload, run `node scripts/vercel.mjs --folder` and upload only the generated public directory with its routing config. Rebuild and redeploy it after frontend changes. Check that `/api/posts` returns JSON on the Vercel domain.

The preview is read-only while both editor variables are absent. To enable publishing and registration, set `ALLOWED_ORIGIN` to the exact public Vercel HTTPS origin, then supply `ADMIN_EMAIL` and `ADMIN_PASSWORD_HASH` on Render and redeploy. Generate a fresh hash with `pnpm hash-password`. The service uses shared throttling across visitors until trusted client address forwarding is configured. Verify login and capacity with fictional data before inviting attendees.

[Free Render PostgreSQL expires after 30 days](https://render.com/docs/free#30-day-limit). Export any data worth keeping before expiry. Free API instances also sleep when idle. The static archive remains available during startup.


## Run on this computer

Use Node.js 24 and pnpm 11.25.0. From the project folder, install once and start the preview.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the home page](http://127.0.0.1:8787/), [publications](http://127.0.0.1:8787/club.html), [events](http://127.0.0.1:8787/club.html?type=event) or [club admin](http://127.0.0.1:8787/admin.html). On Windows, `./preview.ps1` starts the installed preview in the background and prints its process ID. Only run one instance per database.

The first launch creates a random local password. Open `backend/.data/login.json` on your own computer for the email and password. Never copy that password into AWS. This workspace may sync to OneDrive, so use fictional attendee information for testing. The on-disk local PostgreSQL engine is PGlite. Development data stays separate from Amplify.

## Publish a club update

1. Sign in to **Club admin** and select **New entry**.
2. Choose Blog, Write-up, Report or Event. Add an author, title, short summary and body. Use blank lines between paragraphs. A line starting with `## ` after a blank line creates a section heading. You can link to a publicly readable HTTPS resource, such as a PDF.
3. For an event, enter the venue, capacity and start time in India Standard Time. Enable registration if you want to collect names and email addresses. Registration closes at the start time, at capacity or when you turn it off.
4. **Preview** shows the article. **Save draft** keeps it private. **Publish** makes it visible on the site. The three most recently created published entries also appear on the home page.
5. Select **Attendance** beside an event to find a participant, check them in or undo a mistake. Use **Refresh list** to fetch new signups. Moving an entry to drafts preserves its roster. Deleting the event also deletes its roster.

One editor account is supported. Sessions last four hours and live in browser memory. Save drafts before reloading, leaving the page or stepping away. The site does not send emails, verify attendees' email ownership or store uploaded files.

## Verify locally

| Command | What it covers |
| --- | --- |
| `pnpm test` | Nine API and database checks including session expiry, access control, draft visibility and event rules |
| `pnpm test:browser` | Chrome, Playwright and axe checks across light and dark themes, phone and desktop layouts, keyboard navigation, reduced motion and editor workflows |
| `pnpm build` then `pnpm test:postgres` | Production server against an isolated Docker PostgreSQL 17 instance, including concurrent bookings for one seat |
| `pnpm run build:amplify` | AWS adapter, deployment manifest, static assets and server bundle under `.amplify/` |
| `pnpm audit --prod` | Published npm advisories for production dependencies |

The browser checks need Chrome or a `CHROME_PATH` executable. The Docker test creates its own short-lived database. It does not use the preview's data or any external database.

## Optional AWS deployment

Use **AWS Amplify Gen 3 Basic**. [AWS pricing](https://aws.amazon.com/amplify/pricing/) lists hosting and a serverless PostgreSQL backend together on Basic. At the time of preparation, Basic includes 1 GB per database and 100 backend capacity-unit hours per month per backend. Basic pauses resources at applicable limits. [AWS documents a separate pause after seven idle days](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-backend.html). Confirm the account, region, current plan and allowances before launch. This project does not provision RDS, a separate API Gateway or S3 upload bucket.

1. Use a clean source checkout with the root `amplify.jsonc`, lockfile and `migrations/`. Leave out dependencies, local data, secrets, logs and generated output. Use current AWS CLI v2 with `aws amplifygen3 help` available. Sign in with a club-authorized profile. Follow the [full-stack setup](https://docs.aws.amazon.com/amplify/latest/userguide/backend-add-remove.html). This project already includes the full-stack config.
2. Create a **preview** deployment using `aws amplifygen3 deploy --env preview`. This applies SQL before building and creates an isolated backend. The API returns 503 until the editor settings are supplied. The static page and archive remain available. The [server connector](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html) uses the environment role for short-lived database credentials. Verify the permissions for AWS Sign-In and access to that backend branch. Do not set a production DATABASE_URL.
3. In the Amplify environment settings, set `ADMIN_EMAIL` and the secret `ADMIN_PASSWORD_HASH`. Run `node backend/hash-password.mjs` in a terminal to generate a hash from a unique password. Store only the hash as a runtime secret. See [AWS environment settings](https://docs.aws.amazon.com/amplify/latest/userguide/environment-variables.html). Do not prefix secrets with NEXT_PUBLIC_. The generated production origin is detected automatically. For a custom domain, set `ALLOWED_ORIGIN` to the exact HTTPS origin without a trailing slash. A preview uses its own host unless overridden.
4. Redeploy preview and verify sign-in, draft visibility, a test booking and attendance. Verify client address forwarding and the registration limit on campus Wi-Fi. Check all scheduled events, credits and coordinator review notes in the inherited content. The original landing page and roadmap retain their noindex tags for review. Remove the two public noindex tags when approved for indexing.
5. Set separate production admin values and run `aws amplifygen3 deploy --env production` only when ready to publish. Check `aws amplifygen3 migration list --env production`. Preview data does not transfer to production. Verify the live sign-in and public site before collecting student information. Set an attendance data retention and backup policy. Basic does not include point-in-time recovery.

Build locally from source. The Windows-generated `.amplify/` directory is for inspection. The configured cloud build produces its own platform-specific output. [Backend notes](backend/README.md) describe the API, persistence and operational limits.

## Maintain the site

- Edit the long-lived club archive in `finance/index.html` and `finance/club-page.js`. New posts and events are managed through the editor. Archive entries adapted from prior club content and roadmap material are read-only.
- Edit the roadmap in `finance/roadmap-data.js`, then run `node src/build-roadmap.js`. Rebuild the 3D scene with `pnpm build:scene` after changing `src/scene.js` or `src/hall.js`.
- The club's source photographs, credits, QuantConnect data and vendor licenses are retained. See [the original project credits](https://github.com/Manav0559/finance-club-iitp/blob/794d5678677adb08c8f7b0c013055f64244f4b42/README.md#credits). Some historical claims were marked for club review. This rebuild does not independently verify them.
