import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const memoryStorage = new Map();
const context = vm.createContext(stubs.makeSimStubs('PFETCH', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
context.localStorage = {
  getItem: key => (memoryStorage.has(key) ? memoryStorage.get(key) : null),
  setItem: (key, value) => memoryStorage.set(key, String(value)),
  removeItem: key => memoryStorage.delete(key),
};
vm.runInContext(BUNDLE, context, { timeout: 5000 });
vm.runInContext("LANG = 'en';", context);
const jsFiles = [
  'missions/job-score.js', 'runs/run.js', 'runs/run-log.js', 'missions/shift.js', 'missions/shift-vehicle.js',
  'challenges/challenge-def.js', 'challenges/challenge-results.js', 'challenges/challenge-run.js',
  'challenges/phone-missions-def.js', 'challenges/phone-progress.js', 'runs/run-client.js',
  'runs/inmatch-run.js', 'missions/phone-fetch.js', 'ui/phone-result-card.js',
];
for (const file of jsFiles) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
const matchSource = fs.readFileSync(path.join(JS_DIR, 'ui/ui-match.js'), 'utf8').replace(/\r\n/g, '\n');
const endGameStart = matchSource.indexOf('function endGame(reason) {');
vm.runInContext(matchSource.slice(endGameStart, matchSource.indexOf('\n}\n', endGameStart) + 2), context, { filename: 'ui/ui-match.js' });
const run = expr => vm.runInContext(expr, context);

run(`
  var calls = [], toasts = [], spotCalls = [], spots = [], startedRuns = [], missionEnds = [], scheduledTimers = [];
  var sfx = { coin() {} };
  var elements = {};
  var makeElement = () => {
    const element = { textContent: '', classes: new Set(['hidden']), onclick: null };
    element.classList = {
      add: name => element.classes.add(name), remove: name => element.classes.delete(name),
      toggle: (name, force) => (force ? element.classes.add(name) : element.classes.delete(name)),
      contains: name => element.classes.has(name),
    };
    return element;
  };
  $ = selector => elements[selector] || (elements[selector] = makeElement());
  setTimeout = (callback, delay) => { scheduledTimers.push({ callback, delay }); return scheduledTimers.length; };
  clearTimeout = () => {};
  function toast(message) { toasts.push(message); }
  function statsTrack() {} function careerPlayFlush() {} function resetActionDock() {} function firstHintsHide() {}
  function engineGain() {} function saveScore() { return 1; } function showFreePlayResult() { calls.push('freePlayResult'); }
  function autosaveFreePlay() { calls.push('autosave'); }
  function showRunResult() {}
  randomParkingNear = (x, y, minRadius, maxRadius) => { spotCalls.push([x, y, minRadius, maxRadius]); return spots.length ? spots.shift() : null; };
  startInMatchRun = (mission, car) => { startedRuns.push({ missionId: mission.id, car }); };
  gameEvents.on('phone:missionEnd', payload => missionEnds.push(payload));
  var makeMission = job => ({ id: 'call:2026-12-14:0', index: 0, day: '2026-12-14', job, minutes: 5, mutators: ['glassCars'] });
  var spot = { x: 5000, y: 5000, angle: 0 };
  var resetFetch = () => {
    cars.length = 0; toasts.length = 0; spotCalls.length = 0; spots.length = 0; startedRuns.length = 0; missionEnds.length = 0; calls.length = 0;
    phoneFetch = null; started = true; paused = false; gameEvents.enabled = true; player.car = null; player.x = 1000; player.y = 2000;
    runConfig = null; runState = null;
  };
`);

console.log('1) spawning the job vehicle');
const spawned = run(`(() => {
  resetFetch();
  spots.push(spot);
  const result = startPhoneFetch(makeMission('taxi'));
  const car = phoneFetch.car;
  return {
    result, spotCalls: JSON.parse(JSON.stringify(spotCalls)), pushed: cars.includes(car), runVehicle: car.runVehicle,
    phoneMissionCar: car.phoneMissionCar, isTaxi: !!car.isTaxi, atSpot: car.x === spot.x && car.y === spot.y, missionId: phoneFetch.mission.id,
  };
})()`);
ok(spawned.result === true, 'startPhoneFetch returns true when a spot exists');
ok(JSON.stringify(spawned.spotCalls) === JSON.stringify([[1000, 2000, 300, 700]]), 'the first search is 300-700 px from the player');
ok(spawned.pushed && spawned.runVehicle && spawned.phoneMissionCar, 'the car is in cars with runVehicle and phoneMissionCar');
ok(spawned.isTaxi && spawned.atSpot, 'a taxi call parks a taxi on the spot');
ok(spawned.missionId === 'call:2026-12-14:0', 'the fetch keeps the mission');

console.log('2) widened search and no spot');
const widened = run(`(() => {
  resetFetch();
  spots.push(null, spot);
  const result = startPhoneFetch(makeMission('pizza'));
  return { result, spotCalls: JSON.parse(JSON.stringify(spotCalls)), cars: cars.length };
})()`);
ok(widened.result === true && widened.cars === 1, 'a second search runs when the first finds nothing');
ok(JSON.stringify(widened.spotCalls) === JSON.stringify([[1000, 2000, 300, 700], [1000, 2000, 200, 1200]]), 'the second search is 200-1200 px');
const noSpot = run(`(() => {
  resetFetch();
  const result = startPhoneFetch(makeMission('taxi'));
  return { result, spotCalls: spotCalls.length, cars: cars.length, fetch: phoneFetch };
})()`);
ok(noSpot.result === false && noSpot.spotCalls === 2 && noSpot.cars === 0 && noSpot.fetch === null, 'no spot after widening returns false and spawns nothing');

console.log('3) job vehicle types');
const patrolType = run(`(() => {
  resetFetch();
  spots.push(spot);
  startPhoneFetch(makeMission('patrol'));
  return phoneFetch.car.serviceType === shiftVehicleFor('patrol', spot).serviceType && phoneFetch.car.serviceType;
})()`);
ok(patrolType === 'police', 'a patrol call parks the police service car');

console.log('4) population cull');
const culled = run(`(() => {
  resetFetch();
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  const fetchCar = phoneFetch.car;
  const plainCar = makeParked(spot.x, spot.y, 0);
  cars.push(plainCar);
  frame = 1;
  managePopulation();
  return { fetchKept: cars.includes(fetchCar), plainGone: !cars.includes(plainCar) };
})()`);
ok(culled.plainGone, 'a far ordinary parked car is culled');
ok(culled.fetchKept, 'the far fetch car survives the cull');

console.log('5) entering the job vehicle');
const entered = run(`(() => {
  resetFetch();
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  const fetchCar = phoneFetch.car;
  const other = makeParked(0, 0, 0);
  cars.push(other);
  player.car = other;
  gameEvents.emit('vehicle:enter', { vehicleKind: 'car' });
  const afterOther = { runs: startedRuns.length, fetching: !!phoneFetch };
  player.car = fetchCar;
  gameEvents.emit('vehicle:enter', { vehicleKind: 'taxi' });
  return {
    afterOther, runs: startedRuns.length, missionId: startedRuns[0] && startedRuns[0].missionId, sameCar: startedRuns[0] && startedRuns[0].car === fetchCar,
    cleared: phoneFetch === null, flag: fetchCar.phoneMissionCar, ended: missionEnds.length,
  };
})()`);
ok(entered.afterOther.runs === 0 && entered.afterOther.fetching, 'entering another car does nothing');
ok(entered.runs === 1 && entered.sameCar && entered.missionId === 'call:2026-12-14:0', 'entering the fetch car starts the in-match run once');
ok(entered.cleared && entered.flag === false, 'the fetch state and the car flag are cleared');
ok(entered.ended === 0, 'starting the run is not a mission end');

console.log('6) lost job vehicle');
const lost = run(`(() => {
  resetFetch();
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  const before = store.get(PHONE_PROGRESS_KEY, null);
  tickPhoneFetch();
  const untouched = { fetching: !!phoneFetch, ends: missionEnds.length };
  phoneFetch.car.exploded = true;
  tickPhoneFetch();
  const afterExplosion = { fetching: !!phoneFetch, ends: missionEnds.map(end => end.reason), toasts: toasts.slice(), carGone: cars.length === 0 };
  const progressSame = store.get(PHONE_PROGRESS_KEY, null) === before;
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  phoneFetch.car.dead = true;
  tickPhoneFetch();
  const afterDead = { fetching: !!phoneFetch, ends: missionEnds.length };
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  cars.length = 0;
  tickPhoneFetch();
  return { untouched, afterExplosion, progressSame, afterDead, afterMissing: { fetching: !!phoneFetch, ends: missionEnds.length } };
})()`);
ok(lost.untouched.fetching && lost.untouched.ends === 0,'an intact fetch car is left alone');
ok(!lost.afterExplosion.fetching && JSON.stringify(lost.afterExplosion.ends) === JSON.stringify(['lost']), 'an exploded fetch car cancels with reason lost');
ok(lost.afterExplosion.toasts.length === 1 && lost.afterExplosion.toasts[0].length > 0, 'the player gets a toast');
ok(lost.afterExplosion.carGone && lost.progressSame, 'the wreck is removed and the stored progress is untouched');
ok(!lost.afterDead.fetching && lost.afterDead.ends === 2, 'a dead fetch car cancels');
ok(!lost.afterMissing.fetching && lost.afterMissing.ends === 3, 'a fetch car missing from cars cancels');

console.log('7) quitting during the fetch');
const quit = run(`(() => {
  resetFetch();
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  const fetchCar = phoneFetch.car;
  endGame('quit');
  return { cleared: phoneFetch === null, carGone: !cars.includes(fetchCar), ends: missionEnds.map(end => end.reason), autosaved: calls.includes('autosave'), started };
})()`);
ok(quit.cleared && quit.carGone, 'quit cancels the fetch and removes the parked car');
ok(JSON.stringify(quit.ends) === JSON.stringify(['quit']), 'quit emits phone:missionEnd with reason quit');
ok(quit.autosaved && quit.started === false, 'the normal quit still autosaves and ends the game');
const driven = run(`(() => {
  resetFetch();
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  const fetchCar = phoneFetch.car;
  fetchCar.driver = 'player';
  cancelPhoneFetch('cancel');
  return { kept: cars.includes(fetchCar), runVehicle: fetchCar.runVehicle };
})()`);
ok(driven.kept && driven.runVehicle === false, 'a cancel keeps a car the player is driving');

console.log('8) guide');
const guide = run(`(() => {
  resetFetch();
  const idle = phoneFetchGuide();
  spots.push(spot);
  startPhoneFetch(makeMission('taxi'));
  const active = phoneFetchGuide();
  return { idle, color: active.color, msgKey: active.msgKey, target: active.target === phoneFetch.car };
})()`);
ok(guide.idle === null, 'no guide without a fetch');
ok(guide.color === '#ff7ad9' && guide.target && guide.msgKey === 'phone.fetch.guide', 'the guide points at the fetch car in pink');

console.log('9) wiring');
const read = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
const tags = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
ok(tags.indexOf('js/missions/phone-fetch.js') === tags.indexOf('js/runs/inmatch-run.js') + 1, 'phone-fetch.js loads right after inmatch-run.js');
ok(tags.indexOf('js/missions/phone-fetch.js') > tags.indexOf('js/missions/shift-vehicle.js'), 'phone-fetch.js loads after shift-vehicle.js');
ok(/tickPhoneFetch\(\)/.test(read('gameplay/gameplay-loop.js')), 'the gameplay loop ticks the fetch');
ok(/drawPhoneFetchGuide\(\)/.test(read('render/render-frame.js')), 'the frame draws the fetch guide');
ok(/'#ff7ad9'|PHONE_FETCH_COLOR/.test(read('render/render-minimap.js')), 'the minimap shows the fetch car');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
