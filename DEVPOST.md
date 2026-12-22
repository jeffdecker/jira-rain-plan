# Devpost text

Paste each section into the matching field. The two notes marked TO DO need you.

## Project name

Rain Plan

## Elevator pitch

Rain on Thursday? Rain Plan reworks your video shoot inside Jira, moves as few scenes as it can, explains every move, and changes nothing until you approve.

## Inspiration

A video shoot depends on the weather, the cast, the locations and the hours in a day. When one of them fails, a producer has to check every scene by hand and then tell everyone what moved.

Dedicated scheduling software exists for large film crews. We built Rain Plan for in-house video teams and agencies that already plan their work in Jira.

## What it does

Rain Plan adds a stripboard, the film industry's traditional scheduling board, to a Jira space. Each column is a shoot day and each strip is a scene.

- **Mark what went wrong.** Pick a rained-out day, or a cast member who is out.
- **See a plan with reasons.** The board shows which scenes can no longer shoot, where each one moves and why. It checks cast availability and a limit of 600 planned minutes a day, and it looks for the plan that moves the fewest scenes.
- **Approve or discard.** Jira changes only after you approve. If the schedule changed in the meantime, Rain Plan refuses the old plan.
- **Add a week.** If some scenes fit nowhere, the plan can use the next five weekdays.
- **Ask in plain language.** The Rain Plan agent in Rovo answers questions such as "What if Maya is out Wednesday?" with the plan the board would give. Before it applies one, a card lists every move for you to confirm.

It adds to Jira instead of replacing it. A scene is an ordinary ticket, and its due date is the shoot day. A "Scene details" section on the ticket holds the cast, location and length. Change a due date anywhere in Jira, and the board follows within seconds.

## How we built it

Rain Plan is built entirely on Atlassian Forge and makes no calls to outside services.

- **`jira:projectPage`** holds the board, built with Custom UI and React.
- **`jira:issueContext`** adds Scene details to every ticket, built with UI Kit.
- **`rovo:agent`** and three **`action`** modules get the schedule, simulate a disruption and apply an approved plan.
- **Jira's REST API** is called as the current user, so Jira's own permissions apply.
- **Forge storage** keeps the proposed plans and the list of issues in the shoot.

The scheduling engine is a branch-and-bound search in plain JavaScript. The board and the agent share it, so the agent never works out a schedule itself. We compared it with a brute-force solver on 2,000 random schedules, and the results matched. The project has 120 automated tests.

We built the app with Claude Code as a coding agent.

## Challenges we ran into

- **Keeping the agent honest.** The agent has to explain a plan without inventing one, and must not treat "what if" as approval. All its facts come from the actions, and it applies only a saved plan whose list of moves matches what the user was shown.
- **Adding to Jira, not rebuilding it.** Our first version had its own form for scenes. It copied what Jira tickets already do, so we removed it and made the due date the shoot day.
- **When nothing fits.** An actor with a full week of jury duty left eight scenes with no day. That led to the option to add a week.

## Accomplishments that we're proud of

- The board and the agent cannot give different schedules, because they run the same code.
- Every move has a reason that a producer can read.
- It went from an empty project to a working app in one day.

## What we learned

- Forge can connect a page, a ticket section and a Rovo agent to one backend.
- An agent is easier to trust when it reports a tested result than when it reasons its way to one.

## What's next for Rain Plan

- A Scene ticket type with real Jira fields, so that cast and location appear in search and on Jira's own board.
- Skipping shoot days that have already passed.
- Live weather forecasts, travel time and crew rest.

**Current limits:** Rain Plan does not account for travel time, crew rest between days, equipment or live weather. It does not know who is available on added days. It also does not check today's date, so once a shoot is under way it could suggest a day that has passed.

## Built with

atlassian-forge, jira, rovo, javascript, react, vite, node.js, custom-ui, ui-kit

## Category and bonus

- **Category:** Apps for Specialized Industries (film and video production).
- **Bonus:** Best Agents. Select it only if the agent works in production. Modules used: `rovo:agent` and `action`.

## Links

- **Installation link:** TO DO, paste it from the developer console.
- **Video:** TO DO, paste the public YouTube link.

## Testing instructions

You need to be an admin of a Jira Cloud site. Use an empty Jira space (project).

1. Open the installation link, choose your site and approve the permissions.
2. Open the space and select the **Rain Plan** tab.
3. Select **Load sample shoot**. It creates 14 fictional scenes as Jira issues, dated Monday to Friday of the coming week.
4. Under "Rained out", select Thursday. Two outdoor scenes, Park run and Bench talk, get new days with reasons.
5. Select **Approve**. Then select the issue key on Park run to see its new due date in Jira.
6. If your site has Rovo, select **Ask the Rain Plan agent** on the board and ask "What if Maya is out Wednesday?". Do not use Jira's own "Ask Rovo" button, which opens Atlassian's general assistant.
7. Select **Reset sample shoot** to start again.

To use your own ticket, give it a due date, open it, expand **Scene details** on the right, fill it in and select **Add to shoot**.
