import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readSource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('./pure-scripts.js');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const renderSource = readRenderSource();
const sleighSource = readSource('render/render-sleigh.js');
const peopleSource = readSource('render/render-people.js');
const runSource = readSource('runs/run.js');
const shiftSource = readSource('missions/shift.js');

console.log('# vehicle profile');
const { VEHICLE_PROFILES, FASTEST_VEHICLE_TOP } = loadPureScript('world/vehicle-profiles.js', ['VEHICLE_PROFILES', 'FASTEST_VEHICLE_TOP']);
ok(VEHICLE_PROFILES.sleigh.top === 9.4, 'sleigh top speed is 9.4');
ok(VEHICLE_PROFILES.sleigh.maxSpeed === 4.0 && VEHICLE_PROFILES.sleigh.gears === 5, 'sleigh max speed and gears');
ok(FASTEST_VEHICLE_TOP === 10.1, 'fastest vehicle top is unchanged');

console.log('# factory');
const factoryContext = vm.createContext({
  makeParked: (x, y, angle) => ({ x, y, angle, speed: 0, parkedDecor: true, health: 100 }),
  vehicleColH: (isBike, h) => isBike ? 8 : Math.floor(h / 2) + 1,
  applyVehicleProfile: (car, kind) => Object.assign(car, { profileKind: kind }),
});
vm.runInContext(readSource('world/sleigh.js'), factoryContext);
const sleigh = vm.runInContext('makeSleigh({ x: 10, y: 20, angle: 1.5 })', factoryContext);
ok(sleigh.isSleigh === true && sleigh.w === 56 && sleigh.h === 24, 'sleigh flag and size');
ok(sleigh.colH === 13 && sleigh.color === '#b3202a' && sleigh.health === 300, 'sleigh collision height, colour and health');
ok(sleigh.profileKind === 'sleigh', 'sleigh takes the sleigh profile');
ok(sleigh.x === 10 && sleigh.y === 20 && sleigh.angle === 1.5, 'sleigh is placed at the given point');
ok(sleigh.parkedDecor === false, 'sleigh is not parked decor');

console.log('# vehicle kind and driving');
const eventsContext = vm.createContext({});
vm.runInContext(extractTopLevel(readSource('core/game-events.js'), 'vehicleKindOf'), eventsContext);
ok(vm.runInContext("vehicleKindOf({ isSleigh: true })", eventsContext) === 'sleigh', 'vehicleKindOf names the sleigh');
ok(vm.runInContext("vehicleKindOf({ isTank: true })", eventsContext) === 'tank', 'vehicleKindOf still names the tank');
ok(readSource('gameplay/gameplay-driving.js').includes('c.speed *= c.isSleigh ? 0.985 : 0.96;'), 'sleigh coasts with less drag');
const drawCarSource = extractTopLevel(readSource('render/render-cars.js'), 'drawCar');
ok(drawCarSource.includes('c.isSleigh') && drawCarSource.indexOf('c.isSleigh') < drawCarSource.indexOf('c.isTank'), 'drawCar checks the sleigh before the tank');

console.log('# sleigh renderer stays inside its box');
const pointsOf = ([name, args]) => {
  if (name === 'moveTo' || name === 'lineTo') return [[args[0], args[1]]];
  if (name === 'arcTo') return [[args[0], args[1]], [args[2], args[3]]];
  if (name === 'fillRect') return [[args[0], args[1]], [args[0] + args[2], args[1] + args[3]]];
  if (name === 'arc') return [[args[0] - args[2], args[1] - args[2]], [args[0] + args[2], args[1] + args[2]]];
  if (name === 'ellipse') return [[args[0] - args[2], args[1] - args[3]], [args[0] + args[2], args[1] + args[3]]];
  return [];
};
function loadSleighRenderer() {
  const recorder = createRecordingContext();
  const persons = [];
  const context = vm.createContext({
    ctx: recorder.context, camX: 0, camY: 0, Math, player: { skin: '#e0b090' },
    playerOutfit: () => ({ shirt: '#c8202a', hair: '#f4f4f4', santa: true }),
    drawPerson: (...args) => persons.push(args),
    drawVehicleShadow: () => {}, drawCarFlames: () => {},
  });
  vm.runInContext([extractTopLevel(readSource('core/core.js'), 'TAU'), extractTopLevel(renderSource, 'roundRect'), sleighSource].join('\n'), context);
  return { recorder, persons, context };
}
const { recorder, persons, context: sleighContext } = loadSleighRenderer();
sleighContext.car = { x: 0, y: 0, angle: 0, w: 56, h: 24, color: '#b3202a', driver: 'player' };
vm.runInContext('drawSleigh(car)', sleighContext);
const points = recorder.calls.flatMap(pointsOf);
ok(points.length > 20, `renderer produced ${points.length} points`);
ok(points.every(([x, y]) => Math.abs(x) <= 28 && Math.abs(y) <= 12), 'every point is inside the 56x24 box');
const fills = recorder.calls.filter(([name]) => name === 'set:fillStyle').map(([, args]) => args[0]);
ok(fills.includes('#d8b13a'), 'runners are gold');
ok(fills.includes('#7a4a26'), 'reindeer are brown');
ok(fills.includes('#ff2a2a'), 'lead reindeer has a red nose');
const noseCall = recorder.calls.find(([name, args], index) => name === 'arc' && recorder.calls[index - 1] && recorder.calls[index - 1][0] === 'beginPath' && recorder.calls[index - 2][1][0] === '#ff2a2a');
ok(noseCall && noseCall[1][0] <= 26, 'nose sits at the front edge');
ok(persons.length === 1 && persons[0][4].santa === true, 'the player driver is drawn as Santa');
recorder.calls.length = 0; persons.length = 0;
sleighContext.car.driver = null;
vm.runInContext('drawSleigh(car)', sleighContext);
ok(persons.length === 0, 'no driver is drawn when the sleigh is empty');

console.log('# Santa outfit only in xmas');
const outfitContext = vm.createContext({ runConfig: null });
const outfitNames = ['SHIFT_SCORED_MODES', 'ON_FOOT_TIMED_MODES', 'VEHICLE_LOCKED_MODES', 'isPatrolShiftRun', 'isOnFootTimedRun', 'isVehicleLockedRun', 'isXmasRun', 'POLICE_UNIFORM', 'SANTA_OUTFIT', 'JOB_UNIFORMS', 'jobUniform', 'playerOutfit'];
const unixRunSource = runSource.replace(/\r\n/g, '\n');
const outfitSources = [...outfitNames.map(name => extractTopLevel(unixRunSource, name)), extractTopLevel(shiftSource.replace(/\r\n/g, '\n'), 'isShiftRun')];
vm.runInContext(outfitSources.join('\n'), outfitContext);
const person = { shirt: '#123456', hair: '#000000' };
const outfitFor = config => { outfitContext.runConfig = config; return vm.runInContext('playerOutfit(' + JSON.stringify(person) + ')', outfitContext); };
const xmasOutfit = outfitFor({ mode: 'xmas' });
ok(xmasOutfit.santa === true && xmasOutfit.shirt === '#c8202a' && xmasOutfit.cop === false, 'xmas run dresses the player as Santa');
const patrolOutfit = outfitFor({ mode: 'shift', job: 'patrol' });
ok(patrolOutfit.cop === true && patrolOutfit.shirt === '#20407a' && !patrolOutfit.santa, 'patrol shift keeps the police uniform');
ok(!outfitFor({ mode: 'race' }).santa && !outfitFor({ mode: 'survival' }).santa && !outfitFor(null).santa, 'other modes and free play are not Santa');
ok(outfitFor({ mode: 'race' }).shirt === '#123456', 'other modes keep the own shirt');

console.log('# xmas run locks the vehicle');
outfitContext.runConfig = { mode: 'xmas' };
ok(vm.runInContext('isVehicleLockedRun()', outfitContext) === true, 'xmas run is vehicle locked');
ok(vm.runInContext('isShiftRun()', outfitContext) === false, 'xmas run is not a shift run');
ok(vm.runInContext('isXmasRun()', outfitContext) === true, 'isXmasRun is true in xmas');
outfitContext.runConfig = { mode: 'shift', job: 'taxi' };
ok(vm.runInContext('isXmasRun()', outfitContext) === false, 'isXmasRun is false in a shift');

console.log('# Santa hat on drawPerson');
function recordPerson(opt) {
  const recorder = createRecordingContext();
  const context = vm.createContext({ ctx: recorder.context, Math });
  vm.runInContext([extractTopLevel(readSource('core/core.js'), 'TAU'), extractTopLevel(renderSource, 'roundRect'), extractTopLevel(peopleSource, 'drawSantaHat'), extractTopLevel(peopleSource, 'drawPerson')].join('\n'), context);
  context.opt = opt;
  vm.runInContext('drawPerson(0, 0, 0, 0, opt)', context);
  return recorder.calls.filter(([name]) => name === 'set:fillStyle').map(([, args]) => args[0]);
}
const baseOutfit = { shirt: '#123456', hair: '#222222', skin: '#e0b090' };
const santaFills = recordPerson({ ...baseOutfit, santa: true });
ok(santaFills.includes('#f4f4f4') && santaFills.includes('#c8202a'), 'santa draws the white beard and red hat');
const plainFills = recordPerson({ ...baseOutfit, santa: false });
ok(!plainFills.includes('#f4f4f4') && !plainFills.includes('#c8202a'), 'no Santa pieces when santa is false');
ok(!recordPerson(baseOutfit).includes('#f4f4f4'), 'no Santa pieces when santa is absent');

console.log('# file hygiene');
for (const file of ['world/sleigh.js', 'render/render-sleigh.js']) {
  const source = readSource(file);
  ok(!/\/\/|\/\*/.test(source) && source.split('\n').length <= 180, `${file} has no comments and at most 180 lines`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
