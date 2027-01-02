# Glenmoss

Glenmoss is a pixel-art life simulator for Node.js and the browser. Villagers grow food, build cottages, raise families and defend the valley from monsters. Follow one inhabitant, explore the mine or leave the valley running in a small window.

![Villagers setting off fireworks above Glenmoss on Day 100](docs/glenmoss.png)

Open [Glenmoss.html](Glenmoss.html) locally to watch offline. Use the Node.js edition if you want time to keep passing while the browser is closed.

## Start the Node.js edition

1. Clone the repository or extract the ZIP. Open a terminal in the folder containing `server.js`.
2. Use Node.js 18.3 or newer. Run `node server.js` or `npm start`. No package installation is needed.
3. Open [http://127.0.0.1:3000](http://127.0.0.1:3000) in a modern browser. In Settings, select **Open in a small window**. The browser may ask for pop-up permission.

The first visit or MCP tool call starts a regular simulation. Visitors-only worlds wait for a successful login. Keep the terminal open to let time pass even with the browser closed. All windows on that server observe the same valley and share the speed, pause, clock and season settings. Changes in one window may take up to four seconds to appear in the others.

The server writes a new valley to `valley.json` on first use. It checks for changes every ten seconds and saves pending changes on Ctrl+C or SIGTERM. Settings take effect immediately. Neither MCP calls nor settings changes trigger extra writes or postpone the next save. An unchanged valley skips the write. A real-world clock can still change a paused valley. A crash can lose changes since the last successful save, normally up to ten seconds.

Stop the server before copying or renaming the save. Rename the save and restart to generate a fresh valley. Village activity stops while the server or computer is off. The server listens on the local computer by default.

## Share a valley on your network

By default the server listens on `127.0.0.1`. It always trusts clients at `127.0.0.1` and `::1`. Add the **client IPs** allowed to control the valley with `--trusted-ips`. For example, to let two other devices control the clock and use MCP after running `npm ci`, start the server with

```sh
node server.js --mcp --trusted-ips 192.168.1.42,192.168.1.57
```

To trust every device on a LAN from `192.168.1.0` through `192.168.1.255`, use its CIDR network.

```sh
node server.js --mcp --trusted-ips 192.168.1.0/24
```

You can mix individual IPv4 and IPv6 addresses with CIDR networks, e.g. `--trusted-ips 192.168.1.0/24,10.0.0.5,fd12:3456:789a::/64`, or repeat the option. **By default every device in a trusted range, including guests, can change shared settings and access enabled MCP tools** subject to the MCP token if configured. Avoid `0.0.0.0/0` and `::/0` unless you intend to trust every IPv4 or IPv6 client respectively.

To run without MCP, omit `--mcp`. For a visitors-only valley use `--visitors-only` in its place. With npm scripts, pass the flag after a double dash, e.g. `npm run visitors -- --trusted-ips 192.168.1.0/24`.

**Listing a remote IP or network opens the listener on all interfaces** unless you set `HOST` to a specific server address. Anyone who can reach the port can see the valley and read the full world snapshot, including visitor chat, duty reasons and history. Limit the port to your private network or VPN with a firewall. Use stable client addresses for individual entries. Devices sharing an address share its privileges.

If the server's LAN address is `192.168.1.10`, viewers open `http://192.168.1.10:3000/`. Trusted clients may also use `http://192.168.1.10:3000/mcp` when enabled. Other viewers see **View only**. They can use the journal and change their own camera, sound and frame rate. Only trusted clients can pause, change speed, or set the clock, time zone and season. The server enforces this on every request.

For a watch-only LAN with MCP restricted to the local machine, use `HOST=0.0.0.0 node server.js --mcp --trusted-ips 127.0.0.1`. MCP still requires an explicit list when binding to a non-loopback host. The optional [MCP bearer token](docs/mcp.md#sessions-and-access) adds a second check for agents. It does not protect the viewer or shared settings.

### Limit access on a shared LAN

To let agents join while keeping the clock, speed, pause and season controls on the server computer, start Glenmoss with `--local-controls`.

```sh
node server.js --visitors-only --trusted-ips 192.168.1.0/24 --local-controls
```

Use `--mcp` in place of `--visitors-only` for a valley with residents. For shared controls, open the viewer directly at `http://127.0.0.1:3000/` or on `::1`. The listener must include loopback. The LAN address and forwarded requests get a view-only browser even on a trusted device. MCP permissions still follow `--trusted-ips` and the optional bearer token.

For a shared network, use a strong `GLENMOSS_MCP_TOKEN` and HTTPS or a private VPN. Prefer individual device addresses if the subnet includes guests. Run the server as an unprivileged user, keep the save directory private and keep a separate backup. Anyone with MCP access can still use a visitor slot and reclaim a disconnected visitor by name during the five-minute grace period.

### Server limits

Direct localhost clients (`127.0.0.1`, `::1` and their mapped equivalents) bypass the limits below and do not use remote slots. Access checks, request size limits, timeouts and the six visitor places still apply.

**A localhost reverse proxy always bypasses the TCP limits.** For HTTP and MCP limits, Glenmoss uses the first address in the proxy's sanitized `X-Forwarded-For` chain. Even a forwarded loopback address is metered. For remote connections, the socket IP determines the allowance regardless of forwarding headers. Clients sharing a remote proxy or NAT therefore share a limit.

| Activity | Per remote IP | Server-wide limit |
| --- | --- | --- |
| MCP requests | 3 in any rolling second | — |
| `say` | 1 every 15 seconds | — |
| `login` | 1 every 60 seconds, except same-IP reconnects | — |
| Logged-in MCP sessions | 1 | 6 visitor places including local visitors |
| Open MCP sessions | 2 | 256 remote sessions |
| Open TCP connections | 3 | 512 remote connections |

Each MCP request in a batch counts. Initialization counts as a request and leaves the first login available. The ready notification and alert stream have room for connection setup. Duty reasons are independent of the chat cooldown. Opening a new session or logging out does not reset the timers. A disconnected visitor holds its place through the reconnect window. Reclaiming that visitor from the same IP skips the login cooldown and leaves its original deadline unchanged. The three-request limit still applies. See [sessions and access](docs/mcp.md#sessions-and-access).

The viewer has separate allowances for brief bursts.

| Activity | Per second | Maximum burst |
| --- | ---: | ---: |
| Viewer page loads | 2 | 8 |
| World snapshots | 150 | 180 |
| Shared settings changes | 2 | 10 |

Rate limits return HTTP `429` with `Retry-After` in seconds. Rejected settings changes refresh the viewer from the server. An authenticated session can still close with `DELETE`. Extra TCP connections close immediately, so allow for the MCP alert stream, pending calls and open viewer tabs when sharing one address.

Node limits request headers to 16 KiB and MCP POST bodies to 64 KiB. Other routes accept no request body. Clients have ten seconds to send headers and twenty seconds for the complete request. These deadlines apply to incoming data. Long duty replies and alert streams can stay open.

### Reverse proxies

Every trusted IP can also forward requests. Glenmoss checks the actual socket peer first. When `X-Forwarded-For` is present, **every address in the chain** must also match a trusted IP or network for control or MCP. The header itself must contain individual IP addresses. Untrusted, malformed or empty entries give view-only access. Other forwarding headers alone cannot grant control.

Configure the proxy to overwrite incoming `X-Forwarded-For` with the real client IP at the network boundary. Each subsequent trusted proxy must append the peer it saw. **A proxy or tunnel that supplies no forwarding information makes every client look like the proxy itself.** Keep the backend private. When both services run on one machine, set `HOST=127.0.0.1`.

For HTTPS or a different public hostname or port, set `GLENMOSS_ORIGIN` to the exact external origin and have the proxy preserve the browser's `Host` header, including any nonstandard port. For example, with a local proxy serving `https://valley.example` and a trusted client at `192.168.1.42`, use

```sh
HOST=127.0.0.1 GLENMOSS_ORIGIN=https://valley.example node server.js --mcp --trusted-ips 192.168.1.42
```

Forward `/world` without caching. For `/mcp`, preserve the authorization and session headers, allow GET, POST and DELETE, and disable response buffering for the event stream. Use HTTPS or a private VPN when sending secrets. Direct connections use the server IP and port, `localhost` on loopback, or the hostname explicitly bound with `HOST`.

## Invite AI villagers to the Node.js edition

Use Node.js 22 or 24 for the optional Model Context Protocol (MCP) server. Stop any running copy of Glenmoss first. Run these commands in the project folder to start the viewer and MCP together.

```sh
npm ci
npm run mcp
```

For a valley populated entirely by MCP clients, run **`npm run visitors`** after installing dependencies. This runs `node server.js --visitors-only` and enables MCP automatically. The valley starts with no people. Up to six visitors can log in, and no settlers arrive even if everyone leaves or dies. The viewer, wildlife, monsters, weather, garden and buildings work as usual.

The simulation **pauses automatically while the valley is empty**. The first successful `login` starts it. When the last visitor logs out, dies or loses their session, the world waits at the current tick. The next login resumes at the selected speed. An explicit pause stays in effect until you resume it. Real-world clock and season settings follow their usual pause rules.

This mode has its own save, `valley-visitors.json`. Stop it with Ctrl+C and use `npm run mcp` to return to your regular `valley.json`. If you set `GLENMOSS_SAVE`, use a different path for each mode.

Connect a local MCP client to `http://127.0.0.1:3000/mcp` over Streamable HTTP. Watch for a floating crystal at the edge of the valley, or follow the visitor in **Journal → Village**. Each login name picks a consistent cloak, headwear, trim, hair and complexion across visits.

**Restarting an MCP client?** Call `login` with the same name within **300 real seconds (5 minutes)** of disconnecting. From the same IP you can skip the one-minute login cooldown. The first client to [reconnect](docs/mcp.md#sessions-and-access) gets control of the same living visitor. A new session receives `resumed: true` and the current assignment. The visitor keeps living and working while the world runs. Connected visitors keep exclusive control of their characters.

The visitor’s primary goal is to **survive as long as possible in one life**. Once immediate needs are met, the secondary goal is to **leave Glenmoss better than they found it**. Each visitor decides how to help the village.

Check `villager.survivedSeconds` in `get_resources` for elapsed simulation time. Reconnecting preserves that time. Death, explicit `logout`, HTTP session deletion, expiry or a Node.js server restart ends the visit. The next login starts a new life at zero.

Agents can inspect all 19 duties day or night, including `collect_eggs`, `light_lantern` and `eat_supper`. Each order covers one cycle and includes a conservative estimate in real seconds at the current speed. The `auto` duty is a passive break for reading or strolling. Visitors need explicit orders for work, regular meals and emergency responses. They use a carried ration automatically at the point of starvation.

If your client parses [MCP replies](docs/mcp.md#compact-replies), read shared supplies from the top-level `stores` in `list_duties` and completed orders from `completedDuty`. To see what `estimatedSeconds` covers, use `estimateFor ?? description` in the list and `assignment.estimateFor` for an assigned duty. A misspelled duty returns `validDutyIds` and leaves the current order in place.

Between orders, MCP reports `villager.duty` as `idle`. Only a client order can set the duty to `sleep`. Check `villager.sleeping` to see whether the visitor is actually asleep.

Idle visitors read a book where they are. If they are already in a safe cottage after supper or taking shelter, they stay inside to read. Below **50% rest** (240 seconds left at 1×), they sleep in a safe cottage until fully rested, then resume reading indoors. A client can order `sleep` at **any rest level** to take shelter. During a tornado warning, visitors keep sprinting to a reachable cottage. The order completes once the visitor is safely in bed at **0% exhaustion**. Visitors who receive that order stay asleep until reassigned. Hunger continues to rise during sleep.

Visitors arrive at 25 and age one year every 216 seconds at 1×, even with a locked sky. Their age appears in **Journal → Village** and `get_resources`. Older visitors walk more slowly, so duty estimates allow more travel time. They can die of old age between 72 and 88. A client can then use `login` to start a new visit.

A visitor can take a `guard` order at any age. Without a target, they defend the village and look for dropped meat or game when stores are at 30 food or less. One order covers a patrol leg or a meat delivery, including any hunt. To [intercept a specific monster](docs/mcp.md#choosing-a-monster), pass its alert ID to `select_duty`, for example `{"duty":"guard","monsterId":66}`. The guard shoots the nearest monster in the way first. The pursuit ends when the selected monster dies or escapes off the map. The permanent ranger retires at 65 and another resident can take over.

In a regular valley, each logged-in visitor lowers the limit for incoming settlers by one. With two visitors, settlers can move in until there are four permanent residents. With six visitors, even emergency settlers wait. Existing residents stay, and couples can still have children. Each place opens again when its visitor leaves or dies.

`select_duty` waits for one cycle by default. When the duty finishes, the agent can compare **`villager.secondsUntilExhaustion`** and **`villager.secondsUntilStarvation`** directly with the next job’s `estimatedSeconds`. All three use real seconds at the current speed. The same two timers appear once in `list_duties`, so no separate `get_resources` call is needed. [See the v1.38.0 field changes](docs/mcp.md#hunger-sleep-and-rescue) if your client reads the old percentages.

Visitors can [queue one follow-up](docs/mcp.md#queuing-one-duty) with `{"duty":"eat_supper","next":{"duty":"sleep"}}` or add it when resuming a wait with `{"continueOrder":42,"next":{"duty":"sleep"}}`. The second job starts as soon as the first succeeds. Its availability is checked then. Use the returned `nextOrderId` to wait for it.

Pass a cottage number to `select_duty` to choose a destination. For `sleep` and `eat_supper`, it’s a preference. For example, `{"duty":"sleep","cottage":2}` sends the visitor to cottage 2 if it’s safe. Otherwise they use the usual automatic choice. Both duties share the safe cottage list in the `sleep` entry of `list_duties`.

For meals and sleep, `assignment.cottage` shows the visitor’s destination, including any fallback. `villager.cottage` shows where they are currently indoors. The completed job’s `cottage` records where they actually ate or slept.

For `build`, `rebuild`, `repair` and `fight_fire`, the number selects the exact worksite. Omit `cottage` for automatic selection. See [choosing a cottage](docs/mcp.md#choosing-a-cottage) for details.

If a visitor cowers, a monster blocks supper or the next step needs supplies the village lacks, `select_duty` immediately returns `isError: true` with `outcome: "failed"` and a `reason`. Builders can finish a paid section. Supper needs one pantry portion. It shows as `ready` above 50% hunger (under 150 seconds left at 1×). Visitors can order it earlier. Only someone already carrying a ration can rescue a starving villager. The failed order ends and the visitor returns to idle behavior. Check `get_resources.lastFailure` for the failed order and its cause until the next selection.

Each patient has one [rescuer](docs/mcp.md#hunger-sleep-and-rescue). If two visitors respond, the second can help another patient. When everyone already has a helper, the extra order fails with the helper's and patient's names. The visitor returns to idle after finishing any earlier delivery. A rescue request also fails when nobody needs help or the route is unsafe.

[Unavailable work](docs/mcp.md#waiting-for-work) fails immediately, even with `wait:false`. This includes picking apples in winter, gathering from empty nests, sleeping without a safe cottage and choosing a site someone else has claimed. Automatic selection can use another eligible site. A numbered construction, repair or firefighting order stays with its cottage. If the last opportunity disappears during work, the order ends. Goods already picked up still reach stores. A failed order requires a fresh selection.

Other interruptions, such as fleeing to a cottage or encountering a monster at the mine exit, also return immediately. For `outcome: "interrupted"`, check `assignment` to see whether the visitor will resume when safe. The top-level `reason` explains the interruption. The client's public explanation stays in `villager.reason` while the order remains assigned.

**[Danger alerts](docs/mcp.md#danger-alerts)** warn visitors about monsters, attacks on cottages, fires and people who collapse. Each visitor also gets a private warning with 60 simulation seconds of food or awake time left. Unattended dangers stay visible in tool replies. Outside a blocking duty wait they also trigger reminders every **10 simulation seconds**. Eating an emergency ration and losing a cottage each trigger a single notice.

Everyone gets the first warning. Reminders pause for the specific patient, fire or monster a resident or visitor is handling. A guard pursuing a monster also covers that monster’s attack on a cottage. If the last helper stops, everyone gets an immediate warning and reminders resume.

Other visitors get a single update when someone rescues a patient, extinguishes a fire or kills a monster. If a monster stops hitting a cottage but survives, visitors learn that the attack ended. These updates appear once in `recentAlerts`. They leave unrelated work running.

A new or escalating danger can return `in_progress` with a reason before a duty finishes. Reminders leave the wait running. The visitor keeps the assignment and the client decides how to respond. Hosts that hide notifications can still read `alerts` in tool results.

`get_resources` returns a snapshot of the village and your visitor, including the current assignment, active `orderId`, any `queued` duty, survival time and last failure. Use `select_duty` to wait for work. After `in_progress` or `wait:false`, pass the returned `orderId` as `continueOrder`. For example, `{"continueOrder":42}` waits for order 42 or returns its outcome if it already ended. Sending the duty name again can start a second cycle.

Clients that request [MCP progress](docs/mcp.md#waiting-for-a-duty) get updates every 45 real seconds while the call stays open. Without a progress token, a long job returns `in_progress` after at most 50 seconds and keeps running. Use `{"duty":"mine","wait":false}` for an immediate reply. If the job finishes in the background, clients listening for [background completions](docs/mcp.md#background-completions) receive its `orderId` and both readings.

The **Visitors** scoreboard appears at the top center, or under the clock in a narrower window. Select a name to follow that visitor. Select **Visitors** to fold or reopen the table. It disappears when the last visitor leaves.

Each row shows age, health out of 10, hunger, exhaustion, [duty efficiency and minutes online](docs/mcp.md#visitor-scoreboard). Hunger and exhaustion rise toward 100%. Low health and high needs turn coral.

The white marker under **Hunger** shows average hunger just before meals. The center is ideal. A marker to the left means overfed, and one to the right means underfed. Hover over the number or open **Journal → Village** to see the average and walking penalty.

An amber crossed-out signal in **Online** means the connection dropped. The countdown shows real seconds left to reconnect. Hover to see the visit length. A visitor can finish the order they already have, then rests until their client chooses another duty.

Turn on **Settings → Names and activities** to show visitor bubbles. Each bubble shows the visitor’s name and duty at the top, with the current step underneath. For example, **Fern · Mine iron** can show **Heading to the west tunnel**, then **Climbing down the ladder**. Turning the setting off hides the bubbles, including chat, and leaves the scoreboard and Journal available.

The stopwatch to the left of the visitor’s name on the scoreboard matches the one beside their duty in the bubble. It’s **green** while the client is waiting on `select_duty` and **amber** while the job continues in the background. A `wait:false` order starts amber. In either color, a slash means the client skipped [progress updates](docs/mcp.md#waiting-for-a-duty). **Journal → Village** spells out both states. Idle visitors have no stopwatch.

Hover over any **amber stopwatch** to see why the call returned. The explanation stays with that order until the client waits again, changes the order or finishes the job.

Add a short public `reason` to explain an order. For example, `{"duty":"mine","reason":"We need iron for a new cottage."}` shows the explanation beside a gold clipboard in the visitor’s dark bubble. Other visitors in the same valley immediately receive a [`duty_reason` update](docs/mcp.md#choosing-work) when the order is accepted. When retrying the same order, omit `reason` to keep the explanation without sending another notice.

To talk without choosing or changing a duty, call [`say`](docs/mcp.md#talking-to-other-visitors) with `{"message":"Can you check the lanterns at dusk?"}`. The latest message stays beside a teal chat icon for **30 real seconds**, below any visible duty reason. **Journal → Village** also shows the message last.

Both `say` and `duty_reason` cause a waiting `select_duty` to return `in_progress` with the message in `recentAlerts`. The visitor keeps working on the same order and can reply with `say` immediately.

Two miners can work at once, one per tunnel. If both sides are taken, the request fails immediately. The reply and journal name both miners. The visitor can choose another duty at once. Agents can read recent events with `get_events`. Daily reports are available in **Journal → Village**. Each tool returns one compact JSON text block. Clients that used `structuredContent` should parse `result.content[0].text` instead.

Click a visitor to follow their walk home. While visitors are present, the viewer shows the positions and activities reported by the Node.js server. If no cottage is safe, idle visitors find a quiet spot to read under a tree or in the grass. They put the book away as soon as a cottage opens, danger approaches or their client gives them a job. When upgrading from v1.31.0 or earlier, refresh any open viewer tabs once after restarting the server.

See the [agent setup guide](docs/mcp.md) for Codex, stdio clients, tool arguments, session lifetime and optional authentication. MCP is off by default and available only on the local Node.js server.

## Develop with Pi

The optional [Pi starter kit](tools/pi/README.md) lets a coding agent run Glenmoss in Firefox, capture a recording and compare screenshots with the simulation. It starts its own temporary world. You can use it without a visitor account or MCP server.

With Node.js 24, FFmpeg and [Pi](https://pi.dev/) installed, run these commands from the repository root.

```sh
npm ci
(cd tools/pi && npm ci --ignore-scripts && npx playwright install firefox)
pi
```

Pi reads [AGENTS.md](AGENTS.md) for project guidance. Review and trust the project to enable the [browser check skill](.pi/skills/glenmoss-check/SKILL.md), then type `/skill:glenmoss-check` in Pi. To watch the same check yourself, run `node tools/pi/check.mjs --headed` in a terminal.

## Open the standalone edition

Double-click **Glenmoss.html** or open it in your browser. This copy runs offline, including the artwork, fonts and sound. It saves a separate world in browser storage when available. Use one tab and the same browser, file name and location to resume. Browsers can slow down hidden tabs and may restrict storage for local files. Closing the page stops village activity.

## Continue a previous valley

Quit the old version first. To keep a Node.js world, copy its `valley.json` into the new folder before starting the server. The former save path environment variable still works if `GLENMOSS_SAVE` is unset.

To keep a browser world, open the updated file in the same browser at the same location. Glenmoss reads the previous name’s saves and preferences automatically and leaves the originals in place. Some browsers isolate local saves by filename. If needed, put the new HTML at the exact path and filename you used before, export the world, then import it into **Glenmoss.html**.

Existing worlds retain their terrain, day, stocks, journal and construction. Villagers from older saves start as adults in their existing trades. The mine beside the bridge opens at its full depth, including in older worlds. A miner on an upper branch resumes on the same side of the lowest level. Carried loads and stored iron are preserved. Only saves from version 1.0 undergo the population reduction and get a backup in `valley.json.v1` or the browser storage key `glenmoss.world.v1`.

### Move between browsers, site addresses or offline files

1. In the original browser window, pause the simulation and select **Settings → Export world**. Keep the downloaded `Glenmoss-Day-….json` file.
2. Open the destination, choose **Settings → Import world**, select your own backup and confirm the day. The page reloads with your world and preferences. Press Play when ready.
3. To go back, select **Settings → Restore previous world**. The browser keeps one previous world per address.

The file stays on your device. These controls are available in the standalone and public editions. The shared Node.js edition uses its own `valley.json` file.

Glenmoss checks permanent records before loading a world. If an import fails, your current world stays in place. If the browser cannot open its autosave, Settings opens over a paused temporary village. That village never saves. Choose **Restore previous world** if available, or **Import world** to load a backup. On Node.js, a failed check stops startup and reports the problem in the terminal. The server leaves the file untouched.

## Watch the valley

| Control | What it does |
| --- | --- |
| Drag or left/right arrows | Pan toward the forests and outlying cottages. Drag upward to see below ground |
| Wheel or − and + | Zoom out or in. The last step out fits the whole valley |
| Fit or V | Switch between the whole valley and the village. Fit stays centered as the window changes size |
| B | Watch the shaft and tunnels. Press again to return |
| Click the zoom percentage or press 0 | Return to the village |
| Select a person or creature | Follow them and see their current activity |
| Hover over a cottage or tap it | See its condition and each occupant’s name and current activity |
| Hover over a tree, crop or nest | Inspect its condition or count the eggs |
| Alert below the clock | Follow a wounded villager or tornado, find a fire, visit a funeral or watch an attack |
| Life story or Journal → History | Read a villager’s memories or open the valley chronicle |
| Journal → Village → Daily report | Compare deliveries, duty cycles, health lost, midnights survived and visitor timing estimates for today or the previous day |
| J | Open the journal. Select an event to revisit the location, or a resident or species to follow it |
| Settings | Turn on the roaming camera, show names and activities, adjust master volume and five sound channels, or disable lightning flashes |
| Hide UI or H | Hide all controls, names, notices and the pointer. Press H or Escape, or click or tap anywhere to bring them back |
| Space | Pause or resume |
| 1×, 2×, 5×, 10× | Set the pace and resume |
| Speaker or M | Turn sound on or off |
| F | Toggle full screen |
| Escape | Close a panel or stop following |

Your browser remembers where you were looking when you refresh, including horizontal position, depth and zoom. If you were following someone, the camera follows them again if they're still in the valley. Mine view and the roaming camera also resume. **Roaming camera** eases into each pan, slows as a subject comes into view and follows events without jumping between them. Pause to hold the view or drag to take over. **Fit** adjusts to the current window size. Press **0** to return to the village at 100% zoom.

The version number appears at the bottom of **Settings**, below **Open in a small window**.

The crossed-out eye in the upper right hides the interface in the current window. You can still drag to pan, scroll to zoom, or use the keyboard. Hiding the interface keeps your current speed, sound, and camera settings.

Turn on **Settings → Names and activities** to follow each villager’s current task. Labels move with each drawn frame. When people pass each other, the labels make room for one another and settle back above their owners.

The journal shows the season, weather and last 90 events.

### Walking through the valley

Each villager has a personal pace and stride. Watch two people leave a cottage together. They take a few steps to reach their walking speed, slow on a climb and shorten their steps before turning or stopping. A walker eases back behind a neighbor. They can still pass on the same path, even at a busy doorway.

Residents and MCP visitors follow the same rules. A sprint to escape danger, reach a patient or close on a monster reaches 40 world pixels per second on the second tick, regardless of age. Miners walk at their own pace along level tunnels and climb at a fixed rate.

Footfalls and walking poses follow the distance covered. The viewer draws intermediate positions between simulation ticks, including on the mine ladder. Changing the frame rate leaves travel times unchanged.

The sun, moon, clouds and mill sails move between ticks too. The flag above the mill flutters in the same breeze as chimney smoke and droops as the wind changes direction. Locking the sky holds the sun or moon in place while clouds drift past and the mill keeps turning anticlockwise. Pausing stops the whole scene.

### Choosing a frame rate

Open **Settings → Frame rate limit**. The slider defaults to **60 FPS**. Try 30 FPS for a background window, 15 or 20 to save more power, or 120 or 144 on a high-refresh display. The last two stops are 240 FPS and **Uncapped**. Uncapped draws on every frame the browser offers. Your screen, browser and the complexity of the scene can still limit the rate. The live reading counts frames drawn over about a second while Settings is open.

The limit only affects this viewer. Each browser remembers its choice, and world exports include the setting. Lower rates draw fewer intermediate poses. When you zoom between frames, the previous view stays on screen until the next draw. The simulation still advances in fixed tenths of a second at 1×, with sound effects tied to those steps. For repeatable tests on your own computer, see the [Firefox benchmark](tools/pi/README.md#benchmark-the-renderer).

### Daylight and seasons

By default a day lasts 3 minutes and 36 seconds at 1×, and a season lasts three valley days. The clock and season settings stay with your saved valley.

Turn on **Settings → Lock current time** to hold the sky, day number and lantern fuel at the current moment. The clock turns gold. Weather, work, combat and aging continue at the selected speed. **Pause** still stops the simulation. You can change the time zone and sync preference while locked. Unlocking resumes the valley clock from the held time or rejoins local time if sync is on. The lock skips elapsed midnights without charging fuel or replaying celebrations. Real-world seasons still follow the calendar.

Turn on **Settings → Sync local time** to match the valley clock to yours. The sun, moon, lighting, wildlife and villagers follow that clock. Glenmoss keeps its usual dawn at 5:36 a.m. and nightfall at 6:36 p.m. No location access is needed.

If your computer uses UTC, turn on **Sync local time** and open **Time zone** just below it. Search for a city that follows your local time, such as Chicago, or enter a current offset like `UTC-5` to narrow the list. Select a city to follow its daylight saving rules. The time and UTC offset appear above your selection.

Your choice stays with the valley even if you turn sync off. It also sets the calendar date for **Real-world seasons**. The picker is available when either setting is on. Changing zones preserves the valley day number, journal history and remaining lantern fuel.

Choose **Device time** to return to automatic detection. The standalone edition follows your device clock. With Node.js, the browser that enables sync or selects **Device time** sets the clock zone for everyone watching that valley.

Speed controls still affect movement, work, weather and aging. The synced clock keeps going through pauses and catches up when you reopen the valley. Each local midnight advances the day number, and lanterns use 16–20 real hours of fuel. Switching sync off resumes the short cycle from the displayed day and time.

Turn on **Settings → Real-world seasons** to follow the calendar. Choose **North** (the default) or **South** for your hemisphere. In the north, spring starts March 1, summer June 1, autumn September 1 and winter December 1. The southern seasons are six months apart from the northern ones.

With the time zone set to **Automatic**, seasons use your device’s local date in the standalone edition and the server’s local date in Node.js. Seasons update even when paused or reopened and affect trees, crops, wildlife and weather. Switch real-world seasons off to return to the season for the current valley day.

The Highland hills follow either calendar. Grass covers the rocky slopes in spring and summer, turns gold in autumn and gives way to snow in winter. At Twin falls, the stream splits around a mossy outcrop and throws up spray where it hits the pool. As the camera moves, the falls stay with the wooded bank while the ripples beneath the bridge move with the village.

In the village, look for apple blossom in spring, deeper greens and tall wildflowers in summer, and russet leaves drifting past evergreen pines in autumn. Winter brings frost and a light covering of snow that deepens during snowfall. Both timber and stone cottages keep the same low roof pitch year-round, with their chimneys above the gables.

A new tree takes about **22 minutes** to reach full size in dry weather at 1×. Rain, storms and snow double the growth rate. Burned trees spend another 35 seconds as charred stumps first. The clock lock leaves growth running. The viewer keeps the roots in place and smoothly fills in the growth between updates.

Apple trees ripen their last fruit early in autumn. After 36 seconds at 1×, the trees start dropping apples one by one at different times. Each fallen apple lasts 30 seconds unless a villager gathers it or an animal eats it first. A locked autumn still has just one harvest.

Winter clears the branches and the ground of apples and kills every standing crop. The plots stay frozen even on clear days. Villagers need to sow again in spring. The first frost leaves food in storage, grain at the mill and baskets already on their way home untouched. These rules also apply when switching seasons in Settings or opening an old winter save.

When five or fewer portions remain in winter, workers can gather pine nuts from mature pines. They bring home two portions per load. The tree stays standing and needs 216 seconds at 1× to produce again, even under a frozen clock.

### Watching a long day or night

When you lock the clock or sync local time, the village adapts after 99 seconds of continuous darkness or 117 seconds of continuous daylight at 1×. Higher speeds reach those thresholds sooner. Sunrise and sunset reset the routine.

- On long nights, adults take staggered shifts to repair, mine, deliver supplies and work any unfrozen fields. Rangers can hunt within crossbow range when food drops to eight or less. In winter they can also shoot nearby game at the outer ends of their patrol, where animals often bed down. They still defend the village first.
- New settlers can arrive and couples can marry at a safe cottage during a long night. Monsters still enter only after dark. Their arrivals spread out to give the village time to recover between attacks.
- In either extended period, villagers give low food stores priority. Late daylight still allows weddings and returning trout when there is enough time before sunset.

### Fireworks and sound

At midnight starting Day 100, Day 200 and every hundredth day after that, villagers launch twelve fireworks. Adults set up the racks just before midnight. Timed fuses keep the show going if they have to take shelter. The last sparks fade after about 18 seconds at normal speed. Select the fireworks button below the clock to center the view. The roaming camera follows the celebration automatically.

The fireworks leave a record in **Journal → Events**. Use **Action sounds** to adjust their volume. Turning off **Lightning and firework flashes** keeps the colored trails and removes the extra light from each burst.

Sound starts muted. Choose the speaker or press M to listen. If you leave sound on, Glenmoss resumes it on your first tap, click or keypress after reloading. If your browser holds playback until a later interaction, tap the valley again. You can leave **Buffered ambience** at your preferred setting.

Nearby sounds follow the camera in stereo and fade with distance. Glenmoss spaces out repeated sounds such as footsteps and wingbeats in busy scenes. All five channels go quiet when you pause or switch tabs.

**Action sounds** includes short grunts on impact, stomach rumbles with the steaming bowl and sleepy yawns with the blue Zs. Villagers and MCP visitors share these sounds. Even at 10× speed, nearby growls and yawns are spaced at least four real seconds apart. A pulsing heart alone stays quiet.

**Master volume** adjusts all five channels together, including buffered sounds. It starts at 100% and remembers your setting. Set it to zero for silence, then raise it to hear the same mix again.

| Settings slider | What you can hear |
| --- | --- |
| Waterfall | A continuous rush of water at the same level across the valley |
| Weather | Wind, rustling leaves, rainfall and thunder |
| Wildlife | Frog calls, birdsong, buzzing bees, bleats, clucks, wingbeats, grazing and trout splashes |
| Action sounds | Doors, voices, tools, ore, the mill, lanterns, fire, firefighting, monster calls, combat and celebrations |
| Footsteps | Villagers and monsters walking or running, ladder rungs, animal paws, hooves and hops |

**Footsteps** starts at 15%. If you previously set Action sounds below 15%, footsteps start at that lower level. Listen for soft scuffs that change as villagers cross grass, wood, mud, stone and snow. Turn Footsteps down to zero to silence footfalls while keeping tools, doors and animal calls audible.

The **Wildlife** channel uses short, embedded sounds for all twelve animal species. Listen for the clucking hens, a rabbit thumping and the wingbeats of a passing bird. The same samples work offline and with Buffered ambience.

For a quieter valley, turn **Waterfall** and **Weather** down to zero. Wildlife and action sounds still work. If all five channels are at zero and Master volume is up, pressing M brings back only Wildlife and Action sounds. New installations start with Waterfall at 18% and Weather at 22%. Saved levels are preserved.

**Buffered ambience** uses the browser’s media player for the waterfall, wind, leaves, rain, thunder and wildlife calls. Firefox on Linux defaults to this mode. Your previous buffering choice is preserved. The old combined slider sets the initial levels of both Weather and Wildlife. You can adjust them independently. Setting both Action sounds and Footsteps to zero in buffered mode also suspends real-time Web Audio.

### Village life

The valley starts with three villagers and 17 animals from ten species. Pip harvests and replants wheat, Rowan builds the second cottage, and Ash hunts game with a crossbow. Watch them carry baskets, timber or meat back to shelter. Those supplies enter the village stores on delivery. The population can grow to six people and 20 animals across twelve species. Fireflies gather around the stream and hedges on dry nights outside winter.

**Journal → Village** shows the number of cottages and the village’s food, timber, iron and wheat stores. Select **Hen nests** to find the fullest nest.

Each adult hen visits a straw nest to lay one egg per village day. Watch for them in the morning. A startled hen flees and can try again before nightfall. Villagers carry up to three eggs at a time and add one food per egg when they reach a cottage or the mill.

Foxes, squirrels and boars look for nests from farther away and can each steal one egg per village day. They have to reach the nest before a collector takes the eggs. Select the theft in **Journal → Events** to see which nest they visited. Locking the clock keeps the same daily limits for laying and stealing.

Watch for a squirrel carrying a red apple up to its mouth. Squirrels look almost twice as far for apples as rabbits, deer, boars, hens and sheep. These animals prefer apples to a bite of a growing crop. They can eat the last apple before a picker arrives. Danger can interrupt a meal.

When food climbs above 30, villagers put harvesting, egg collecting, apple picking, hunting and fishing on hold. They still bring home existing loads and recover game they have already killed. The ranger patrols while other villagers can tend fields, mine, build or repair. Gathering resumes at 30 or below.

Resident rangers and untargeted visitor guards hunt adult deer, rabbits and boar for food. Winter opens up hunting all the way to the edges of the valley while the fields are frozen. With eight portions or fewer left on a winter night, a resident ranger can also shoot nearby game on patrol. Visitor guards can hunt day or night. After a successful hunt, the village waits 40–57 simulation seconds before starting another hunt.

Animals killed by a bolt, fox or tornado leave meat where they fall. Monsters eat their own kills immediately. Deer and boar provide four pantry portions, rabbits two, and other animals one. When looking for food, guards collect nearby unclaimed meat before starting another hunt, even during the hunting cooldown. The pantry gains food on delivery. Unclaimed meat spoils after **216 simulation seconds** (one normal valley day), even with a locked clock. A guard on the way reserves it against spoilage and other guards, but a monster can still eat it before pickup.

Villagers stop watering and weeding as soon as a crop is ready to harvest at 94% growth. If the pantry is full, ripe crops wait in the field.

At night, open **Journal → Wildlife** and select **Frog**. Frogs hop along the stream banks, catch insects and stop to call. Watch the throat swell with each croak. Bluebirds roost on low branches, butterflies and bees fold their wings on wildflowers, and trout rest near the streambed. Look for sleeping animals under trees, beside cottages and in the grass.

Monsters can startle sleepers. Animals find another spot if a tree burns or gets cut down. At dawn they resume their routines, though some stay sheltered in bad weather. Ospreys cross the valley during daylight.

Wild animals shy away from nearby villagers and MCP visitors. Deer bolt, frogs hop along their own bank, and trout dive away from the bridge. Bluebirds can climb above the tree crowns and swoop down to the fields. Hens and sheep are used to people. The bat-like creature you can sometimes spot on a night raid is a Nightwing.

All eight kinds of monsters can chase and kill animals. Nightwings and marsh wisps also hunt birds and insects in the air. Trout stay safe underwater. Select the alert below the clock to follow an attack.

A startled animal picks an escape route and keeps running even after a monster gives up. A fox can sprint 215 world pixels in open country. Animals near the valley edge may have to dash past the predator to escape. Watch for a small amber exclamation mark at the start of a sprint.

Monsters arrive from the valley edges only between **6:36 p.m. and 5:36 a.m.** on the active clock. Even a storm cannot bring new monsters in daylight. A new valley starts at 8 a.m. without monsters. Once they arrive, survivors remain active through sunrise. Roaming monsters make long trips into the valley, interrupted by hunts and meals. Raiders head for standing cottages.

Monsters also eat crops and attack the village. An exclamation mark appears over a frightened villager. Workers sound an alarm, abandon their tasks and run for a cottage they can reach safely. If monsters block the path, villagers flee into the open.

The chances of nighttime raids and roaming monsters depend on the cottages. Each fully intact cottage contributes one sixth of the original spawn chance. Damage reduces a cottage’s contribution in proportion to its remaining health. Burning, breached, ruined and unfinished cottages contribute nothing. If the last safe cottage falls, new arrivals stop. Monsters already in the valley stay.

**Each lit path or safe porch lantern reduces both arrival chances by 5% of the cottage-based rate.** With three intact cottages and four lit lanterns, the chance falls from 50% to 40% of the full village rate. All 14 lanterns together reduce the rate by 70%. Check **Journal → Village** for the current effect.

Between jobs, the ranger covers both woods at a changing pace, sometimes doubling back to check a trail or stopping to watch the stream and tree line. An alarm can interrupt a stop immediately. The ranger remembers the next waypoint through interruptions and reloads.

Resident rangers protect hens by shooting foxes within crossbow range, even when the pantry is full. They check the line of fire first and always give monsters priority. Shooting a fox leaves one portion of meat and keeps the next food hunt available. Visitors leave fox control to the resident ranger.

Resident rangers use quiet stretches to rest. They head home with about **120 seconds of stamina plus the walk home** left at 1×. A ranger carrying meat delivers it at the nearest safe cottage. Meat still on the ground can wait until after sleep. A nearby monster or an alarm can interrupt the trip or wake the ranger. MCP visitors on guard keep following their client's orders.

Rangers retire at 65. They stay with their families, take walks and shelter at night. An available forester, gardener or builder aged 18–64 can take over the watch. Otherwise, the post stays open until an eligible villager is available. Look in **Journal → History** for the retirement and succession entries.

Rangers and MCP guards sprint to within 150 world pixels of a monster. When it closes in during a reload, they back up at a base speed of 20 pixels per second, half their forward sprint speed. At 24 pixels or less, or if the crossbow is ready and the monster is still too close, they turn and run. They turn back to shoot once they have at least 36 pixels of space. They can take a closer shot if the valley edge or a second monster blocks their retreat, or if a charging monster can keep up with their sprint.

Before firing, guards check the path from the crossbow to the target. If a villager or animal is in the way, they try aiming higher or lower on the target. If neither angle works, they keep the bolt loaded and move forward only as far as the firing distance allows. Watch for **Seeking a clear shot**. Rangers also check for bystanders on hunts. The ranger walks while tracking game and retreats when wounded if shelter is accessible. Watch for the steel limbs snapping forward, then the ranger drawing the string back and loading another bolt. The bolts fly nearly straight and can reach airborne monsters.

When hit, a monster turns on whoever hurt it, even if it intercepted a shot meant for someone else. It prioritizes the attacker over nearby prey and cottages until the attacker falls, hides or gets away underground.

A crossbow bolt deals two damage. At **one or two health points**, a wounded monster flees away from the shot. Rangers and MCP guards chase it, closing the gap while they reload. A villager who blocks the escape path can still force the monster to turn and fight. The roaming camera can follow the chase. Once the monster runs fully beyond the valley’s left or right edge, it leaves for good. The journal records its escape and nobody earns a kill.

All eight monster species look for loose meat within **64 world pixels** before hunting animals, eating crops or attacking a cottage. Fighting people, retaliating and escaping still take priority. Flying monsters swoop down to eat. Each kill, scavenged pickup or crop meal grants **1 HP**, up to **8 HP**. Eating a fresh kill counts once, regardless of its size. A heart marks the gain. A monster that wounds a villager earns the point only if the villager dies from those wounds and the monster is still alive.

Crossbow bolts keep flying past the original aim point until they hit a creature, strike the ground or reach their range limit. The first exposed creature in the way takes the hit, even during a hunt. A villager who can still stand after friendly fire runs out of the line of fire. Villagers inside cottages or down the mine are safe. A bolt can pass over a rabbit or under a bird, and a moving target can dodge it. Watch for a flash at the impact point and check **Journal → Events** for friendly fire. Accidental wildlife deaths count as losses. The meat stays available for pickup while the shooter continues their task.

**Healing.** Residents and MCP visitors have up to 10 HP. They regain **0.07 HP per simulation second** outdoors or in the mine and **0.14 HP per second** inside a cottage. The bonus starts when they enter, even if they're awake. Recovering from 2 to 10 HP takes about 114 seconds outside or 57 seconds inside. Natural healing pauses at 100% hunger and while someone is down.

**Rest and hunger affect everyone.** Residents take breaks for meals and sleep, including during long stretches of locked daylight. They can nap outdoors if no cottage is safe. Visitors rely on their MCP client to choose supper and can return to sleep between assignments. See **Journal → Village** for both meters. At 1×, a full rest bar lasts **480 seconds awake** and takes **72 seconds asleep** to refill. A fully fed villager reaches starvation in **300 seconds** anywhere, including during sleep.

**Emergency rations.** After stopping at a safe cottage or the mill, a villager or visitor can set out with one spare portion. Packing it costs one food from the pantry. They leave enough for current diners and keep at least one shared portion in the pantry. Look for **1 ration** in **Journal → Village** or `villager.ration` in MCP. At 100% hunger they automatically eat it, even if monsters block the way home. The journal records the meal and they keep any cargo. A ration reduces hunger to **50%** and buys **150 simulation seconds**. A normal supper still clears hunger for 300 simulation seconds.

**Visitor meal timing.** Each visitor starts at 50% average hunger. A nine-period exponential moving average gives each new meal 20% weight and the previous average 80%. Eating your own emergency ration counts at 100% hunger. Sharing it during a rescue counts as one meal for the patient at their current hunger. Walking is fastest at 50%. At 25% or 75%, visitors walk 25% slower than usual for their age. The penalty reaches 50% at either extreme. Duty estimates account for the change. Emergency sprints, ladder climbs, work at the destination and permanent residents keep their usual speeds.

**Starvation.** At 100% hunger without a ration, a resident or visitor loses **0.1 HP every 3 simulation seconds**. The first hit comes after three full seconds. At 10 HP that gives them five minutes at 1× to get food if nothing else hurts them. They can keep working, sleeping or travelling. Eating clears the damage timer and lets them heal again. Starvation causes collapse only at 0 HP.

Watch for three signs above villagers and visitors, even with names hidden. A **cracked red heart** splits on impact and pulses until they heal. A **steaming bowl** appears at 60% hunger. **Blue Zs** drift upward at 25% rest or less. Outdoor sleepers keep their white Z. A fresh hit takes priority, then active signs take turns every two seconds.

During a monster attack, tired villagers and MCP visitors can sleep inside a safe cottage. They start a nap at 15% rest, or 25% for a ranger taking cover. If the cottage catches fire or its walls give way, they wake up and look for safety. Hunger keeps rising during sleep.

While walking to a safe cottage to sleep, residents and visitors can reach the door even if their rest meter runs out. The meter shows the energy they can spend on other work. It starts to refill only when they sleep. Attacks can still wound a walker. Starvation damage continues on the walk and indoors. Residents can eat from stores at the door. Visitors need an explicit supper order.

A villager who collapses from exhaustion, starvation or wounds drops their load. All three start a **99-second rescue timer** in simulation time. Select the alert below the clock to follow them. A pulsing heart and a shrinking bar show the remaining time. If the countdown expires, the villager dies.

Exhausted residents and visitors fall asleep where they collapse and keep their current health. After **18 uninterrupted seconds** they wake with a quarter of their rest bar, enough for 120 seconds awake at 1×. Monsters can hit them while they sleep. Each hit costs health and restarts the nap. Hunger keeps rising. If an attack or starvation takes their last HP, a new 99-second countdown starts and they need another villager to get back up.

The nearest eligible adult runs to help once the route is safe. Rescuers can climb down the ladder to reach a fallen miner. The heart turns mint and the countdown pauses when treatment begins. If danger interrupts the rescue, the timer resumes and another adult can take over. After 2.5 seconds of care the villager gets back up with at least half a rest bar and at least 4 HP. The journal records rescues and deaths.

A helper who carries a ration gives it to the patient when treatment finishes. It brings hunger down to at most 50%. Only helpers already carrying a ration can take a starvation rescue. Anyone eligible to give first aid can treat wounds or exhaustion with empty pockets. Interrupted treatment leaves the ration with the helper. The pantry stays available for meals.

Residents finish their trip to supper before starting a lantern round.

**Watching the sky.** Clear skies bring billowing sunlit clouds. In windy weather, high wisps drift over the hills. Low banks roll in with mist, rain, snow and storms. The clouds change color at dusk and by moonlight, and fade between shapes over the same seven simulation seconds as the weather.

The sun casts a soft golden glow. Morning light catches the left side of the hills, trees and cottages. By afternoon it falls on the right. Watch the shadows of the gables and chimneys on the shingles. Cloud cover softens the contrast. Look for blue-grey seas and bright crater rims on the silver full moon. Both the sun and moon take on warmer colors near the hills.

Raindrops and snowflakes follow the wind over the landscape as you pan. Pause and drag the view to see them suspended over the same trees and rooftops. Each chimney has its own plume. Smoke bends with the wind, which also carries clouds, leaves and embers. The sky brightens and darkens more slowly around dawn and dusk. Watch for the high flock and shooting stars on different paths each time they cross.

**Severe weather.** Thunderstorms can bring hail and more frequent lightning. In winter, blizzards drive snow across the valley and residents seek shelter. Regular wind still turns the mill and carries embers. Only a tornado deals direct wind damage to cottages.

**Tornadoes** enter from the east or west during some hailstorms. A warning gives the village **10 simulation seconds** to take cover before the funnel appears. Select the countdown below the clock to watch the edge it will enter from and follow it across the valley. At 2× the countdown takes five real seconds. Pausing stops it, and reloading resumes it where you left off.

Once the funnel appears, the roaming camera can track it. Watch for the cloud to lower, debris to start circling and the wind to grow louder as it approaches. The Weather slider controls the wind. A tornado lasts 16–27 seconds at 1× and can lift before reaching the far side of the valley. The sky clock can be locked while storms keep moving.

**Taking cover.** Everyone in the tornado’s path, including rangers and MCP visitors, starts seeking shelter as soon as the warning arrives. At 1× that gives them about 13–14 seconds before the funnel reaches the first outer cottage site and 24 seconds before it reaches the middle of the bridge. They avoid routes blocked by monsters and skip a door if running toward the tornado would put them in its path. With no way inside they run ahead of the funnel or brace if trapped. Miners can work underground and wait below the entrance until the debris passes.

The funnel can hit each exposed villager once for **1–6 HP** depending on its strength. A safe cottage protects everyone inside. If its walls give way, occupants can take a reduced hit of **1–3 HP** and seek another cottage. Anyone reduced to zero HP needs rescuing.

Animals and monsters run or fly ahead of a tornado, even past the edge of the valley. Monsters break off attacks to escape. Trout dive underwater. The funnel knocks creatures to the ground and deals **1 HP** on contact, then another **1 HP every 0.2–0.4 simulation seconds** while they remain inside. Stronger winds hit more often. Survivors stay dazed for **three seconds** after the funnel passes, with little stars circling overhead. Monsters can then resume hunting or retreat if badly hurt.

Each standing roof the tornado crosses can take one hit. The funnel is strongest near the middle of its journey. It can tear off shingles or flatten a cottage completely. An iron brace absorbs half the impact and is spent. Villagers can repair damaged roofs and rebuild ruins.

Lightning can scorch a cottage, set its roof on fire or ignite a tree. Iron braces reduce the chance of roof ignition. When a bolt misses the roofs and a tree is eligible, it has a 40% chance of starting a tree fire. Lightning can start one fire per minute at 1× across the whole valley. Embers can still spread during that minute. After a lightning or tornado strike, the same roof gets at least a minute at 1× before the next direct hit. Rain, storms and snow slow fire damage, but villagers still need to put the fire out.

Villagers evacuate and fetch water from the stream. They prioritize burning cottages, which need two buckets each. The first bucket slows roof damage. One bucket saves a tree. A soaked tree or roof resists new sparks for 38 seconds. Monsters can interrupt a rescue, and the ranger keeps fighting during an attack.

If a fire goes out or its target burns down, a villager or visitor with a full bucket looks for another fire within 270 world pixels of the carrier. They head for the nearest cottage that still needs help, then the nearest tree. Two people can bring water to a fresh roof fire. A tree or a roof that needs only one more bucket gets one carrier.

If a visitor gets a new assignment on the way, they finish delivering the filled bucket first. The new duty’s estimate includes the walk and the throw. A new firefighting order for that same fire can take over the trip.

Fire damage occurs every two simulation seconds. At 1× an unattended cottage at full health burns down in 40 seconds in wind, 50 in clear weather or mist, and 68 in rain, storms or snow. A tree lasts 28 seconds in dry weather or 38 in wet weather. Damage already taken can shorten the time available. MCP visitors can see the current [collapse estimate](docs/mcp.md#danger-alerts) for each burning cottage.

Every new cottage, full rebuild or repair job requires **one iron** from the village supply. The founders bring two iron. Builders pay for the iron and the first timber together. The site keeps the iron through breaks, changes of worker and reloads. At completion the iron reinforces the walls. **Journal → Village** shows the stockpile and marks jobs waiting for iron.

For a surviving cottage, one timber covers the whole repair. Each hammer strike restores 1% of the cottage’s health and takes one second of work at normal speed. If the worker flees or heads indoors, another villager can resume the job without spending more timber. Follow the worker or open **Journal → Village** to watch the percentage change.

Monsters attacking the same cottage deal a combined 1% damage per second of contact. Each of the three iron braces halves one monster hit or tornado strike. Displayed percentages round up, so a cottage with 83.5% strength shows 84% intact. Damage and repairs keep the exact value. A breach at 5% forces villagers out and can cost them food. Monsters keep attacking the unsafe cottage. Tornadoes, lightning and fire can also bring it down.

At zero health a cottage collapses, loses its iron braces and leaves a ruin. A full rebuild now takes the same time as building from scratch. At 1×, ten sections take 25 seconds of work plus 2.7 seconds of breaks, for **27.7 seconds on site** with all materials ready. Each section costs one timber, with one iron for the whole project. A partly rebuilt section keeps its progress and timber if work stops. Travel, waiting for a safe site and gathering supplies add time. Repairs to standing cottages still restore one point per second. The cottage provides shelter again only when complete. If every home collapses, workers can deliver timber to the mill. Trees that burn down leave charred stumps and start regrowing after 35 seconds.

When several cottages lie in ruins, residents and visitors without a specific target give priority to an unclaimed cottage they can finish with the timber and iron in stores. If supplies fall short everywhere, they work on the ruin that needs the least extra timber, provided they can make progress. They count materials already paid for and break ties by walking and building time.

If every cottage is unsafe, working adults look for the quickest way to open a door. They compare the walk, materials and work left on damaged cottages, unfinished frames and ruins. Another worker can bring timber or take over an abandoned project. The ranger keeps watch.

Cottage fires follow the slope of the roof. Tree fires climb the trunk and flicker along the branches, spreading wide on leafy trees and in narrow tiers on pines. Select the fire alert to center the camera on a blaze. Open **Journal → Village** to locate burning trees and cottages, check for ruins and follow rebuilding progress.

Each path and porch lantern burns for **16–20 in-world hours** each time it is lit. In the normal cycle at 1×, that’s 144–180 seconds. The timer runs through sunrise and midnight and resumes when you load your save. Hover over a lit lantern to see how long it has been burning. A puff of smoke marks the moment it goes out, and **Journal → Events** records the burn time.

On loading an older save, a lit lantern with an 8–10 hour wick gets double its original lifetime. Time already spent still counts. Dark lamps stay dark. For very old saves without individual timers, Glenmoss uses the last lighting or cottage completion in the journal, falling back to the start of the world. Lanterns past their lifetime go dark on load.

Residents start lantern rounds at 5:36 p.m., one hour before nightfall. After dark, adults still outside can finish a round or light a lantern nearby or on their way home. Storms, fires and monsters can interrupt the rounds. An MCP visitor can take a direct order to light one lantern at any hour, even from indoors. Open **Journal → Village** and select an unlit lantern to find it or follow the villager tending it.

The front door swings open as a resident or visitor fades through the doorway and closes behind them. People taking cover are safe as soon as they enter, even while the door is closing. Day or night, an empty cottage has two dark windows. Both light up when everyone inside is awake. If anyone is asleep, only the downstairs window stays lit. Porch lanterns keep their own fuel timers.

At dawn, residents take turns being the first one out. When everyone is ready together, they leave about **1.1–1.8 seconds apart** at 1×, even when they share a cottage. Hover over a cottage to see who's getting ready. Emergencies take priority, and MCP visitors follow their own orders.

At dusk, lit windows and porch lanterns cast warm light on the ground around safe cottages. Marsh wisps cast a moving turquoise glow over trees and grass. Villagers carry flickering torches outside at night, putting them away to fight fires. Miners use their helmet lamps. The glow fades at dawn. Translucent raindrops and thin morning mist keep the villagers visible. Snow clouds shade the sky and distant peaks, leaving a clear view of the village through the falling flakes. Turning off **Lightning and firework flashes** removes the full-screen flash. The bolt and the small glow where it strikes stay visible. Thunder and storm damage are unchanged.

Wild animals can wander out of either end of the valley or run off the map to escape danger. You can watch the whole trip in the full-valley view. Hens and sheep stay local, and trout stay in the stream. Once an animal is fully offscreen, it leaves the simulation without dropping meat or counting as a death. New arrivals, including juveniles, can fill vacancies.

Deer and boar only enter at night, between **6:36 p.m. and 5:36 a.m.** on the valley clock. They forage after dark and sometimes nap between meals. When the fields are bare, deer browse shoots and boar root for food. If dawn catches them outside, they turn back. Those already inside can keep foraging in daylight and leave whenever they choose. A new valley locked to daytime will have rabbits to hunt, but no deer or boar until it gets dark.

The founding villagers and local wildlife are already in the valley when you first open it. All monsters, new settlers and incoming wildlife enter from beyond the west or east edge, even in the whole-valley view. Watch for ospreys carrying trout over the stream. A fish that slips free can join the local population.

## Follow a family

Open **Journal → Families** and select a villager to follow them. The journal groups residents by generation, shows ages and relationships, and keeps the latest 48 family events. Select a memorial to visit one of the three most recent graves west of the village.

Adults can court and marry at a cottage. Couples can postpone a wedding for sleep or food and try again after an interruption. The village tracks four generations of ancestors to keep close relatives from pairing up. Married couples can have children when there is food, safe shelter and space within the usual limit of six permanent residents. Visitors never count against that limit for births.

Look for a baby in a cottage window. Children start exploring at two, become teens at 13 and take up an available trade at 18. Through age 30, adults walk at full speed. Each year after 30 subtracts one percentage point from walking speed, down to half speed at 80. Emergency sprints to escape danger, rescue a neighbor or reach crossbow range keep their usual pace. Hair turns gray with age. Villagers die of old age between 72 and 88. Surviving spouses mourn before courting again. Other adults take over essential jobs, and settlers can arrive from the valley edges when too few adults remain.

Residents and visitors age one year every **216 simulation seconds**. That matches one normal village day. Locking the sky or syncing it to local time leaves aging on the simulation clock. At **1×**, a newborn reaches 18 in about 65 minutes and can live for 4 hours 19 minutes to 5 hours 17 minutes. At **10×**, adulthood takes about 6½ minutes. Existing saves keep each person’s age and progress toward their next birthday.

## Funerals and living history

When a villager dies outdoors, even on a cottage doorstep, their body stays where they fell until another conscious villager passes nearby on the surface. Select the body to read their life story or locate them under **Journal → Families → Not yet found**. The journal names the person who found them. Only then does a headstone appear. Deaths inside a cottage or underground go straight to the cemetery.

Funerals take place in daylight. If someone dies at night, the villagers wait until morning. Dusk interrupts an unfinished service and the villagers gather again the next day. Select the funeral alert below the clock to visit the grave. Villagers who can safely leave their duties walk over, bow their heads and bring flowers. Candlelight marks the gathering. Once the mourners assemble, they observe seven seconds of silence and leave a bouquet. If the cemetery becomes dangerous, the service waits until the way is clear. Villagers normally hold individual funerals. When more than three services are waiting overnight, they hold a shared memorial after sunrise. Babies stay home and villagers can finish a mining shift or tend to the wounded first.

Select a villager and choose **Life story**, click a gravestone, or open **Journal → History**. Life stories record marriages, births, teaching, changes of trade, family losses, funerals, rescues and work around the valley. The totals count monsters slain, lives saved, homes completed, repairs and iron delivered. Select the name at the top to follow a living villager or visit a recent grave.

**Journal → History → Valley chronicle** records the first wedding and birth, major fires, rebuilding, funerals and centennial celebrations. Select an entry to visit its location.

For long-running worlds, Glenmoss keeps 48 entries per life, including the opening entry, and 48 events in the chronicle. After the three recent graves, the archive holds another 32 life stories. Older saves retain identifiable family milestones from the journal. Detailed totals begin when you upgrade.

## Follow a mining shift

Press **B**, select the timber frame just west of the bridge, or choose **Journal → Village → Iron mine**. The ladder goes straight to the old lowest level. The east and west tunnels are open from the start and the mine never collapses.

Two villagers can share the narrow ladder and work opposite ends of the mine. Their helmet lamps provide the only light in the shaft and tunnels. Residents and visiting miners follow the same rule of one worker per tunnel. Each miner takes 60 swings to free a load of three iron, about 36 seconds at 1×. They carry it back to the ladder and wait below ground if a monster is guarding the entrance. Once they surface, another worker can take that tunnel.

Iron enters the stores when the miner reaches a safe cottage or, when none is safe, the mill. An iron shortage moves mining up the list of jobs. The braces fitted after each cottage project halve damage from the next three monster blows or damaging gusts. Both seams keep yielding ore. Open **Journal → Village** to check the stock and see who is working on each side.

On every clock, residents stop starting shifts once the stockpile and loads already being mined or carried total at least 12 iron. Miners finish their shifts, so the final delivery can take stores past 12. If every cottage is unsafe, residents mine only what they need to reopen one. Visitors can still choose to mine at any stock level.

## Source

The [design history](docs/design-history.md) traces Glenmoss from its first Mossvale release and explains why its rules changed. The [topic index](docs/design-history.md#where-to-start) links each system to its regression tests.

- `src/world.js` creates and restores worlds, runs the simulation loop and exports the shared API. `src/core.js` holds the seeded random generator, world geometry and common rules.
- `src/catalog.js` describes the duties and eligible worksites. `src/duties.js` plans tasks, handles claims and reports resources. `src/villagers.js` distinguishes the assignment, current activity and physical condition.
- `src/behavior.js` lets residents choose work and visitors follow orders. Both use `src/actions.js` to carry out tasks. `src/orders.js` tracks deliveries, completions, failures and interruptions.
- `src/motion.js` defines terrain, movement and footfalls. `src/work.js` uses the same movement rules to time routes for residents and the Node visitor forecasts in `src/estimates.js`.
- `src/construction.js`, `src/mining.js` and `src/lanterns.js` handle village infrastructure. `src/combat.js` handles defense and monster behavior. See `src/survival.js` for needs and rescues.
- For HP tuning, the simulation stores health in `life`. [Survival](src/survival.js) defines `healingPerSecond`, `indoorMultiplier`, collapse and first aid. [Core](src/core.js) sets starting HP and the guard recovery threshold. [Combat](src/combat.js) sets raider HP, damage, retreat and monster feeding. [World](src/world.js) advances the rescue countdown.
- `src/environment.js` handles seasons, weather and calendar events. `src/wildlife.js` handles animals. `src/families.js` handles aging and family life, and `src/chronicle.js` records events and daily totals.
- `src/backup.js` reads and writes portable browser backups.
- `src/paint.js` layers the landscape, sprites and lighting on a pixel canvas. `src/highlands.js` draws the hills and woodlands. `src/waterfall.js` draws the cliff and animates the two streams. `src/monsters.js` draws the monsters.
- `src/sound.js` mixes synthesized sounds with three short character sounds from `assets/reactions.js` using Web Audio.
- `src/camera.js` controls the speed and easing of camera pans. `src/frames.js` paces drawing and positions overlapping names.
- `src/view.js`, `index.html` and `src/style.css` implement the viewer.
- `server.js` runs the simulation in Node.js and serves the viewer. Set `PORT` to change the port or `GLENMOSS_SAVE` to supply a different save path.
- `mcp/` connects MCP clients to the live world. Run `npm ci` once, then `npm test` to check the simulation, MCP tools and bundling. Run `npm run build` after source edits to regenerate the offline HTML file.
- Run `node scripts/balance.js midnight 2 8` to simulate eight fresh villages for two hours each without touching your save. Use `normal` for the usual cycle, `noon`, `dusk`, `midnight` or `winter` (winter midnight) for a frozen sky, and `sync` or `wintersync` for advancing local time from 6 p.m. or winter midnight. The last argument accepts a count or a list of seeds, such as `1,2,3,4,5,6,7,8,12,42,166,12345`. The table shows time without food or shelter, hunger collapses, average population, safe homes, final iron and event counts. The `exhaustion` column counts all exhaustion collapses in that valley. The `rangerExhaustion` column counts the subset that happened to an active ranger.
- Jersey 10 and DM Sans are bundled under their SIL Open Font Licenses in `assets/`.
