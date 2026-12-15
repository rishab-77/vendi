# Vendi

[Try the interactive demo](https://vendi-bice.vercel.app/#demo) · [Sign in to a workspace](https://vendi-bice.vercel.app/#login) · [Review queue](https://vendi-bice.vercel.app/#reviews)

Vendi lets teammates describe a website change, preview it on desktop or mobile, and send a pull request for developer review. The public demo uses a sample site and simulated reviews. It needs no GitHub account and makes no repository changes.

## Try the workflow in one minute

Open the [public demo](https://vendi-bice.vercel.app/#demo), apply a headline and compare the original with the edited mobile preview. Add the saved FAQ, send the sample for review and inspect the diff. Request a revision or approve and simulate a merge. For a real example, see [PR #4 and its review history](https://github.com/rishab-77/vendi-test-app/pull/4).

| Workspace view | What you can do |
| --- | --- |
| Projects | Filter connected repositories, resume a sandbox or configure editable paths, test commands, runtime settings and session limits. Saving configuration makes the current admin the publisher. |
| Editing session | Compare desktop and mobile layouts, inspect changed files, test results, risks, token counts and the session deadline. |
| Activity | Filter the latest 50 sessions per workspace and see starts over 14 days within that sample. Members see their own sessions. Admins see team activity. |
| Review queue | Inspect files, approval and quality status. Merged reviews show the recorded outcome. Only eligible open requests offer a merge action. |
| Team | Manage invitations, inspect roles and administer the workspace. |
| Settings | Manage credentials and check service health. |

## From a request to a merge

1. **Set up a team.** Sign in with GitHub, create a workspace and invite teammates by verified primary email. Members can request changes. Developers have the workspace admin role, which also includes project and team management. Invitations expire after seven days. Workspace membership and GitHub repository access are managed separately.
2. **Connect a repository.** The publisher saves a repository-scoped fine-grained token under Settings with Contents and Pull requests set to read and write. Select the repository in Projects. The publisher credential is still required to open pull requests.
3. **Preview an edit.** Start an isolated E2B session and try `Change the heading to Welcome to Vendi`. Supported heading, exact text and color replacements use deterministic commands. Feature requests and README drafting can send prompts and editable project context to Gemini. Keep secrets out of prompts and editable files.
4. **Send for developer review.** Inspect the preview and submit the change. The developer can view the diff, request changes with feedback, or approve the current commit. A new commit requires a new approval.
5. **Merge into main.** Vendi checks the open PR, source branch, current commit, reviewer identity, approval and quality workflow again before merging. The requester and GitHub PR author cannot approve their own work in Vendi. GitHub permissions and branch rules still apply.

## Configure GitHub App reviews on Vercel

The production frontend forwards `/api/*` to the Express backend. These URLs match this deployment. For another host, update the frontend rewrite and the server origin in `apps/server/src/routes/oauth.ts` together.

**Sign-in** uses the existing OAuth App with callback `https://vendi-bice.vercel.app/api/auth/github/callback`. Keep `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `GITHUB_ALLOWED_IDS` on the backend. The allowlist takes comma-separated numeric GitHub IDs, including the reviewer. Each user needs a verified primary email.

**Review access** uses a separate [GitHub App](https://github.com/settings/apps/new). A repository owner sets this up once.

1. Choose a unique name, homepage `https://vendi-bice.vercel.app/` and callback `https://vendi-bice.vercel.app/api/auth/reviewer/callback`. Leave user token expiration enabled. Disable webhooks and leave device flow and authorization during installation off.
2. Set repository permissions as follows. Leave other optional permissions off.

   | Permission | Access | Purpose |
   | --- | --- | --- |
   | Pull requests | Read and write | Read diffs, submit reviews and request changes |
   | Contents | Read and write | Merge the approved commit |
   | Actions | Read-only | Read the quality workflow result |
   | Metadata | Read-only | Identify the repository |

3. For reviewers on separate personal accounts, choose **Any account**. A private app owned by one personal account can block another reviewer at GitHub authorization with a 404. To change an existing registration, use **Advanced → Danger zone → Make public**. This allows other GitHub users to install and authorize the app on their own accounts. Keep your own installation limited to the target repository. GitHub prevents switching back to private while other accounts have it installed. Create the app. When GitHub prompts for a private key, choose **Credentials → Key pairs → New key**. Secure the downloaded PEM outside the repository. Then use **Install App → Only select repositories** to select the target repository. Give the developer appropriate collaborator access on GitHub.
4. Copy the app's **Client ID** and generate a client secret. Add them to the backend project's Production environment as `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_CLIENT_SECRET`. Redeploy the backend. Keep secrets out of the frontend, Git and screenshots. Vendi uses the client secret for reviewer authorization. Leave the PEM out of Vercel. No new database migration is needed.
5. As a different developer, open **Review queue**, select the PR and choose **Connect GitHub for reviews**. Authorize the same account used for Vendi sign-in. The browser returns to the queue without submitting a review. Inspect the diff before approving.

Vendi uses a [GitHub App user access token](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) so reviews are attributed to the developer. The encrypted, HTTP-only cookie is tied to the Vendi session for up to eight hours. Reconnect after expiry or a new login. When both app variables are configured, reviews require this flow. Without them, existing reviewer tokens remain supported where GitHub allows them. The GitHub link remains available for manual review.

### Quality checks and acceptance test

Install `.github/workflows/vendi-quality.yml` on the target repository's main branch. For the bundled workflow configure Actions variables `SONAR_HOST_URL`, `SONAR_PROJECT_KEY` and secret `SONAR_TOKEN`. Use a SonarQube project supporting PR analysis. Run a baseline scan on main and protect the workflow and branch with required checks, independent review and dismissal of stale approvals. Vendi reads the matching workflow result for the PR head. The workflow must enforce the quality gate.

Test with a disposable PR and two browser profiles. Confirm that the author cannot approve, the reviewer can request changes, and merging stays disabled until the reviewer approves the latest commit and the workflow passes. Verify the reviewer's name on GitHub. If the check stays pending, inspect Actions for the matching PR and commit. If access fails, verify the installation's repository selection, collaborator permissions and signed-in account.

## Set up and run locally

### 1. Clone and install

Use Node 22.22.2 (npm 10.9.7 was used on the development Mac), Git, OpenSSL and PostgreSQL 16. Start Postgres locally. On macOS, Postgres.app works. For the live editing demo, obtain an E2B API key and a Gemini API key with access to the model configured below.

```sh
git clone https://github.com/rishab-77/vendi.git
cd vendi
npm ci
```

### 2. Create the database and server configuration

With a local Postgres role that can create databases, run `createdb vendi`. Alternatively, for a **new local demo database**, start PostgreSQL with Docker:

```sh
docker run --name vendi-pg -e POSTGRES_PASSWORD=vendi -e POSTGRES_DB=vendi -p 127.0.0.1:5432:5432 -d postgres:16
```

From the repository root, create `apps/server/.env` on first setup. This example matches the Docker database. For Postgres.app, use your actual local username and database URL. Run `openssl rand -hex 32` twice and paste one different output into each secret field. Keep the encryption key stable so saved credentials can be decrypted after restarting.

```dotenv
DATABASE_URL=postgresql://postgres:vendi@127.0.0.1:5432/vendi
ENCRYPTION_KEY=replace_with_first_64_character_hex_output
SESSION_SECRET=replace_with_second_64_character_hex_output
E2B_TEMPLATE=vendi-gemini-clean
E2B_API_KEY=replace_with_your_e2b_key
GEMINI_API_KEY=replace_with_your_gemini_key
GEMINI_MODEL=gemini-3.1-flash-lite
```

Choose a tool-calling Gemini model available to your account. The application reads these values from the server environment. Keep the file local. Development login accepts an email address, so run this demo on loopback.

### 3. Apply migrations and build the sandbox template

```sh
cd apps/server
npx prisma migrate deploy
npx prisma generate
E2B_MEMORY_MB=1024 npx tsx scripts/build-template.ts
cd ../..
```

Build the template once in the E2B account associated with your key. The script probes the base image and builds the alias in `E2B_TEMPLATE`. Repeat this step when the template changes.

### 4. Seed a project you can publish to

Fork [vendi-test-app](https://github.com/rishab-77/vendi-test-app) into your GitHub account as a **public** repository. From the **monorepo root**, replace `YOUR_GITHUB_NAME` below with its owner:

```sh
DEMO_REPO=YOUR_GITHUB_NAME/vendi-test-app npm run seed:demo
npm run typecheck
npm test
npm run dev
```

The seed creates the **Vendi demo** organization, its admin and member, and a project on the fixture’s `main` branch. Repeating the seed for the same repo and branch preserves the existing project. Running it without `DEMO_REPO` selects the original author's fixture.

Open **http://127.0.0.1:5173**. The root dev script runs Vite and Express together. The API health check is at **http://127.0.0.1:3000/health**.

1. Sign in as **admin@vendi.test**. In **Settings**, save a fine-grained GitHub token for your fixture repo with **Contents** and **Pull requests** both set to **Read and write**. Use the configured project admin's account for this step. The running agent uses the server’s `GEMINI_API_KEY`.
2. In a second browser profile, sign in as **member@vendi.test** and start the fixture project. Send **Change the heading to Hello Vendi**, then **Add a short welcome paragraph under the heading**. Check the preview after each turn.
3. Click **Send for developer review**, confirm, and inspect the target branch, diff and requester on GitHub. **Discard** closes an unused session. Check E2B for cleanup after the walkthrough.

### Run the checks

The root typecheck and test scripts cover the API and web workspace. Database integration tests require `TEST_DATABASE_URL`. For those, create a separate disposable PostgreSQL database and run the following from the root, substituting its URL:

```sh
export TEST_DATABASE_URL=postgresql://postgres:vendi@127.0.0.1:5432/vendi_test
(cd apps/server && DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy)
npm test
npm run build -w @vendi/web
```

## How we built Vendi

| Phase | What we built | What we learned while building it |
| --- | --- | --- |
| 1 · Core | Set up npm workspaces, shared verdict types and publish rules, Prisma/Postgres, the output filter and the verifier. | Docker Desktop would not run on the development Mac’s macOS version. Postgres.app supplied the same database. Fixing the layout of the Prisma schema let validation, migration and client generation pass. |
| 2 · API and permissions | Built Express health checks, development sessions, encrypted credential storage, organizations, invites, project settings and GitHub repository listing. | Both authenticated and anonymous requests to `/auth/me` initially returned 404. The route was registered inside the login handler. Moving it to router scope gave the intended 401 or 200 depending on the cookie. |
| 3 · First live edit | Built an E2B template and a script that cloned a tiny Vite app, changed its heading, streamed friendly status, opened a preview and ran the verifier. Gemini supplied the heading text. | The paid Anthropic API was outside the project budget. A narrow Gemini runner proved the loop. A Linux dependency archive temporarily worked around a failing sandbox install. Without an independent critic, the expected verdict was `needs_dev_review`. |
| 4 · Session lifecycle | Added membership checks, sandbox allocation, per-session branches, preview readiness, concurrent-session notices, deadlines and cleanup. A fake provider made failure paths testable. | The same fixture failed `npm ci` on both 1 GB and 4 GB templates. Installing Node and its bundled npm together in a clean directory fixed the probe at 1 GB. The normal session path now installs from the repository lockfile. |
| 5 · Editing agent | Moved the Gemini tool loop onto the server. Added guarded file tools, approved commands, bounded turns, message persistence, token accounting and independent review. | The critic blamed a second request for the first turn’s heading edit. A per-turn starting tree gives it the right diff. Structured diagnostics separated intermittent Gemini 503s from verifier failures. The precise cause of the upstream 503 remained unconfirmed. |
| 6 · Browser previews | Added an external preview probe, frontend/backend startup settings, origin wiring, activity-based timeout renewal and a full-stack fixture. | A dev server can answer inside a sandbox while rejecting its public host. Checking the browser-facing URL catches host blocks. The frontend needs its backend URL before Vite starts. |
| 7 · Publish and discard | Reverify the whole session, enforce the requester's role, check staged paths, transfer the reviewed commit and open a PR using the publisher admin’s token. Direct publication to main is blocked. | An untracked runtime env file could enter a commit. The sandbox excludes it locally and checks paths at publish time. A push can succeed before PR creation fails, so Vendi saves publication progress and can resume the same operation. |
| 8 · Web UI and live demo | Built development login, project cards, admin settings, chat beside the preview, verdicts and confirmed publish/discard actions. Vite proxies the API, and the UI imports the shared publish policy. | Running the root seed command from the server workspace failed. Later a GitHub 403 interrupted publication after push, and the retry button was disabled in `STOPPING`. Checking the publisher token’s PR permissions and allowing the original requester to resume the same mode completed the flow. |

**Verified live:** A member made two edits through the UI, received a ready verdict and opened [the demonstration PR](https://github.com/rishab-77/vendi-test-app/pull/1). Its single-file diff contains both requested changes.

**Remaining live sign-offs:** confirm the demo sandboxes stopped in E2B, run the full-stack and blocked-host fixtures, and keep an active session open past 30 minutes. Automated coverage and live results are tracked separately.

## Session previews and publishing


Start the API from `apps/server` with `npm run dev`. Use the Phase 6/7 migration and regenerate Prisma Client first. A single Express process owns turn locks and in-flight status. The database records session deadlines, outcomes and intermediate publication state.

### Project setup checklist

- Supply a public GitHub clone URL, matching repository full name, branch, lockfile, allowed file patterns, and a test command. An org admin configures the project. Creating or updating it records that admin as publisher. Existing projects acquire a publisher when an admin updates their settings.
- Set the frontend port and optionally `frontendStartCommand`. The default runs Vite on the configured port. A custom command receives `PORT`. Configure Vite with `server.allowedHosts: ['.e2b.app']` or explicitly allow the generated frontend hostname. Vendi supplies the exact host in `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`. The API checks loopback readiness, then fetches the public preview from the server. Redirects, non-200 responses, and Vite block pages fail startup. [Vite server options](https://vite.dev/config/server-options)
- Set both `backendPort` and `backendStartCommand` for backend projects. Use a watcher such as `node --watch server.mjs`. The backend receives `PORT` and `VENDI_PREVIEW_ORIGIN`. The frontend receives the backend HTTPS origin through `backendUrlEnvVar`, which defaults to `VITE_API_URL`. Project env settings are passed at process launch. Treat any frontend-exposed env variable as public.
- Configure backend CORS to allow the exact frontend origin. For a framework that cannot consume the origin variable, configure its development origin matcher for HTTPS hosts ending in `.e2b.app`; respond with the matched origin and `Vary: Origin`. The fixture demonstrates exact-origin matching.
- A sandbox initially gets up to 30 minutes. Each accepted message refreshes its idle timeout, capped at the original project deadline. The sweep deals with expired sessions and retries sandbox cleanup. [E2B sandbox timeout](https://docs.e2b.dev/sdk-reference/js-sdk/v2.6.1/sandbox)
- Check the app's iframe headers and hot-reload WebSocket on each new framework. The authenticated route `GET /sessions/:id/preview` includes an iframe and an **Open in new tab** link. The session UI also offers an open-in-new-tab link and reloads the iframe after an assistant message.
- Only org members receive the preview URL from Vendi. Anyone holding the URL can view the public app until its sandbox stops. The random sandbox ID serves as a locator. A token-bearing server-side preview proxy is a future privacy improvement.
- Use public test code with unpaid Gemini. Google's unpaid-service terms describe model improvement and potential human review. The critic evaluates code diffs; a browser check is separate. The exact cause of the transient Phase 5 Gemini 503 was never established. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

### Publish and discard API

`POST /sessions/:id/publish` accepts `{"mode":"pr"}`. Direct publication to main is blocked. `POST /sessions/:id/discard` is available to the session owner or an org admin. A busy session returns 409. Publishing consults the requester's org role. The configured publisher must still be an admin and have a stored fine-grained PAT for the target repository with Contents and Pull requests read/write permissions. Your Phase 2 listing token may only have read access. The publisher saves the token in Settings, which calls the authenticated `PUT /github/token` route.

Publishing rechecks the session before opening a PR. Sensitive or out-of-scope changes block publication. On Vercel the backend uses GitHub REST to publish the verified changes. Local development uses Git transport. The publisher credential stays outside the sandbox. If publication is interrupted, retry from the original session as the same requester. Discard closes the sandbox without publishing.

### Maintainer live fixtures

The optional release-check script uses the original maintainer’s repo names and development login. For your own forks, update those fixture constants in `apps/server/scripts/check-release.ts` and configure the publisher for that login. The seeded UI walkthrough above already supports your own fork.

For the original maintainer setup, create an empty public GitHub repo named `rishab-77/vendi-test-fullstack`. From the root of your Vendi checkout, publish the bundled fixture once:

```bash
fixture_dir=$(mktemp -d)
git archive HEAD:fixtures/vendi-test-fullstack | tar -x -C "$fixture_dir"
git -C "$fixture_dir" init -b main
git -C "$fixture_dir" add .
git -C "$fixture_dir" commit -m "Add Vendi full-stack preview fixture"
git -C "$fixture_dir" remote add origin https://github.com/rishab-77/vendi-test-fullstack.git
git -C "$fixture_dir" push -u origin main
```

From `apps/server`, with the development API already running, execute each check independently:

```bash
npx tsx scripts/check-release.ts blocked
npx tsx scripts/check-release.ts preview
npx tsx scripts/check-release.ts lifetime
npx tsx scripts/check-release.ts discard
npx tsx scripts/check-release.ts pr
```

The preview check pauses for you to inspect the greeting, asks the agent for a backend edit, then pauses for a browser reload. The lifetime check sends a message around minute 20 and rechecks the backend after minute 31. Keep the machine awake. The PR check targets `rishab-77/vendi-test-app` and checks the PR head, base and file list. Confirm sandbox shutdown in your E2B dashboard. The checks create disposable projects and keep their session records for inspection.
