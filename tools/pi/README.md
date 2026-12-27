# Glenmoss Pi starter kit for Linux

Use [Pi](https://github.com/earendil-works/pi) to edit Glenmoss, run tests and look at a real browser session. Start with the Firefox check. It works before you connect a model, so you can tell which parts of the setup work independently.

| Goal | What you need |
| --- | --- |
| [Watch a test and save evidence](#1-install-the-tools-and-run-firefox) | [Node.js 24](https://nodejs.org/), [Git](https://git-scm.com/), [FFmpeg](https://ffmpeg.org/) and the kit’s [Playwright](https://playwright.dev/) Firefox |
| [Let Pi interpret the scene](#2-give-pi-vision) | [Pi](https://pi.dev/), an image-capable local model and a server that accepts images and tool calls |
| [Have Pi test a change](#3-have-pi-test-while-it-codes) | The included project instructions and browser check skill |
| [Drive the viewer interactively](#4-interactive-browser-control) | Playwright CLI or Playwright MCP |
| [Review movement and sound](#5-native-video-and-sound) | Six saved frames or a short FFmpeg extract for movement. Capture audio separately. |
| [Take a job in the village](#6-connect-pi-as-an-actual-villager) | The separate Glenmoss visitor MCP server |
| [Set up a desktop or make art and sound](#7-optional-isolation-and-creative-tools) | An optional Linux virtual machine, pixel editors and audio tools |

## 1. Install the tools and run Firefox

These commands assume a checkout at `~/Glenmoss`. Adjust the path if needed. On Debian or Ubuntu install the basic utilities with `sudo apt install git ffmpeg unzip`. Install Node.js 24 separately if your distribution ships an older version. The Pi version used here requires Node.js 22.19 or later. Use an npm prefix writable by your own user.

```bash
node --version
ffmpeg -version
# Skip installation if you already have a current Pi.
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
pi --version

# First checkout
git clone https://github.com/FireEgl/Glenmoss.git ~/Glenmoss
cd ~/Glenmoss
```

If you already have a checkout on `main`, skip the clone, go to its root and use `git pull --ff-only` after saving your work. Then install the dependencies and try a visible run.

```bash
npm ci
(cd tools/pi && npm ci --ignore-scripts && npx playwright install firefox)
node tools/pi/check.mjs --headed
```

The first `npm ci` installs dependencies for the full test suite and visitor server. The second installs Playwright only in `tools/pi`. Running the normal viewer still requires no package installation.

Omit `--headed` on a machine without a graphical desktop. If Playwright reports missing Linux libraries, use `npx playwright install --with-deps firefox` from `tools/pi` on a supported distribution. Installing system dependencies may ask for administrator access. To add Chromium, run `npx playwright install chromium` from that directory, then use `--browser chromium` on the check. A Playwright-managed Firefox build is separate from your daily profile. For Firefox audio and Android-specific issues, reproduce on the actual device too.

The [check script](check.mjs) starts a fresh Node server on an available loopback port, using a new test world seeded with 1 and a fresh browser context. It opens the viewer, records 12 seconds of movement, opens Journal → Village and checks that simulation ticks advanced. It prints the path to a private temporary directory with the following files.

- `before.png`, `after.png`, `journal.png` and six sampled frame PNGs
- `run.webm`, a silent screen recording, and `report.json` with tick counts, food, eggs by nest, actor counts, zoom checks and browser errors
- `test-world.json`, a disposable save

The check closes its server and browser. The files stay in the printed directory for inspection. Copy any evidence you want to keep. You can select a seed and duration, e.g. `--seed 26 --seconds 20`. Repeating the seed reproduces the simulation at a given tick. Browser startup and frame timing can vary. This is a smoke test. Inspect the actual pixels before judging a drawing or animation.

After the journal screenshot the check zooms in and back out. In `report.json`, the middle value of `zoom.widths` should be smaller than the other two and `zoom.blank` should be zero. The check samples the canvas immediately after input and at each refresh until it sees the new size.

### Benchmark the renderer

After installing the kit, run these commands in the repository root.

```bash
npm run build
node tools/pi/benchmark.mjs
node tools/pi/benchmark.mjs --limit 30 --seconds 5
```

The benchmark launches an isolated headless Firefox with the display timing limit removed. It loads the standalone HTML offline with the same seed and six cottages in each run. It measures the village, a roaming view, a night storm and two full-valley views. No changes are made to your Firefox profile. The default is three seconds per scene after a warmup. Use `--limit` with a slider value or `0` for uncapped.

Compare runs on the same machine while other workloads are idle. The `fps` column counts canvas draws per second. `renderMs` measures time spent inside the painter per frame and can exclude work the browser finishes later. `ticksPerSecond` should stay near 10. Headless FPS measures rendering capacity. To check your normal display, use the live reading in Settings. Measuring power requires separate hardware or operating system data.

## 2. Give Pi vision

Pi needs a model that accepts images and a server that forwards them. For autonomous coding, check that the model and its chat template support tool calls too. Use your existing local backend if it works.

- **[Ollama](https://github.com/ollama/ollama)**. The [example configuration](models.example.json) uses Ollama's local OpenAI-compatible endpoint and an ignored dummy key. Set `contextWindow` to your actual configured context size if it differs from Pi's default.
- **[llama.cpp](https://github.com/ggml-org/llama.cpp)**. For GGUF, follow [Pi's router setup](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/llama-cpp.md). For a split vision model use its matching [multimodal projector](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md). A text-only GGUF will not gain vision from a configuration flag.

For Ollama, create the directory with `mkdir -p ~/.pi/agent` if needed. Use the following example for `~/.pi/agent/models.json`. When a file already exists, add just the `ollama` entry under `providers` and keep your other providers. Replace the model tag in your own copy with the one from `ollama list`.

```json
{
  "providers": {
    "ollama": {
      "baseUrl": "http://127.0.0.1:11434/v1",
      "api": "openai-completions",
      "apiKey": "ollama",
      "models": [
        {
          "id": "REPLACE_WITH_EXACT_LOCAL_MODEL_TAG",
          "input": ["text", "image"]
        }
      ]
    }
  }
}
```

Check that Ollama is running with `curl http://127.0.0.1:11434/api/tags`. A model can describe a supplied image and still fail to call tools. Test both operations before leaving Pi to run checks on its own.

Start Pi, use `/model` to select the local model, and save it as the default with Ctrl+S if desired. For custom chat entries the important field is `"input": ["text", "image"]`. Check that `images.blockImages` is false in settings. A terminal with inline graphics is optional.

Test the image path separately using the included screenshot. Select the intended local model as the default first.

```bash
cd ~/Glenmoss
pi --no-session --no-tools --no-mcp -p @tools/pi/sample.png "Read the exact clock, the number of eggs and the color of the windmill blades."
```

Compare its answer with [the sample screenshot](sample.png). The clock reads 9:24 AM, there are two eggs, and the blades are reddish orange with cream panels. For a stronger check, use a new `journal.png` and ask for the same details. If attachments work but the agent cannot inspect a new screenshot on request, check tool calling and make sure Pi's read tool is enabled.

## 3. Have Pi test while it codes

```bash
cd ~/Glenmoss
pi
```

Pi reads the repository’s [AGENTS.md](../../AGENTS.md) for the project layout, save handling and test commands. Review the project before granting trust. Trusted projects expose the [glenmoss-check skill](../../.pi/skills/glenmoss-check/SKILL.md) automatically. You can explicitly invoke it with the following prompt.

> /skill:glenmoss-check Run seed 1 in Firefox for 12 seconds. Read the journal screenshot and three frames in order. Compare the visible egg count with report.json. Tell me what you can verify from pixels and what you can only verify from data. Leave the code unchanged.

If Pi was already open when you pulled the files, run `/reload`. If the skill is missing, start Pi in the repository root and check project trust and the presence of the hidden `.pi/skills/glenmoss-check/SKILL.md`. You only need one copy of the skill.

### A repeatable development loop

1. Check `git status --short`. Create a branch or worktree if you want separate edits. A worktree still gives the agent your usual operating system permissions.
2. Reproduce the problem with a seed, then ask Pi to add a small failing test. For nests, run `node --test tests/eggs.test.js`. For a long frozen night, `node scripts/balance.js midnight 2 8` runs eight seeded valleys for two simulated hours each. This avoids recording hours of video.
3. Make the smallest useful edit. Run `npm run build` after changing any bundled source. This regenerates `Glenmoss.html` for offline use. Run `npm test` and `git diff --check`.
4. Rerun the same browser seed, inspect the new frames and compare with the original. Check both the Node and standalone editions if you changed shared behavior. Review the diff before publishing.

For a visual bug, try this prompt.

> Reproduce the animation issue in a temporary world. Save a before screenshot and three consecutive frames. Trace the drawing code, make the change and run the focused tests. Rebuild, run the full tests and repeat the same seed. Show the evidence and tell me which parts still need a human check. Leave my normal save untouched.

## 4. Interactive browser control

For interactive inspection, pick one of these workflows. An ordinary browser with an automation interface is enough. The included script uses the [Playwright Node library](https://playwright.dev/) directly and needs neither add-on.

- [Microsoft Playwright CLI](https://github.com/microsoft/playwright-cli) gives Pi browser actions through its shell. It can keep the same tab between commands, inspect accessible controls, click, save screenshots, collect console errors, and record traces. [Vercel agent-browser](https://github.com/vercel-labs/agent-browser) is another compact CLI.
- [Playwright MCP](https://github.com/microsoft/playwright-mcp) exposes browser tools over MCP. Its optional `--caps vision` enables coordinate-based actions. Glenmoss paints the valley into one canvas, so its accessibility tree can identify Journal and Settings but cannot describe the position of every hen. Ask for screenshots as well as snapshots.

For the CLI, run these commands in one terminal and keep it open. This uses a disposable save.

```bash
cd ~/Glenmoss
GLENMOSS_SAVE="$(mktemp -d)/test.json" PORT=3100 node server.js
```

In another terminal, use a scratch directory for the CLI output. Run Pi's shell commands from the same directory to reuse the session.

```bash
npm install -g @playwright/cli
playwright-cli install-browser firefox
mkdir -p ~/glenmoss-browser
cd ~/glenmoss-browser
playwright-cli open http://127.0.0.1:3100 --browser=firefox --headed
playwright-cli snapshot
playwright-cli screenshot --filename=scene.png
# Have Pi read scene.png and select a control by the current snapshot reference.
playwright-cli close
```

While the CLI session is open, ask Pi to take a new snapshot after each UI change, then click the current reference for Settings or Journal. Keep the session and its working directory consistent. Read the PNG to check the canvas itself.

For browser MCP tools, run the following in a trusted checkout. This registers the server for this project.

```bash
cd ~/Glenmoss
pi mcp add -l browser -- npx -y @playwright/mcp@latest --browser firefox --isolated --caps vision
```

Use `/mcp` to check the connection and `/reload` if Pi is already running. Each Playwright package version may need its own browser build. Follow the server's browser-install prompt if required. Review third-party tools and pin versions you trust before automating unattended runs.

## 5. Native video and sound

Pi 1.11.0’s normal chat input takes text and images. For most motion checks, read a few frames chronologically. Go to the printed output folder to inspect `run.webm`. To sample two frames per second from your own recording, use `ffmpeg -i recording.webm -vf fps=2 frame-%03d.png` in a fresh folder. For a fast glitch, extract 12 frames from one second of the kit’s recording starting four seconds in.

```bash
ffmpeg -ss 4 -i run.webm -t 1 -vf fps=12 detail-%02d.png
```

For a model that accepts video directly, [vLLM](https://github.com/vllm-project/vllm) can serve [supported multimodal models](https://docs.vllm.ai/en/latest/features/multimodal_inputs/) using the OpenAI-compatible `video_url` format. Check your model's video support, GPU memory and runner compatibility before installing a second server. Pi can call the [included video helper](ask-video.mjs) through its shell and read the model's text answer. It is independent of Pi's chat model.

```bash
# With an appropriate server already listening on 127.0.0.1:8000
node ~/Glenmoss/tools/pi/ask-video.mjs YOUR_SERVED_MODEL_ID run.webm "Which direction did the farmer walk?"
```

The helper accepts a local MP4 or WebM up to 24 MiB, sends it to the loopback server as a data URL and prints the answer. Set `VLLM_PORT` for a different port or `VLLM_API_KEY` for a local server with authentication. It follows no redirects. If the backend only decodes MP4, try `ffmpeg -i run.webm -an -c:v libx264 -pix_fmt yuv420p clip.mp4`. Sending video can cost much more memory than inspecting a few frames.

Playwright's WebM omits sound. For a waterfall dropout, capture the browser's output monitor in [OBS Studio](https://obsproject.com/) or [Audacity](https://www.audacityteam.org/). Mute the mic and unrelated apps. Inspect the waveform or run `ffmpeg -i test.wav -af silencedetect=noise=-45dB:d=0.08 -f null -`. This detects near-silence. Overlapping sounds can mask gaps, so test one channel at a time. An image-capable model cannot necessarily hear audio.

## 6. Connect Pi as an actual villager

The separate [Glenmoss MCP server](https://github.com/FireEgl/Glenmoss/blob/main/docs/mcp.md) controls a villager, while the browser tools control the viewer. To try the visitor tools on a disposable world, start the server in one terminal.

```bash
cd ~/Glenmoss
GLENMOSS_SAVE="$(mktemp -d)/visitor.json" PORT=3101 npm run mcp
```

Keep it running. Open http://127.0.0.1:3101/ to watch. In a second terminal run the following inside the trusted checkout.

```bash
cd ~/Glenmoss
pi mcp add -l glenmoss --url http://127.0.0.1:3101/mcp --exposure direct
pi mcp list
```

This writes project configuration to `.pi/mcp.json`. Keep local config out of public commits. Pi reads it after you trust the checkout. Reopen Pi or use `/reload`, then check `/mcp`. The HTTP session owns the visitor, so keep the same Pi session open. Stop the test server with Ctrl+C when done.

Try this in Pi after connecting.

> Join Glenmoss as Hazel. Read the available resources and duties. If there are eggs to collect, choose collect_eggs with a short reason. Check the result, report what you delivered and log out. Use only the visitor tools for this job.

To work in your ordinary saved valley instead, stop the previous server before starting another on that save. Use these commands in the checkout, with the server in one terminal and the client configuration in another. Choose the port that matches the world you intend to use. If you previously added the test endpoint, update the existing `glenmoss` URL in `.pi/mcp.json` and run `/reload`.

```bash
# Server, defaulting to valley.json on port 3000
npm ci
npm run mcp
```

```bash
# A separate terminal, for first-time registration on this port
cd ~/Glenmoss
pi mcp add -l glenmoss --url http://127.0.0.1:3000/mcp --exposure direct
```

The public viewer and the offline HTML each run their own world. The local MCP server controls only its Node.js world.

## 7. Optional isolation and creative tools

| Task | Free or open-source projects | How they fit Glenmoss |
| --- | --- | --- |
| Disposable Linux desktop | [virt-manager](https://virt-manager.org/) with KVM, QEMU and libvirt, or [Quickemu](https://github.com/quickemu-project/quickemu) | Take a clean snapshot. Run Pi, a clone and the browser in the guest. Keep personal browser profiles, SSH keys, host home and container sockets out of it. Loopback addresses refer to the guest. Run the model there or provide a narrowly scoped connection to the host. |
| Lightweight isolation | [Rootless Podman](https://podman.io/) | Run Node and headless tests with only a disposable checkout mounted. A container shares the host kernel. A fresh browser profile isolates cookies but leaves shell permissions unchanged. |
| Pixel art | [Pixelorama](https://github.com/Orama-Interactive/Pixelorama), [LibreSprite](https://github.com/LibreSprite/LibreSprite), [Piskel](https://www.piskelapp.com/) | Animate at native resolution. Export transparent PNGs or a sprite sheet with integer frame sizes. Keep crisp nearest-neighbor scaling. |
| Sound effects | [jsfxr](https://github.com/chr15m/jsfxr), [Audacity](https://www.audacityteam.org/), [SoX](https://sox.sourceforge.net/) | Try short procedural effects in [sfxr.me](https://sfxr.me/), edit or compare WAV files, and reproduce useful sounds with Web Audio. |

### Give Pi its own desktop

A practical setup keeps the GPU and local model on the Linux host. Put Pi, the Glenmoss checkout, FFmpeg and the browser in a disposable Linux guest with [KVM](https://linux-kvm.org/), [QEMU](https://www.qemu.org/) and [libvirt](https://libvirt.org/). Take a snapshot after setup so you can roll back. The guest’s `127.0.0.1` reaches the guest. Use a private forwarded port to the host model if you want to keep the example addresses. Keep the model and MCP endpoints private. The video helper connects only to loopback.

Playwright runs headlessly on its own. For GUI programs on a machine without a display, [Xvfb](https://www.x.org/releases/current/doc/man/man1/Xvfb.1.xhtml) provides a virtual X display. [noVNC](https://github.com/novnc/noVNC) lets you watch a VNC desktop in a browser when connected to a VNC server through a WebSocket bridge. Use a private connection. [PyAutoGUI](https://github.com/asweigart/pyautogui) can click and type in X11 apps. Prefer Playwright for the viewer, where it can address real controls even after the window moves.

### Make a sprite that fits the valley

The existing art uses small color grids, canvas primitives and moving body parts in `src/paint.js` and `src/monsters.js`. Ask Pi to find a similarly sized animal, copy its palette into a new sheet and sketch original poses on a transparent grid. Check the silhouette at 1× and the foot position at 6× with nearest-neighbor scaling. Put each animation frame on the same baseline. Test it facing both ways in daylight and darkness.

[Pixelorama](https://pixelorama.org/) is a good first choice for hand-drawn animation. [Krita](https://krita.org/) is useful for larger concept sketches. [ComfyUI](https://github.com/Comfy-Org/ComfyUI) can run local image workflows if your hardware supports them. Model weights have their own licenses. Redraw promising concepts at the actual sprite size and keep the in-world details readable.

### Make and verify an effect

Prototype a short sound in [sfxr.me](https://sfxr.me/). Use Audacity or SoX to trim and compare a WAV, then recreate its envelope, pitch and noise in `src/sound.js` with Web Audio. Try it alone and alongside several simultaneous sounds. Check master volume, the appropriate group slider, mute and both ambience modes. Test on Firefox on Linux and the actual tablet for device-specific issues. Check for audio after the first user gesture.

Keeping sprites and effects in code preserves the self-contained HTML. If you add external assets, embed them in `bundle.js` and check that the Node viewer and an offline copy work without network access.

## Versions and further reading

The original kit was tested on Linux with Glenmoss 1.36.0, Pi 1.11.0, Node 24 and Playwright 1.62.0's Firefox. The real browser run recorded the world and Village journal. Pi listed all eight Glenmoss MCP tools. For the screenshot and video transport checks a local mock endpoint verified the bytes received. The checks cover transport. Model interpretation and GPU performance depend on your setup. The included skill runs an automated test as your user. Only grant project trust to code you have reviewed.

[Pi project trust](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/security.md) · [Pi installation](https://pi.dev/) · [Model configuration](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/models.md) · [MCP](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md) · [Skills](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/skills.md)
