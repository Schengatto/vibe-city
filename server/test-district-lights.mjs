import vm from 'node:vm';
import { readSource, readCitySource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const CITY = readCitySource(), RENDER = readRenderSource();
const PRELUDE = [[CITY, 'T'], [CITY, 'ROAD'], [CITY, 'MIXED'], [RENDER, 'DISTRICT_PALETTE']]
  .map(([source, name]) => extractTopLevel(source, name)).join('\n');
const LIGHT_FILES = ['world/daynight.js', 'world/daynight-sources.js', 'world/daynight-static-layer.js', 'world/daynight-headlights.js'];
const STREET = ['gggggggggggggggg', 'ssssssssssssssss', 'rrrrrrrrrrrrrrrr', 'ssssssssssssssss', 'gggggggggggggggg']
  .map(row => [...row].map(ch => ({ r: 0, s: 1, g: 3 })[ch]));

function createNightWorld({ districtOf, lanterns = [] }) {
  const canvases = [];
  const sandbox = {
    document: { createElement: () => {
      const recording = createRecordingContext();
      const canvas = { width: 0, height: 0, recording, getContext: () => recording.context };
      canvases.push(canvas);
      return canvas;
    } },
    ctx: createRecordingContext().context, rows: STREET, districtOf, lanterns, Math, Set, Map, Int32Array, performance: { now: () => 0 },
    registerCanvasCacheReset() {},
  };
  const world = vm.createContext(sandbox);
  vm.runInContext(`${PRELUDE}
    const MAP_H = rows.length, MAP_W = rows[0].length;
    const tileAt = (tx, ty) => (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) ? BUILDING : rows[ty][tx];
    const districtOfTile = (x, y) => districtOf(x, y);
    const chinaLanternPoints = () => lanterns;
    const bldgs = [], cars = [], fires = [], rockets = [], parts = [], train = { segs: [] };
    const netActive = () => false;
    let vw = 800, vh = 600, camX = 0, camY = 0, frame = 0;
    let matchElapsedFrames = 0, dayNightOn = true, graphicsLow = false;
    const TUNING = { forceNight: true };`, world);
  for (const file of LIGHT_FILES) vm.runInContext(readSource(file), world);
  return { canvases, run: code => vm.runInContext(code, world), staticLayer: () => canvases.find(canvas => canvas === vm.runInContext('nightStaticLayer.canvas', world)).recording };
}
const spriteStops = canvases => canvases.slice(1).map(canvas => canvas.recording.calls.filter(([name]) => name === 'addColorStop').map(([, args]) => args[1]));
const builtSpriteFor = (canvases, rgb) => spriteStops(canvases).some(stops => stops.length > 0 && stops.every(stop => stop.startsWith(`rgba(${rgb},`)));
const blits = recording => recording.calls.filter(([name]) => name === 'drawImage').length;

console.log('1) street lamp colour per district');
{
  const night = createNightWorld({ districtOf: x => (x < 8 ? 5 : 0) });
  const palette = night.run('DISTRICT_PALETTE');
  const lamps = night.run('buildStreetLamps()');
  const downtownLamps = lamps.filter(lamp => lamp.x < 8 * 32), midtownLamps = lamps.filter(lamp => lamp.x >= 8 * 32);
  ok(downtownLamps.length > 0 && downtownLamps.every(lamp => lamp.color === palette[5].lamp), 'Downtown lamp glow colour equals DISTRICT_PALETTE[5].lamp');
  ok(midtownLamps.length > 0 && midtownLamps.every(lamp => lamp.color === '#ffbe6e'), 'Midtown lamps keep the warm #ffbe6e');
  const rgbOf = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
  const lampDistance = (a, b) => rgbOf(a).reduce((sum, channel, i) => sum + Math.abs(channel - rgbOf(b)[i]), 0);
  const [residentialRed, , residentialBlue] = rgbOf(palette[1].lamp);
  ok(residentialRed - residentialBlue >= 30, `Residential lamp ${palette[1].lamp} stays warm`);
  ok(lampDistance(palette[1].lamp, palette[0].lamp) >= 120 && lampDistance(palette[1].lamp, palette[5].lamp) >= 60,
    'Residential soft warm lamp stands apart from Midtown warm and Downtown cold');
  night.run('drawDayNight()');
  ok(builtSpriteFor(night.canvases, '232,240,255'), 'a cold white sprite is built for Downtown lamps');
  ok(builtSpriteFor(night.canvases, '255,190,110'), 'Midtown lamps keep the 255,190,110 sprite');
  ok(blits(night.staticLayer()) === lamps.length, 'every visible lamp is blitted once');
  const canvasCount = night.canvases.length;
  night.run('drawDayNight()');
  ok(night.canvases.length === canvasCount, 'lamp sprites are cached per colour');
  ok(night.run('nightLightLampGroups() === nightLightLampGroups()') && night.run('nightLightLampGroups().length') === 2, 'lamps are grouped by colour once');
  const sameColour = createNightWorld({ districtOf: () => 0 });
  sameColour.run('drawDayNight()');
  ok(spriteStops(sameColour.canvases).filter(stops => stops.length > 0 && stops.every(stop => stop.startsWith('rgba(255,190,110,'))).length === 1, 'one sprite per distinct lamp colour');
}

console.log('2) Chinatown lantern glow');
{
  const lanterns = [{ x: 100, y: 80 }, { x: 140, y: 80 }, { x: 5000, y: 80 }];
  const night = createNightWorld({ districtOf: () => 0, lanterns });
  night.run('drawDayNight()');
  const lamps = night.run('buildStreetLamps()').length;
  ok(builtSpriteFor(night.canvases, '255,106,58'), 'lantern glow uses the Chinatown palette colour');
  ok(blits(night.staticLayer()) === lamps + 2, 'visible lanterns glow, off-screen ones are culled');
  ok(night.run('nightLightLanternBucket() === nightLightLanternBucket()'), 'lantern glow points are bucketed once');
  ok(lanterns.every(point => Object.keys(point).length === 2), 'bucketing leaves the furniture lantern list untouched');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
