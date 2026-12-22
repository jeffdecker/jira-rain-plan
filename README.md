# Rain Plan

Rain Plan reschedules a video shoot inside Jira when it rains or a cast member is out. Mark what went wrong, see which scenes have to move and why, and approve the new plan. Nothing changes in Jira until you approve.

It is for producers and production coordinators on in-house video teams and at agencies that already plan their work in Jira. Built with Atlassian Forge for Codegeist 2026.

## Try it in five minutes

You need to be an admin of a Jira Cloud site. Jira now calls projects "spaces" on screen; they are the same thing.

1. **Install.** Open the installation link from our Devpost page, choose your site and approve the permissions.
2. **Open the board.** Go to any Jira space where you can create issues, preferably an empty test space, and select the **Rain Plan** tab.
3. **Load the sample.** Select **Load sample shoot**. This adds 14 fictional scenes to the space as Jira issues, scheduled Monday to Friday of the coming week.
4. **Make it rain.** Under "What went wrong?", select Thursday. Two outdoor scenes in the park can no longer shoot, and the board proposes new days for both, with reasons.
5. **Approve.** Select **Approve**, then select an issue key on a scene to open it in Jira. Its due date is the new shoot day, and a comment says why the scene moved. **Discard** would have changed nothing.
6. **Ask the agent.** If your site has Rovo, select **Ask the Rain Plan agent** and ask "What if Maya is out Wednesday?". You get the plan that the board would give. If you tell the agent to apply it, Rovo first shows a card that lists every move.

To start again, select **Reset sample shoot**.

> Use the "Ask the Rain Plan agent" button, not Jira's own "Ask Rovo" button. That one opens Atlassian's general assistant.

## Plan your own shoot

Scenes are ordinary Jira tickets, so you create and edit them in Jira. Rain Plan only moves them when plans change.

1. Create a ticket with Jira's own **Create** button, and give it a title and a **due date**. The due date is the shoot day.
2. Open the ticket and expand **Scene details** in the right-hand column. Enter the cast, location, inside or outside, day or night, and length, then select **Add to shoot**.
3. Open the **Rain Plan** tab. The scene is on its shoot day.

- Change the due date anywhere in Jira, and the board follows within a few seconds.
- **Take out of shoot** in the same section removes a scene from the plan and leaves the ticket alone.
- **Add a week** appears on the board when some scenes fit nowhere. It lets the plan use the next five weekdays.
- If a scene's ticket is deleted, planning pauses until a project admin takes the scene out of the shoot.

## How it decides

A plan never puts a scene outdoors on a rained-out day, never uses a cast member who is away, and never plans more than 600 minutes in a day. Among the plans that follow those rules, it looks for the one that places the most scenes, and then the one that moves the fewest. If a scene fits nowhere, the plan says so, gives the reason and leaves the scene on its old day for you to decide.

The board and the agent use the same scheduling code, so they cannot disagree. The agent does not work out schedules itself.

## What it does not do

- It does not account for travel time, crew rest between days, equipment or live weather.
- It does not check today's date. Once a shoot is under way, a plan could use a day that has passed, so check before you approve.
- It does not know who is available on newly added days. Check with the cast.
- The agent cannot add, edit or delete scenes.
- Scene details are not Jira fields yet, so they do not appear on Jira's Board cards or in search.

## Data and permissions

Rain Plan runs entirely on Atlassian Forge. It makes no calls to outside services. It reads and writes Jira as the person using it, so Jira's own permissions apply.

| Permission | Why |
| --- | --- |
| `read:jira-work` | Read the scenes |
| `write:jira-work` | Create the sample scenes, save scene details and approved shoot days, and comment on scenes that moved |
| `storage:app` | Remember which issues belong to the shoot, and proposed plans |

## For developers

You need Node 24.22.1 or later and the Forge CLI.

```bash
npm install
npm --prefix static/main-custom-ui install
npm test
npm run build
forge lint
```

Build before every `forge deploy`, because Forge uploads the built board and does not build it.

| Folder | What is in it |
| --- | --- |
| `src/engine` | The scheduling search, in plain JavaScript |
| `src/backend` | Reading and writing Jira and Forge storage |
| `src/actions.js` | The three actions that the Rovo agent uses |
| `static/main-custom-ui` | The board (React) |
| `src/ticket` | Scene details on the ticket (UI Kit) |
| `static/agent` | The agent's instructions |
| `test` | Automated tests |

[APP_PLAN.md](APP_PLAN.md) is the specification, and [CONTRACTS.md](CONTRACTS.md) describes how the parts talk to each other.

## License

[MIT](LICENSE). Copyright (c) 2026 Jeff Decker.
