# Devpost text

Paste each section into the matching field. The two notes marked TO DO need you.

## Project name

Rain Plan

## Elevator pitch

Rain on Thursday? Rain Plan reworks your video shoot inside Jira, moves as few scenes as it can, explains every move, and changes nothing until you approve.

## About the project

Paste everything between the two lines into the field. It uses Devpost's Markdown and LaTeX.

---

## Inspiration

A video shoot depends on the weather, the cast, the locations and the hours in a day. When one of them fails, a producer has to check every remaining scene by hand, then tell everyone what moved.

Large film crews often have dedicated scheduling software. In-house video teams and agencies may already plan their work in Jira, so I wanted the answer to be there too: it's going to rain on Thursday, so what do we shoot, and when?

## What it does

Rain Plan adds a stripboard, the film industry's traditional scheduling board, to a Jira space. Each column is a shoot day, and each strip is a scene.

- **Mark what went wrong:** a rained-out day, or a cast member who is out.
- **See a plan with reasons:** which scenes can't shoot, where each one moves, and why.
- **Approve or discard:** Jira changes only after you approve. Each moved ticket gets a comment with the reason, so the team can look it up later. If the schedule changed in the meantime, the old plan is refused.
- **Add a week:** if some scenes fit nowhere, the plan can use the next five weekdays.
- **Ask the Rovo agent:** "What if Maya is out Wednesday?" gets the same plan that the board would give.

Scenes are ordinary Jira tickets, and the due date is the shoot day. Change it anywhere in Jira, and the board follows within seconds.

## How I built it

Rain Plan runs entirely on Atlassian Forge and calls no outside services.

- `jira:projectPage` holds the board, built with Custom UI and React.
- `jira:issueContext` adds a "Scene details" section to every ticket, built with UI Kit.
- `rovo:agent` and three `action` modules read the schedule, simulate a disruption and apply an approved plan.
- Forge storage keeps the proposed plans and the list of issues in the shoot.
- Jira's REST API is called as the current user, so Jira's own permissions apply.

The board and the agent share one scheduling engine, a branch-and-bound search in plain JavaScript. A plan is valid only if no outdoor scene is on a rained-out day, everyone in a scene is available, and each day \\(d\\) stays within ten hours:

$$\sum_{s \,\in\, S_d} \text{minutes}(s) \le 600$$

Here \\(S_d\\) is the set of scenes on day \\(d\\). Among valid plans, the engine compares these three numbers in order, and smaller is better:

$$(\text{unscheduled scenes},\ \text{moved scenes},\ \text{locations per day, added up})$$

So it places as many scenes as it can, then moves as few as it can, then avoids extra location changes. Any remaining ties go to the earliest dates, so the same question always gets the same plan. If a search is too large to finish, the app says "Best plan found" instead of claiming the fewest moves.

I checked the engine against a brute-force solver on 2,000 random schedules, and the results matched. The project has 122 automated tests. I built it with Claude Code as a coding agent.

## Challenges I faced

- **Keeping the agent honest.** It must not invent a schedule or treat "what if" as approval. Every fact comes from the shared engine, and Rovo shows a card listing each move before anything is saved.
- **Adding to Jira, not rebuilding it.** An early version had its own form for scenes. It copied what Jira tickets already do, so I removed it and made the due date the shoot day.
- **When nothing fits.** I tested an actor with jury duty all week, and eight scenes had no day. That led to the option to add a week.

## What I learned

- One Forge backend can serve a page, a ticket section and a Rovo agent.
- An agent is easier to trust when it reports a tested result than when it works out its own.
- The best feature is sometimes the one you delete, because the host product already has it.

## What's next

- A Scene ticket type with real Jira fields, so that cast and location appear in search.
- Skipping shoot days that have already passed.
- Live weather, travel time and crew rest.

**Current limits:** Rain Plan does not account for travel time, crew rest, equipment or live weather. It does not know who is available on added days. It does not check today's date, so once a shoot is under way it could suggest a day that has passed.

---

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
5. Select **Approve**. Then select the issue key on Park run to see its new due date in Jira, and a comment that says why it moved.
6. If your site has Rovo, select **Ask the Rain Plan agent** on the board and ask "What if Maya is out Wednesday?". Do not use Jira's own "Ask Rovo" button, which opens Atlassian's general assistant.
7. Select **Reset sample shoot** to start again.

To use your own ticket, give it a due date, open it, expand **Scene details** on the right, fill it in and select **Add to shoot**.
