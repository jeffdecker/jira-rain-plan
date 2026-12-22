# Rain Plan: Codegeist 2026 checklist

Deadline: today, Tuesday December 22, 2026, 3:00 PM ET (12:00 PM PT). Aim to submit by 2:40 PM.

Every item starts with its owner. "You" means a person has to do it. "Claude Code" means the coding agent in the Ubuntu VM does it. The App plan tab holds the specification.

Already finished: the idea, and a 1500 x 1000 thumbnail (rain-plan-thumbnail.png, in the Claude chat).

## Where we are (1:24 PM)

- **Done:** Phases 1 to 5. Production runs version 2.3.0, with everything that was built. The last addition was a comment on each moved ticket that says why it moved. README.md is written.
- **Waiting for you:** Record the video. While it uploads, try the installation link once on a site without Rain Plan. In production on the demo site, the rain scenario and the agent both passed, so the entry can claim the Best Agents bonus.
- **Next:** Record the video from VIDEO_SCRIPT.md, take the screenshots, then paste DEVPOST.md into Devpost and submit. Features are frozen, so only bugs get fixed.
- **Known limit:** The planner does not check today's date, so once a shoot is under way it could propose a day that has passed. The video is set before the shoot starts.
- **Not tested:** The installation link on a new site, a site without Rovo, a user without permission, an approval that only partly succeeds, a shoot without the sample, and taking a deleted scene out of the shoot on a real site.

## Rules for Claude Code

- Read the App plan tab in full before writing code.
- Work through the phases in order. Do not start a "Stretch" item until every item above it is done.
- Ask the person to handle anything that needs a login, token, payment or browser approval. Never ask for a token in chat, and never write one to a file or commit.
- Check Forge module names, scopes and APIs against developer.atlassian.com, and run forge lint after each manifest change.
- Do not run forge with sudo or as root.
- Stop adding features at 12:30 PM, whatever is unfinished.

## Phase 1: Accounts (8:15 to 8:35 AM)

- [x] You: Read the eligibility rules at codegeist2026.devpost.com/rules and confirm you qualify.
- [x] You: Register for the hackathon on Devpost and start a draft submission.
- [x] You: Sign in at developer.atlassian.com/console, preferably with a personal Atlassian account.
- [x] You: At id.atlassian.com/manage-profile/security/api-tokens, choose "Create API token with scopes" and select Forge as the app. Copy the token somewhere private.
- [x] You: Confirm you can upload a public video to YouTube. A new channel may need verification, so check now.

## Phase 2: Ubuntu VM setup (8:35 to 9:00 AM)

- [x] Claude Code: Run node --version. Forge needs Node 24.22.1 or later (or 22.23.4 or later on version 22). Install with nvm if needed.
- [x] Claude Code: Run npm install -g @forge/cli, then forge --version.
- [x] You: Run forge login in the VM and enter your email and token yourself.
- [x] Claude Code: Run forge whoami and confirm it shows the right account.
- [x] You: Run forge create. Name the app rain-plan and choose a Jira project page with Custom UI, if offered.
- [x] Claude Code: Start a git repository. Add node_modules, build output and .env to .gitignore.
- [x] Claude Code: Deploy the untouched starter app with forge deploy.
- [x] You: Run forge install --demo-site and accept the prompt to provision a demo site. It stays active for 90 days, which covers judging.
- [x] You: Open the demo site, create a Jira project called Coffee Run (key RAIN), and confirm the starter page appears.
- [x] You: Check whether Rovo chat opens on the demo site. If it does not, skip Phase 5.

## Phase 3: Scheduling engine (9:00 to 9:45 AM)

- [x] Claude Code: Write the scheduling engine as plain JavaScript with no Forge imports, following "Scheduling rules" in the App plan tab.
- [x] Claude Code: Add the 14-scene sample shoot from the App plan tab as a fixture.
- [x] Claude Code: Write unit tests for every row of the "Expected results" table.
- [x] Claude Code: Add tests for a case that needs a swap, a scene longer than any free day, and an empty schedule.
- [x] Claude Code: Confirm that the same input always gives the same plan.

## Phase 4: Jira board (9:45 to 11:30 AM)

- [x] Claude Code: Set the manifest modules and scopes, then run forge lint.
- [x] Claude Code: Build "Load sample shoot". It creates the 14 scenes in the current project, dated to the next Monday to Friday, and does not create duplicates if clicked twice.
- [x] Claude Code: Read scenes from Jira and show the stripboard, with one column per shoot day.
- [x] Claude Code: Add the disruption controls: rain on a day, and a cast member out on a day.
- [x] Claude Code: Show the proposed plan with moved scenes highlighted, a reason for each move, and any scene that cannot be placed.
- [x] Claude Code: Add Approve and Discard. Only Approve writes to Jira, and it refuses a plan if the schedule changed after the plan was made.
- [x] Claude Code: Add empty, loading and error states, including a clear message when the user lacks permission.
- [x] Claude Code: Deploy, then run the rain and sick-actor scenarios on the demo site.
- [x] You: Click through the board as a first-time user and list anything confusing.
- [x] You: Decision at 11:30 AM. If the board does not work end to end, skip Phase 5 and the Best Agents bonus. Decided early: the board works, so the agent went ahead.

## Phase 5: Rovo agent (11:30 AM to 12:30 PM)

- [x] Claude Code: Add the three actions and the agent described in the App plan tab. They must call the same engine as the board.
- [x] Claude Code: Deploy. If the scopes changed, run forge install --upgrade.
- [x] You: Ask the agent "What if Maya is out Wednesday?" and check that its answer matches the board.
- [x] You: Confirm the agent does not change Jira until you approve.
- [x] Claude Code: Add an "Ask the Rain Plan agent" button to the board, because Jira's Ask Rovo button opens the general assistant.
- [x] Claude Code: Make the board update itself when the agent or someone in Jira changes the schedule.
- [x] Claude Code: Show which scenes move on Rovo's confirmation card.
- [x] Claude Code: Let the shoot be extended by a week when scenes fit on no current day, for example for jury duty.
- [x] Claude Code: Show one week at a time on the board, with arrows to move between weeks.
- [x] Claude Code (Stretch): Let users add or edit scene details on their own Jira issues.
- [x] Claude Code: Record on each moved ticket why it moved, as a Jira comment. In production since 12:55 PM.
- [ ] Claude Code (Stretch, after the hackathon): A Scene issue type with real Jira fields.
- [ ] Claude Code (Stretch): Expose the read-only actions through a rovo:mcp module.

## Phase 6: Production and install link (12:30 to 1:15 PM)

- [x] Claude Code: Run the tests and forge lint, then remove debug logging. Only failure messages are still logged.
- [x] Claude Code: Check that the manifest has no license entry, because a licensed app cannot be shared by link.
- [x] Claude Code: Run forge deploy -e production. Repeat after each merge that should reach judges.
- [x] You: In the developer console, open the app, then Distribution > Edit > Sharing. Fill in the details, save, select Jira, and copy the installation link.
- [ ] You: Do not submit the app to the Marketplace today. That blocks sharing by link.
- [ ] You: Open the link in a private browser window and install the production app on a site that does not have it.
- [x] You: Load the sample shoot in production and repeat the rain scenario. Done on the demo site.
- [x] Claude Code: Write README.md with the judge instructions: install, open, load sample, try rain, approve, ask the agent.

## Phase 7: Video and screenshots (1:15 to 2:15 PM)

- [x] Claude Code: Write a script of about 2.5 minutes from the outline in the App plan tab. It is in VIDEO_SCRIPT.md.
- [ ] You: Reset the sample data and close tabs, bookmarks and notifications that show private information.
- [ ] You: Record the real app running. Keep it under 5 minutes, with no copyrighted music and no third-party logos in added graphics.
- [ ] You: Take three screenshots: the original board, the proposed plan, and the agent answer.
- [ ] You: Upload to YouTube as Public (not Unlisted) and play it in a private window.

## Phase 8: Submit (2:15 to 2:40 PM)

- [x] Claude Code: Draft the Devpost text: features, how the app uses Forge and Jira, and test instructions. It is in DEVPOST.md.
- [ ] You: Read the text and remove any claim the app does not deliver.
- [ ] You: Upload the thumbnail and screenshots.
- [ ] You: Add the YouTube link, installation link and judge instructions.
- [ ] You: Select the category Apps for Specialized Industries.
- [ ] You: Select the Best Agents bonus only if Phase 5 works in production, and explain which modules it uses.
- [ ] You: Submit by 2:40 PM and confirm that Devpost shows the project as submitted, not draft.
- [ ] You: Open the public project page and test every link.

## After submitting

- [ ] You: Leave the app, installation link and demo site running until judging ends on February 3, 2027.
- [ ] You: Winners are due to be announced around February 15, 2027.
