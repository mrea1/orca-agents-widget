# Orca Agents widget

An iPhone/iPad Home Screen widget for the Claude app. It shows:

- PRs sent to review and PRs merged today, per machine (Dox laptop, Radar laptop, Beelink). A machine at zero shows orange zeros.
- The most recent Orca workspaces, active or done, however old (up to 6 per machine, as each machine sends them). Tap one to open its PR.

Each machine serves its status inside the tailnet at `/orca-agents`. For the PR counts, the reply includes:

```json
{"ok": true, "agents": [...], "today": {"review": 2, "merged": 1}}
```

## Files

- `widget.js`: the widget's code. `VERSION` at the top is shown in the widget.
- `widget.json`: name, hosts and settings.

## Releases

Each change is a release: bump `VERSION` in `widget.js`, add a line to `CHANGELOG.md`, commit, and tag `vX.Y.Z`.
Patch and minor bumps only; the major version changes only when Matt says so.
