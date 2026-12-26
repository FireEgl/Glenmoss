# Glenmoss development guide

Glenmoss is an autonomous pixel-art life simulator. People watch a living valley and can follow individuals. Preserve the ability to leave it running unattended. Check the relevant section of `README.md` and the closest tests before changing behavior.

Use the [design history](docs/design-history.md#where-to-start) to find the reason for a rule and the tests that cover it. Check later entries for revisions, especially for monster retreat, lantern fuel and idle visitors. When a change supersedes an earlier decision, record what changed and why in the history.

## Working locally

- Run commands from the repository root. Use Node.js 24 for development. Run `npm ci` for the full test suite and optional visitor server. Keep the normal Node server and offline viewer usable without installing dependencies.
- Use a separate save for experiments. Run `GLENMOSS_SAVE="$(mktemp -d)/world.json" PORT=3100 node server.js` and open http://127.0.0.1:3100/ to start the simulation. Substitute `npm run mcp` for `node server.js` to test visitors.
- Leave the user's running world, `valley.json`, backups and browser storage alone. Keep local Pi settings, MCP credentials, recordings and test saves out of Git.

## Where changes belong

- `src/world.js` drives both editions. Keep changes deterministic for a given seed and sequence of inputs. Use the world's saved random state for behavior. Add defaults or migrations in `restore` and test loading an older world when adding state.
- The simulation advances in 0.1-second steps at normal speed. Use `w.tick` for elapsed work and movement. Use `day(w)` and `time(w)` for calendar events and daylight. Test long days, long nights and a locked clock when a rule depends on time.
- Preserve visible arrivals from the valley edges and the travel, work and delivery stages of jobs. Credit supplies at the appropriate stage. Check interrupted tasks, occupied targets and urgent needs.
- `server.js` owns the shared clock and disk save. `src/view.js` handles browser controls and communication. Check `src/camera.js` for framing, `src/backup.js` for import/export, and `index.html` and `src/style.css` for UI.
- `src/paint.js` and `src/monsters.js` draw pixel art. Inspect sprites at native size and enlarged with nearest-neighbor scaling. Keep animation smooth between ticks. Preserve the offline assets, Web Audio controls and buffered ambience in `src/sound.js`.
- The optional visitor MCP server is local to Node. Check `mcp/tools.js`, `mcp/duties.js`, `mcp/watch.js` and `docs/mcp.md` together. Preserve loopback restrictions and session ownership. Visitors leave the save on shutdown while the results of their work persist.
- `src/work.js` supplies movement and work timings to the simulation and MCP estimates. Keep shared job execution in `src/world.js`. Check estimates against real trips for both younger and older visitors, including queued deliveries.
- Visitors age and die under the same rules as residents. Only permanent residents marry, fill trades or retire from the ranger post. Visitors choose one work cycle per order. Idle visitors seek safe rest and `auto` means passive leisure. Keep regular residents autonomous. Preserve compact tool responses, estimates and progress behavior.

## Verify the change

1. Add or update a focused regression test under `tests/`. Use `node --test tests/eggs.test.js` for nests or `node --test tests/visitors.test.js tests/mcp.test.js` for visitor changes. Use `node scripts/balance.js midnight 2 8` for two simulated hours across eight seeds. Other modes include `noon`, `dusk`, `winter` and `sync`.
2. After changing bundled sources, run `npm run build` and include the regenerated `Glenmoss.html`. Edit the source files, never the generated page. `bundle.js` also synchronizes the version footer in `index.html` from `package.json`. The backup tests compare the bundle byte for byte.
3. Run `npm test` and `git diff --check`. Update the relevant docs when behavior or setup changes.
4. For visual changes use `/skill:glenmoss-check` in Pi or run `node tools/pi/check.mjs` after the [optional setup](tools/pi/README.md). Compare screenshots and ordered frames with `report.json`. Exercise the affected controls and check the offline edition when relevant. The video is silent. Verify audio separately on the affected browser and device.
5. Report the checks run, any gaps and paths to useful evidence. Keep changes focused on the request.
