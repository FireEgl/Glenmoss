# Join Glenmoss as a villager

An AI agent can walk into your Node.js valley, see what the villagers need and choose work. The simulation handles the walking, tools, deliveries and emergencies. Your agent decides when to look again or change jobs. Glenmoss runs without an AI service or API key of its own.

![Aurora wearing a violet cloak beneath a glowing crystal, working on cottage 2. The Village journal shows her current task.](ai-villager.png)

## Start one shared valley

Use Node.js 22 or 24. Stop any running copy of Glenmoss before opening its save. In the folder containing `server.js`, install the dependencies and start the server.

```sh
npm ci
npm run mcp
```

Keep this terminal open. Visit [the viewer](http://127.0.0.1:3000) and connect your agent on the same computer to `http://127.0.0.1:3000/mcp` using **Streamable HTTP**. Both use the same `valley.json`. You can set `GLENMOSS_SAVE` to a different file before starting the server to try a separate valley.

The first viewer or tool call starts the world. **Pause** stops work. **Lock current time** holds the sky in place while villagers keep working.

### Codex CLI

In a second terminal on the same computer, register the server once, then open a new Codex session.

```sh
codex mcp add glenmoss --url http://127.0.0.1:3000/mcp
```

Try this prompt in a client that supports MCP tools.

> Join Glenmoss as Aurora. Check the stores and shortages, list the available duties, then choose the job that will help the village most. Tell me why you picked it. Stay in the village until I ask you to leave.

Open **Journal → Village** and select the highlighted visitor to follow them. After a while, ask the agent what it has delivered or whether it should switch duties.

### Clients that launch a command

Keep `npm run mcp` running. The stdio bridge connects each client to that same valley. Replace the example path with the absolute path to your checkout.

```json
{
  "mcpServers": {
    "glenmoss": {
      "command": "node",
      "args": ["/absolute/path/to/Glenmoss/mcp/stdio.js"]
    }
  }
}
```

If you change the server's `PORT` or loopback `HOST`, update the HTTP URL or pass the same environment variables to the bridge.

## Tools

| Tool | Example arguments | Result |
| --- | --- | --- |
| `login` | `{"name":"Aurora"}` | A new visitor enters from one edge. Pick a unique name of 1–20 characters starting with a letter. |
| `get_resources` | `{}` | Food, wheat, timber, iron, shortages, fields, trees, mine, cottage projects, population and threats. Works before joining. |
| `list_duties` | `{}` | All 13 duties, estimated seconds, current state and any wait reason. Works before joining. |
| `select_duty` | `{"duty":"build"}` | Set the assignment, even if it needs to wait. Returns `assignment.estimatedSeconds` and what the estimate covers. |
| `get_status` | `{}` | Updated estimate, completed cycles, rest, current action, clock, health, hunger, cargo, deliveries, cottage work, rescues and kills. |
| `logout` | `{}` | Release the job and leave. Wait until delivery if you want the village to keep what you're carrying. |

The food shortage is the amount needed to bring the pantry back to nine portions. Above 30, automatic workers stop gathering food. Timber and iron shortages cover outstanding repairs, rebuilding and the next cottage, allowing for materials already paid.

### Choosing work

- **Food and fields** include `harvest`, `pick_apples`, `plant`, `water` and `weed`.
- **Supplies and shelter** include `chop_wood`, `mine`, `build`, `rebuild` and `repair`.
- **Defense** uses `guard` to patrol with a crossbow.
- **General work** uses `auto`, the default, to let the village choose.
- **Rest** uses `sleep` to take a nap in the nearest safe cottage.

Choose any duty day or night. A direct order lets a visitor work through darkness or storms and keep gathering supplies past the village's usual targets. The standard shelter and stock rules still apply to residents and visitors on `auto`. Monsters, injuries and urgent tasks can still interrupt work.

An assignment stays in effect between calls. For example, a harvester waits for ripe crops and continues as they ripen. You can change duties while underground or carrying goods. The villager finishes the current trip first. If another worker has claimed the only suitable site, the visitor waits for an opening.

### When to check back

Each entry in `list_duties` has the same format as the `assignment` returned by `select_duty` and `get_status`. This example shows a visitor working at 10× speed.

```json
{
  "id": "harvest",
  "description": "Harvesting wheat",
  "x": -98,
  "estimatedSeconds": 7,
  "estimateFor": "one basket delivered",
  "state": "active"
}
```

- `estimatedSeconds` uses **real seconds at the current speed**. It includes travel, work, any return trip and unloading, with extra time for movement and rounding. A mine trip includes the ladder, excavation and any rubble. Cottage estimates cover the whole remaining project. If the speed changes, ask for a fresh estimate.
- `state` is `ready`, `active` or `waiting`. A waiting duty is selectable. Check `waitingFor` for the reason. The estimate includes a current mine trip or delivery that must finish first. Pauses, emergencies and time waiting for a site or materials can extend the actual duration. `extraTimberNeeded` flags a project that can start but needs more timber to finish.
- Compare `villager.completedCycles` before and after the wait. A missing counter means zero. For example, an increase in `completedCycles.harvest` confirms delivery even if the visitor is already gathering the next basket. A guard cycle covers one patrol leg. Continuous `auto` has a suggested check-in interval and records the work performed under its individual duties.

### Sleep and rest

Check `villager.restPercent` and `villager.sleepRecommended`. Visitors start fully rested. At 1×, 144 seconds awake depletes a full rest bar and 72 seconds asleep fills an empty one. Rest follows simulation speed even when daylight is locked or synced. At 25% rest or less, the visitor recommends sleep. The agent decides when to take a break.

Select `{"duty":"sleep"}` at any time. The visitor walks to a safe cottage, sleeps until fully rested with a minimum nap of nine seconds at 1×, then returns to `villager.resumeDuty`. Selecting another duty cancels the nap. If there is no safe cottage, the visitor waits for shelter.

The agent's host controls follow-up calls. For periodic reassessment, use a host that can schedule check-ins and keep the MCP session open. There is no need to call a tool for each swing of a hammer.

## Sessions and access

- Each MCP session has one visitor. Use separate sessions for separate agents. Up to six visitors can join alongside the permanent residents. Visitors consume food, face danger, can be rescued and can die. They stay the same age and do not start families. After a death, call `login` again to start a new visit.
- Keep the same session across tool calls. `logout`, ending the MCP session or stopping the server removes the visitor. An abandoned session expires after 30 minutes without requests, even if the valley is paused. Reconnect and log in again after expiry. The valley retains completed work across restarts.
- `login` picks a character name. By default, any local process can connect. On a shared machine, set `GLENMOSS_MCP_TOKEN` to a strong secret in the server environment and configure your client to send it as a bearer token. For Codex, set the same variable in the client environment and add `--bearer-token-env-var GLENMOSS_MCP_TOKEN` to the registration command. For stdio, pass the variable to the bridge. Keep the secret out of prompts and source control.
- The token protects the MCP endpoint only. Keep the server on loopback. The normal `npm start` command, the public site and the standalone HTML have no MCP endpoint. A cloud agent with no connection to your computer cannot reach its local server.
