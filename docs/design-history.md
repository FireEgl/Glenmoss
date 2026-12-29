# Glenmoss design history

Glenmoss began with a question. If you left a little valley running in the corner of your desktop, what would you see when you looked back? The villagers should have made decisions, done visible work and changed each other’s lives. The viewer can follow someone or leave the camera alone. The village must keep working either way.

This is the history of the software. For the stories of people in a particular valley, open **Journal → History**. For current controls and rules, see the [README](../README.md). For visitor tools, see the [MCP guide](mcp.md).

## Where to start

The entries run oldest first. Later decisions supersede earlier ones. For example, to change how monsters retreat, read 1.18.0 for the original idea, 1.19.0 for the one-shot threshold, 1.25.0 for cornering and 1.26.0 for the only ways they recover health.

| If you are changing… | A distinction to preserve | Relevant tests |
| --- | --- | --- |
| [Movement and work](#a-valley-worth-watching) | Picking something up and delivering it are separate events. Entering the valley takes time even in Fit view. | [World](../tests/world.test.js), [wildlife](../tests/wildlife.test.js), [eggs](../tests/eggs.test.js) |
| [Rendering and frame rate](#rendering-and-frame-rate) | Change the frequency of drawing independently of simulation ticks and sound. | [Frame timing](../tests/frames.test.js), [scenery](../tests/highlands.test.js), [benchmark](../tools/pi/benchmark.mjs) |
| [Audio](#finding-the-source-of-the-audio-gaps) | A missing effect, an interrupted loop and a browser blocking playback have different fixes. | [Sound](../tests/sound.test.js) |
| [Shelter and iron](#shelter-fire-and-families) | A breached cottage is unsafe at 5% and destroyed at zero. Paid work survives interruptions. | [Siege](../tests/siege.test.js), [legacy mine saves](../tests/cavein.test.js) |
| [Two miners](#the-deep-mine) | Each tunnel is a separate worksite. Surfacing releases a claim and delivery credits the iron. | [Mining](../tests/mine.test.js), [visitors](../tests/visitors.test.js), [scenery](../tests/highlands.test.js) |
| [Daylight and lanterns](#lanterns-projectiles-and-milestones) | The simulation, calendar and real seconds can advance at different rates. | [Lanterns](../tests/lanterns.test.js), [clock](../tests/clock.test.js), [seasons](../tests/seasons.test.js), [fireworks](../tests/fireworks.test.js) |
| [Danger and defense](#local-time-danger-and-memory) | Night controls new arrivals. Daybreak leaves survivors in play. Retreat alone restores no health. | [Monsters](../tests/monsters.test.js), [crossbow](../tests/crossbow.test.js), [rescue](../tests/rescue.test.js) |
| [The viewer and saves](#moving-to-glenmoss) | A camera change belongs to the viewer. A clock change belongs to the shared world. | [Camera](../tests/camera.test.js), [backups](../tests/backup.test.js) |
| [Aging and loss](#what-happens-when-a-day-lasts-hours) | Going down, dying, being discovered and having a funeral can happen at four different times. | [Families](../tests/families.test.js), [history](../tests/history.test.js), [valley](../tests/valley.test.js) |
| [Long days and nights](#what-happens-when-a-day-lasts-hours) | Locking the sky leaves work, danger and basic needs running. | [Time lock](../tests/time-lock.test.js), [needs](../tests/needs.test.js) |
| [Shelter and winter shortages](#recovering-from-a-crisis) | Residents weigh unfinished work and incoming loads. Hunger rescues need a portion of food. | [Balance](../tests/balance.test.js), [weather](../tests/world.test.js) |
| [AI visitors](#who-decides-what-a-visitor-does) | Residents plan for themselves. A visitor’s client makes the decisions. A tool can return while the job continues. | [Visitors](../tests/visitors.test.js), [MCP](../tests/mcp.test.js) |

The first Git commit contains Mossvale 1.13.1. Earlier entries come from the original release snapshots and the problems observed while watching them. Versions below refer to the application. The save format has its own version numbers. From 1.13.1 onward, the short IDs work with `git show` in a clone.

## A valley worth watching

**1.0.0 · Mossvale.** A side-view pixel landscape brought together seasons, weather, farming, forestry, fishing, a working mill, cottage construction, twelve animal species and eight monster types. Bees helped crops, animals ate fruit, foxes hunted hens and winter slowed growth. These connections gave the valley something to do without quests or player commands.

The Node server could keep the same world running after the last viewer closed. A self-contained HTML edition let someone watch offline with a separate browser save. The two editions share the [seeded simulation](../src/world.js). Keeping the random state in the save lets a resumed valley continue its story.

**1.1.0 · Make individual lives legible.** The opening scene was crowded, the workers seemed to walk aimlessly and danger was easy to miss. The starting population fell from six residents and 41 animals to three residents and 20 animals. The resident ceiling fell from twelve to six. Only the original save format gets that reduction, once, with a backup.

Pip harvests and replants, Rowan builds the second cottage and Ash hunts. Loads and activity labels show what each person is bringing home. Clicking a monster alert takes the viewer to the attack. Fireflies stopped drifting across the screen by day. They gather and wander locally on dry nights outside winter. Early versions deliberately showed a threat at the start. **1.19.0 removed those opening attacks.**

**1.2.0 · See the whole world.** The 75% zoom floor hid the ends of the valley. Fit now frames both banks without panning and adapts to the window. More detailed monster sprites match the rest of the scene. The viewer targets 60 frames per second while the world takes ten fixed steps per second at 1×. A faster display must never make a miner dig faster.

Mining became a real trip underground, starting just west of the bridge. One miner descends a ladder, cuts five branches over three levels, carries ore back up and can wait below a dangerous entrance. The seams still yield iron after excavation finishes. Initially iron bought optional braces. **1.18.0 made it a building material.**

**1.2.0–1.2.1 · Fear needs commitment.** Workers abandon tasks, sound the alarm and look for a reachable safe door. A moving monster once made a trapped villager switch between cowering and fleeing several times a second. A villager in cover now waits for a clear route, a closing threat or a sprint that would gain real distance.

## Finding the source of the audio gaps

**1.2.0** separated ambient and action sounds. The follow-up work came from audible pauses in Firefox on Linux, even with a stationary camera. The pauses occurred in both the downloaded HTML and live viewer. The same HTML sounded fine in Chrome. The exact cause remained uncertain.

- **1.2.2** scheduled effects ahead on the audio clock. A slow frame, duplicate snapshot or worker switching to hauling could otherwise bunch up, repeat or lose a pickaxe strike.
- **1.2.3** kept background layers running independently, blended loop seams and scheduled wildlife phrases ahead. The gaps were still audible.
- **1.2.4** isolated the waterfall as a steady stereo loop with its own slider, independent of camera movement and loud effects. That made it possible to listen to each layer alone.
- **1.2.5** tried **Buffered waterfall** through the browser’s media player. That switch alone made little difference. The remaining skips could be heard on the combined weather and wildlife channel.
- **1.2.6** expanded **Buffered ambience** to the other background sounds and split Weather from Wildlife. That was the configuration reported to sound good. Firefox on Linux defaults to it. Preserve the saved choice and independent levels.

If the gaps return, isolate one channel at a time in [the mixer](../src/sound.js). Check an actual recording of browser audio. Playwright captures the hammer strike on screen. Its video has no audio track.

## Shelter, fire and families

**1.2.7 · Let arrivals travel.** Seeing a monster appear in the middle of the screen broke the illusion, especially at full zoom. New monsters, settlers and incoming wildlife now approach from beyond either bank. An osprey can bring a trout and drop it into the water. Founders are already present, and children can be born at home. A save mid-approach must resume at the same position.

**1.3.0 · Weather has consequences.** Gusts tear off shingles. Lightning can scorch or ignite roofs, forcing evacuation and water trips. Deeper night shadows and less snow haze keep the action readable. Turning off flashes changes what is drawn while storms retain their effects.

**1.4.0 · Fire spreads.** Wind can carry embers from a roof to a tree and onward to another cottage. Wet weather slows a fire. Residents fetch water from the stream and prioritize cottages, which need two buckets each. One saves a tree. Soaking buys 38 seconds of protection. Unattended cottages can burn to ruins and trees regrow from charred stumps. The mill accepts deliveries when the last safe home falls so recovery remains possible.

**1.4.1 and 1.5.0 · Recovery takes work.** Repairs were too quick to watch. First repairs, then rebuilding, changed to one percentage point per second of hammering at 1×. A repair uses one timber. A full rebuild uses ten, one per 10% section, and takes 100 seconds on site plus travel and interruptions. New construction has its own pace. Preserve partial strikes and paid materials through flight, handoff and reload.

**1.5.0 · Light comes from things in the scene.** Cottage windows warm the ground, wisps cast a moving glow, people carry torches and miners wear lamps. Firefighters put their torches away. These cues let the viewer track people in the dark without lifting the brightness of the whole scene.

**1.6.0 · Generations.** A permanent cast gave the valley little long-term change. Courtship, marriage, births, learning a trade, bereavement and old age gave it a family history. Births need food, housing and room. Ancestry checks prevent close relatives pairing. Children explore at two, become teens at 13 and adults at 18. A year lasts 24 simulation seconds. Natural lifespans range from 72 to 88. Settlers can replace a lost workforce.

**1.7.0 · Animals find beds.** Birds roost, insects settle on flowers, trout rest near the bed of the stream and land animals seek cover. Threats wake them and a lost tree forces a new choice of bed. Frogs became the deliberate nighttime exception in **1.22.0**.

**1.8.0 · Pursuit and escape.** Ash traded the bow for a flatter, longer-range crossbow, initially reaching 120 world pixels. All eight monster types can pursue wildlife. Nightwings and marsh wisps also hunt airborne prey. Trout remain safe underwater. A fox commits to a long escape even after pursuit ends, avoiding the old dance just outside a predator’s reach.

**1.9.0 · A breach can become a collapse.** Monsters used to stop at 5% integrity. That threshold now forces evacuation and can cost supplies. Attackers can continue to zero. The cottage accumulates one point of damage per second of contact **across all attackers**, so a crowd cannot instantly erase a home. Iron braces halve the next three monster blows or damaging gusts.

## Lanterns, projectiles and milestones

**1.10.0 · A nightly chore.** Path and porch lamps gained dark states, smoke and a visible relighting trip. Initially just one or two lamps were selected to go out during the day. Several revisions followed because individual lights could stay on for days.

**1.11.0 · A shot can go wrong.** A bolt follows its own trajectory. The first exposed creature it intersects takes the hit, even if it moved into the path after release. A shot can also miss. Sheltered and underground villagers are protected. An accidental wildlife kill yields no meat.

- **1.11.1** moved random outages to the night and thinned the morning fog so the village stayed visible.
- **1.11.2** ended the dawn relighting rounds. Lamps that have gone out stay dark through the day. Rounds start at 17:36, one hour before dark. After dark, residents still outside can help on the way home. Sheltered residents stay in.
- **1.11.3** replaced the lottery. Every ignition draws an independent **8–10 village hours** of fuel. Dawn, midnight and reload preserve the remaining fuel. Old saves use recorded ignitions where possible. This also means a late lighting can legitimately last past sunrise.

**1.12.0 · Mining carries risk.** Each loaded ascent gets one 5% cave-in roll. A collapse kills the miner, buries that load and blocks the shaft. The next miner clears ten layers of rubble. The excavated tunnels and stored iron survive. At the time, reloading preserved the roll and clearing progress. [Version 1.41.0](#the-deep-mine) removed cave-ins.

**1.13.0 · Mark the passage of time.** Starting at midnight on Day 100 and every hundredth day thereafter, villagers launch twelve fireworks. Adults prepare racks beforehand. Timed fuses let the display continue if they take shelter. The journal records it and the flash setting leaves the trails visible.

**1.13.1 · Unobstructed viewing** (`a659a32`). A visible Hide UI control made the existing keyboard feature discoverable. Controls, labels, notices and pointer disappear together without changing sound, speed or camera. This is the first version published to GitHub as Mossvale.

## Local time, danger and memory

**1.14.0 · Seasons** (`e4ae9d6`). A desktop valley could now reflect the season outside. The optional calendar uses month boundaries and reverses seasons for the southern hemisphere. The default remains three valley days per season. Weather, crops, wildlife and foliage all need the same answer.

**1.15.0 · Local time** (`de25491`). A normal day takes 216 seconds at 1×. Local sync lets the sun rise and set according to the viewer’s clock. The sky, animal routines, fuel and midnight events follow local time. Speed still changes work, movement and aging. A synced clock can catch up across pause or restart without simulating hours of missed work.

**1.16.0 · Time zones** (`41caf6a`). A computer set to UTC could show a dark valley at local noon. A searchable region picker lets the clock and calendar follow the chosen place, including daylight saving rules. A zone change can move the sun without counting a midnight, rewriting history or spending lantern fuel. Everyone watching the same Node world shares its clock.

**1.16.1 · Respond to alarms** (`435a857`). At walking speed the ranger could trail a moving monster forever without getting a shot. A defending ranger now sprints into range, stops and fires. Tracking game remains a walk.

**1.17.0 · A fallen neighbor needs help** (`3d2fd22`). Automatic recovery made injury inconsequential. A badly wounded villager drops their load and has 45 simulation seconds to live. The nearest available adult must reach them safely and provide 2.5 seconds of care. The deadline pauses during treatment and resumes if interrupted. Assigning a helper alone saves nobody.

The same release scaled new attacks **down** from the old rate. Each of six full cottages contributes one sixth. A damaged safe home contributes proportionally less. Unfinished, burning, breached and ruined homes contribute zero. This gives a struggling village breathing room without removing existing attackers. The old opening attacks initially bypassed the rule.

**1.18.0 · A village remembers** (`44a3fb1`). Deaths gained graveside gatherings, flowers and seven seconds of silence. Personal life stories record family ties, teaching, rescues, work and losses. The valley chronicle preserves shared milestones after routine events scroll away. History stays bounded for unattended worlds. Older saves can recover recorded milestones without inventing past achievements.

Mining also became essential. Founders bring two iron. Each build, rebuild or repair now costs **one iron per project**, paid with the first timber. The builder fits the braces when the work is complete. The payment belongs to the site across workers and saves. Ore reaches stores only after delivery. The mill fallback matters most when all homes are gone and iron is needed to restore the first one.

**1.19.0 · Follow the same threat across sunrise** (`50f4dda`). In 1.18.0 a monster headed off the map after any hit it survived. Some creatures also paced near the banks. Three changes made a fight easier to follow.

- A new valley opens at 08:00 without monsters. New ones enter only at night, from 18:36 to 05:36, even in storms. Survivors stay after dawn and roam deeper into the valley.
- A monster remembers whoever actually hurt it, even on a stray shot by someone other than the ranger. It retaliates while it can reach the attacker.
- At one or two HP, one more two-damage bolt would kill it. Only then does it retreat. It stays within the valley, remains vulnerable and lies low for 30 simulation seconds before returning. Waiting restores no HP. See 1.25.0 for cornering and 1.26.0 for feeding.

Graveside mourning also moved to daylight. At dusk or when the cemetery becomes dangerous, a service waits for safe conditions. Losing someone should not force the remaining villagers into a night raid.

## Moving to Glenmoss

**1.20.0 · Rename without losing a valley** (`0965663`). Another game already used Mossvale. We chose another short, one-word village name and renamed the project, repository, offline file and public viewer together. The remaining references to Mossvale preserve compatibility. The browser reads older storage keys, the server accepts `MOSSVALE_SAVE` when `GLENMOSS_SAVE` is unset, and the simulation updates old journal text without replaying events.

The public viewer had already made it possible to watch without repeatedly signing into a development preview. A change of site address also changes browser storage. Export, import and restore previous world began as a way to move the live valley to its new address. They stayed because portable backups are useful on their own. Browser exports include viewing preferences. A shared Node world uses its own `valley.json`.

**1.21.0 · Patrol the valley** (`97710e8`). Standing in the middle left both woods unwatched. Between jobs the ranger began patrolling from one end of the valley to the other. Removing the dedicated Mine button reduced clutter. The shaft, **B** shortcut and journal still open the mine.

**1.22.0 · Hear what is happening** (`372bd64`). Frogs now hunt, hop and call at night. People watching with loud waterfall and weather channels muted still needed to hear the valley. Wildlife, tools, the mill, doors, footsteps, fire and combat gained local sounds that follow the camera in stereo. Repeated effects are spaced out in crowds.

**1.23.0 · Footsteps** (`b3fbf94`). Walking dominated the mix. Quieter steps got their own slider so a viewer could turn them down and keep doors and tools audible.

**1.24.0 · Softer sounds and remembered zoom** (`d962929`). Lower gain alone left the steps too intrusive. Short scuffs now vary by surface. Master volume scales all five channels, including buffered audio, without changing the mix. The chosen zoom, including Fit, survives refresh.

**1.25.0 · Resume the view** (`6a3676e`). Zoom alone brought the viewer back to the wrong place. The viewer now restores horizontal position, depth, following when possible, mine view and roaming. The ranger’s predictable shuttle gained variable pacing, waypoints, pauses and reversals. Alarms can interrupt a stop. A cornered or intercepted monster turns to fight instead of running against the boundary.

**1.25.1 · Sound after a tap** (`ae7dfa5`). On Android Firefox, toggling buffering could be the first gesture that actually started sound. Saved audio now retries on completed taps, clicks and keys. The viewer should not need to change a sound preference to unlock playback.

## What happens when a day lasts hours

**1.26.0 · Watch a life unfold** (`5890bcf`). The roaming camera now eases into and out of a pan. After a delayed frame the camera continues from the last visible position. More transparent rain keeps the subject visible. Four other changes affect what the viewer sees over time.

- **Discovery.** Outdoors includes the doorstep of a cottage in the middle of the village. A body stays where the person died until a conscious passerby finds it. Death indoors or underground goes straight to the cemetery. A population drop can precede a funeral.
- **Monster health.** A kill or a crop meal earns one HP, capped at eight. A wound alone earns nothing. The living attacker gets credit if the victim dies of that wound. This is the exception to the earlier no-healing rule.
- **Walking speed.** Keep full speed through age **30**. Subtract one percentage point per year to half speed at 80. Emergency sprints keep their pace.
- **Food.** Above 30 food, residents stop starting harvests, fruit picking, hunting and fishing so other work gets a turn. At 30 they can gather again. They still finish deliveries and retrieve game already killed. Egg collection later adopted this rule.

**1.27.0 · Work suited to the situation** (`c1fba32`). Rangers retire at 65. An eligible adult under 65 can succeed them or the post can remain vacant. A ripe crop, at 94% growth, needs neither weeding nor watering, even while residents defer harvesting. Settings now shows the package version so someone reporting a problem can identify their build.

**1.28.0 · Lock the sky, keep life moving** (`9e852b7`). Local sync exposed assumptions that daylight or darkness would end in a couple of minutes. A locked clock made those conditions repeatable. The lock holds the sky, day number and fuel. Work, weather, aging and combat continue. Real-world seasons still follow the calendar. Unlocking rejoins the selected clock without charging for frozen fuel or replaying missed celebrations.

After 99 simulation seconds of darkness or 117 of daylight, residents adapt. During a long night adults stagger shifts and can welcome settlers or marry. Rangers defend first and can hunt nearby at eight food or less. Attacks spread out. In either long phase, low food takes priority and new mining trips generally stop at 12 iron. More than three pending overnight services can share a daylight memorial, avoiding an endless queue.

For balance changes, run `node scripts/balance.js midnight 2 8` and compare with `noon`, `dusk`, `winter` or `sync`. Look at time without food or safe housing across seeds. A village can appear healthy at the final tick after spending much of the run hungry.

## Who decides what a visitor does

**1.29.0 · Visitors in the same valley** (`0527a6d`). The optional Node.js Model Context Protocol server let an agent log in by name, inspect resources, list and choose duties, check status and leave. A violet cloak and floating crystal distinguish visitors. They walk in from the edge, use real supplies and face real threats. One session owns one visitor. Up to six can join alongside the residents without taking a family or ranger slot. Completed work survives a restart. The server omits visitors from disk saves so nobody inherits an abandoned character.

Both Streamable HTTP and the stdio bridge reach the same local world. Keep MCP opt-in and on loopback, with optional bearer authentication. The ordinary viewer, public site and offline file work without an agent. Pi can edit the repository without joining the village. A visitor interacting through MCP alone needs no source access.

**1.30.0 · Let the client plan** (`47b236a`). The first list hid unavailable work. Clients now see every duty and can order one at night, during storms or above normal stock targets. A missing material or occupied site can still delay execution. Conservative `estimatedSeconds` cover travel, work and the return trip at the current speed. They help a client decide when to check back. They cannot predict a fire or a long wait for iron.

This version introduced sleep and a rest meter. A nap initially resumed the previous assignment. That undermined the client’s choice to stop.

**1.31.0 · One order, one cycle** (`dc84fbe`). New visitors start idle. One harvest means one load delivered. One firefighting order can take two buckets for the same roof. The visitor returns to `sleep` afterward, even at full rest, until given another order. A pending duty can wait for a target. A new assignment must allow an existing haul or trip underground to finish safely.

Firefighting, rescue and funeral attendance became explicit choices. Residents never delay a funeral for an absent or late visitor. The old `waitingFor` text gave way to observations in `context`, such as materials on hand, the next cost and the current worker. The agent should be able to infer the problem and choose its response.

**1.31.1 · Trust the server when following a visitor** (`9961cd5`). Selecting an idle visitor could show jumps or jobs the client never chose. Only the server sees all MCP orders. While visitors are present the [viewer](../src/view.js) animates confirmed states, including the position used for selection. A stale tab must not run a competing decision loop.

**1.31.2 · No waiting outdoors for sleep** (`040729e`). An idle visitor heads for one safe cottage and rests inside. With no safe home they can read outdoors, then head inside when shelter opens. Idle reading earns no work credit. Keep `idle` and `sleeping` distinct. Danger can interrupt either routine.

## Needs, progress and evidence

**1.32.0 · Give decisions consequences** (`d1389e0`). Lighting a lantern and eating supper became visitor duties. A visitor can light a lamp at midday even though residents wait for dusk. Both duties affect survival. Crossbow combat changed in the same release.

- **Protection.** Each lit path or safe porch lantern subtracts 5% of the cottage-based arrival rate. Three intact cottages and four lamps give `(3 / 6) × (1 − 4 × 0.05) = 0.40` of the original rate. Apply this once to both raids and roaming arrivals. Lights leave the population limit and existing monsters alone.
- **Needs.** `restPercent` is remaining energy, from 100 down to zero. We removed `sleepRecommended` so clients could decide when to rest. At release, a full bar lasted 144 seconds awake and refilled in 72 seconds asleep at 1×. See [1.37.0](#shared-work-and-aging) for the revised timing. Hunger rises even during sleep. Residents manage meals and naps. Visitors need an explicit `eat_supper` order. Zero rest or 100 hunger incapacitates either kind of villager and starts the same rescue deadline as a wound. A rescuer can descend the mine.
- **Crossfire.** A friendly-fire victim who can stand flees the line of fire. Bolts used to vanish just short of moving targets. Range increased 25%, from 120 to 150 world pixels, and a bolt can continue past its original aim point.

**1.33.0 · Wait without losing the job** (`56337a4`). Repeated polling was wasteful, but some clients time out after 60 seconds. By default `select_duty` now waits for completion or interruption. With `_meta.progressToken` it reports progress every 20 **real** seconds, including while paused. Without a token, a long call returns `in_progress` after 50 seconds and work continues. `wait:false` returns immediately. Cancelling the wait leaves the order intact. Check status before issuing it again.

A sleep call can report completion after the minimum nap and full recovery. **The visitor keeps sleeping.** The tool’s waiting period and the character’s activity have different end conditions. See [the wait implementation](../mcp/watch.js) and [client examples](mcp.md#waiting-for-a-duty).

**1.34.0 · Explain what changed between calls** (`50a8586`). Feedback from agents exposed several things a spectator could see that a client could only guess at.

- **Duplicate output.** Each successful tool result carries one compact JSON string in `content[0].text`. A second structured copy used context for no extra information.
- **Vanishing residents.** `get_events` provides a cursor through recent incidents. A death can reduce the population while `funeral` is still null. Check `undiscoveredBodies` and `pendingFunerals`. Multiple events can share a tick.
- **Changing lamp totals.** `lit` counts currently burning eligible lamps across the village. Unsafe porches drop out and fuel runs down. At 10×, a wick lasts only 7.2–9 real seconds in the short cycle. Use `lastLantern` and `completedCycles.light_lantern` for personal results, and `nextBurnout` to anticipate a change. A time lock freezes fuel.
- **Competing workers.** Exclusive claims include the walk to the site. Conflicts become events. Eligible mining visitors queue in request order. A miner below ground keeps the shaft. Other gathering sites can be released before delivery. Several helpers can still fight a fire. See the [duty descriptions and estimates](../mcp/duties.js).
- **Measuring a day.** `get_daily_summary` and the journal share per-person deliveries, gross HP lost, completed cycles, midnights survived and average actual time minus estimate. A negative error means an early finish. Today and yesterday persist. The report rolls over at village midnight, so a time lock holds it open.
- **Visible intent.** An optional public `reason` of up to 120 characters appears above the visitor and in the journal while the order is active.

**1.35.0 · Keep the challenge** (`82d3250`). Originally `auto` delegated decisions indefinitely, then it delegated one job. Even one free choice let a client avoid planning. Today `auto` means one passive reading break or stroll, then idle. No chores, free supper or unattended emergency work. Hunger, fatigue and danger still apply. The book was turned to face the reader.

## Eggs and local development

**1.36.0 · Food you can follow** (`811004c`). Hens gained a role in the food supply. An adult walks to a straw nest and can lay once per displayed village day. A startled hen can try again. A locked morning cannot produce unlimited eggs. Eggs remain in the nest until collected. A worker carries up to three from one nest, and each becomes one food on delivery to a cottage or the mill. Residents observe the pantry threshold. A visitor can choose `collect_eggs` at night. This brought the menu to 19 duties.

**Pi starter kit** (`169eb7d`, still 1.36.0). The aim was to continue development on a local Linux computer and see what an agent tested. The [project instructions](../AGENTS.md), [optional tools](../tools/pi/README.md) and [browser skill](../.pi/skills/glenmoss-check/SKILL.md) let Pi exercise Firefox in a disposable world. Playwright stays separate from the normal viewer.

To check that delivery still matters, follow an egg from nest to pantry. Read the journal screenshot, inspect successive frames, compare the nest counts with `report.json` and use the [egg tests](../tests/eggs.test.js) to check delivery. The recording shows what was visible. The tests establish when the village was credited. This distinction also matters for ore, timber and rescues.

## Shared work and aging

**1.37.0 · A lifetime for visitors.** Visitors used to stay 25 because the birthday check ran only for potential family members. Everyone now ages on simulation ticks, including during locked days and nights. A visitor who lives to 72–88 can die of old age. The same rules for discovery, burial and funerals apply. Death ends a pending order, releases claims and leaves undelivered supplies out of the village stores. A fresh login starts a new life.

Residents choose jobs according to trade, hunger, weather and village needs. A visitor’s client still chooses each order, including meals and emergency work. [The simulation](../src/duties.js) now builds work tasks for both groups in one place. The visitor’s cloak and temporary use of a crossbow never fill a trade or family slot. The resident ranger retires at 65. Visitors can still take a single patrol after 65.

**Why estimates changed.** The same long walk to supper used to get a 68-second estimate at every age. In a test it took 41 seconds at 25 and 80 seconds at 80. [Work and movement rules](../src/work.js) now supply the speeds and durations used by the simulation and [duty estimates](../src/estimates.js). A forecast allows for birthdays en route, remaining work and hauling. A patrol preview uses a copy of the route so asking about the next leg cannot change it. A blocked site or emergency can still extend a job. See the [visitor](../tests/visitors.test.js) and [MCP session](../tests/mcp.test.js) tests.

**More time for long jobs.** Giving visitors a full lifespan exposed a problem with the old limits. At 80, an otherwise healthy worker starting near the edge could run out of energy on a deep mining trip or a major cottage repair. At 1×, a full rest bar now lasts 240 seconds awake for everyone. A meal lasts 300 seconds outdoors or underground. Sleep still refills the bar in 72 seconds, and a meal still lasts 500 seconds indoors. The [needs tests](../tests/needs.test.js) check the exact collapse ticks and the energy scale in older saves. The [visitor tests](../tests/visitors.test.js) start both ages at the same edge and time all 19 duties.

**1.37.1 · Rest and hunger after work.** Agents need the actual readings to decide whether to eat or rest before another job. The completed `select_duty` result already included both, but the tool instructions encouraged a redundant status call. The instructions now point to the two fields directly. After `wait:false` or `in_progress`, the session receives a [completion message](mcp.md#background-completions) when the simulation credits the duty. Returning a result and sending a message for the same completion would waste context. The [MCP tests](../tests/mcp.test.js) cover both transports, queued deliveries and session isolation. Agents still plan ahead themselves.

**1.38.0 · Time left for work.** A visitor used to see a percentage that fell with fatigue and another that rose with hunger. Comparing either with a duty estimate took extra arithmetic. The [MCP readings](mcp.md#hunger-sleep-and-rescue) now count down in the same real seconds as `estimatedSeconds`. `secondsUntilExhaustion` measures time awake. `secondsUntilStarvation` measures time without a meal. Both appear once per visitor, including on completion. The client decides what to do next.

The old 500-second indoor allowance made a trip outside change how long a meal would last. A meal now lasts 300 seconds at 1× for everyone, including sleeping villagers and miners. Residents still eat on their own. Visitors must order supper even if they sleep through a long night. The journal and existing saves retain their original meters. The [needs tests](../tests/needs.test.js) check the new timing, and the [MCP tests](../tests/mcp.test.js) cover speed changes, pauses, progress and the last tick before collapse.

## The Highlands valley

**1.39.0 · One village through four seasons.** A higher-resolution walking study made the simple stride feel stiff. The Highlands study kept the existing figures small and put more detail into the surroundings. Villagers, visitors, wildlife and monsters keep their poses and timing. The new clothing, fur and stone shading fit inside those silhouettes. The same artists draw the valley and journal portraits.

The three concept landscapes were alternative designs. Switching between them each season would have changed the structure of a villager’s home. Glenmoss uses Highlands throughout the year. A site’s saved style determines its log or stone walls, chimney, roof and diamond windows. Construction and rebuilding reveal that design in stages. Snow fits the actual roof and clears when it burns. The [Highlands tests](../tests/highlands.test.js) check the seasonal layers, including a return to spring, both roof shapes, construction and destruction.

The renderer follows the simulation’s existing season, whether it comes from the three-day cycle or a local calendar. Spring apple blossom gives way to summer greens and a subdued autumn among the pines. Winter frost persists between snowfalls. Drifting petals and leaves come from mature living trees. All of this is visual, so repainting a scene leaves saved resources, crop growth, the weather forecast and the simulation’s random sequence alone.

**1.40.0 · Windfalls, winter fields and lower roofs.** Winter used to slow growing crops and stop new apples from ripening. Fruit already on the branches and unharvested vegetables survived under the snow. Autumn now gives each tree one final harvest. Apples fall at staggered intervals, then villagers and grazing animals have 30 seconds to get to each windfall. The harvest runs on simulation ticks so it finishes even when the clock is locked. Winter clears any leftovers and kills standing crops. Frost releases claims while preserving visitor orders, deliveries and stored food. The same fields need fresh seed when spring arrives. See the [season tests](../tests/seasons.test.js).

Removing winter crops exposed a problem on long nights. Migrating animals often sleep near the banks, outside the old central hunting area. When stores run low on an extended winter night, rangers can now hunt close game anywhere along the patrol. The [night tests](../tests/time-lock.test.js) cover the range and food limits.

The timber gables used to rise above their chimneys. They now share the stone cottages’ lower pitch. The loft, rafters, roof snow and lighting follow the same profile throughout construction. Each cottage retains its original wall materials and window placement along the frontage. The [Highlands tests](../tests/highlands.test.js) compare the gables and chimney caps of all six styles.

## The deep mine

**1.41.0 · Two miners on one level.** The old mine grew over several shifts, but the interesting part to watch was the work at the rock face and the journey home. The shaft now leads straight to the original deepest level. Both tunnels start fully open. Cave-ins and rubble clearing are retired. On loading older worlds, a living miner caught in falling rock resumes climbing with the same load. Upper-level workers continue on the corresponding side below. Existing graves and history stay in the world.

The two faces can support two workers. Residents and visitors claim one tunnel each and share the ladder. A miner in need of rescue holds their side while a helper comes down. Surfacing frees the tunnel for the next eligible visitor, even while the previous miner walks home with the ore. The village only receives iron on delivery. On extended days and nights the planner counts incoming loads toward its stock target so two miners can finish their shifts without starting unnecessary trips. The [MCP tests](../tests/mcp.test.js) check handoffs, queue order and visible conflicts.

The fixed layout lets the painter reuse the mine and bridge on every frame. The lamps still flicker, the winch turns, water moves and the iron pile reflects current stocks. Miners use separate sides of the ladder so they remain visible even when two shifts start together. This keeps the 2D view inexpensive to draw while the world runs unattended.

## Rendering and frame rate

**1.42.0 · Adjustable frame limits.** A small desktop window can use fewer redraws while a high-refresh display can show more intermediate poses. The original 60 FPS remains the default. Each viewer can choose 15 to 240 FPS or let the browser set the pace. The simulation and its sound events advance before the drawing limit is applied. During a stall the painter discards missed frames. The live reading in Settings counts completed calls to the painter. Blurring the valley behind the settings panel was expensive enough to distort that reading on software-rendered Firefox, so the panels keep their translucent background without the blur.

The mine and bridge showed how much work the painter repeated. We now reuse fixed sprite parts, roost branches, lamp posts, nests and celestial disks. The windmill rotor and settled snow each have one reusable canvas, refreshed when the blade angle or snow depth changes. This bounds memory use on long runs. Wings, legs, tools, expressions, swaying crops, water, weather and moving lights keep their existing timing. Consecutive pixels in each column of a stalk or raindrop can be drawn together while preserving the original slope. Offscreen crops still advance the painter’s private random sequence so their neighbours stay consistent as the camera passes.

## Recovering from a crisis

**1.43.0 · Shelter, winter food and movement.** In one valley Hazel went mining with 35 iron in stores, no timber and no safe roof. A carpenter then started a full rebuild beside an 80% complete frame. The threshold of 12 iron now applies on the normal clock too and counts both shifts and loads in transit. Explicit visitor orders still work. When the last safe home is lost, working adults compare repair, construction and rebuilding time, can fetch supplies for each other and can take over an open job. Repair and rebuilding still take a second per percent on site.

Repeated gusts and lightning could destroy the only cottage before a worker got there. Direct hits on the same roof now have a 60-second gap. Each kind of direct weather damage also has a 30-second village-wide gap. Braces reduce ignition risk. Fires, embers and monsters keep doing damage throughout.

One hungry villager lit four posts on the way to supper and collapsed. Another fell eleven times during a winter shortage because helping without food bought only 36 more seconds. Lantern rounds now yield to meals. Hunger treatment requires food and the pantry holds one portion per starving patient when available. Other injuries can still be treated with an empty pantry. To give winter workers a way to replenish supplies, mature pines yield two portions per trip when stocks are low. A harvested pine replenishes after one simulated day of elapsed ticks, even with the sky locked.

Four people used to retreat to the same pixel on the bank. They now spread out, and the viewer arranges nearby labels in separate rows. A ranger closing on moving prey keeps moving for up to 16 pixels inside the range limit unless ready to shoot. A child stays with the same moving companion. Both changes prevent switching actions on successive ticks. Escape also works with a Settings input focused.

The follow-up runs also exposed two timing problems. Couples could collapse while waiting for a wedding that prevented them from resting. They now check their needs before setting off and keep their match if they have to wait. A backlog of more than three pending graves used to turn into a shared memorial on reloading at night. Dusk now groups those services even in a session that never reloads.

Run `node scripts/balance.js normal 2 1,2,3,4,5,6,7,8,12,42,166,12345` and repeat with `wintersync`. In these runs the share of normal-clock time without a safe home fell from 18.51% to 1.43% and synced winter hunger collapses fell from 114 to zero. These figures describe the sample. A chase can still keep someone away from food, and a fire can still consume the entire village.

## Rest between alarms

**1.44.0 · Interrupted hunts and the walk to bed.** The nine exhaustion collapses on those synced winter nights all involved rangers. Five had meat waiting on the ground and four were carrying it. Alarms could pull them across the valley, but either task blocked sleep until the original trip ended. Resident rangers now aim to reach a cottage with a quarter of their stamina left, about a minute at 1×. They can sleep before returning to a kill or take their load into the nearest safe cottage. Combat can still interrupt rest. Visitors decide when to end a guard shift themselves.

Each resident or visitor who would fall short on the walk to bed gets just enough stamina for the remaining steps and entry. The calculation uses walking pace and upcoming birthdays. The journal, MCP timers and duty estimates use the stamina the walker would have had without the boost. Interruptions and changes of duty discard any extra. This prevents choosing sleep repeatedly to gain energy for another job. Hunger and injuries still matter. See the [needs tests](../tests/needs.test.js) and [MCP tests](../tests/mcp.test.js).

**1.45.0 · Sleep under siege.** Four villagers in the winter runs for seeds 25 and 28 collapsed inside cottages. A nearby monster kept refreshing the alarm, and fear blocked all sleep. Villagers now nap at their usual rest thresholds while sheltering. They keep checking the walls and flee a breach or fire. For visitors the nap preserves the client's assignment. An explicit sleep order counts normally in the same cottage. All four villagers slept through the moment of their former collapse when replayed from 50 seconds earlier.

**1.45.0 · Zoom between frames.** Changing either canvas dimension clears its pixels. Zooming used to do that immediately, exposing the blue page background until the next scheduled draw. This reproduced as far back as 1.40.0, before the frame rate slider. The viewer now updates camera coordinates on input and changes the canvas dimensions just before painting. The [browser check](../tools/pi/check.mjs) samples the canvas between the zoom command and the next draw.

## Reading a villager’s needs

**1.46.0 · Signs above the sprites.** Viewers can now spot an injury or a missed meal before someone collapses, without opening the journal. Residents and visitors share a cracked heart for lost health, a steaming bowl at 60% hunger and drifting blue Zs at 25% rest. These are early warnings. Each villager still decides when to eat or sleep under the existing rules. The painter reads the same rest value as the journal, so the walk to bed never looks like a sudden recovery.

A fresh hit takes priority. Other signs take turns to leave room for an alarm or visitor crystal. If someone falls, the sign identifies the cause while the rescue bar and mint treatment heart stay visible. The [painter tests](../tests/highlands.test.js) cover the thresholds, overlapping needs, outdoor naps and rescue states.

**1.47.0 · Audible reactions.** The painter and mixer now use the same warning for each villager and visitor. A hit triggers a short grunt. A nearby steaming bowl or blue Z can prompt a stomach rumble or yawn on Action sounds. These original Sound clips were trimmed, filtered and packed into the offline viewer. Each clip decodes once on demand. The mixer staggers reminders in real time so a crowded village stays quiet even at 10×. On Firefox, buffered ambience can start before Web Audio wakes up. The [sound tests](../tests/sound.test.js) check that a silent first attempt cannot use up a reminder.

**1.47.0 · Moving names.** The interface refreshed every 80 milliseconds. At 60 FPS, names stood still for several frames and then jumped to catch up. They now follow the interpolated position on every draw, including on ladders. The text stays steady above each footstep and rises as another label approaches. Measurements are reused until text, fonts or the window change. See the [frame tests](../tests/frames.test.js).

**1.47.0 · Cottage percentages.** An iron brace saves half a point per hit. The viewer, repair actions and MCP project summaries round up to whole percentages. The [siege tests](../tests/siege.test.js) preserve the half points for damage, repairs and saves.

**1.47.1 · Underground scenery.** The eight glowing crystal clusters looked like resources, but miners could never collect them. Ordinary rock now fills those spots. The iron seams at both tunnel ends and the floating crystal that identifies an MCP visitor are unchanged.

**1.48.0 · Time at the ore face.** A young miner spent 33–35 seconds walking and climbing underground for just 2.2 seconds of mining. It now takes 60 swings (35.8 seconds at 1×) to free three iron. The pickaxe keeps its rhythm and the stores still receive the iron on delivery. Residents budget energy and visitors estimate duty time using the same trip calculation, including birthdays during the longer shift. The [mine tests](../tests/mine.test.js) check both tunnels, progress after a reload and when the load changes hands.

**1.48.0 · Longer lives.** At one year every 24 seconds, a 25-year-old could come back from a single mining trip aged 28. Residents and visitors now age one year every 216 simulation seconds, the length of a normal village day. A lifetime of 80 years lasts 4 hours 48 minutes at 1×. Locking or syncing the sky leaves birthdays on the simulation clock. The two-year wait before a surviving spouse can court again and the nine-year spacing between siblings follow the new pace. Funeral services, the initial wait after a wedding, work, meals and sleep keep their own timings.

Earlier saves have no year length in their family records. On the first load, Glenmoss recovers stories from the original dates, rescales elapsed life and remaining year-based waits, and records the new year length. The [family tests](../tests/families.test.js) cover a birthday halfway through the year, retirement on the next birthday, repeated reloads and three generations.

**1.49.0 · Room for visitors.** An active group of MCP visitors used to leave the village free to recruit a full workforce as well. Each living visitor now reduces the resident limit for incoming settlers by one, including emergency arrivals. `get_resources` reports this limit as `residentCap`. It follows the visitors currently in the valley so a logout, expired session, death or server restart frees the place. Existing residents keep their homes and trades. Couples can still have children under the original housing, food and six-resident rules. The [visitor tests](../tests/visitors.test.js) cover family growth with six guests and the [MCP tests](../tests/mcp.test.js) cover relief settlers and session changes.

**1.50.0 · A valley for MCP visitors.** To watch how agents manage a village on their own, start Node with `--visitors-only`. This skips the three founders, starts the journal with an empty valley and holds the arrival cap at zero. The last visitor can leave without triggering an influx of settlers. The ordinary and visitors-only villages have separate default saves. The [server tests](../tests/mcp.test.js) check that a restart preserves work, clears visitors and protects the regular village.

**1.51.0 · Waiting for visitors.** A visitors-only valley could face storms and raids while nobody was logged in to respond. It now waits for a living visitor before running. The last logout, session expiry or death pauses the simulation at the current tick. Login releases an automatic pause and respects a manual one. The server discards unused time when the last visitor dies during a fast batch of ticks. The [MCP tests](../tests/mcp.test.js) exercise two concurrent sessions, 10× speed and server restarts.

**1.52.0 · Surviving a solo visit.** A lone visitor could spend most of a day keeping up with meals and naps, then log out and start over fully fed. The MCP instructions now give the agent one goal, to survive as long as possible in a single life. `get_status` and `logout` report `villager.survivedSeconds` from the joining tick. Death freezes the result. A fresh visit starts at zero even when the name is reused.

Everyone now gets 480 simulation seconds awake on a full rest bar, up from 240. The energy scale in saves, 72-second full refill and 300-second meal interval are unchanged. During a solo playtest, a visitor hiding from a monster could starve next to a stocked pantry because fear blocked both supper and guard duty. Visitors can now order a meal in safe shelter or take up the crossbow once they have 6 HP. Other duties still wait for safety. The [needs tests](../tests/needs.test.js) check the exact depletion tick and the [MCP tests](../tests/mcp.test.js) cover survival time and orders under siege.

**1.53.0 · A meal for the road.** Monsters could cut off the only route to food, even for a miner already carrying iron home. Residents and visitors now take one spare portion after stopping at a safe cottage or the mill. The pantry pays once when they set out and protects meals needed for rescues. At the starvation threshold the worker eats the ration without dropping a load. Clients still choose ordinary meals. [Ration tests](../tests/rations.test.js) cover supplies, old saves, danger and a supper order overtaken by an emergency meal.

A visitor could drop a task to flee while a blocking tool call kept waiting for the original order. The server now checks interruptions at each simulation tick. The top-level `reason` explains why the wait ended, while `villager.reason` keeps the client’s explanation of the order. An unfinished assignment resumes when safe unless replaced. [MCP tests](../tests/mcp.test.js) cover a brief alarm over HTTP and stdio, friendly fire, a blocked mine, lost shelter, winter and a timber shortage.

A ruined cottage used to take four times as much hammering as a new one. Both now use the same ten construction sections, with 25 seconds of work and 2.7 seconds of breaks at 1×. The timing also guides emergency choices and MCP estimates. Rebuilding retains paid progress through interruptions. Standing cottages still take one second per point of repair. See the [timing tests](../tests/world.test.js) and [duty comparisons](../tests/visitors.test.js).

**1.53.1 · Give control back when a visitor cowers.** An attack could leave supper pending inside a cottage with no available food. A cornered visitor could also resume a job long after the client saw a generic alarm. Cowering now ends the current order, and a monster blocking supper ends that meal. Clients receive a failure and its cause, including through a background notification if the call already returned. Visitors can still eat in safe, stocked shelter. A brief flight to safety can still pause and resume other work. Instructions and failure messages leave the response to danger up to the client. See the [MCP tests](../tests/mcp.test.js) and [visitor tests](../tests/visitors.test.js).

**1.53.2 · Rebuild with the materials on hand.** A visitor waited for iron at the first ruin while another cottage already had its iron paid for. Residents and visitors now check all open ruins and prefer one they can finish. When every project needs more timber, builders choose the smallest shortfall among the sites where work can continue. A paid section can still be finished with empty stores. Travel and work time break ties. Duty estimates and emergency shelter decisions use the same choice. See the [visitor](../tests/visitors.test.js), [MCP](../tests/mcp.test.js) and [resident](../tests/world.test.js) tests.

**1.54.0 · Report shortages and give exhausted villagers a chance to wake.** An MCP visitor could wait indefinitely for timber or iron or lose a task halfway through while the order remained active. At selection and after workers use or deliver supplies, the simulation checks the next payable step. Builders keep paid progress and can use another workable site. When supplies prevent further progress, the order fails with the missing materials. The same rule covers an empty pantry, supper portions reserved for patients and hunger rescues that need food. A claim or the absence of an incident can still cause a wait. See the [MCP transport tests](../tests/mcp.test.js) and [visitor tests](../tests/visitors.test.js).

A lone exhausted visitor used to need another player to log in. Residents and visitors now keep their health and sleep where they fall for 18 seconds, enough to restore a quarter of a full rest bar at the usual rate. Hunger continues and monsters can hit a sleeper, restarting the nap. Exhaustion, starvation and combat wounds all get 99 simulation seconds for rescue, up from 45. A new wound at zero HP or starvation during the nap starts its own deadline and needs hands-on care. The [needs tests](../tests/needs.test.js) cover sleep, attacks, rations and save restoration. The [rescue tests](../tests/rescue.test.js) check timeouts and treatment.

**1.55.0 · Clear shots and numbered cottage orders.** In a solo run, Wren killed six animals with stray bolts before defeating the first sporeling. Rangers and visiting defenders now check the loaded crossbow and the flight path up to their target. They try a higher or lower aim, then move if a bystander still blocks the shot. Once released, a bolt follows the same path and collision rules as before. A creature crossing the lane or standing behind a dodging target can still be hit. The [crossbow tests](../tests/crossbow.test.js) cover both directions, hunting, changing aim, moving past a bystander and interceptions after release.

Wren was repairing cottage 1 when lightning hit it. The old supply check lost track of the site and reported missing iron at cottage 2. The visitor now remembers the interrupted site so the client sees the actual fire. Clients can also name a cottage when building, rebuilding, repairing or carrying water. The order keeps that destination through deliveries and claims. Omitting the number keeps the village's usual selection rules. The [MCP tests](../tests/mcp.test.js) recreate the interruption and exercise changes of target over HTTP and stdio. The [visitor tests](../tests/visitors.test.js) check construction progress, delivery and estimates.

**1.56.0 · Shared duties and reliable status.** A visitor could be firing at a monster while the duty list reported that guarding was merely ready to start. Firing temporarily clears the patrol task. The [villager state](../src/villagers.js) now tracks combat independently, so the crossbow pose and the active assignment agree. A wall at 90% had a similar problem. It appeared in the list of repair sites, but its cost disappeared from the resource totals because residents usually wait until a wall drops below 86%. Both reports now use the same eligibility rule. Residents still make their own decisions.

The [duty catalog](../src/catalog.js) ties each order to its job, site rules and unit of work. Residents and visitors share the [task planner](../src/duties.js) and [execution](../src/actions.js). A person can be assigned to a cottage, flee danger and be hungry at the same time. Losing a worksite records the reason in the simulation before the villager can pick up another task. This also lets a client learn that frost interrupted a harvest even if the fields have thawed by the time it checks. A retry starts fresh. See the [visitor tests](../tests/visitors.test.js), [MCP tests](../tests/mcp.test.js) and [crossbow tests](../tests/crossbow.test.js).

The [world module](../src/world.js) keeps the existing API, save migrations and tick order. The [source guide](../README.md#source) maps each system to its own file. The [backup tests](../tests/backup.test.js) run the actual offline scripts and compare a resumed world with Node so that missing scripts or a wrong load order are caught before release.

**1.57.0 · Warn visitors while there is time to respond.** In a solo run, Briar slept through a thorn imp hitting the cottage walls. Checking the journal after a long job could also mean learning about a fire only after the roof was gone. The [alert observer](../mcp/alerts.js) checks each simulation tick for monsters, wall contact, fire, destruction and people needing rescue. It reports a continuous attack once and updates the wall condition on subsequent reads. The visitor decides how to respond.

Some hosts keep MCP logging messages out of the model's context. [Danger alerts](mcp.md#danger-alerts) also travel in ordinary tool results. A warning can end a wait early while work continues, and an idle client can wait for the next change. The [transport tests](../tests/mcp.test.js) cover shelter, evacuation, rescue timers, clients that miss notifications, death and background completion. These observers belong to a single visit and never enter the world save.

**1.58.0 · Give visitors time to notice hunger and exhaustion.** In the solo playtest, Rowan ate the last carried ration and later starved with 23 portions in storage. The first shared warning came at collapse, when a lone visitor could no longer act. Each visitor now gets [personal warnings](mcp.md#danger-alerts) for their last minute of food or awake time and for automatic ration use. At 10× a whole meal lasts 30 real seconds, so the threshold uses simulation time. The timer in the warning still matches the real seconds in `get_status`. The [MCP tests](../tests/mcp.test.js) check private delivery, sleep, repeated meals and missed notifications.

**1.58.1 · Release extra rescuers.** Two visitors could respond to the same fall. After one finished treatment, the other kept standing by for a future injury with a call still open. [Dispatch](../src/survival.js) still chooses the nearest available helper per patient. The [order review](../src/duties.js) now ends surplus responses with a reason when every patient has help or the incident is over. An order made while the valley is clear can still wait for the next injury. The [MCP tests](../tests/mcp.test.js) cover simultaneous and late responses, separate patients and a visitor still delivering goods.

**1.58.2 · Close orders when the last job ends.** A visitor waiting on another worker’s claim could spend the rest of the day watching for a new fire or a new damaged cottage. The [duty catalog](../src/catalog.js) identifies jobs that can run out. [Order review](../src/duties.js) remembers when work appeared, including work seen just before selection. A released site or another matching job keeps the order alive. When the last job disappears, the visitor gets a reason and returns to idle. A missed funeral ends even during an earlier trip. The [simulation tests](../tests/visitors.test.js) cover each site, partial collections and shared buckets. The [MCP tests](../tests/mcp.test.js) check late decisions, blocking calls, background replies and delivery credit.

**1.58.3 · Release disconnected visitors.** Killing a client could leave its villager working and its name taken for 30 minutes. The [HTTP endpoint](../mcp/http.js) now detects an abrupt loss of the last open stream. A three-second grace period lets the same session reconnect. A [new login](../mcp/tools.js) requesting the same name waits for that decision and then checks ownership again. Normal logout handles claims, rations, the journal and automatic pause. The [MCP tests](../tests/mcp.test.js) exercise process termination, reconnection, cancellation and simultaneous attempts to reuse a name.

**1.58.4 · Remind visitors about continuing danger.** A monster hit a visitor on a rescue run and the agent lost track of the fallen villager. The [alert observer](../mcp/alerts.js) now sends an immediate warning when a patient loses their helper and nobody takes over. It repeats each active warning every ten simulation seconds with current readings. This replaces the one-warning rule from 1.57.0 and 1.58.0. The [MCP tests](../tests/mcp.test.js) cover a disrupted rescue, a reminder during other work, a successful return to the patient, and silence after recovery.

**1.58.5 · Tell visitors when help is underway and when it succeeds.** The ten-second reminders could call more visitors to a patient who already had a helper. The [alert observer](../mcp/alerts.js) keeps the first warning and live readings, then pauses reminders for that patient during travel and treatment. Losing the last helper still triggers an immediate warning. [Successful treatment](../src/survival.js) sends the other visitors a single `villager_rescued` update naming both people. The [MCP tests](../tests/mcp.test.js) cover two patients, an interrupted trip, recovery without help, and a second fall before a client reads the first outcome.

**1.58.6 · Report who put out a fire or killed a monster.** Visitors needed the same feedback for shared threats as for rescues. The [simulation](../src/chronicle.js) records the actual participants for one tick outside the save. The [alert observer](../mcp/alerts.js) pauses reminders only for the fire or monster they are handling. A kill ending a wall attack produces one update. A monster turning away can leave the wall intact and remain dangerous. The [MCP tests](../tests/mcp.test.js) cover multiple bucket trips, losing a helper, two monsters of the same kind, a retreat followed by a kill, and trees saved or lost.

**1.58.7 · Share public reasons when visitors choose work.** People watching the village could read speech bubbles, but other MCP visitors could only see the work itself. The [order handler](../mcp/tools.js) now shares a new or changed public reason immediately with the other visitors in that valley. [Informational notices](../mcp/alerts.js) wake idle listeners without interrupting work. The [MCP tests](../tests/mcp.test.js) cover same-tick messages, paused worlds, retries, separate valleys and preserving missed danger reports during a burst of messages.

**1.58.8 · Let visitors talk while they work.** Visitors had to choose a duty to ask a question or answer another visitor. [`say`](mcp.md#talking-to-other-visitors) uses the same [notices](../mcp/alerts.js) as public reasons and leaves orders and work claims alone. The [viewer](../src/view.js) shows the latest line above the speaker or their cottage for ten real seconds so it stays readable at high speed and clears during pauses. The [MCP tests](../tests/mcp.test.js) cover idle and working visitors, replies across transports, message replacement and keeping duty reasons intact.

**1.58.9 · Distinguish speech from duty reasons.** Identical bubbles made a work explanation look like something a visitor had just said. The [viewer](../src/view.js) uses a cream chat bubble for speech and a dark clipboard note for the duty reason. Both use the same headings and icons in the village journal. Activity labels sit below a divider so they read separately from the visitor’s words. The [frame tests](../tests/frames.test.js) check that the correct style returns after the visitor says the exact words of their duty reason.

**1.58.10 · Share one dark bubble.** The separate headings took up space and speaking temporarily hid the reason for a job. The [viewer](../src/view.js) now places a teal chat icon and a gold clipboard directly beside their respective lines. The activity label fits beside the visitor’s name. The journal keeps explicit labels for both icons. The [frame tests](../tests/frames.test.js) cover identical text, speech expiry and a duty changing mid-conversation.

**1.58.11 · Show the assignment and the current step.** A visitor’s explanation could leave viewers guessing which duty they chose. The [viewer](../src/view.js) now puts a short [duty title](../src/catalog.js) beside the name and the live activity directly below. Both stay visible for an active visitor without chat, a reason or ordinary name labels. The [frame tests](../tests/frames.test.js) cover every duty, including a new order chosen while the visitor is still delivering an earlier load.

**1.58.12 · Put chat last.** The [viewer](../src/view.js) keeps the duty, activity and clipboard reason together. The temporary chat line appears closest to the speaker, at the bottom of the bubble. It also comes last in the village journal entry.

**1.58.13 · Match visitor text to its icon.** To make the two lines easy to scan, the [viewer](../src/style.css) uses teal for the entire chat line and gold for the entire duty reason, including in the journal. A [delivery test](../tests/mcp.test.js) confirms that another visitor receives both kinds of notices and can read them after the speech bubble expires.

**1.58.14 · Hear other visitors during a duty.** Some MCP hosts hide live notices until a tool call returns. [Visitor messages](../mcp/alerts.js) now return a waiting `select_duty` early with `in_progress` and the words in `recentAlerts`. The visitor keeps the same work and claims. Unread messages that arrived just before the call also count. Resolved dangers still leave unrelated waits open. The [chat timer](../mcp/tools.js) now gives viewers 30 real seconds to read each new line, up from ten. The [MCP tests](../tests/mcp.test.js) cover paused and moving worlds, finishing the original duty once, and replacing a message before it expires.

The [viewer](../src/view.js) also shows whether the client requested progress on its latest selection. A green stopwatch or a crossed-out gray stopwatch beside the duty lets observers compare clients even on jobs shorter than the first 20-second update. Only a boolean travels with the order. The actual token stays with the MCP request.

**1.58.15 · Show when a client stops waiting.** A visitor could keep working after an early reply, leaving viewers unsure if the client was still waiting. The [MCP server](../mcp/tools.js) now tracks the open call separately from the progress token. The [stopwatch](../src/view.js) is green while waiting and amber in the background. The slash still indicates a selection without progress updates. The [MCP tests](../tests/mcp.test.js) cover messages, warnings, timeouts, cancellation and waiting again on the same order.

**1.58.16 · Explain an amber stopwatch.** A warning could clear or a chat line could disappear before a viewer noticed the wait had ended. The [server](../mcp/tools.js) keeps the cause on the current order, separate from the visitor’s public explanation. Hovering the stopwatch in the [bubble or journal](../src/view.js) reveals it. The [MCP tests](../tests/mcp.test.js) also verify that seven clients can connect and six can log in. Logging out releases a place even if the session stays open.

**1.58.17 · Compare visitors at a glance.** Following one visitor made it easy to miss another getting hungry or tired. The foldable [scoreboard](mcp.md#visitor-scoreboard) keeps age, health, needs, efficiency and rounded minutes online visible together. The [simulation](../src/world.js) counts active duty ticks even while the viewer is closed or a client is between calls. This keeps pauses, queueing and early replies from inflating work time. The [visitor tests](../tests/visitors.test.js) and [MCP tests](../tests/mcp.test.js) cover deliveries, combat, ordered sleep, mine queues and chat during a job.

**1.58.18 · Give visitors time to reconnect and make rations a short reprieve.** The [HTTP server](../mcp/http.js) now holds a dropped session for five real minutes, up from three seconds, so a temporary network outage can be survived. The simulation continues during that window. Death releases the name for a waiting login and explicit logout still works immediately. An [emergency ration](../src/survival.js) now halves hunger for residents and visitors. It buys 150 simulation seconds to reach a meal. The [MCP tests](../tests/mcp.test.js) check the expiry boundary, name release and the earlier return of hunger warnings.

**1.58.19 · Show the reconnect countdown.** A visitor can finish a harvest after losing their connection, which made it hard to tell whether their client was still there. During the grace period the [scoreboard](mcp.md#visitor-scoreboard) uses the existing Online cell for a crossed-out signal and real seconds remaining. The [server](../mcp/http.js) derives this value from the session deadline only when sending the viewer a snapshot. The [MCP tests](../tests/mcp.test.js) cover a paused countdown, reconnecting and returning to idle after one delivery.

**1.58.20 · Resume the same visitor after a client restart.** A new client requesting the same name used to wait up to five minutes and often timed out. During the reconnect window, [login](../mcp/tools.js) now transfers control of the existing visitor, including pending duties, notifications and unread messages. The [HTTP server](../mcp/http.js) retires the old session so its expiry cannot remove the resumed visitor. Death during a disconnect closes the session immediately. Closing the [stdio bridge](../mcp/stdio.js) now leaves time to reconnect. Explicit logout and HTTP session deletion still end a visit. The [MCP tests](../tests/mcp.test.js) cover competing logins, a miner carrying ore at the six-visitor limit, stdio restarts and death while disconnected.

**1.59.0 · Give each walker a stride.** Characters previously reached full speed in a single tick, and their feet could slide when the walking animation ran ahead of them. [Movement](../src/motion.js) now gives each individual a stable pace and step length. Walkers accelerate, ease up on hills and behind neighbors, and brake at their destination. A short first step keeps emergency sprints responsive. Predators pursue moving prey until they can strike. [Poses](../src/paint.js) and [footfalls](../src/sound.js) use the same distance counter. The [trip planner](../src/work.js) uses the same steps for sleep reserves, mine shifts and [visitor estimates](../src/estimates.js). [Movement tests](../tests/motion.test.js) compare predicted and actual travel through birthdays, pickups, deliveries and changes of speed.

**1.59.1 · Fail unavailable visitor duties immediately.** A visitor could spend an entire winter waiting to pick apples. The [order checks](../src/duties.js) now reject work with no usable target at selection and stop orders that lose their last opportunity. A failed order needs a fresh selection. The same rule replaces the two-tunnel queue and other waits for claims. The reply and journal name the workers holding the site. A new order can still follow a visitor’s own trip home, and frost leaves baskets already in transit alone. The [MCP tests](../tests/mcp.test.js) exercise both transports, paused winters, competing claims and changes between ticks. The [visitor tests](../tests/visitors.test.js) cover alternatives and retries.

**1.59.2 · Slow recovery in cottages.** A separate shelter bonus let someone heal from 2 to 10 HP in under nine seconds, even during a siege. [Survival](../src/survival.js) now checks location once per tick. Residents and visitors regain 0.07 HP per simulation second outside and twice that inside, with the same 95% hunger cutoff in both places. [Needs tests](../tests/needs.test.js) cover walking to bed, healing indoors and eating. [Visitor tests](../tests/visitors.test.js) check that a frightened guard waits for 6 HP before rejoining the fight.

**1.59.3 · Require hunger before a visitor can order supper.** Newly arrived visitors often spent a shared portion while still full. The [duty catalog](../src/catalog.js) now requires less than half the food timer remaining. The [MCP duty list](../mcp/duties.js) gives the maximum at 1× and keeps supper visible while unavailable. An early order fails without reserving food or scheduling a later meal. [MCP tests](../tests/mcp.test.js) check the cutoff at two speeds and [ration tests](../tests/rations.test.js) cover the same boundary after an emergency meal.

**1.59.4 · Separate sleep orders from idle rest.** Visitors used to head straight to bed even with a full rest bar. A [new sleep order](../src/duties.js) now requires less than 75% rest. [Idle visitors](../src/behavior.js) read where they stopped until below 50%, sleep to full rest and return to reading. This keeps them visible between jobs and avoids switching back and forth near half rest. Only a requested nap earns duty time, and only through full rest. The visitor can then keep sleeping until reassigned. [MCP tests](../tests/mcp.test.js) cover readiness, resuming a wait and scoring. [Visitor tests](../tests/visitors.test.js) check the idle threshold, staying in place and taking cover.
