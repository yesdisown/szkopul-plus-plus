# szkopul++

Some QoL improvements for [Szkopuł](https://szkopul.edu.pl):

## Key features:

- A cool new minimal homepage (toggle it and its individual elements from the extension popup)
- Todo list for problems
- a fucking heatmap 🔥🔥🔥🔥🔥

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

- Everything is stored locally in `chrome.storage.local` (`szkpp.pins`, `szkpp.todo`, `szkpp.activity`, `szkpp.contests`) and synced live between open Szkopuł tabs.
- The contests list is fetched live from `/contest/`, cached for instant first paint, then refreshed in the background; archived contests are hidden unless already pinned.
- Activity status refreshes when the home page loads or regains focus; old plain-text todo entries from earlier versions are ignored.
