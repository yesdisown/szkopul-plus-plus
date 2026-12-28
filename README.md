# szkopul++

Some QoL improvements for [Szkopuł](https://szkopul.edu.pl):

## Key features:

- A cool new minimal homepage (toggle it and its individual elements from the extension popup): search under the logo (`Ctrl+K`), pinned contests, todo list and activity heatmap
- Todo list for problems — add tasks from the problemset, archive, contest problem lists and task pages; automatic status/points, random unsolved task and clearing completed tasks
- Contest solve counts column on contest problem lists (based on the ranking, cached for 24h)
- Hiding task results, submission results and initial testing (shown as `???` placeholders)
- a fucking heatmap 🔥🔥🔥🔥🔥
- Virtual contests: add tasks with the clock icons in the problemset and archive (or add a whole archive stage), choose the duration and start from the popup. While the contest is running, a collapsible mini timer with the task list stays in the corner of Szkopuł pages; when time is up, a centered results modal shows points, solved tasks, attempts and per-task best scores. Closing the results clears the contest and restores any results visibility switched off for the contest.

## Install (unpacked)

### Chromium

1. Open `chrome://extensions`
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing the extension.

### Firefox

- Requires Firefox 109+ (Manifest V3 content scripts). Uses `browser.*` when available and `chrome.*` otherwise.
- Temporary install: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, select `manifest.json`.
- Permanent install: zip the directory as `.xpi` and install.

## Notes

- Everything is stored locally in `chrome.storage.local` (`szkpp.settings`, `szkpp.pins`, `szkpp.todo`, `szkpp.activity`, `szkpp.contests`, `szkpp.contestStats`, `szkpp.virtual`) and synced live between open Szkopuł tabs.
- The contests list is fetched live from `/contest/`, cached for instant first paint, then refreshed in the background; archived contests are hidden unless already pinned.
- Activity status refreshes when the home page loads or regains focus; old plain-text todo entries from earlier versions are ignored.
- Virtual contest summaries are computed from your `/submissions/` pages and cached in `szkpp.virtual`; all network requests go only to `szkopul.edu.pl`.
- The content script skips PDF documents, so the mini timer and results modal do not appear on task statement PDFs.
