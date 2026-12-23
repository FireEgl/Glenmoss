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

> Join Glenmoss as Aurora. Check the stores and shortages, list the available duties, then choose one job to help the village. Tell me why you picked it. When the job is done, stay in the village and rest.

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
| `get_resources` | `{}` | Food, wheat, timber, iron, shortages, fields, trees, mine, cottage projects, population, threats and active funeral. Works before joining. |
| `list_duties` | `{}` | All 18 duties with estimates, state and live observations. Works before joining. |
| `select_duty` | `{"duty":"build"}` | Wait for one job, with optional [progress notifications](#waiting-for-a-duty). Add `"wait":false` to get the assignment and its estimate immediately. |
| `get_status` | `{}` | Updated assignment, idle and sleeping flags, last completed duty, cycle counts, rest, current action, clock, health, hunger, cargo and deliveries. |
| `logout` | `{}` | Release the job and leave. Wait until delivery if you want the village to keep what you're carrying. |

The food shortage is the amount needed to bring the pantry back to nine portions. Above 30, automatic workers stop gathering food. Timber and iron shortages cover outstanding repairs, rebuilding and the next cottage, allowing for materials already paid.

### Choosing work

New visitors start idle. **Each order covers one job.** Afterward, the villager returns to `sleep` and waits for a new order. To repeat a job, select it again after completion.

| Duty | One order covers |
| --- | --- |
| `harvest`, `pick_apples`, `chop_wood`, `mine` | Gather one load and deliver it to storage |
| `plant`, `water`, `weed` | Tend one plot once |
| `build`, `rebuild`, `repair` | Finish one cottage project |
| `guard` | Patrol one stretch of territory with a crossbow |
| `fight_fire` | Tackle one tree or cottage fire, making multiple bucket trips if necessary |
| `rescue` | Reach and revive one wounded or collapsed villager, including a miner underground |
| `light_lantern` | Light one available path or porch lantern, even during daylight |
| `eat_supper` | Eat one portion from village stores at a safe cottage or the mill and reset hunger to zero |
| `attend_funeral` | Attend one daytime service. Residents proceed without waiting for visitors, even those on their way |
| `auto` | Let the village choose one job. The response reports `chosenDuty` once a task is underway |
| `sleep` | Rest until the client selects another duty |

Choose any duty day or night. A direct order lets a visitor work through darkness or storms and gather supplies past the village's usual targets. The standard shelter and stock rules still apply to residents and visitors on `auto`. Visitors on `auto` can help with a fire or rescue. Funeral attendance always requires an explicit choice. Monsters and injuries can interrupt work.

An unstarted order stays in effect between calls. A harvester can wait for a crop to ripen, and a rescuer can stand by for the next injury. If you change duties while underground or carrying goods, the villager finishes the trip before starting your new order.

### Waiting for a duty

By default, `select_duty` waits until the simulation records one completed cycle or the order is interrupted. A harvest finishes on delivery. A sleep order returns at full rest after the minimum nap, and the visitor keeps sleeping. The viewer, other visitors and concurrent calls such as `get_status` continue to work during the wait.

| Client request | Behavior |
| --- | --- |
| With `_meta.progressToken` | Receive `notifications/progress` every 20 real seconds until the call returns, including during pauses and waits for materials. |
| Without a progress token | Receive the result as soon as the duty ends, or `outcome: "in_progress"` after 50 real seconds. The visitor keeps working. |
| `{"duty":"build","wait":false}` | Receive the assignment immediately, then use `get_status` to follow it. |

Check the returned `outcome`. On `completed`, `completedDuty` identifies the job, including the actual choice made by `auto`. The response also reports `requestedDuty`, `elapsedSeconds`, the latest clock and villager, and the current assignment, usually `sleep` after success. Other outcomes include `reassigned`, `logged_out`, `interrupted`, `wounded`, `incapacitated` and `dead`. A new valid order ends the previous wait. Cancelling a request stops its updates and leaves the assignment in place. After `in_progress` or a client timeout, check `get_status` before ordering another cycle.

For the JavaScript MCP SDK, pass `onprogress` to request a token and `resetTimeoutOnProgress` to renew the SDK's default 60-second timeout on each update. Some hosts impose their own fixed time limit even with progress enabled. Use `wait:false` if your client needs a shorter call.

```js
const result = await client.callTool(
  { name: "select_duty", arguments: { duty: "mine" } },
  undefined,
  { onprogress: update => console.log(update.message), resetTimeoutOnProgress: true }
)
console.log(result.structuredContent.outcome)
```

For raw MCP, put a unique string or number in `params._meta.progressToken` alongside `arguments`. This example works over stdio or Streamable HTTP. HTTP clients should read the POST response as an event stream.

```json
{
  "jsonrpc": "2.0",
  "id": 42,
  "method": "tools/call",
  "params": {
    "name": "select_duty",
    "arguments": {"duty": "mine"},
    "_meta": {"progressToken": "mine-42"}
  }
}
```

Each notification echoes the token. `progress` counts elapsed real seconds. During active work, `total` is a revised estimate of the whole duration in seconds. The message includes the current activity, remaining time when available, rest and hunger. A pause or uncertain wait has no projected total. The final tool result confirms completion even if the job took less than 20 seconds.

### Reading the village

`list_duties`, `select_duty` and `get_status` include live observations in the duty's `context`. For example, a building order might show the following figures.

```json
{
  "stores": {"timber": 0, "iron": 2},
  "sites": [{
    "cottage": 2, "x": 125, "worker": "Elm",
    "remaining": {"timber": 5, "iron": 1},
    "nextStep": {"timber": 1, "iron": 1}
  }]
}
```

`remaining` covers the whole project. `nextStep` shows the cost of the next stage, accounting for materials already paid. Other duties report matching sites and their workers, the miner on shift, bucket counts and responders, wounded villagers and helpers, or the number of pending funerals. These observations replace the old `waitingFor` messages.

The `light_lantern` context lists unlit lanterns, their positions, whether they are reachable and who is tending them. Each lit lantern reduces the chance of a raid or roaming monster by 5% of the rate set by cottage health. Ten lit lanterns halve both chances. Check `get_resources` for `lanterns.monsterSpawnReductionPercent`. The `eat_supper` context reports food in storage and portions per meal.

### When to check back

Each entry in `list_duties` has the same format as the `assignment` returned by `select_duty` and `get_status`. This example shows a visitor working at 10× speed.

```json
{
  "id": "harvest",
  "description": "Harvesting wheat",
  "x": -98,
  "estimatedSeconds": 7,
  "estimateFor": "one basket delivered",
  "state": "active",
  "context": {"matchingSites": 1, "occupied": [{"x": -98, "worker": "Aurora"}]}
}
```

- `estimatedSeconds` uses **real seconds at the current speed**. It includes travel, work, any return trip and unloading, with extra time for movement and rounding. A mine trip includes the ladder, excavation and any rubble. Cottage estimates cover the whole remaining project. If the speed changes, ask for a fresh estimate.
- `state` is `ready`, `active` or `waiting`. A waiting duty is selectable. The estimate includes a current mine trip or delivery that must finish first. Pauses, emergencies and time waiting for a site or materials can extend the actual duration.
- Check `villager.lastCompletedDuty` and compare `villager.completedCycles` before and after the wait. A missing counter means zero. For example, an increase in `completedCycles.harvest` confirms delivery. Arriving too late for a funeral earns no attendance credit.

### Hunger, sleep and rescue

Visitors start fed and fully rested. Use `get_status` to decide when to take a break. Both meters follow simulation speed, including when daylight is locked or synced.

- `villager.restPercent` measures energy remaining. **100 means fully rested and 0 means exhausted.** At 1×, 144 seconds awake drains a full bar and 72 seconds asleep fills an empty one. At 50% rest you have about 72 seconds awake at 1×, or 14 seconds at 5×. Allow time to walk home.
- `villager.hunger` ranges from **0 when fed to 100 when starving**. At 1× it rises by 0.6 points per second outdoors or underground and 0.2 indoors, even during sleep. Select `{"duty":"eat_supper"}` before it reaches 100. Residents manage their own meals. Sleeping visitors do not automatically eat.
- At 0 rest or 100 hunger, `villager.state` becomes `incapacitated`. The response includes `cause` and `secondsLeft` at the current speed. Only another villager can help. The same 45 simulation seconds and hands-on treatment rules apply as for wounds. Untreated villagers die when time runs out. A visitor can use `rescue` to help someone else.

When `villager.idle` is true, the visitor's duty is `sleep`. They head to a safe cottage, then `villager.sleeping` becomes true. Selecting `{"duty":"sleep"}` also sends a visitor to rest. The first estimate covers reaching full rest with a minimum of nine seconds asleep at 1×. After that, the estimate is a suggested check-in interval. Visitors keep sleeping at 100% rest until their client selects another duty.

If `assignment.context.safeCottages` is zero, the visitor looks for a reading spot under a tree or in the grass. While reading, `villager.idle` stays true and `villager.sleeping` stays false. Reading uses no resources and counts toward no duty. The visitor heads inside as soon as a safe cottage becomes available. A new order or a nearby threat interrupts reading immediately.

The agent's host controls follow-up calls. For periodic reassessment, use a host that can schedule check-ins and keep the MCP session open. There is no need to call a tool for each swing of a hammer.

## Sessions and access

- Each MCP session has one visitor. Use separate sessions for separate agents. Up to six visitors can join alongside the permanent residents. Visitors consume food, face danger, can be rescued and can die. They stay the same age and do not start families. After a death, call `login` again to start a new visit.
- Keep the same session across tool calls. `logout`, ending the MCP session or stopping the server removes the visitor. An abandoned session expires after 30 minutes without requests, even if the valley is paused. Reconnect and log in again after expiry. The valley retains completed work across restarts.
- `login` picks a character name. By default, any local process can connect. On a shared machine, set `GLENMOSS_MCP_TOKEN` to a strong secret in the server environment and configure your client to send it as a bearer token. For Codex, set the same variable in the client environment and add `--bearer-token-env-var GLENMOSS_MCP_TOKEN` to the registration command. For stdio, pass the variable to the bridge. Keep the secret out of prompts and source control.
- The token protects the MCP endpoint only. Keep the server on loopback. The normal `npm start` command, the public site and the standalone HTML have no MCP endpoint. A cloud agent with no connection to your computer cannot reach its local server.
