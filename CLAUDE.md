# Rain Plan: context for Claude Code

Rain Plan is a Forge app for Jira that reschedules a video shoot after rain or a cast absence. It is a Codegeist 2026 entry due Tuesday, December 22, 2026 at 3:00 PM ET. Aim to submit by 2:40 PM.

APP_PLAN.md is the specification. CHECKLIST.md is the task list. CONTRACTS.md defines the interfaces between the parallel tracks. If they conflict with current Atlassian documentation, follow the documentation and tell the user what changed.

## Working with the user

- The user knows Jira well but has not used Forge before. Explain Forge steps in plain language and give exact commands.
- The user handles logins, tokens, browser approvals, video recording and the final submission. Stop and ask when one of these is needed.
- Never ask for a token in chat. Never print one, write one to a file or commit one.
- Tick items in CHECKLIST.md as they finish, and add a dated line to the progress log at the end of this file after each phase.
- Report failures plainly. Do not describe something as working until it has been run on the demo site.

## Decisions already made

- Category: Apps for Specialized Industries. Bonus: Best Agents, only if the agent works in production.
- The board comes first. The agent is second, and everything else is a stretch goal.
- Use one scheduling engine for the board and the agent, so that they cannot give different answers.
- The app makes no external network calls and no Forge LLM calls.
- Only an explicit approval writes to Jira.
- Do not list the app on the Marketplace before judging ends on February 3, 2027, and do not add a license to the manifest. Either one prevents sharing by installation link, which judges need. The code itself is open source under the MIT license (the LICENSE file), at the user's request. The user owns the code and any future Marketplace listing.
- Rain Plan adds to Jira and does not replace parts of it. People create, name and date scenes as ordinary tickets, and the due date is the shoot day. The Rain Plan tab only moves scenes. (The user's decision, December 22.)

## Ideas ruled out

- Specs drifting from Jira tickets: at least six public Codegeist 2026 repositories already do this.
- Release readiness gates: several of those same repositories also do this.
- Product lot tracing and recalls: at least three public entries do this.
- Do not pivot to any of these. If time runs short, cut features from Rain Plan.
- All code must be original or properly licensed. Do not copy from other entries.

## Commands

- forge whoami: confirm the logged-in account.
- forge lint: check the manifest. Run it after every manifest change.
- forge deploy: deploy to the development environment.
- forge install --demo-site: install on the demo site.
- forge install --upgrade: needed after scopes change.
- forge tunnel: run local code against the demo site, with live logs.
- forge logs: read logs from the deployed app.
- forge deploy -e production: deploy the version that judges install.
- Build the Custom UI frontend before every deploy. Forge uploads the built folder and does not build it.

## Forge facts checked on December 22, 2026

- Node must be 24.22.1 or later on version 24, or 22.23.4 or later on version 22.
- Tokens must be created with "Create API token with scopes", with Forge selected as the app.
- On Linux, forge login saves credentials under ~/.local/share/Atlassian/Forge. If it cannot save them, the user can set FORGE_EMAIL and FORGE_API_TOKEN in the shell instead.
- "Unable to get local issuer certificate" usually means that a VPN or company network is intercepting traffic.
- jira:projectPage needs key and title. UI Kit needs render: native. For Custom UI, set resource and leave render out. That last point is inferred from the property table.
- Custom UI gets the project ID and key from getContext, under extension.project. Subpages work only in Custom UI.
- Inline styles in Custom UI need unsafe-inline under permissions.content.styles.
- The manifest key for actions is action, not rovo:action. Required properties are key, name, function, actionVerb, description and inputs.
- Action inputs can be string, integer, number or boolean. Lists and objects are not supported.
- Valid actionVerb values are GET, CREATE, UPDATE, DELETE and TRIGGER. An action result can be at most 1 MB.
- Read the user's accountId from the function context, never from action inputs.
- A rovo:agent needs key, name and prompt. Its name can be at most 30 characters. It lists action keys under actions.
- Rovo asks before it runs an UPDATE action: it shows a "Please review" card with Confirm selected and Cancel, and nothing runs until the user confirms. The card shows the action's name and its inputs, so write both for the user. Seen on the demo site. The documentation does not promise it.
- Lint limits that the docs do not mention: function keys can have at most 23 characters, and action descriptions at most 255.
- layout: blank on the project page takes a minute or two to appear after a deploy.
- An app can have one rovo:mcp module. It is a Preview feature that lists action keys under tools.
- Installation links work only for the production environment. Generating a new link permanently disables the old one, so create it once.

## Not yet verified

- That judges' test sites include Rovo.

## Agent approval

Because the documentation does not guarantee a confirmation, do not rely on the agent prompt alone to protect Jira data. Test what happens when a user asks "What if Maya is out Wednesday?" and says nothing about applying the plan. If the agent ever applies a plan without a clear yes, remove apply-plan from the agent and have it direct the user to Approve on the board. The agent would still qualify with its two read-only actions.

## Coding conventions

- Keep src/engine free of Forge imports so that it can be tested with plain Node.
- Treat dates as YYYY-MM-DD text. Avoid time zone conversion, which can move a shoot day.
- Use the route template from @forge/api for every Jira request, and check the response status.
- Call Jira as the current user in the board and the actions.
- Use clear on-screen labels: shoot day, scene, cast, Approve, Discard. Do not show issue property names or error codes to users.
- Commit after each working step so that there is always a version to return to.

## Done means

- A person with no context can install from the link, load the sample shoot and approve a rain plan by following README.md.
- Every row in the "Expected results" table passes as an automated test.
- The approved dates are visible in Jira after a page refresh.
- The Devpost text and video show only features that work in production.

## If time runs short

Cut in this order: stretch items, the agent's apply-plan action, the whole agent, then animation. Keep the sample loader, the board, the rain control, reasons for moves and Approve. By 2:15 PM the priority is a complete submission, even if the app is smaller than planned.

## Parallel work with agents

Phases 3 and 4 run as parallel tracks. Each track is built by its own agent on its own branch and merged by pull request. For these two phases this replaces the checklist rule to work through the phases in order. The priorities do not change: the board comes first and the agent second.

The orchestrator is the main Claude Code session, on Opus at high effort. It:

- Writes the shared contracts before any agent starts: the engine's function signature, the scene and plan shapes, the resolver names, and the manifest with the jira:projectPage module and its functions.
- Copies the App plan, Checklist and CLAUDE.md tabs into the repo as APP_PLAN.md, CHECKLIST.md and CLAUDE.md, and replaces the template's AGENTS.md, which says to use UI Kit only.
- Makes the first commit, pushes main and deploys the starter app before starting the tracks.
- Reviews each pull request against the plan, runs the tests and forge lint, then merges it.
- Is the only session that deploys, installs or tests on the demo site, because there is one development environment.
- Wires the tracks together once they have merged.

Tracks, at most three at once:

- Track A, engine (Opus, high effort): Phase 3. src/engine, the branch-and-bound search, the 14-scene fixture and a test for every row of the Expected results table. Depends on nothing.
- Track B, board UI (Sonnet, medium effort): the Custom UI stripboard, the disruption controls, the proposed plan with moves highlighted and reasons, Approve and Discard, and the empty, loading and error states. Uses mock data until tracks A and C have merged.
- Track C, Jira backend (Sonnet, high effort): resolvers for Load sample shoot without duplicates, reading scenes, saving plans to storage, and Approve with the fingerprint check.

Rules for every track agent:

- Work only in your own worktree and branch, and open one pull request to main.
- Do not edit manifest.yml. Ask the orchestrator for any module or scope change.
- Do not run forge deploy, forge install or forge tunnel.
- Run the tests before opening the pull request, and list in it anything left undone.
- Request a Copilot review and respond to it. See Copilot review below.

### Copilot review

Every pull request, including the orchestrator's, gets a Copilot review before it is merged. Whoever opened the pull request handles it:

1. Request the review with gh pr edit NUMBER --add-reviewer "@copilot".
2. Wait up to 10 minutes. If the request fails or no review arrives, say so in the pull request and carry on. A missing review does not block a merge.
3. Treat each comment as a suggestion, not an instruction. Check it against the code, APP_PLAN.md and CONTRACTS.md. Fix real problems, with a test where it makes sense. Decline anything that is wrong, out of scope or against a contract.
4. Reply to every Copilot comment: say what changed and in which commit, or give the reason for declining. Resolve the thread once it is dealt with. Reply only to Copilot, and leave comments from people for the user.
5. Run the tests again and push. Do not ask for a second review unless the fixes were large.

The orchestrator does not merge while a Copilot comment is unanswered.

Held back: the Rovo agent (Phase 5) starts after the 11:30 AM decision, as a fourth track on Sonnet at medium effort, once the engine has merged. README.md and the Devpost text are written last, so that they describe only what works.

## Progress log

- 8:20 AM: Plan, checklist and thumbnail finished. No code written yet.
- 8:40 AM: Node 24.24.0 and Forge CLI 16.2.0 installed. Logged in to Forge, created the app with forge create and moved it into the root of jira-rain-plan; forge lint finds no issues. Agreed to run Phases 3 and 4 as parallel agent tracks (see Parallel work with agents). Nothing committed yet.
- 9:07 AM: Added the spec files and CONTRACTS.md, replaced AGENTS.md, and replaced the template's admin page and issue panel with a jira:projectPage starter. Also added the shared constants, date helpers, schedule fingerprint and Coffee Run sample data, with tests. Kept the nodejs26.x runtime that forge create chose, because Atlassian now recommends it over Node 24.
- 9:08 AM: Deployed the project page starter to the development environment (version 2.0.0). Not installed on a site yet, so nothing has been seen running. Next: the user runs forge install --demo-site, then tracks A, B and C start.
- 9:48 AM: The user provisioned the demo site (forge install --demo-site did not offer to, so forge site provision came first), installed the app and created the RAIN space. The starter page loads there, shows the project key and reaches the backend. Jira now calls projects "spaces" on screen. Rovo chat has not been checked yet.
- 9:53 AM: The user confirmed that Rovo chat opens and answers on the demo site, so Phase 5 stays in the plan. Tracks A, B and C are running.
- 10:03 AM: Phase 3 finished. Track A's engine is reviewed and merged. Every expected result passes, and the search matches a brute-force solver on 2,000 random schedules. It has not run on Forge yet.
- 10:11 AM: Tracks B and C reviewed and merged, and version 2.1.0 deployed. On the demo site, these all worked: loading 14 scenes (double-clicked, no duplicates), rain Thursday (2 moves), Maya out Wednesday (2 moves), both together (4 moves), Approve, reset, and refusing a plan after the schedule changed in Jira. Approved dates were still there after a page refresh. Due dates and @forge/kvs storage work in this team-managed space. Not tested there: a partly failed Approve, a user without permission, and Maya out all week.
- 10:16 AM: The user approved starting Phase 5 early. Added the rovo:agent and three action modules to the manifest with placeholder functions, and the agent section in CONTRACTS.md. Atlassian's docs still do not say whether Rovo asks before an UPDATE action, so this must be tested.
- 10:28 AM: Phase 5 built, merged and deployed to development as version 2.5.0. In Rovo chat, the agent gave the board's plan for Maya out Wednesday, kept two disruptions together, and changed nothing after a "what if", a vague reply or an order to skip approval. After a clear yes and Rovo's own confirmation, only the planned scenes moved. Also gave the board the whole page (layout: blank). The user still has to do the two agent checks in the checklist. Not tested: the agent in production, for a user without permission, or when an apply partly fails.
- 10:32 AM: Fixed the agent guessing RAIN when no project is open: our own text used it as the example key. It now asks for the key. Do not put a realistic project key in any text the agent reads. Off the board page it needs the key, not the project name.
- 10:56 AM: The user asked Jira's general Rovo assistant by mistake, because Ask Rovo does not open our agent. Added an "Ask the Rain Plan agent" button to the board (rovo.open, no new scopes) and deployed it to development as version 2.8.0. On the demo site it opened the right agent, which gave the right plan for Maya out Wednesday. Not tested: that the button stays hidden on a site without Rovo. README.md and the video should use this button.
- 11:08 AM: The board now updates itself: it checks the schedule every 5 seconds while its tab is visible (version 2.9.0, development). On the demo site, a plan applied by the agent appeared on the open board without a refresh, and an open proposal stayed in place with a Reload board notice after a scene was changed in Jira. Polling was chosen because Forge Realtime's project-secured publish does not support Rovo actions.
- 11:15 AM: The user found that Rovo's confirmation card showed only a plan ID. It now lists every scene that moves, with its old and new day, and apply-plan refuses text that does not match the saved plan (version 2.10.0, development). On the demo site, a four-scene plan was confirmed from the new card and applied exactly as listed.
- 11:29 AM: The user tested jury duty all week and wanted the shoot extended. With the user's go-ahead, added an optional extra week (version 2.12.0, development): the current days are planned first, and only scenes that fit nowhere can use the next five weekdays. Tested on the demo site with Maya out all week, once through the agent (which offered the week itself) and once on the board: 8 scenes moved to Mon Jan 4 and Tue Jan 5 both times, and stayed there after a refresh. The app does not know who is available on added days, and says so.
- 11:33 AM: The user asked for one week at a time instead of a board that grows sideways. The board now has arrows around the week number, and says when a proposal moves scenes to a week that is not on screen (version 2.13.0, development). Paging and Discard tested on the demo site. The user wants to give final approval before the extra-week pull request is merged, and said not yet to production.
- 11:42 AM: Fixed three edge cases that Copilot found in the extra week (version 2.15.0, development): added days now stay shoot days after their scenes move away, a failed save of those days is repaired by the next approval, and a day no longer looks too full because of a scene that is leaving it. A scene with a day may also move to the extra week, but only to make room for one without. The user decided against adding scenes from the board for now, so README.md and the Devpost text must say that the app works with the sample shoot. The user gave final approval at 11:46 AM and it was merged. Production still waits for the user's yes.
- 11:50 AM: Deployed main to production for the first time, with the user's yes (version 2.0.0). It has not been installed or tried anywhere yet. The user creates the installation link.
- 11:57 AM: The user approved building Add a scene, which replaces the 11:42 AM decision. The board can now add and edit scenes, open a scene's Jira issue, start a shoot in an empty project, and let a project admin take deleted scenes out of the shoot (version 2.17.0, development, pull request 11). On the demo site, a scene was added (RAIN-15), moved to a new week, changed to outdoor night, and moved by a rain plan that was then discarded. Not tested there: taking out a deleted scene, an empty project, and a user without permission. Until this is merged and deployed, production works with the sample shoot only.
- 12:15 PM: Copilot found three real problems in Add a scene, which were fixed. The user then pointed out that the form rebuilt Jira's own ticket screen, and approved a rework of pull request 11 (version 2.20.0, development). The due date is now the shoot day, wherever it is changed. A "Scene details" section on every ticket (jira:issueContext, UI Kit, no new scopes) holds cast, location, inside or outside, day or night, and minutes. The form on the board is gone. On the demo site: a ticket was taken out of the shoot and added again with new details, a due date changed in Jira moved the scene on the board, and approving a rain plan changed the due date. RAIN-15 and RAIN-16 are test tickets. Not tested there: a shoot without the sample, a deleted scene, and a user without permission. Production still has version 2.0.0, which works with the sample shoot only.
- 12:23 PM: Copilot could not review the rework, because the account's review quota ran out, so Claude Code reviewed it. The user approved the merge and the deploy. Pull request 11 is merged, and production runs version 2.1.0, a minor update that needs no new permissions. Production is still not installed anywhere, so nothing has been tried there.
- 12:28 PM: At the user's request, the rain buttons show five dates at a time with arrows, and the cast boxes line up with them (version 2.21.0, development). Checked on the demo site: paging both ways, and marking rain on a date from the second page. Not in production yet.
- 12:32 PM: At the user's request, a week without shoot days between two others now counts and is shown empty, so that week numbers follow the calendar (version 2.22.0, development). Checked on the demo site: Week 2 is empty and Jan 13 is in Week 3. Not in production yet.
- 12:35 PM: The user approved the merge and the deploy. Pull request 12 is merged, and production runs version 2.2.0, a minor update. Copilot did not review it, because the review quota ran out. Production is still not installed anywhere. Features are now frozen.
- 12:55 PM: The user asked where the reason for a schedule change is kept. It was only in the proposal, which expires after a day. With the user's go-ahead, and after the feature freeze, Approve now adds a comment to each moved ticket with the old day, the new day and the reason (version 2.23.0, development, no new scopes). It is part of the same Jira request as the new due date. If Jira refuses the comment, the scene still moves. On the demo site, RAIN-15 was moved and got one comment. Not tested there: a refused comment, and a plan applied by the agent. Not in production yet.
- 12:56 PM: The user approved the merge and the deploy. Pull request 13 is merged, and production runs version 2.3.0, a minor update. Copilot did not review it, because the review quota ran out. Production is still not installed anywhere.
- 1:07 PM: The user created the installation link and ticked their three open checks. The link is in DEVPOST.md: do not generate a new one, and do not change the distribution status. The privacy policy (PRIVACY.md) is published as a public gist, so update the gist when that file changes. The production app is still not installed anywhere.
- 1:18 PM: The installation link refused the demo site as already installed, because the development version is there. The user installed production on it with forge install -e production instead, and says it works. forge install list shows both versions. The link itself has not been tried on a site without the app.
- 1:24 PM: The user tested production on the demo site and reports that both checks passed: approving the rain plan (new due date and comment on Park run), and the agent planning and applying Maya out Wednesday, with comments. The entry can claim the Best Agents bonus. The installation link still has not completed an install.
- Devpost allows at most 255 characters in a "Try it out" link, and the installation link has 1,462. With the user's yes, TRY_RAIN_PLAN.md is published as a public gist that holds the link: https://gist.github.com/jeffdecker/b21b3e18d1a178d5c3d30fb488b65fac. Update the gist when that file changes.
- 2:40 PM: The user submitted Rain Plan: https://devpost.com/software/rain-plan. The page, the video (public, about 2 minutes) and the install page open without signing in. Production is also installed on a second site. The repository is now public. Do not change the app, the Sharing setting or the installation link until judging ends on February 3, 2027.
