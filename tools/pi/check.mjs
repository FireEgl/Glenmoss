// Run from a trusted Glenmoss checkout. Everything produced goes in a fresh directory.
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { firefox, chromium, webkit } from 'playwright';

const { values } = parseArgs({ options: {
  browser: { type: 'string', default: 'firefox' },
  seed: { type: 'string', default: '1' },
  seconds: { type: 'string', default: '12' },
  headed: { type: 'boolean', default: false },
}});
const seconds = Number(values.seconds), seed = Number(values.seed);
const browsers = { firefox, chromium, webkit };
if (!Object.hasOwn(browsers, values.browser)) throw Error('Choose firefox, chromium or webkit');
if (!Number.isInteger(seconds) || seconds < 3 || seconds > 120) throw Error('Choose 3–120 seconds');
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Use a 32-bit unsigned seed');
const require = createRequire(import.meta.url);
const root = process.cwd();
const pkg = require(resolve(root, 'package.json'));
if (pkg.name !== 'glenmoss') throw Error('Run from the Glenmoss repository root');
execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
const sim = require(resolve(root, 'src/world.js'));
const dir = await mkdtemp(join(tmpdir(), 'glenmoss-check-'));
const save = join(dir, 'test-world.json');
console.log('Test output:', dir);
await writeFile(save, JSON.stringify(sim.create(seed)), { flag: 'wx' });
const server = spawn(process.execPath, ['server.js'], {
  cwd: root, env: { ...process.env, HOST: '127.0.0.1', PORT: '0', GLENMOSS_SAVE: save },
  stdio: ['ignore','pipe','inherit'],
});
const lines = createInterface({input: server.stdout});
let browser, context, video;
const issues = [];
const stop = () => { if (server.exitCode === null && !server.killed) server.kill('SIGTERM'); };
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => {
  stop();
  process.exit(signal === 'SIGINT' ? 130 : 143);
});
try {
  const url = await new Promise((ok, fail) => {
    const timeout = setTimeout(() => fail(Error('Server startup timed out')), 12000);
    timeout.unref();
    server.once('error', fail);
    server.once('exit', () => fail(Error('Server exited during startup')));
    lines.on('line', line => {
      const match = line.match(/^Glenmoss is ready at (http:\/\/127\.0\.0\.1:\d+)$/);
      if (match) { clearTimeout(timeout); ok(match[1]); }
    });
  });
  const viewport = {width: 1280, height: 720};
  browser = await browsers[values.browser].launch({headless: !values.headed});
  // A crashed Firefox content process can otherwise leave newPage pending.
  const watchdog = setTimeout(() => {
    console.error('Browser startup stalled. Check Playwright dependencies and the browser crash log.');
    void browser.close().catch(() => {});
  }, 30000);
  watchdog.unref();
  context = await browser.newContext({viewport, recordVideo: {dir, size: viewport}});
  const page = await context.newPage();
  clearTimeout(watchdog);
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => issues.push(error.message));
  page.on('console', msg => { if (msg.type()==='error') issues.push(msg.text()); });
  page.on('requestfailed', req => issues.push(req.url()+' '+req.failure()?.errorText));
  video = page.video();
  const state = async () => {
    const r = await fetch(url+'/world', {signal: AbortSignal.timeout(4000)});
    if (!r.ok) throw Error('World failed to load, HTTP '+r.status);
    const w = await r.json();
    return {tick:w.tick, food:w.food, eggs:w.nests?.map(n=>n.eggs), actors:w.actors.length};
  };
  await page.goto(url);
  await page.locator('canvas#world').waitFor({state:'visible'});
  const before = await state();
  await page.screenshot({path:join(dir,'before.png')});
  // This interval is the observation window for the recording.
  await delay(1000*seconds);
  await page.screenshot({path:join(dir,'after.png')});
  await page.locator('#journal').click();
  await page.locator('[data-tab="Village"]').click();
  await page.locator('#list .row').first().waitFor();
  await page.screenshot({path:join(dir,'journal.png')});
  const after = await state();
  if (after.tick <= before.tick) issues.push('World clock did not advance');
  // Check immediately after input, before the browser can draw another
  // frame. A cleared canvas exposes the page background at low FPS.
  await page.locator('#journal').click();
  const zoom = await page.evaluate(async () => {
    const canvas = document.querySelector('#world');
    const ctx = canvas.getContext('2d');
    const painted = () => ctx.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data[3] > 0;
    const widths = [canvas.width];
    let blank = 0;
    for (const selector of ['#plus','#minus']) {
      document.querySelector(selector).click();
      if (!painted()) blank++;
      for (let i=0; i<12 && canvas.width===widths.at(-1); i++) {
        await new Promise(requestAnimationFrame);
        if (!painted()) blank++;
      }
      widths.push(canvas.width);
    }
    return {widths, blank};
  });
  if (zoom.blank) issues.push('Zoom left the canvas blank between frames');
  const [start, closer, end] = zoom.widths;
  if (closer >= start || end !== start) issues.push('Zoom did not magnify and return to the original view');
  const report = {version:pkg.version, browser:values.browser, browserVersion:browser.version(), seed, before, after, zoom, issues};
  console.log(JSON.stringify(report));
  await writeFile(join(dir,'report.json'), JSON.stringify(report,null,2)+'\n');
  if (issues.length) process.exitCode=1;
} finally {
  lines.close();
  stop();
  if (server.exitCode === null && !server.signalCode) await once(server,'exit');
  try { await context?.close(); } finally { await browser?.close(); }
}
const clip = join(dir,'run.webm');
await rename(await video.path(),clip);
console.log('Video:',clip);
execFileSync('ffmpeg', ['-nostdin','-loglevel','error','-i',clip,
  '-vf','fps=6/'+seconds+',scale=960:-2:flags=neighbor','-frames:v','6',join(dir,'frame-%02d.png')],
  {stdio:'inherit'});
console.log('Use Pi read on after.png, journal.png and a few frame-*.png files in',dir);
