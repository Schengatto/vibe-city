import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';

const { values: options } = parseArgs({ options: {
  url: { type: 'string', default: 'http://localhost:8787' },
  path: { type: 'string', default: 'turns' },
  orientation: { type: 'string', default: 'portrait' },
  cache: { type: 'string', default: 'current' },
  prefetch: { type: 'string', default: 'current' },
  steps: { type: 'string', default: '1200' },
  throttle: { type: 'string', default: '4' },
  chrome: { type: 'string', default: 'C:/Program Files/Google/Chrome/Application/chrome.exe' },
} });
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function presetSinglePlayer(serverUrl) {
  const saved = {
    lang: 'en', name: 'Tester', graphics: 'high',
    spIntent: { code: 'ISLAND', mins: 0, violence: true, dayNight: true, name: 'Tester', mutators: [], seedNonce: 'chunk-bench' },
  };
  window.VIBE_CITY_SERVER = serverUrl;
  for (const [key, value] of Object.entries(saved)) localStorage.setItem('vibeCity.' + key, JSON.stringify(value));
}

function installCacheVariant(cache) {
  if (cache !== 'ring') return;
  window.evictFarWorldChunks = (cx0, cy0, cx1, cy1) => {
    if (worldChunks.size <= (cx1 - cx0 + 3) * (cy1 - cy0 + 3)) return;
    for (const key of [...worldChunks.keys()]) {
      const [cx, cy] = key.split(',').map(Number);
      if (cx < cx0 - 1 || cx > cx1 + 1 || cy < cy0 - 1 || cy > cy1 + 1) worldChunks.delete(key);
    }
  };
}

function installPrefetchVariant(prefetch) {
  if (prefetch !== 'ahead') return;
  window.nextWorldChunkToPrefetch = (cx0, cy0, cx1, cy1) => {
    const headingX = worldHeadingSign(worldTravel.velocityX), headingY = worldHeadingSign(worldTravel.velocityY);
    const target = worldPrefetchTarget(cx0, cy0, cx1, cy1);
    const candidates = [];
    for (let cy = Math.max(0, cy0 - (headingY < 0)); cy <= Math.min(WORLD_CHUNKS_Y - 1, cy1 + (headingY > 0)); cy++)
      for (let cx = Math.max(0, cx0 - (headingX < 0)); cx <= Math.min(WORLD_CHUNKS_X - 1, cx1 + (headingX > 0)); cx++)
        if (!worldChunkReady(cx, cy)) candidates.push({ cx, cy, distance: Math.hypot(cx + 0.5 - target.x, cy + 0.5 - target.y) });
    return candidates.sort((a, b) => a.distance - b.distance)[0] || null;
  };
}

function installProbe() {
  const probe = window.chunkProbe = { drawnTimes: {}, shown: new Set(), frames: [], bakeMs: 0, syncBakes: 0, syncBakeMs: 0, peakChunks: 0 };
  const bake = advanceWorldChunkBake, chunkAt = worldChunkAt, evict = evictFarWorldChunks;
  window.advanceWorldChunkBake = (chunk, cx, cy, hasTime) => {
    const wasBaked = worldChunkBaked(chunk), startedAt = performance.now(), key = `${cx},${cy}`;
    bake(chunk, cx, cy, hasTime);
    const took = performance.now() - startedAt;
    probe.bakeMs += took;
    if (hasTime === unlimitedBakeTime) { probe.syncBakes++; probe.syncBakeMs += took; }
    if (!wasBaked && worldChunkBaked(chunk)) probe.drawnTimes[key] = (probe.drawnTimes[key] || 0) + 1;
  };
  window.worldChunkAt = (cx, cy) => { probe.shown.add(`${cx},${cy}`); return chunkAt(cx, cy); };
  window.evictFarWorldChunks = (...view) => { evict(...view); probe.peakChunks = Math.max(probe.peakChunks, worldChunks.size); };
}

function parkAtStart(path) {
  window.benchPosition = { x: (path === 'straight' ? 0.2 : 0.35) * WORLD_W, y: 0.35 * WORLD_H };
  const followCamera = updateCamera;
  window.updateCamera = () => {
    Object.assign(player, window.benchPosition, { health: 100 });
    wanted = 0; wantedHeat = 0;
    followCamera();
  };
}

function drive({ path, steps }) {
  const TURNS = [[700, 0], [0, 900], [-600, 0], [0, 500], [1100, 0], [0, -700], [-500, 0], [500, 0], [0, 1000], [-900, 0], [0, -400], [800, 0]];
  const SPEED = 7;
  const legs = path === 'straight' ? [[0.6 * WORLD_W, 0]] : TURNS;
  const position = window.benchPosition;
  let leg = 0, travelled = 0, step = 0;
  const advance = () => {
    const [dx, dy] = legs[leg % legs.length], length = Math.hypot(dx, dy);
    position.x += dx / length * SPEED; position.y += dy / length * SPEED; travelled += SPEED;
    if (travelled >= length) { leg++; travelled = 0; }
  };
  return new Promise(resolve => {
    const holdPosition = updateCamera, drawFrame = render;
    let previousFrameAt = 0;
    window.render = () => {
      const now = performance.now();
      if (previousFrameAt) window.chunkProbe.frames.push(now - previousFrameAt);
      previousFrameAt = now;
      drawFrame();
    };
    window.updateCamera = () => {
      if (++step <= steps) advance();
      if (step === steps) resolve();
      holdPosition();
    };
  });
}

function report() {
  const { drawnTimes, shown, frames, bakeMs, syncBakes, syncBakeMs, peakChunks } = window.chunkProbe;
  const keys = Object.keys(drawnTimes), drawn = Object.values(drawnTimes).reduce((sum, times) => sum + times, 0);
  const sorted = [...frames].sort((a, b) => a - b), quantile = share => Math.round(sorted[Math.floor(share * (sorted.length - 1))] * 10) / 10;
  return {
    drawn, redrawn: drawn - keys.length, neverShown: keys.filter(key => !shown.has(key)).length,
    syncBakes, syncBakeMs: Math.round(syncBakeMs), bakeMs: Math.round(bakeMs), peakChunks,
    frames: frames.length, over33: frames.filter(ms => ms > 33.5).length, p50: quantile(0.5), p95: quantile(0.95),
  };
}

const browser = await chromium.launch({ executablePath: options.chrome, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const device = devices[options.orientation === 'landscape' ? 'Pixel 5 landscape' : 'Pixel 5'];
const context = await browser.newContext({ ...device, serviceWorkers: 'block' });
await context.addInitScript(presetSinglePlayer, options.url.replace(/^http/, 'ws'));
const page = await context.newPage();
page.on('pageerror', error => console.error('PAGE ERROR', error.message));
await page.goto(`${options.url}/#room=ISLAND`);
await page.waitForFunction(() => typeof started !== 'undefined' && started, null, { timeout: 60_000 });
await page.waitForTimeout(2500);
const session = await context.newCDPSession(page);
await session.send('Emulation.setCPUThrottlingRate', { rate: Number(options.throttle) });
await page.evaluate(installCacheVariant, options.cache);
await page.evaluate(installPrefetchVariant, options.prefetch);
await page.evaluate(parkAtStart, options.path);
await page.waitForTimeout(3000);
await page.evaluate(installProbe);
await page.evaluate(drive, { path: options.path, steps: Number(options.steps) });
const { path, orientation, cache, prefetch } = options;
console.log(JSON.stringify({ path, orientation, cache, prefetch, ...await page.evaluate(report) }));
await browser.close();
