---
name: glenmoss-check
description: Verify a local Glenmoss simulation in a clean Playwright browser. Capture the canvas and Village journal, inspect video frames, and compare them with the Node server's world state.
---

# Check a local Glenmoss change

Run `node tools/pi/check.mjs` from the Glenmoss repository root (three directories up from this file's directory). If the user wants to watch, add `--headed`. Supported options include `--seed 1`, `--seconds 12` (3 to 120), and `--browser firefox`, `--browser chromium` or `--browser webkit`.

Use Node.js 24 and FFmpeg. First-time setup for Firefox is `(cd tools/pi && npm ci --ignore-scripts && npx playwright install firefox)`. For another browser, install its matching Playwright build. See `tools/pi/README.md` for setup and troubleshooting.

The script creates a temporary world and profile. Keep the user's usual server, personal browser, and valley.json untouched. It does not require the visitor MCP server.

1. For code changes, inspect the relevant source and run targeted Node tests. The source of truth for drawing is src/paint.js and src/monsters.js. The simulation lives in src/world.js. Avoid editing generated Glenmoss.html directly.
2. Run the check. Read report.json from the printed output directory and inspect any errors. A moving tick counter alone cannot verify the drawing.
3. Use Pi's **read** tool on after.png and journal.png. For motion, read a few numbered frame PNGs in order. Avoid pasting base64 or sending a whole recording to the text reader. If images are unavailable, say which visual checks are still open. Keep the original WebM for human review. Audio is absent.
4. Compare the visible result with the requested behavior. For fast glitches, extract a small time range from the WebM at a higher frame rate. For long-term behavior, run seeded simulation tests in Node. A short recording cannot prove long-term balance.
5. After edits to bundled sources, run `npm run build` and `npm test`. Report the seed, browser, evidence, artifacts and remaining uncertainty. Do not publish, push or replace the user's live save as part of a check.
