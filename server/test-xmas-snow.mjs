import vm from 'node:vm';
import { readSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const snowSource = readSource('render/render-snow.js');
const mutatorsSource = readSource('runs/mutators.js');
const worldSource = readSource('render/render-world.js');
const frameSource = readSource('render/render-frame.js');
const daynightSource = readSource('world/daynight.js');
const indexHtml = readSource('../index.html');

const hex = value => [1, 3, 5].map(offset => parseInt(value.slice(offset, offset + 2), 16));
const frosted = rgb => {
  const data = new Uint8ClampedArray([...rgb, 77]);
  vm.runInContext('frostPixels', snowContext)(data);
  return [...data];
};

const snowContext = vm.createContext({ Math, Uint8ClampedArray });
vm.runInContext(`${mutatorsSource}\n${snowSource}`, snowContext);

ok(vm.runInContext('TUNING_DEFAULTS.snow', snowContext) === false, 'TUNING_DEFAULTS.snow is false');
vm.runInContext('TUNING.snow = true; resetMutators();', snowContext);
ok(vm.runInContext('TUNING.snow', snowContext) === false, 'resetMutators turns snow off');

ok(vm.runInContext('SNOW_FLAKE_COUNT', snowContext) === 140, 'flake count is 140');

const road = frosted(hex('#33363d'));
ok(road.slice(0, 3).join() === hex('#8a9099').join(), 'road frosts to exactly #8a9099');
ok(road[3] === 77, 'alpha byte untouched on road');
const sidewalk = frosted(hex('#9aa0a8'));
ok(sidewalk.slice(0, 3).every(channel => channel >= 200), 'sidewalk frosts to near white');
const grass = frosted([102, 160, 72]);
ok(grass.slice(0, 3).every(channel => channel >= 160), 'grass channels are all at least 160');
ok(grass[1] - Math.max(grass[0], grass[2]) <= 40, 'grass is no longer strongly green');
ok(frosted([40, 90, 170]).join() === '40,90,170,77', 'water is unchanged');

const worldSandbox = { calls: [], vw: 800, vh: 600, TUNING: { snow: false } };
const worldContext = vm.createContext(worldSandbox);
const stubNames = ['drawBuildings', 'drawRoads', 'drawRoadDecals', 'drawMarkings', 'drawCrosswalks', 'drawStreetFurniture', 'drawRailway', 'drawBuildingShadows', 'drawLandmarks', 'clipOutTiles', 'drawTrees', 'drawPortProps'];
const staticBody = extractTopLevel(worldSource, 'drawWorldFrost');
const bakeSteps = worldSource.match(/^const WORLD_BAKE_STEPS = \[\n[\s\S]*?\n\];/m)[0];
vm.runInContext(`
  const ctx = { save() {}, restore() {}, fillRect() {} };
  const T = 32, MAP_W = 0, MAP_H = 0, camX = 0, camY = 0, chinaGate = null, portProps = [], solidTile = () => false;
  function frostCanvas(context, width, height) { calls.push([context, width, height]); }
  ${stubNames.map(name => `function ${name}() {}`).join('\n')}
  ${staticBody}
`, worldContext);
const runTail = snow => {
  worldSandbox.calls.length = 0;
  worldSandbox.TUNING.snow = snow;
  vm.runInContext('drawWorldFrost()', worldContext);
  return worldSandbox.calls.slice();
};
ok(runTail(false).length === 0, 'frostCanvas not called when snow is off');
const frostCalls = runTail(true);
ok(frostCalls.length === 1 && frostCalls[0][1] === 800 && frostCalls[0][2] === 600, 'frostCanvas called once with the view size when snow is on');
ok(bakeSteps.trimEnd().split('\n').slice(-2, -1)[0].trim() === '() => drawWorldFrost(),', 'frost pass is the last world bake step');
ok(frostCalls[0][0] !== undefined, 'frostCanvas receives the baking context');

function snowfall({ snow, frame, vw = 800, vh = 600 }) {
  const recording = createRecordingContext();
  const context = vm.createContext({ Math, ctx: recording.context, frame, vw, vh, TUNING: { snow } });
  vm.runInContext(snowSource, context);
  vm.runInContext('drawSnowfall()', context);
  return recording.calls;
}
ok(snowfall({ snow: false, frame: 10 }).length === 0, 'drawSnowfall draws nothing when snow is off');
const flakes = snowfall({ snow: true, frame: 1234 }).filter(([name]) => name === 'fillRect');
ok(flakes.length > 0 && flakes.length <= 140, 'drawSnowfall draws at most 140 flakes');
ok(flakes.every(([, [x, y]]) => x >= 0 && x <= 800 && y >= 0 && y <= 600), 'every flake lies inside the viewport');
ok(JSON.stringify(snowfall({ snow: true, frame: 1234 })) === JSON.stringify(snowfall({ snow: true, frame: 1234 })), 'same frame gives identical output');
ok(JSON.stringify(snowfall({ snow: true, frame: 1234 })) !== JSON.stringify(snowfall({ snow: true, frame: 1235 })), 'next frame moves the flakes');
const wrapped = snowfall({ snow: true, frame: 987654, vw: 320, vh: 240 }).filter(([name]) => name === 'fillRect');
ok(wrapped.every(([, [x, y]]) => x >= 0 && x <= 320 && y >= 0 && y <= 240), 'flakes wrap inside a small viewport at large frames');
ok(!/Math\.random|jobRandom/.test(snowSource), 'snowfall source is deterministic');

const dayNightCall = frameSource.indexOf('drawDayNight();');
const snowCall = frameSource.indexOf('drawSnowfall();');
const popsCall = frameSource.indexOf('drawPops();');
ok(dayNightCall > 0 && dayNightCall < snowCall && snowCall < popsCall, 'render draws snowfall after the night overlay and before the pops');
ok(daynightSource.includes('TUNING.forceNight && !netActive()'), 'drawDayNight still ignores forceNight in multiplayer');
ok(indexHtml.indexOf('js/render/render-snow.js') > 0 && indexHtml.indexOf('js/render/render-snow.js') < indexHtml.indexOf('js/render/render-world.js'), 'index loads render-snow before render-world');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
