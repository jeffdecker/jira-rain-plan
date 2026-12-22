# Rain Plan: shared contracts

The agreed interfaces between track A (engine), track B (board) and track C (Jira backend). Names, constants and types are in `src/shared/contracts.js`. This file explains the behavior behind them.

Only the orchestrator changes this file, `src/shared/`, `manifest.yml` and the root `package.json`. If a contract does not work for your track, ask the orchestrator instead of working around it.

## Who owns which files

| Owner | Files |
| --- | --- |
| Track A | `src/engine/`, `test/engine/` |
| Track B | `static/main-custom-ui/`, including its own `package.json` |
| Track C | `src/index.js`, any new folders it needs under `src/`, `test/backend/` |
| Agent track | `src/actions.js`, `static/agent/prompt.txt`, `test/actions/`, and small additions to `src/backend/` |
| Orchestrator | `manifest.yml`, root `package.json`, `src/shared/`, `test/shared/`, the root `.md` files |

In a new worktree, run `npm install` in the root and in `static/main-custom-ui`. Then `npm test` runs every test, `npm run build` builds the board, and `forge lint` checks the manifest.

## Engine (track A)

```js
import { planReschedule } from './engine/index.js';

const result = planReschedule(schedule, disruption);
```

`schedule` is a `Schedule`, `disruption` is a `Disruption` and `result` is a `PlanResult`. The function is synchronous, does not change its inputs, and always gives the same result for the same input. Callers validate the input first. An optional third argument, used only by `src/engine/extra-week.js`, gives the scenes as they were before a first planning step.

- **Blocked:** a scene is blocked when its current day breaks the rain rule or a cast rule. `castUnavailable` and `castOut` both count.
- **Moves:** `moves` lists only scenes whose date changes. A scene moved to make room for another has the reason `MAKE_ROOM`.
- **Unscheduled:** the scene fits on no day. `reasons` says why for each shoot day, and `reasonText` sums it up.
- **Who can be unscheduled:** only blocked scenes. A scene that can stay where it is never loses its day to help others.
- **Time freed by unscheduled scenes:** other scenes may use it, although the unscheduled scene keeps its old date in Jira.
- **Order:** `blocked`, `moves` and `unscheduled` are sorted by scene number, then by ID.
- **No disruption:** the sample shoot returns three empty lists and `optimal: true`.
- **Day limit:** a move must never take a day over 600 minutes. If a day is already over before the disruption, its scenes may stay, but no scene may be added to it.
- **Final tie-break:** "earliest dates, then lowest scene number" means the smallest total of day positions across the moved scenes. If that is equal, compare the scenes in scene number order and prefer the plan that gives the first differing scene the earlier day.
- **Search cap:** count search steps, not elapsed time, because a time limit could give different plans on different runs. A resolver has 25 seconds in total. Aim to finish within 5.
- **Text:** `reasonText` is a plain sentence for the user, such as "Rain on Thu Dec 31, and this is an exterior scene." Format dates with `formatDay` from `src/shared/dates.js`.

## Resolvers (track C provides, track B calls)

Call them with `invoke(RESOLVERS.name, payload)` from `@forge/bridge`. The backend takes the project from `context.extension.project` and the user from `context.accountId`, never from the payload.

| Resolver | Payload | Success response |
| --- | --- | --- |
| `getSchedule` | none | `{ ok: true, schedule, missing }` |
| `loadSampleShoot` | `{ reset?: boolean }` | `{ ok: true, schedule, created }` |
| `simulateDisruption` | `{ rainDates, castOut, extraWeek?: boolean }` | `{ ok: true, plan }` |
| `applyPlan` | `{ planId }` | `{ ok: true, schedule, updated, failed }` |
| `removeMissingScenes` | none | `{ ok: true, schedule, removed }` |
| `getSceneDetails` | none | `{ ok: true, inShoot, scene, dueDate, knownCast }` |
| `saveSceneDetails` | `{ cast, location, setting, time, minutes }` | same as `getSceneDetails` |
| `removeScene` | none | same as `getSceneDetails` |

Every expected failure returns `{ ok: false, error: { code, message } }`. `message` is ready to show to the user. The board must also handle `invoke` itself being rejected, for example by a timeout.

- **`getSchedule`:** a project with no scenes returns empty lists. The board then offers "Load sample shoot".
- **`loadSampleShoot`:** creates only the sample scenes that are missing, dated with `nextMonday`. `created` is how many it made. With `reset: true` it also puts existing sample scenes back to their original details, dated to the coming week, so that the demo can be repeated.
- **`simulateDisruption`:** always send every disruption currently switched on, not just the latest one. It saves the plan but changes nothing in Jira.
- **Extra week:** only when the user asks for it. With `extraWeek: true`, the current days are planned first (`src/engine/extra-week.js`). Only if a scene fits on none of them are the five weekdays after the last one opened, for that scene or for one that makes room for it. `plan.addedDays` lists the new days that the plan uses. They become shoot days when the plan is approved. Nobody's availability on them is known, so the board and the agent must say so.
- **`applyPlan`:** the only resolver that applies a plan. `updated` and `failed` are lists of issue keys. If `failed` is not empty, the board offers a retry that calls `applyPlan` with the same `planId`.
- **Shoot day:** the issue's due date, wherever in Jira it was set. The `shootDate` in the scene property is a copy that counts only if the issue has no due date, for example in a project without that field. Approve changes both in one request, which also adds a comment with the old day, the new day and the reason. If Jira refuses the comment, the scene still moves.
- **Scene details on a ticket:** the last three calls come from the `jira:issueContext` section, and Forge's context says which ticket. `saveSceneDetails` makes the ticket a scene of the shoot, or changes its details, and is safe to repeat. It needs a due date. It never creates, renames or moves an issue: that is Jira's job. The backend chooses the scene number, and keeps the sample's numbers free in a shoot that has sample scenes. Tickets that a user made into scenes carry `own: true` in their property, and loading or resetting the sample shoot never changes them. `removeScene` takes the ticket out of the shoot and changes nothing in Jira.
- **Missing scenes:** `missing` counts recorded scenes that Jira did not return, because they were deleted or are hidden from this user. No plan is made or applied while there are any. `removeMissingScenes` takes them out of the shoot, and only a project admin may do that.
- **Staying up to date:** the board calls `getSchedule` every 5 seconds while its tab is visible, and shows what changed. It never swaps an open proposal: it says that the schedule changed and offers a reload.
- **One week at a time:** the board shows one calendar week, with arrows to move between weeks. A week without shoot days between the first and the last still counts and is shown empty, so week numbers follow the calendar. If a proposal moves scenes into a week that is not on screen, it says so.
- **Discard:** happens only in the board. The saved plan expires by itself.
- **Unscheduled scenes:** Approve does not change them in Jira. The board must say that they keep their old date and still need a decision.

## Jira and storage (track C)

**Shoot record:** stored under `storageKeys.shoot(projectId)` as `{ days, castUnavailable, sceneIssueIds }`. The scene record has no place for these. Without `days`, a day would vanish from the board once its last scene moved away. `days` in a `Schedule` is this list plus any other date that a scene has.

**Reading scenes:** fetch `sceneIssueIds` with `POST /rest/api/3/issue/bulkfetch`, asking for the `rain-plan-scene` property. Do not rely on JQL search for this, because its results can lag behind recent writes. Skip any issue that is missing, that is in another project, or whose property is not a valid scene record.

**Avoiding duplicates:** before creating anything, check both `sceneIssueIds` and a JQL search for the `rain-plan-sample` label in the project. The search also recovers the scenes if the app was reinstalled and its storage was cleared. Two calls at almost the same moment must not create duplicates either.

**Plan record:** stored under `storageKeys.plan(planId)` with the project ID, the account ID, the base schedule and its fingerprint, and a one-day TTL. Expired values can stay readable for up to 48 hours, so check the age yourself. `applyPlan` refuses a plan made in another project or by another user.

**Fingerprint check:** use `fingerprintSchedule` from `src/shared/fingerprint.js`. After a partly failed apply, save the fingerprint of the base schedule with the successful moves applied. A retry then writes only the remaining moves, and still refuses if anyone else changed the schedule.

**Jira calls:** always as the current user, through `asUser()`. When creating the sample, set the label and the due date only if the project allows those fields.

## Board (track B)

- Build mock data from `buildSampleShoot(nextMonday(today))` in `src/shared/sample-shoot.js`. Remove the mock mode from the production build.
- Import only `contracts.js`, `dates.js` and `sample-shoot.js` from `src/shared/`. `fingerprint.js` needs Node.
- Put styles in CSS files. The manifest does not allow injected `<style>` tags, and allowing them would change the app's permissions.
- Disable "Load sample shoot" and Approve while they are running.
- In a proposed plan, leave unscheduled scenes out of each day's planned minutes.
- Show "Best plan found" when `optimal` is false. Do not claim the fewest moves in that case.

## Rovo agent (agent track)

Three action functions in `src/actions.js`, called by Rovo as `(payload, context)`. They call the same core functions in `src/backend/` as the board, so the agent and the board cannot give different answers. They contain no scheduling logic of their own.

| Function | Payload | Core function |
| --- | --- | --- |
| `getScheduleAction` | `{ projectKey? }` | `getSchedule` |
| `simulateDisruptionAction` | `{ projectKey?, rainDates?, castOut?, extraWeek? }` | `simulateDisruption` |
| `applyPlanAction` | `{ changes, planId }` | `applyPlan` |

- **Inputs are untrusted:** an AI model writes them. All are text except `extraWeek`, which is true or false, and any can be missing, empty or wrong. Reject what does not parse, with a message that tells the agent how to correct it.
- **Text formats:** `rainDates` is `YYYY-MM-DD` values separated by commas. `castOut` is `Name:YYYY-MM-DD` entries separated by commas. Ignore spaces and the case of names. At least one disruption is needed.
- **Project:** use `projectKey` if given, otherwise the project in `payload.context.jira`. Look it up in Jira as the current user, which also checks that they can see it, and use the ID that Jira returns.
- **User:** only from the function `context`, never from the payload.
- **Applying:** `applyPlanAction` gets the project from the saved plan, after checking that the plan belongs to this user. All other checks in `applyPlan` stay as they are.
- **Confirmation card:** Rovo shows an UPDATE action's name and inputs, and the user confirms them. So a plan comes with a one-line `changes` summary, the agent copies it into `applyPlanAction`, and a summary that does not match the saved plan is refused.
- **Results:** `{ ok: true, ... }` or `{ ok: false, message }`. Keep them small and easy to retell: scene numbers, titles, issue keys, reasons, and every date both as `YYYY-MM-DD` and as `formatDay` text. A simulation says that nothing has been saved, and whether the plan is the best possible or only the best found. Unscheduled scenes say that they keep their old date.
- **Prompt:** get every scheduling fact from the actions, never work out a schedule, show the plan and ask before applying it, and treat only a clear yes in a later message as approval. If a new disruption is mentioned, make a new plan that includes all of them.

## Permissions

`read:jira-work`, `write:jira-work` and `storage:app` cover every call above. This was checked against Atlassian's API specification on December 22, 2026. A new scope means that every site has to approve the app again, so ask before relying on one.
