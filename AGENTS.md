# Rain Plan: instructions for coding agents

Read these before writing code:

1. `CLAUDE.md`: how we work, decisions already made, and checked Forge facts.
2. `APP_PLAN.md`: the specification.
3. `CONTRACTS.md`: the interfaces between tracks, and who owns which files.
4. `CHECKLIST.md`: the task list.

This file replaces the one from the Forge template, which required UI Kit. The Rain Plan board uses Custom UI (React and Vite), so UI Kit component rules do not apply.

## Rules that are easy to miss

- Write plain JavaScript, with comments that a developer new to Forge can follow.
- Check Forge modules, scopes and APIs against developer.atlassian.com instead of memory.
- Call Jira with `asUser()`, so that Jira's own permissions apply.
- Run `forge lint` after every manifest change, and never deploy with `--no-verify`.
- Pass `--non-interactive` to `forge deploy`.
- Run `npm run build` before every deploy. Forge uploads the built board as it is.
- Track agents never edit `manifest.yml` and never run `forge deploy`, `forge install` or `forge tunnel`.
- Request a Copilot review on every pull request and answer each comment. The steps are under "Copilot review" in `CLAUDE.md`.
