# Rain Plan: app plan

Rain Plan is a Jira app that rebuilds a video shoot schedule when rain or a missing cast member makes the current one impossible. It moves as few scenes as it can, explains each move, and updates Jira only after someone approves.

It is an entry for Codegeist 2026, whose theme is "Build with context. Ship with confidence." The scenes, cast, locations and dates already held in Jira are the context. The checked, approved plan is the confidence.

## What we want to achieve

- Submit a complete, working entry before 3:00 PM ET on December 22, 2026.
- Enter the Apps for Specialized Industries category, for film and video production.
- Qualify for the Best Agents bonus ($1,500, six winners) if the Rovo agent works in production.
- Let a judge see the main result within two minutes of installing.

The category prizes are $15,000, $8,000 and $5,000. One entry can win one category prize and one bonus prize.

## Who it is for

The main user is a producer or production coordinator on an in-house video team or at an agency that already plans work in Jira. Large film crews often use dedicated scheduling software and are not the target.

When a shoot day falls through, this person has to check every scene against cast, location and hours by hand, then tell everyone what changed. Rain Plan does the checking and records the new dates in Jira.

## Main user flow

1. The producer opens Rain Plan in a Jira project and sees the week as a stripboard, with one column per shoot day.
2. They mark Thursday as rained out, or Maya as unavailable on Wednesday.
3. The app marks the scenes that can no longer shoot and states why.
4. It shows a proposed schedule with the moved scenes highlighted.
5. The producer approves, and Jira is updated. Discarding changes nothing.
6. In Rovo chat, they can ask the same question in plain language and get the same plan.

## Features

| Priority | Feature |
| --- | --- |
| Must have | Load sample shoot, stripboard, rain and cast-out controls, proposed plan with reasons, Approve and Discard |
| Should have | Rovo agent with three actions, using the same scheduling engine |
| Added December 22 | Extra week, Scene details on any ticket, due date as the shoot day, open a scene's ticket from the board |
| Stretch | A Scene issue type with real Jira fields, rovo:mcp module, drag and drop |
| Not today | Live weather data, Confluence call sheets, Teamwork Graph, Marketplace listing, cost estimates |

## Technical design

These are design decisions to verify against current Forge documentation while building.

| Part | Choice |
| --- | --- |
| Board | jira:projectPage with Custom UI (React and Vite). Custom UI gives control over strip colors and animation. |
| Backend | Forge functions through a resolver, on the Node 24 runtime. |
| Engine | Plain JavaScript in src/engine, with no Forge imports, shared by the board and the agent. |
| Scene data | One Jira issue per scene. Details sit in an issue property named rain-plan-scene. |
| Proposed plans | Forge key-value storage, under a plan ID, with a fingerprint of the schedule it was based on. |
| Agent | rovo:agent plus action modules. |
| Scopes | Start with read:jira-work, write:jira-work and storage:app. Add others only if forge lint or a failed call shows they are needed. |
| External services | None. No data leaves Atlassian, and no Forge LLM calls, which could be charged. |

Read and write Jira as the current user, so that Jira permissions apply. The shoot day is the issue's due date, so that people can also change it anywhere in Jira. A copy in the issue property is used only when an issue has no due date. (Changed December 22: the user wants Rain Plan to add to Jira, not to replace parts of it.)

### Scene record

- sceneNumber: integer
- cast: list of names
- location: text
- setting: INT or EXT
- time: DAY or NIGHT
- minutes: planned shooting time
- shootDate: YYYY-MM-DD, used only when the issue has no due date

### Strip colors

| Scene type | Color | Hex |
| --- | --- | --- |
| Interior day | White | #FBFAF5 |
| Exterior day | Yellow | #FFCB3D |
| Interior night | Blue | #6FB1EA |
| Exterior night | Green | #63BF8A |

Print the scene type as text on each strip too, so that color is not the only signal. The thumbnail uses the same colors on a dark background (#14212E).

## Scheduling rules

A plan is valid only if it meets all of these:

- No exterior scene is scheduled on a rained-out day.
- Every cast member in a scene is available that day.
- Each day has at most 600 planned minutes.
- Scenes stay within the existing shoot days, unless the user asks for an extra week. Then, if a scene fits on no existing day, the next five weekdays can be used for it, or for a scene that makes room for it. (Added December 22 after the user tested a cast member with jury duty all week.)

Among valid plans, choose in this order:

1. Fewest scenes left unscheduled.
2. Fewest scenes moved.
3. Fewest different locations per day, added up over the week.
4. Earliest dates, then lowest scene number, so that ties always resolve the same way.

Use a branch-and-bound search. Try moving only the blocked scenes first, then allow other scenes to move if that leaves something unscheduled. Cap the search so that it stays well inside the function time limit. If it hits the cap, label the result "best plan found" rather than claiming the fewest moves.

The app does not model travel time, crew rest between days or equipment. State this in the Devpost text.

## Sample shoot: Coffee Run

All names are fictional. The shoot runs Monday to Friday. Priya is unavailable Wednesday, and Sam is available only on Tuesday.

| Scene | Title | Type | Location | Cast | Minutes | Day |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Morning rush | INT DAY | Cafe | Maya, Theo | 150 | Mon |
| 2 | Wrong order | INT DAY | Cafe | Maya, Priya | 120 | Mon |
| 3 | Closing time | INT NIGHT | Cafe | Theo | 150 | Mon |
| 4 | The pitch | INT DAY | Office | Priya, Sam | 180 | Tue |
| 5 | Elevator silence | INT DAY | Office | Maya, Sam | 90 | Tue |
| 6 | Late email | INT NIGHT | Office | Sam | 120 | Tue |
| 7 | The argument | INT DAY | Apartment | Maya, Theo | 180 | Wed |
| 8 | Packing boxes | INT DAY | Apartment | Maya | 120 | Wed |
| 9 | Phone call | INT NIGHT | Apartment | Theo | 90 | Wed |
| 10 | Park run | EXT DAY | Park | Maya, Priya | 180 | Thu |
| 11 | Bench talk | EXT DAY | Park | Maya, Theo | 150 | Thu |
| 12 | Hallway | INT DAY | Apartment | Priya, Theo | 90 | Thu |
| 13 | Rooftop finale | EXT NIGHT | Rooftop | Maya, Theo | 180 | Fri |
| 14 | Street walk | EXT DAY | Street | Priya | 120 | Fri |

### Expected results

| Disruption | Blocked scenes | Expected result |
| --- | --- | --- |
| None | None | Schedule is valid, no moves |
| Rain Thursday | 10, 11 | Both placed, exactly 2 moves |
| Maya out Wednesday | 7, 8 | Both placed, exactly 2 moves |
| Rain Thursday and Maya out Wednesday | 7, 8, 10, 11 | All placed, exactly 4 moves |
| Maya out all week | 1, 2, 5, 7, 8, 10, 11, 13 | All 8 reported as unscheduled, with the reason. Other scenes stay put. |

## Rovo agent

The agent is named Rain Plan. Its prompt tells it to use the actions for every scheduling fact, never to work out a schedule itself, and to ask for approval before applying a plan.

| Action | Verb | Inputs | Result |
| --- | --- | --- | --- |
| get-schedule | GET | projectKey | Current scenes by day |
| simulate-disruption | GET | projectKey, rainDates, castOut | Plan ID, moves, reasons, unscheduled scenes |
| apply-plan | UPDATE | planId | Updated scenes, or a refusal if the schedule has changed |

Action inputs can only be text, numbers or true/false. Pass rainDates as comma-separated dates and castOut as entries such as "Maya:2026-12-30". Reject input that does not parse. Take the user's identity from the function context, never from an input.

## Safety and reliability

- Validate every input in the backend, including inputs from the agent.
- Before applying a plan, compare the current schedule with the saved fingerprint and refuse if they differ.
- If some Jira updates fail, list which scenes were updated and which were not. Offer a retry.
- Label sample issues rain-plan-sample. Never edit or delete issues that the app did not create or that have no scene data.

## How the entry will be judged

The five criteria count equally.

| Criterion | What we show |
| --- | --- |
| Technological implementation | A tested constraint search that writes to real Jira issues, shared by the board and the agent |
| Design | A readable stripboard, visible reasons and clear approval |
| Potential impact | A specific user and a common production problem |
| Innovation | A film scheduling board inside Jira. No similar entry appeared in one public search on December 22, and the official gallery was still hidden. |
| Presentation | One short story from disruption to approved plan |

## Video outline (about 2.5 minutes)

1. 0:00 to 0:15. The problem: the shoot starts Monday, and Thursday's park scenes are rained out. (Changed December 22 from "Wednesday night", because the plan moves those scenes to Monday and Tuesday.)
2. 0:15 to 0:35. The Coffee Run board and what the colors mean.
3. 0:35 to 1:15. Mark Thursday as rained out. Show the two blocked scenes, the proposed moves and the reasons.
4. 1:15 to 1:35. Approve, then open a Jira issue to show the new date.
5. 1:35 to 2:05. Ask the Rovo agent about Maya being out Wednesday.
6. 2:05 to 2:30. How it is built, who it helps, and the closing line.

## Known risks

| Risk | Response |
| --- | --- |
| No Forge experience and one day to build | Deploy the starter app first. Finish the board before the agent. |
| Judges' test sites may not have Rovo | The board works without it, and the video shows the agent. A developer forum question about this had no reply when checked. |
| The install link fails for judges | Test it on a second site before recording. |
| Many film crews do not use Jira | Pitch to in-house and agency video teams, and do not claim wider demand without evidence. |

## Reference links

- [Codegeist 2026](https://codegeist2026.devpost.com/)
- [Official rules](https://codegeist2026.devpost.com/rules)
- [Forge: getting started](https://developer.atlassian.com/platform/forge/getting-started/)
- [Forge: Jira project page module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/)
- [Forge: Rovo agent module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/)
- [Forge: action module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/)
- [Forge: sharing an app by link](https://developer.atlassian.com/platform/forge/distribute-your-apps/)
- [Forge MCP server for coding agents](https://developer.atlassian.com/platform/forge/forge-mcp/)
