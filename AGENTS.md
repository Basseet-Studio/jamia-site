<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- SPECKIT START -->
For additional context about technologies to be used, project structure,
shell commands, and other important information, read the current plan
at specs/005-desktop-offline-port/plan.md
<!-- SPECKIT END -->

<!-- JAMIA SITE LOCATION + FULL CONTEXT -->
## Mac path (this machine)

- **Web app root:** `/Volumes/abdelhag/baseet/jamia/jamia-site`
- **Workspace / monorepo:** `/Volumes/abdelhag/baseet/jamia`
- **Desktop sibling:** `/Volumes/abdelhag/baseet/jamia/jamia-native`
- **Volume:** `/Volumes/abdelhag` (must be mounted)

## Full project context for agents

- In-repo snapshot: `PROJECT_CONTEXT.md`
- Personal agent store copy:
  `/Users/mohamedelobaid/Library/Application Support/Cursor/AgentStores/cursor_agent_stores/u55014904/files/jamia-site-full-context.md`
- Agents folder copy:
  `/Users/mohamedelobaid/Library/Application Support/Cursor/AgentStores/cursor_agent_stores/u55014904/files/grok-bot/agents/jamia-site/FULL_CONTEXT.md`

Always `cd` into `/Volumes/abdelhag/baseet/jamia/jamia-site` before npm / firebase / playwright.

## Never browser-test this site

Do **not** open, navigate, click, screenshot, or otherwise test jamia-site in a browser. Auth is Google sign-in. The agent cannot log in. Browser checks will fail on the sign-in page.

Do not start Cursor browser, Playwright UI, or any localhost/live-site click-through to verify UI work.

If the user did not explicitly ask to run tests, do not run unit tests, typecheck, lint, or e2e either.
<!-- END JAMIA SITE LOCATION + FULL CONTEXT -->
