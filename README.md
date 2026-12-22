# Finance Club, IIT Patna

The public site, searchable roadmap, publications, event registration and club editor run on one origin. The landing page uses the club's 3D candlestick mark, independently animated glass cubes and a reduced-motion mode. A theme switch works across pages.

## Review this change

Use `abhav-admin-studio` for review. Run the local preview below against disposable data. The studio entry point is `/api/studio`. There is no public navigation link, static panel or public registration for editors. Only the sign-in page and its sign-in script are available before authentication. Bookmark the direct URL for staff.

A cloud preview needs a matching backend. The existing [Vercel rewrite](vercel.json) targets the current Render API. For an isolated preview, use a separate PostgreSQL database, run this branch on a preview service, point that preview's rewrite at it, and set the server's `ALLOWED_ORIGIN` to the exact preview URL. Verify both halves there with fictional accounts. Never test changes against the production roster.

## Temporary Vercel and Render deployment

The current blueprint tracks `codex/vercel-render-deploy`. The Render blueprint in [render.yaml](render.yaml) runs the API on Node 24 with a private PostgreSQL 17 database in Singapore. The server applies SQL in [migrations](migrations) on startup. Back up PostgreSQL before upgrading. To roll out after review, update that branch, deploy the API manually on Render, check readiness and then publish the corresponding Vercel build. Keep the existing database and master settings. Check [database readiness](https://iitp-finance-club-api.onrender.com/healthz) and [public entries](https://iitp-finance-club-api.onrender.com/api/posts).

Vercel serves the files built by `node scripts/vercel.mjs`. [vercel.json](vercel.json) routes `/api/*` to that Render service and sets response headers. For a standalone dashboard or CLI upload, run `node scripts/vercel.mjs --folder` and upload only the generated public directory with its routing config. Rebuild and redeploy it after frontend changes. Check that `/api/posts` returns JSON on the Vercel domain.

The preview is read-only without a master key hash. To enable publishing and registration, set `ALLOWED_ORIGIN` to the exact public Vercel HTTPS origin, then supply `MASTER_KEY_HASH` on Render and redeploy. Existing deployments can continue using `ADMIN_PASSWORD_HASH` until rotation. The only master username is `master`. Generate a fresh hash with `pnpm hash-password`. The service uses shared throttling across visitors until trusted client address forwarding is configured. Verify login and capacity with fictional data before inviting attendees.

[Free Render PostgreSQL expires after 30 days](https://render.com/docs/free#30-day-limit). Export any data worth keeping before expiry. Free API instances also sleep when idle. The static archive remains available during startup.


## Run on this computer

Use Node.js 24 and pnpm 11.25.0. From the project folder, install once and start the preview.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the home page](http://127.0.0.1:8787/), [publications](http://127.0.0.1:8787/club.html), [events](http://127.0.0.1:8787/club.html?type=event) or [Club studio](http://127.0.0.1:8787/api/studio). On Windows, `./preview.ps1` starts the installed preview in the background on [port 8791](http://127.0.0.1:8791/api/studio) and prints its process ID. Only run one instance per database.

The first launch creates a random local password. Open `backend/.data/login.json` on your own computer for the master username and local key. Keep the local password off deployed services. This workspace may sync to OneDrive, so use fictional attendee information for testing. The on-disk local PostgreSQL engine is PGlite. Development data stays separate from Amplify.

## Run the club through Studio

### Accounts and permissions

1. Sign in as `master` using the private master key. Only this account manages staff, assigns club-wide entries, transfers work between wings and controls recovery. Keep the master key private.
2. Open **People & roles → New role**. Give the role a name and choose a permission for each wing. For example, a programme lead could edit Investing and Product Management, view Consulting and have no Marketing & Design access.
3. Select **Add person**, pick a username, assign a role or leave it blank, and enable the account. Share only that person’s username and temporary key through a private channel. The key appears once, expires after 48 hours and must be replaced with a personal password before the member can access club data.
4. Use **Edit access** to change the role, disable an account or issue a replacement key. **Sign out all** ends that person’s sessions. Editing or removing a role signs out all affected members. A removed role leaves its accounts without wing access. For annual handovers, disable departing accounts, create new ones for incoming members and rotate the server key if the master changes.

| Per-wing permission | What the person can do |
| --- | --- |
| No access | See public content on the website. No staff access in this wing. |
| View | Browse and preview the wing’s entries, including drafts and hidden material. No roster, submissions or changes. |
| Edit | Publish, edit, hide, manage attendance, review submissions and move the wing’s entries to trash. |

Each member can have one reusable role with any combination of permissions. Create as many roles and accounts as needed. The master can review the latest 250 changes in **Activity**. Entries created before wings were introduced are club-wide. The master can assign them via **Edit → Wing**.

### Visibility and recovery

- **Hide** removes an entry from the website and blocks direct access, registrations and submissions without a deadline for recovery. **Show** reverses hiding. A draft still needs to be published.
- **Move to trash** removes the entry from normal lists for everyone. For 14 days the master can open **Trash & history** to inspect, restore or permanently delete it. The roster, uploaded files, reviews and participant codes remain attached.
- Replaced or removed files, prior text versions and replaced submissions have their own 14-day recovery window. Restoring an entry or its material keeps it hidden for review. Restoring a submission also restores its associated review and withdraws the event results until the organiser releases them again.
- **Delete forever** is master-only and skips recovery. Permanently deleting an entry also erases its attachments, registrations, submissions and versions. Recovery does not replace database backups.

### Publishing and events

**Publish.** Choose **New entry**. Add an author, title, summary and details. Separate paragraphs with blank lines. Start a heading with `## `. Add an HTTPS resource or attach a file. **Preview** shows the article. **Save draft** keeps it private. Published entries can be updated, duplicated, withdrawn or deleted. Duplicating copies the text and settings, omitting attachments, participants and results. If a file change fails after saving, the entry stays in drafts for correction. The home page displays the newest published entries.

**Learning.** Choose a roadmap, course or study material. Set its level, prerequisites, duration and position. Add and reorder up to 40 linked steps. Published materials and upcoming or running events appear on the relevant wing's roadmap. Club-wide entries appear across wings. The existing static handbook and historical archive remain available and are maintained in source.

**Events.** Choose a competition, workshop, meeting, webinar, talk, quiz or another event. Specify the start and end in India Standard Time. Status follows those times automatically. Cancellation stops participation. Add eligibility, contact, programme rounds, venue, and a public HTTPS meeting link for online or hybrid events. Anyone can read a published meeting link. For registration, set an optional opening and closing time. The default window runs from publication to the event start. Capacity counts individual registrations or teams. A team lead supplies its name and size. Team limits lock after the first signup.

**Submissions.** Enable collection, select accepted formats, set a deadline, and optionally choose a start, replacement policy, instructions and a per-file limit. Each registration receives one private code while collection is enabled. Keep it to upload one file or link and check results. A replacement is possible only before review and the deadline when enabled. For lost codes or earlier registrations, verify the participant's identity and use **Attendance → Reissue code** to invalidate the old code and share the new one privately. The site does not send emails or verify email ownership.

**Results.** Under **Attendance**, search participants, check them in, correct attendance and export a private CSV. Choose **Review** to download work, record a decision, score, rank and give feedback. Only an explicitly entered public display name and its rank appear on the leaderboard. To release decisions, edit the event, add an announcement and optional results attachment or link, tick **Release results** and publish. Check the contents of public attachments yourself. Private feedback and scores are visible to authorised organisers and the code holder. Unpublish the event to retain its data privately. Use trash for 14-day recovery.

[Backend notes](backend/README.md) cover configuration, storage limits and handling untrusted uploads.

## Verify locally

| Command | What it covers |
| --- | --- |
| `pnpm test` | API and database checks covering roles, sessions, draft visibility, event windows, upload limits and private results |
| `pnpm test:browser` | Chrome, Playwright and axe checks across light and dark themes, phone and desktop layouts, keyboard navigation, reduced motion and editor workflows |
| `pnpm build` then `pnpm test:postgres` | Render API and Next.js against an isolated Docker PostgreSQL 17 instance, including file round trips and concurrent bookings for one seat |
| `pnpm run build:amplify` | AWS adapter, deployment manifest, static assets and server bundle under `.amplify/` |
| `pnpm audit --prod` | Published npm advisories for production dependencies |

The browser checks need Chrome or a `CHROME_PATH` executable. The Docker test creates its own short-lived database. It does not use the preview's data or any external database.

## Optional AWS deployment

Use **AWS Amplify Gen 3 Basic**. [AWS pricing](https://aws.amazon.com/amplify/pricing/) lists hosting and a serverless PostgreSQL backend together on Basic. At the time of preparation, Basic includes 1 GB per database and 100 backend capacity-unit hours per month per backend. Basic pauses resources at applicable limits. [AWS documents a separate pause after seven idle days](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-backend.html). Confirm the account, region, current plan and allowances before launch. This project does not provision RDS, a separate API Gateway or S3 upload bucket.

1. Use a clean source checkout with the root `amplify.jsonc`, lockfile and `migrations/`. Leave out dependencies, local data, secrets, logs and generated output. Use current AWS CLI v2 with `aws amplifygen3 help` available. Sign in with a club-authorized profile. Follow the [full-stack setup](https://docs.aws.amazon.com/amplify/latest/userguide/backend-add-remove.html). This project already includes the full-stack config.
2. Create a **preview** deployment using `aws amplifygen3 deploy --env preview`. This applies SQL before building and creates an isolated backend. The API returns 503 until the editor settings are supplied. The static page and archive remain available. The [server connector](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html) uses the environment role for short-lived database credentials. Verify the permissions for AWS Sign-In and access to that backend branch. Do not set a production DATABASE_URL.
3. In the Amplify environment settings, set the server secret `MASTER_KEY_HASH`. Run `node backend/hash-password.mjs` in a terminal to generate a hash from a unique password. Store only the hash as a runtime secret. See [AWS environment settings](https://docs.aws.amazon.com/amplify/latest/userguide/environment-variables.html). Do not prefix secrets with NEXT_PUBLIC_. The generated production origin is detected automatically. For a custom domain, set `ALLOWED_ORIGIN` to the exact HTTPS origin without a trailing slash. A preview uses its own host unless overridden.
4. Redeploy preview and verify sign-in, draft visibility, a test booking and attendance. Verify client address forwarding and the registration limit on campus Wi-Fi. Check all scheduled events, credits and coordinator review notes in the inherited content. The original landing page and roadmap retain their noindex tags for review. Remove the two public noindex tags when approved for indexing.
5. Set separate production admin values and run `aws amplifygen3 deploy --env production` only when ready to publish. Check `aws amplifygen3 migration list --env production`. Preview data does not transfer to production. Verify the live sign-in and public site before collecting student information. Set an attendance data retention and backup policy. Basic does not include point-in-time recovery.

Build locally from source. The Windows-generated `.amplify/` directory is for inspection. The configured cloud build produces its own platform-specific output. [Backend notes](backend/README.md) describe the API, persistence and operational limits.

## Maintain the site

- Edit the long-lived club archive in `finance/index.html` and `finance/club-page.js`. New posts and events are managed through the editor. Archive entries adapted from prior club content and roadmap material are read-only.
- Edit the roadmap in `finance/roadmap-data.js`, then run `node src/build-roadmap.js`. Rebuild the 3D scene with `pnpm build:scene` after changing `src/scene.js` or `src/hall.js`.
- The club's source photographs, credits, QuantConnect data and vendor licenses are retained. See [the original project credits](https://github.com/Manav0559/finance-club-iitp/blob/794d5678677adb08c8f7b0c013055f64244f4b42/README.md#credits). Some historical claims were marked for club review. This rebuild does not independently verify them.
