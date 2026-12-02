import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function makeContext() {
  const context = vm.createContext({ console });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var store = { data: {}, get(key, fallback) { return key in this.data ? this.data[key] : fallback; }, set(key, value) { this.data[key] = value; } };
    var t = (key, params) => key + (params ? JSON.stringify(params) : '');
    var dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
    var player = { car: null };
    var cars = [];
    var dcos = Math.cos, dsin = Math.sin, T = 32, LANE = 18, ROAD = 0, tileAt = () => ROAD;
  `, context);
  for (const file of ['game-events.js', 'job-score.js', 'run.js', 'race-track.js', 'ghost.js', 'race-rival-traffic.js', 'race-rival.js', 'race.js']) vm.runInContext(readSource(file), context, { filename: file });
  return context;
}
const evaluate = (context, source) => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));

const STUB_TRACK = `{ code: 'PRACE1', index: 0, start: { x: 0, y: 0, angle: 0 },
  checkpoints: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 2000, y: 0 }],
  parMs: { gold: 60000, silver: 70000, bronze: 80000 } }`;

console.log('1) constants');
let context = makeContext();
ok(evaluate(context, '[RACE_COUNTDOWN_FRAMES, RACE_CHECKPOINT_RADIUS, RACE_DNF_FRAMES]').join() === '180,80,21600', 'countdown 180, radius 80, DNF 21600 frames');
ok(JSON.stringify(evaluate(context, 'RACE_CAR')) === JSON.stringify({ mass: 1.0, accel: 0.16, top: 6.2, gears: 5, livery: 'race' }), 'race car stats');
ok(evaluate(context, 'runModes.race.lowerIsBetter') === true, 'runModes.race is lowerIsBetter');
ok(evaluate(context, '[formatRaceTime(118400), formatRaceTime(62350), formatRaceTime(0)]').join() === '1:58.40,1:02.35,0:00.00', 'times format as m:ss.cc');

console.log('2) checkpoint order');
const order = evaluate(context, `(() => {
  const state = { track: ${STUB_TRACK}, next: 0, splits: [] };
  return [
    advanceRace(state, 1000, 0, 10), advanceRace(state, 60, 0, 20), advanceRace(state, 0, 0, 25),
    advanceRace(state, 1081, 0, 30), advanceRace(state, 1080, 0, 40), advanceRace(state, 2000, 0, 50),
    state.next, state.splits,
  ];
})()`);
ok(order[0] === false, 'a later checkpoint reached out of order does not count');
ok(order[1] === true && order[2] === false, 'the next checkpoint counts once within 80 px; a passed one does not count again');
ok(order[3] === false && order[4] === true, 'the 80 px radius is inclusive');
ok(order[5] === true && order[6] === 3 && order[7].join() === '20,40,50', 'splits record the frame of each checkpoint');

console.log('3) DNF reasons');
const reasons = evaluate(context, `(() => {
  const car = {};
  player.car = car;
  const running = raceDnfReason(car, 100);
  const late = raceDnfReason(car, RACE_DNF_FRAMES);
  player.car = null;
  const left = raceDnfReason(car, 100);
  car.exploded = true;
  return [running, late, left, raceDnfReason(car, 100)];
})()`);
ok(reasons.join() === ',time,left,destroyed', 'DNF on 6 minutes, leaving the car and the car destroyed');

console.log('4) results and bests');
const results = evaluate(context, `(() => {
  runConfig = { mode: 'race', roomCode: 'PRACE1', race: 0, ghost: 'pb', mutators: [] };
  raceState = { track: ${STUB_TRACK}, phase: 'racing', goFrame: 0, next: 3, splits: [1200, 2400, 3600], car: {}, rivals: [], best: { ms: 100000, splits: [1500, 3000, 6000] }, splitDelta: 0, splitUntil: 0, dnf: null };
  matchElapsedFrames = 3600;
  const finished = runModes.race.result({ mode: 'race' }, 'finish');
  const line = runBestLine(finished);
  gameEvents.enabled = true;
  gameEvents.emit('run:end', { mode: 'race', score: finished.score, medal: finished.medal, complete: true });
  const saved = store.data.raceBests['race:PRACE1:0'];
  raceState.phase = 'racing'; raceState.dnf = 'left'; matchElapsedFrames = 600;
  const dnf = runModes.race.result({ mode: 'race' }, 'dnf');
  gameEvents.emit('run:end', { mode: 'race', score: dnf.score, medal: null, complete: false });
  const afterDnf = store.data.raceBests['race:PRACE1:0'].ms;
  recordRaceBest('race:PRACE1:0', 70000, [1, 2, 3], 'silver');
  const afterSlower = store.data.raceBests['race:PRACE1:0'].ms;
  raceState.best = null; raceState.dnf = null; matchElapsedFrames = 4000;
  const first = runModes.race.result({ mode: 'race' }, 'finish');
  return { finished, line, saved, dnf, afterDnf, afterSlower, first, firstLine: runBestLine(first) };
})()`);
ok(results.finished.score === 60000 && results.finished.complete && results.finished.titleKey === 'race.finish', 'finish scores the time in ms');
ok(results.finished.medal === 'gold' && results.first.medal === 'silver', 'medal from parMs, lower is better');
ok(results.finished.newBest === true && results.line.includes('(−40.00)'), 'a faster time is a new best with a negative delta in seconds');
ok(results.saved.ms === 60000 && results.saved.splits.join() === '1200,2400,3600' && results.saved.medal === 'gold' && Number.isFinite(results.saved.at), 'raceBests stores ms, splits, medal and date');
ok(results.dnf.complete === false && results.dnf.titleKey === 'race.dnf.left' && results.dnf.medal === null && results.dnf.newBest === false, 'DNF result carries the reason and no medal');
ok(results.afterDnf === 60000 && results.afterSlower === 60000, 'neither a DNF nor a slower time overwrite the best');
const downResults = evaluate(context, `['dead', 'busted'].map(reason => {
  raceState.phase = 'racing'; raceState.dnf = reason;
  const result = runModes.race.result({ mode: 'race' }, 'dnf');
  return { titleKey: result.titleKey, complete: result.complete, medal: result.medal };
})`);
ok(downResults.every((result, index) => result.titleKey === 'race.dnf.' + ['dead', 'busted'][index] && result.complete === false && result.medal === null), 'death and arrest end the race as a DNF defeat naming the cause');
ok(evaluate(context, `(() => { const previous = runConfig; runConfig = { mode: 'race' }; const race = isVehicleLockedRun(); runConfig = { mode: 'survival' }; const survival = isVehicleLockedRun(); runConfig = previous; return race && !survival; })()`), 'races lock the player in the car, survival does not');
ok(results.first.newBest === true && results.firstLine === 'race.firstRun', 'the first finish is a best with the race first-run line');

console.log('5) HUD');
const hud = evaluate(context, `(() => {
  raceState = { track: ${STUB_TRACK}, phase: 'racing', goFrame: 0, next: 1, splits: [600], car: { x: 0, y: 0 }, rivals: [], best: null, splitDelta: -840, splitUntil: 4000, dnf: null };
  matchElapsedFrames = 3741;
  const withSplit = runModes.race.hud(raceState);
  matchElapsedFrames = 4000;
  return [withSplit, runModes.race.hud(raceState)];
})()`);
ok(hud[0] === 'race.position{"n":1,"total":1}   race.cp{"n":1,"total":3}   1:02.35   race.split{"delta":"−0.84"}', 'HUD shows position, checkpoint, time and split delta');
ok(hud[1] === 'race.position{"n":1,"total":1}   race.cp{"n":1,"total":3}   1:06.66', 'the split disappears after 2 seconds');

console.log('5b) standings, position HUD and result');
const standings = evaluate(context, `(() => {
  const rival = (x, next, finishFrame, exploded) => ({ x, y: 0, exploded, rival: { next, finishFrame } });
  const base = { track: ${STUB_TRACK}, phase: 'racing', goFrame: 0, next: 2, splits: [100, 200], car: { x: 1900, y: 0 }, best: null, splitDelta: 0, splitUntil: 0, dnf: null };
  const ids = state => raceStandings(state).map(standing => standing.id);
  const finishedRival = { ...base, rivals: [rival(2000, 3, 3000, false), rival(500, 1, null, false)] };
  const equalNext = { ...base, next: 1, splits: [100], car: { x: 400, y: 0 }, rivals: [rival(900, 1, null, false), rival(100, 1, null, false)] };
  const explodedRival = { ...base, rivals: [rival(1950, 2, null, true), rival(100, 0, null, false)] };
  const dnfPlayer = { ...base, dnf: 'destroyed', rivals: [rival(100, 0, null, true), rival(100, 0, null, false)] };
  const playerFinished = { ...base, next: 3, splits: [100, 200, 3600], car: { x: 2000, y: 0 }, rivals: [rival(2000, 3, 3000, false), rival(500, 1, null, false)] };
  const playerFirst = { ...playerFinished, splits: [100, 200, 2900] };
  const plainT = t;
  t = (key, params) => key === 'race.position' ? 'POS ' + params.n + '/' + params.total : key;
  matchElapsedFrames = 600;
  const hud = raceHudHead(equalNext);
  t = plainT;
  const positionStat = result => result.stats.find(stat => stat.key === 'race.stat.position');
  raceState = playerFinished;
  const finishedStat = positionStat(runModes.race.result({ mode: 'race' }, 'finish'));
  raceState = { ...equalNext, dnf: 'time' };
  const dnfStat = positionStat(runModes.race.result({ mode: 'race' }, 'dnf'));
  return {
    finishedRival: ids(finishedRival), equalNext: ids(equalNext), explodedRival: ids(explodedRival), dnfPlayer: ids(dnfPlayer),
    playerFinished: ids(playerFinished), positions: [racePlayerPosition(playerFinished), racePlayerPosition(playerFirst), racePlayerPosition(dnfPlayer)],
    hud, finishedStat, dnfStat,
  };
})()`);
ok(standings.finishedRival.join() === '0,player,1', 'a finished rival ranks above an unfinished player who has more checkpoints than the other rival');
ok(standings.equalNext.join() === '0,player,1', 'with equal checkpoints the one closer to the next checkpoint ranks first');
ok(standings.explodedRival.join() === 'player,1,0', 'an exploded rival ranks last');
ok(standings.dnfPlayer.join() === '1,0,player', 'a DNF player ranks last, even behind an exploded rival');
ok(standings.playerFinished.join() === '0,player,1' && standings.positions.join() === '2,1,3', 'a finished player ranks by the frame of the last checkpoint');
ok(standings.hud.includes('POS 2/3'), 'HUD shows POS 2/3 for the second place of three');
ok(standings.finishedStat && standings.finishedStat.value === '2/3' && standings.dnfStat && standings.dnfStat.value === '3/3', 'result stats carry race.stat.position as n/3, last on DNF');

console.log('6) pinned time of day');
const ambient = evaluate(context, `(() => {
  cars = [];
  updateStars = () => {};
  makeParked = (x, y, angle) => ({ x, y, angle });
  seatPlayerIn = car => { player.car = car; };
  raceGraphFromCity = () => ({});
  raceTrack = (graph, code, index) => ({ ...${STUB_TRACK}, code, index });
  runConfig = null;
  const withoutRun = raceAmbientFrame();
  runConfig = { mode: 'shift' };
  const inShift = raceAmbientFrame();
  const pinned = RACE_CATALOGUE.map(({ code }, index) => {
    runConfig = { mode: 'race', roomCode: code, race: index, ghost: 'none', mutators: [] };
    runModes.race.start(runConfig);
    return raceAmbientFrame();
  });
  return { withoutRun, inShift, pinned, expected: RACE_CATALOGUE.map(({ time }) => RACE_TIME_FRAMES[time]) };
})()`);
ok(ambient.withoutRun === null && ambient.inShift === null, 'no pinned ambient frame outside a race');
ok(ambient.pinned.length === 4 && ambient.pinned.every((frame, index) => frame === ambient.expected[index]), 'each catalogue race pins the ambient frame of its time of day');

console.log('7) wiring guards');
const raceSource = readSource('race.js');
const startBody = raceSource.slice(raceSource.indexOf('  start(config) {'), raceSource.indexOf('  result(state, outcome) {'));
ok(raceSource.includes('runModes.race = {'), 'race.js registers runModes.race');
ok(startBody.includes('policeOn = false;') && startBody.includes('missionsOn = false;') && startBody.includes('wanted = 0; wantedHeat = 0;'), 'race start turns police and missions off and clears wanted');
ok(startBody.includes('raceTrack(raceGraphFromCity(), config.roomCode, config.race)'), 'race start builds the track from the room code and index');
const runSource = readSource('run.js');
ok(runSource.includes('lowerIsBetter') && extractTopLevel(runSource, 'finishRun').includes('runBeats(result.mode, result.score, target.score)'), 'run.js honours lowerIsBetter in the target check');
ok(readSource('gameplay.js').includes("runConfig.mode === 'race') updateRace();"), 'gameplay update ticks the race');
ok(readSource('render.js').includes("if (typeof drawRace === 'function') drawRace();"), 'render draws the race overlay');
const gameplaySource = readSource('gameplay.js');
ok(extractTopLevel(gameplaySource, 'updateCar').includes("if (c.role === 'racer') { applyKnockback(c); return; }"), 'updateCar leaves racers to race.js and only applies their knockback');
ok(gameplaySource.includes("if (c.driver === 'player' || c.role === 'racer') continue;"), 'the despawn loop never removes a racer');
ok(readSource('render.js').includes("e.role === 'racer') drawCar(e);"), 'the render draw dispatch draws racers as cars');
ok(startBody.includes('makeRaceRival(track, index + 1, profile)') && startBody.includes('cars.push(...rivals)'), 'race start puts two rivals on the grid');
ok(extractTopLevel(raceSource, 'updateRace').includes('updateRaceRival(rival, frames)'), 'updateRace drives the rivals while racing');
const rivalKeys = ['race.position', 'race.stat.position', 'race.rival.0', 'race.rival.1'];
ok(extractTopLevel(raceSource, 'launchSelectedRace').includes('RACE_CATALOGUE[racePickTrack].code'), 'the picker launches the room code of the selected catalogue race');
ok(extractTopLevel(readSource('daynight.js'), 'drawDayNight').includes('raceAmbientFrame'), 'drawDayNight honours the race ambient frame');
const i18nSource = readSource('i18n.js');
const raceLabelKeys = ['race.time.day', 'race.time.sunset', 'race.time.night', 'race.size.P', 'race.size.M', 'race.size.G'];
ok(raceLabelKeys.every(key => i18nSource.split(`'${key}':`).length === 3), 'race.time.* and race.size.* exist in it and en');
ok(!i18nSource.includes("'race.city."), 'no race.city.* key remains');
ok(rivalKeys.every(key => i18nSource.split(`'${key}':`).length === 3), 'race.position, race.stat.position and rival names exist in it and en');
const html = readSource('../index.html');
ok(html.indexOf('js/race-track.js') < html.indexOf('js/race.js') && html.indexOf('js/run.js') < html.indexOf('js/race.js')
  && html.indexOf('js/shift.js') < html.indexOf('js/race.js') && html.indexOf('js/race.js') < html.indexOf('js/ui.js'), 'index.html loads race.js after race-track, run and shift, before ui');
ok(html.includes('<script src="js/ghost.js"></script>') && html.indexOf('js/ghost.js') < html.indexOf('js/race.js'), 'index.html loads ghost.js before race.js');
ok(html.indexOf('js/race-track.js') < html.indexOf('js/storage-move.js'),'index.html loads race-track.js before storage-move.js so imported race bests validate against the catalogue');
ok(!html.includes('id="raceCities"') && html.includes('.raceDetail'), 'no city tabs; the race detail line has its muted style');
ok(html.includes('id="raceBtn"') && html.includes('id="racePanel"') && html.includes('value="world" disabled'), 'race button, picker panel and disabled world ghost');
const simRuntime = fs.readFileSync(path.join(import.meta.dirname, 'sim-runtime.js'), 'utf8');
ok(['race.js', 'race-rival.js', 'race-rival-traffic.js'].every(file => !simRuntime.includes(`'${file}'`)), 'race.js and the race rival scripts stay out of SIM_FILES');
ok(['js/race-rival-traffic.js', 'js/race-rival.js'].every(file => html.indexOf(file) > 0 && html.indexOf(file) < html.indexOf('js/race.js')), 'index.html loads the race rival scripts before race.js');
const uiSource = readSource('ui.js');
ok(uiSource.includes("'racePanel'") && uiSource.includes("$('#raceBtn'); if (raceButton) raceButton.classList.toggle('hidden', netActive());"), 'racePanel in PANELS and the race button hidden while online');
ok(!/\/\/|\/\*/.test(raceSource.replace(/'[^']*'/g, '')), 'race.js has no comments');
ok(['race-rival.js', 'race-rival-traffic.js'].every(file => !/\/\/|\/\*/.test(readSource(file).replace(/'[^']*'/g, ''))), 'the race rival scripts have no comments');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
