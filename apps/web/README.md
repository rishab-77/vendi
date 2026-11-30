# Vendi demo

Use the Phase 6–7 database and server configuration you already tested. Keep Postgres running.
From the monorepo root run `npm install`, `npm run seed:demo`, `npm run typecheck`, `npm test`, and `npm run build -w @vendi/web`.
Run `npm run dev` and open http://127.0.0.1:5173. Leave both processes running during the demo.

The demo seed is repeatable and preserves later project settings. It creates Vendi demo, the accounts admin@vendi.test and member@vendi.test, and a project for rishab-77/vendi-test-app.
For a scratch merge target run the seed again with DEMO_REPO=owner/scratch-copy or DEMO_BRANCH=existing-scratch-branch. Provision the scratch repo or branch first.
Use the existing Phase 6 fixture setup for the full-stack and blocked-host projects and give the demo users org membership before the walkthrough.

Sign in as admin and save the publisher's fine-grained GitHub token in Settings. It needs repository contents and pull request write access on the selected demo repositories.
The model-key field uses the existing personal key storage endpoint. The Phase 5 agent and critic still use GEMINI_API_KEY from the server environment. E2B credentials also stay on the server.
The proxy keeps the browser on the web origin. Development login is local-only for this demo. Anyone who receives an active public preview link can view that app until the sandbox stops.

## Combined live sign-off

1. In a member browser profile start the heading project. Send two edits, waiting for each reply. Check the preview updates, risks appear when appropriate, and Publish to main is disabled with the member reason after a ready edit.
2. While the member session is still running, open the same project as the admin in a second profile. Start another session. Confirm each profile shows one other person. Discard the admin session.
3. Create the member PR. Check the expected file diff, target branch, vendi/session- branch and readable PR body on GitHub.
4. Open the scratch project as admin. Make a ready change and publish to main. Verify the squash commit on the configured scratch target, or record the repository rule if a merge is blocked.
5. Start the full-stack fixture. Check its fetched backend text in the preview, change it through chat and check the refreshed result. Send another message before 30 minutes of idle time and keep the session open beyond 30 minutes from start, within the project deadline.
6. Start the deliberately blocked-host fixture and check its friendly startup error. Discard any remaining demo sessions and confirm all demo sandboxes have stopped in E2B.

Record each observed outcome. A passing unit suite does not complete these live checks.
