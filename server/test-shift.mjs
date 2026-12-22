import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readGameplaySource } from './render-test-kit.mjs';

const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PSHIFT', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
vm.runInContext("LANG = 'en'; var SVG_NAMESPACE = 'http://www.w3.org/2000/svg';", context);
for (const file of ['missions/job-score.js', 'runs/combo.js', 'runs/run.js', 'missions/shift.js', 'missions/shift-vehicle.js', 'missions/shift-panel.js', 'missions/medal-track.js', 'runs/combo-run.js']) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
vm.runInContext(`
  var armCalls = 0;
  function armMissionForCar() { armCalls++; }
  function updateScore() {}
  var toasts = [];
  toast = message => toasts.push(message);
  var launched = [];
  launchRun = config => launched.push(config);
  gameEvents.enabled = true;
`, context);
const exec = source => { vm.runInContext(source, context); };
const run = expr => {
  const serialized = vm.runInContext(`JSON.stringify((() => { const value = (${expr}); return value === undefined ? null : value; })())`, context);
  return JSON.parse(serialized);
};

const resetRun = (job) => run(`(() => {
  runConfig = { mode: 'shift', job: '${job}', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
  runState = { mode: 'shift', job: '${job}', score: 0, jobsDone: 0, jobsFailed: 0, startFrame: 0, log: [], logTruncated: false, ended: false };
  runScoreMultiplier = () => 1;
  return true;
})()`);

console.log('1) PSHIFT city holds the four landmark types');
const landmarkTypes = run('[...new Set(landmarks.map(l => l.type))]');
for (const type of ['police', 'hospital', 'fire', 'pizzeria']) ok(landmarkTypes.includes(type), `landmark ${type} exists`);
ok(run('SHIFT_ROOM_CODE') === 'PSHIFT' && run('SHIFT_JOBS').join() === 'taxi,pizza,ambulance,patrol,fire,trucker', 'room code and job list');
const lorryJobs = run(`(() => {
  const lorry = shiftVehicleFor('trucker', { x: player.x, y: player.y, angle: 0 });
  runConfig = { mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
  const offInTaxiRun = isOffJobVehicle(lorry);
  runConfig = { mode: 'shift', job: 'trucker', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
  const offInTruckerRun = isOffJobVehicle(lorry);
  runConfig = null;
  return { isFreight: lorry.isFreight === true, job: missionJobOfVehicle(lorry), offInTaxiRun, offInTruckerRun, icon: SHIFT_JOB_ICONS.trucker };
})()`);
ok(lorryJobs.isFreight && lorryJobs.job === 'trucker', 'the trucker shift vehicle is a freight lorry that arms the trucker job');
ok(lorryJobs.offInTaxiRun && !lorryJobs.offInTruckerRun, 'the lorry is off-job in a taxi run and on-job in a trucker run');
ok(lorryJobs.icon === 'truck', 'the trucker job uses the truck icon');

console.log('2) scoring from synthetic events');
resetRun('taxi');
const taxiComplete = { job: 'taxi', pay: 50, tip: 10, timerLeft: 400, timerTotal: 800 };
const expectedPoints = run(`jobScore(${JSON.stringify(taxiComplete)})`);
exec(`gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)})`);
let state = run('runState');
ok(state.score === expectedPoints && state.jobsDone === 1, `taxi completion scores jobScore (${state.score} = ${expectedPoints})`);
exec(`gameEvents.emit('job:complete', ${JSON.stringify({ ...taxiComplete, job: 'pizza' })})`);
exec(`gameEvents.emit('job:complete', ${JSON.stringify({ ...taxiComplete, job: 'fire' })})`);
state = run('runState');
ok(state.score === expectedPoints && state.jobsDone === 1, 'completions of other jobs are ignored');
exec("gameEvents.emit('job:fail', { job: 'taxi', reason: 'late' })");
exec("gameEvents.emit('job:fail', { job: 'pizza', reason: 'late' })");
ok(run('runState.jobsFailed') === 1, 'only the failure of the shift job counts');
exec('runScoreMultiplier = () => 2');
exec(`gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)})`);
ok(run('runState.score') === expectedPoints * 3 && run('runState.jobsDone') === 2, 'runScoreMultiplier scales the points');
exec('runConfig = null');
exec(`gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)})`);
ok(run('runState.jobsDone') === 2, 'no scoring outside a shift');
resetRun('taxi');
exec('runScoreMultiplier = () => 1.5');
exec(`gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)})`);
ok(run('runState.score') === Math.round(expectedPoints * 1.5) && Number.isInteger(run('runState.score')), 'points are rounded before they accumulate');
resetRun('taxi');
exec('var savedMultiplayerState = MP; MP = null; pops.length = 0');
exec(`gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)}); addScore(150, player.x, player.y)`);
ok(run('pops.length') === 1 && run('pops[0].text') === '+' + expectedPoints, 'a scored shift job leaves exactly one pop, with the shift points');
exec('pops.length = 0; runConfig = null; addScore(150, player.x, player.y)');
ok(run('pops.length') === 1 && run('pops[0].text') === '+150', 'free play still pops the trophy points');
resetRun('taxi');
exec(`pops.length = 0; runScoreMultiplier = () => 3; gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)})`);
ok(run('pops[0].text') === '+' + expectedPoints * 3 + ' x3', 'a combo job pops the points and the multiplier');
exec('MP = savedMultiplayerState; pops.length = 0');
resetRun('trucker');
const truckerComplete = { job: 'trucker', pay: 70, gross: 100, tip: 25, timerLeft: 50, timerTotal: 100, integrity: 50 };
exec(`gameEvents.emit('job:complete', ${JSON.stringify(truckerComplete)})`);
ok(run('runState.score') === 163 && run('runState.jobsDone') === 1, `a trucker delivery scores from gross, tip, timer and integrity (${run('runState.score')} = 163)`);

console.log('3) HUD, medals and result');
resetRun('taxi');
exec('runState.score = 2640; runState.jobsDone = 7; runState.jobsFailed = 1');
const hudText = run('runModes.shift.hud(runState)');
ok(hudText.includes('2,640') && hudText.includes('✓ 7') && hudText.includes('✗ 1') && hudText.includes('🥈') && hudText.includes('6,000'), `HUD shows score, counts and next medal (${hudText})`);
ok(run("nextShiftMedal('taxi', 11000)") === null, 'no next medal once gold is reached');
exec("comboRun = { streak: 0, multiplier: 1, best: 4, breaks: 2, lastBreakFrame: 90 }");
const completed = run("runModes.shift.result(runState, 'time')");
ok(completed.medal === 'bronze' && completed.complete === true && completed.newBest === true, 'complete shift earns a medal from its score');
ok(run("(() => { runState.score = 6100; return runModes.shift.result(runState, 'time'); })()").medal === 'silver', 'higher score earns the silver medal');
ok(completed.stats[0].value === 7 && completed.stats[1].value === 1, 'result carries jobs done and failed');
ok(JSON.stringify(completed.stats.slice(2)) === JSON.stringify([{ key: 'combo.best', value: 'x4' }, { key: 'combo.breaks', value: 2 }]), 'complete result carries the combo rows');
const abandoned = run("runModes.shift.result(runState, 'quit')");
ok(abandoned.medal === null && abandoned.complete === false && abandoned.newBest === false && abandoned.titleKey === 'shift.abandoned', 'abandoned shift has no medal and no best');
ok(abandoned.stats.length === 2, 'abandoned result has no combo rows');
exec('comboRun = null');

console.log('4) shift start seats the player in the right vehicle');
const startedVehicles = {};
for (const [job, check] of [['taxi', 'car.isTaxi'], ['pizza', 'car.isDelivery'], ['ambulance', "car.livery === 'ambulance'"], ['patrol', 'car.wasPolice'], ['fire', "car.livery === 'fire'"], ['trucker', 'car.isFreight']]) {
  startedVehicles[job] = run(`(() => {
    runConfig = { mode: 'shift', job: '${job}', minutes: 5, roomCode: 'PSHIFT', mutators: [] };
    runState = { mode: 'shift', job: '${job}', score: 0, jobsDone: 0, jobsFailed: 0, startFrame: 0, log: [], logTruncated: false, ended: false };
    missionsOn = false; armCalls = 0; player.car = null;
    runModes.shift.start(runConfig);
    const car = player.car;
    return !!car && car.driver === 'player' && (${check}) && cars.includes(car) && missionsOn === true && armCalls === 1 && gameMinutes === 5;
  })()`);
  ok(startedVehicles[job] === true, `${job} shift starts seated in its vehicle with jobs on`);
}

console.log('5) locked in the vehicle; wreck, death and arrest end the run');
const toggleCarSource = fs.readFileSync(path.join(JS_DIR, 'ui/input.js'), 'utf8').replace(/\r\n/g, '\n');
const toggleCarStart = toggleCarSource.indexOf('function toggleCar() {');
vm.runInContext(toggleCarSource.slice(toggleCarStart, toggleCarSource.indexOf('\n}\n', toggleCarStart) + 2), context, { filename: 'ui/input.js' });
exec(`
  var endCalls = [];
  function endGame(reason) { endCalls.push(reason); }
  var net = { authoritative: false, enterEdge: false };
  var endRaceCalls = [];
  function endRace(reason) { endRaceCalls.push(reason); }
  var isRaceRun = () => !!runConfig && runConfig.mode === 'race';
`);
resetRun('taxi');
const locked = run(`(() => {
  started = true; downT = 0; toasts.length = 0;
  net.authoritative = true; net.enterEdge = false;
  const car = { x: player.x, y: player.y };
  player.car = car;
  toggleCar();
  const inShift = { kept: player.car === car, toasts: toasts.slice(), edge: net.enterEdge };
  runConfig = null; toasts.length = 0;
  toggleCar();
  const freePlay = { edge: net.enterEdge, toasts: toasts.length };
  runConfig = { mode: 'race', mutators: [] }; player.car = car; toasts.length = 0;
  toggleCar();
  const inRace = { kept: player.car === car, toasts: toasts.length };
  net.authoritative = false; net.enterEdge = false; player.car = null; started = false;
  return { inShift, freePlay, inRace };
})()`);
ok(locked.inShift.kept && !locked.inShift.edge && locked.inShift.toasts.length === 1 && locked.inShift.toasts[0] === run("t('run.lockedIn')"), 'in a shift run the exit key keeps the player in the vehicle and explains why');
ok(locked.freePlay.edge === true && locked.freePlay.toasts === 0, 'outside a shift run the exit key still works');
ok(locked.inRace.kept && locked.inRace.toasts === 1, 'in a race the exit key keeps the player in the car');
resetRun('taxi');
const wreck = run(`(() => {
  endCalls.length = 0; shiftWreckFrames = 0;
  player.car = { x: player.x, y: player.y };
  for (let i = 0; i < SHIFT_WRECK_END_FRAMES * 2; i++) endShiftOnVehicleLoss();
  const whileDriving = endCalls.length;
  player.car = null;
  for (let i = 0; i < SHIFT_WRECK_END_FRAMES - 1; i++) endShiftOnVehicleLoss();
  const beforeEnd = endCalls.length;
  endShiftOnVehicleLoss();
  return { whileDriving, beforeEnd, calls: endCalls.slice() };
})()`);
ok(wreck.whileDriving === 0, 'no end while the player drives');
ok(wreck.beforeEnd === 0 && wreck.calls.join() === 'wrecked', 'losing the vehicle ends the run as wrecked after a short beat');
resetRun('trucker');
const explosiveLoss = run(`(() => {
  endCalls.length = 0; shiftWreckFrames = 0;
  const multiplayerState = MP; MP = null;
  const lorry = shiftVehicleFor('trucker', { x: player.x, y: player.y, angle: 0 });
  resetShiftVehicle(lorry); cars.push(lorry);
  player.car = lorry; lorry.driver = 'player';
  Object.assign(trucker, { phase: 'haul', cargo: 'explosive', integrity: 0 });
  loseTruckerCargo(lorry);
  for (let i = 0; i < SHIFT_WRECK_END_FRAMES; i++) endShiftOnVehicleLoss();
  MP = multiplayerState;
  return { exploded: lorry.exploded === true, seated: player.car !== null, calls: endCalls.slice(), waitCd: trucker.waitCd };
})()`);
ok(explosiveLoss.exploded && !explosiveLoss.seated, 'losing explosive cargo blows up the shift lorry');
ok(explosiveLoss.calls.join() === 'wrecked' && explosiveLoss.waitCd === 0, 'an explosive loss ends the trucker run as wrecked, with no next order');
for (const kind of ['dead', 'busted']) {
  resetRun('taxi');
  const down = run(`(() => {
    endCalls.length = 0; downT = 1; downKind = '${kind}';
    updateDown();
    return { calls: endCalls.slice(), downT };
  })()`);
  ok(down.calls.join() === kind && down.downT === 1, `a ${kind} player ends the shift run instead of respawning`);
}
const freePlayDown = run(`(() => {
  runConfig = null; endCalls.length = 0; downT = 1; downKind = 'dead';
  updateDown();
  return { calls: endCalls.length, downT };
})()`);
ok(freePlayDown.calls === 0 && freePlayDown.downT === 0, 'outside a shift run a downed player respawns');
for (const kind of ['dead', 'busted']) {
  const raceDown = run(`(() => {
    runConfig = { mode: 'race', mutators: [] }; endCalls.length = 0; endRaceCalls.length = 0; downT = 1; downKind = '${kind}';
    updateDown();
    return { race: endRaceCalls.slice(), game: endCalls.length, downT };
  })()`);
  ok(raceDown.race.join() === kind && raceDown.game === 0 && raceDown.downT === 1, `a ${kind} player ends the race as a DNF instead of respawning`);
}
const raceBurning = run(`(() => { runConfig = { mode: 'race', mutators: [] }; toasts.length = 0; igniteCar({ driver: 'player' }); return toasts[0]; })()`);
ok(raceBurning === run("t('run.burning')"), 'a burning race car warns that the race ends');
resetRun('taxi');
const burning = run(`(() => {
  toasts.length = 0;
  igniteCar({ driver: 'player' });
  runConfig = null;
  igniteCar({ driver: 'player' });
  return toasts.slice();
})()`);
ok(burning[0] === run("t('run.burning')") && burning[1] === run("t('veh.burning')"), 'a burning vehicle warns that the run ends, instead of saying to get out');
const gameplaySource = readGameplaySource();
ok(gameplaySource.includes('if (inShiftRun()) endShiftOnVehicleLoss();'), 'the main update checks for the lost vehicle in shift runs');

console.log('6) shift panel rows and launch');
run(`(() => {
  const makeElement = () => {
    const element = { className: '', textContent: '', title: '', children: [], attributes: {},
      append(...nodes) { this.children.push(...nodes); }, appendChild(node) { this.children.push(node); },
      setAttribute(name, value) { this.attributes[name] = value; } };
    element.classList = { add(name) { element.className += ' ' + name; } };
    return element;
  };
  makeIcon = (name, cls) => Object.assign(makeElement(), { kind: 'icon', name, cls });
  const registry = { '#shiftList': makeElement() };
  document = { createElement: makeElement, createElementNS: (namespace, tag) => makeElement() };
  globalRegistry = registry;
  $ = selector => registry[selector] || null;
  store.get = (key, fallback) => key === 'shiftBests'
    ? { taxi: { score: 6420, medal: 'silver', jobs: 9, rules: SHIFT_RULES_VERSION, date: 1 }, fire: { score: 900, medal: null, jobs: 3, rules: 1, date: 1 } }
    : fallback;
  renderShiftPanel();
  return true;
})()`);
const panel = run(`globalRegistry['#shiftList'].children.map(row => {
  const [icon, text, medals, go] = row.children;
  const [name, sub] = text.children;
  const [best, next] = sub.children;
  return {
    tag: row.className, icon: icon.name, iconClass: icon.cls, name: name.textContent, best: best.textContent, bestClass: best.className,
    bestTitle: best.title, next: next.textContent, medalCount: medals.attributes['aria-label'],
    medals: medals.children.map(medal => ({ name: medal.name, cls: medal.cls, tooltip: medal.children[0].textContent })),
    go: go.textContent, goClass: go.className,
  };
})`);
ok(panel.length === 6, 'six job rows');
ok(panel.every(row => row.tag === 'job' && row.goClass === 'job-go' && row.go === run("t('shift.start')")), 'each row is a job button with the start label');
ok(JSON.stringify(panel.map(row => row.icon)) === JSON.stringify(['taxi', 'pizza', 'ambulance', 'police-car', 'fire-truck', 'truck']) && panel.every(row => row.iconClass === 'job-ico'), 'job icons follow the sprite names');
ok(panel[0].name === run("t('shift.job.taxi')") && !/[\u{1F300}-\u{1FAFF}]/u.test(panel[0].name), 'job name has no emoji');
ok(panel[0].best === run("t('shift.best', { score: '6,420' })") && panel[0].best.includes('6,420') && panel[0].bestClass === 'job-best', `taxi shows its record (${panel[0].best})`);
ok(panel[0].next === run("t('shift.goal.gold', { score: '11,000' })") && panel[0].next.includes('11,000'), `taxi next goal is gold (${panel[0].next})`);
ok(JSON.stringify(panel[0].medals.map(medal => medal.name)) === JSON.stringify(['medal-fill', 'medal-fill', 'medal']), 'taxi earned bronze and silver, gold is an outline');
ok(panel[0].medals[2].cls.includes('missing') && panel[0].medals[2].tooltip === run("t('shift.medalAt.gold', { score: '11,000' })") && panel[0].medals[2].tooltip.includes('11,000'), 'missing gold medal tooltip carries its threshold');
ok(panel[0].medals[0].tooltip === run("t('shift.medalTaken.bronze')") && !panel[0].medals[0].cls.includes('missing'), 'earned medal tooltip says taken');
ok(panel[0].medalCount === run("t('shift.medalCount', { n: 2 })"), 'medals group carries the count label');
ok(panel[1].best === run("t('shift.noBest')") && panel[1].next === run("t('shift.goal.bronze', { score: '2,500' })"), 'job with no entry shows no record and the bronze goal');
ok(panel[1].medals.every(medal => medal.name === 'medal' && medal.cls.includes('missing')), 'no entry means three missing medals');
ok(panel[4].best.includes('900') && panel[4].bestClass.includes('old') && panel[4].bestTitle === run("t('shift.oldRules')"), 'old-rules record keeps its score with the old style and tooltip');
ok(panel[4].medals.every(medal => medal.name === 'medal') && panel[4].next === run("t('shift.goal.bronze', { score: '2,000' })"), 'old-rules record earns no medals and aims at bronze');
exec("store.get = (key, fallback) => key === 'shiftBests' ? { patrol: { score: 8900, medal: 'gold', jobs: 9, rules: SHIFT_RULES_VERSION, date: 1 } } : fallback; globalRegistry['#shiftList'].children = []; renderShiftPanel()");
const goldRow = run("globalRegistry['#shiftList'].children[3].children[1].children[1].children[1].textContent");
ok(goldRow === run("t('shift.goal.all')"), 'gold record shows all medals');
run("globalRegistry['#shiftList'].children[2].onclick()");
const launched = run('launched');
ok(launched.length === 1 && launched[0].mode === 'shift' && launched[0].job === 'ambulance' && launched[0].minutes === 5 && launched[0].roomCode === 'PSHIFT' && launched[0].mutators.length === 0, 'Start launches the shift run with no mutators');

console.log('6) personal bests');
exec(`
  var savedBests = {};
  store.get = (key, fallback) => key === 'shiftBests' ? savedBests : fallback;
  store.set = (key, value) => { if (key === 'shiftBests') savedBests = value; };
`);
const finishShift = (config, score, outcome = 'time') => run(`(() => {
  gameEvents.enabled = true;
  runConfig = Object.assign({ mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: [] }, ${JSON.stringify(config)});
  runState = { mode: 'shift', job: 'taxi', score: ${score}, jobsDone: 6, jobsFailed: 1, startFrame: 0, log: [], logTruncated: false, ended: false };
  shownResults = [];
  showRunResult = result => shownResults.push(result);
  finishRun('${outcome}');
  return { result: shownResults[0], bests: savedBests };
})()`);
exec('var shownResults = []');
let finished = finishShift({}, 6100);
ok(finished.bests.taxi && finished.bests.taxi.score === 6100 && finished.bests.taxi.medal === 'silver' && finished.bests.taxi.jobs === 6 && finished.bests.taxi.rules === run('SHIFT_RULES_VERSION') && Number.isFinite(finished.bests.taxi.date), 'first complete shift writes the best with score, medal, jobs, rules and date');
ok(finished.result.bestBefore === null && finished.result.newBest === true, 'first shift has no previous best');
finished = finishShift({}, 2400);
ok(finished.bests.taxi.score === 6100 && finished.bests.taxi.medal === 'silver' && finished.result.newBest === false && finished.result.bestBefore === 6100, 'a lower score keeps the stored best and medal');
finished = finishShift({}, 11600);
ok(finished.bests.taxi.score === 11600 && finished.bests.taxi.medal === 'gold' && finished.result.newBest === true, 'a higher score overwrites the best and raises the medal');
exec("savedBests.taxi.medal = 'gold'; savedBests.taxi.score = 3000");
finished = finishShift({}, 3200);
ok(finished.bests.taxi.score === 3200 && finished.bests.taxi.medal === 'gold', 'the best medal never downgrades when a higher score earns a lower medal');
finished = finishShift({}, 9000, 'quit');
ok(finished.bests.taxi.score === 3200 && finished.result.medal === null && finished.result.newBest === false, 'an abandoned shift records nothing');
for (const outcome of ['wrecked', 'dead', 'busted']) {
  finished = finishShift({}, 9000, outcome);
  ok(finished.result.titleKey === 'shift.' + outcome && finished.result.complete === false && finished.result.medal === null && finished.bests.taxi.score === 3200, `a shift ended as ${outcome} names the cause and records nothing`);
}
finished = finishShift({ mutators: ['fog'] }, 9000);
ok(finished.bests.taxi.score === 3200 && finished.result.newBest === false, 'a run with mutators writes no best');
exec(`savedBests = { taxi: { score: 9000, medal: 'gold', jobs: 20, rules: ${run('SHIFT_RULES_VERSION')} - 1, date: 1 } }`);
finished = finishShift({}, 500);
ok(finished.result.bestBefore === null && finished.result.newBest === true, 'an old-rules best is ignored for the delta and the new best');
ok(finished.bests.taxi.score === 500 && finished.bests.taxi.medal === null && finished.bests.taxi.rules === run('SHIFT_RULES_VERSION'), 'the first complete run under the current rules overwrites an old-rules best');
exec("savedBests = null");
ok(run("readShiftBests()") !== null && Object.keys(run('readShiftBests()')).length === 0, 'a corrupt stored value reads as no bests');

console.log('7) medals earned');
exec(`var savedBests = { taxi: { score: 4600, medal: 'gold', rules: ${run('SHIFT_RULES_VERSION')} }, pizza: { score: 3100, medal: 'silver', rules: ${run('SHIFT_RULES_VERSION')} }, ambulance: { score: 1600, medal: 'bronze', rules: 0 }, patrol: { score: 'x' }, fire: { score: 1300, medal: 'tin', rules: ${run('SHIFT_RULES_VERSION')} } }`);
ok(JSON.stringify(run("shiftEarnedMedals('taxi')")) === '["bronze","silver","gold"]', 'a gold best has earned all three medals');
ok(JSON.stringify(run("shiftEarnedMedals('pizza')")) === '["bronze","silver"]', 'a silver best has earned bronze and silver');
ok(JSON.stringify(run("shiftEarnedMedals('ambulance')")) === '[]', 'a best under old rules earns nothing');
ok(JSON.stringify(run("shiftEarnedMedals('patrol')")) === '[]', 'a bad score earns nothing');
ok(JSON.stringify(run("shiftEarnedMedals('fire')")) === '[]', 'an unknown medal earns nothing');
ok(JSON.stringify(run("shiftEarnedMedals('police')")) === '[]', 'a job without an entry earns nothing');
ok(JSON.stringify(run('shiftMedalTally()')) === '{"gold":1,"silver":2,"bronze":2}', 'the tally counts the jobs that earned each medal');
exec('savedBests = null');
ok(JSON.stringify(run('shiftMedalTally()')) === '{"gold":0,"silver":0,"bronze":0}', 'the tally is zero without bests');

console.log('medal track view');
{
  const view = run('medalTrackView({ bronze: 1500, silver: 3000, gold: 4500 }, 4720, 4340)');
  ok(view.end === 5625, 'the track ends at a quarter past gold');
  ok(JSON.stringify(view.ticks) === JSON.stringify([{ medal: 'bronze', at: 1500 / 5625 }, { medal: 'silver', at: 3000 / 5625 }, { medal: 'gold', at: 4500 / 5625 }]), 'ticks sit at each threshold over the end');
  ok(view.fill === 4720 / 5625 && view.previousAt === 4340 / 5625, 'fill follows the best and the marker the previous record');
  const empty = run('medalTrackView({ bronze: 1500, silver: 3000, gold: 4500 }, null, null)');
  ok(empty.fill === 0 && empty.previousAt === null && empty.end === 5625, 'no best gives an empty track without a marker');
  const beyond = run('medalTrackView({ bronze: 1500, silver: 3000, gold: 4500 }, 8000, 9000)');
  ok(beyond.end === 8000 && beyond.fill === 1 && beyond.previousAt === 1, 'a best past the headroom stretches the track and clamps the marker');
}

console.log('challenge run modes');
{
  for (const file of ['core/import-validators.js', 'challenges/challenge-def.js', 'challenges/challenge-results.js', 'challenges/challenge-run.js']) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
  const dailyConfig = { mode: 'daily', challengeId: 'daily:2026-12-04', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: ['glassCars'] };
  const challenge = run(`(() => {
    gameEvents.enabled = true;
    savedBests = {};
    runConfig = ${JSON.stringify(dailyConfig)};
    runState = { mode: 'daily', job: 'taxi', score: 0, jobsDone: 0, jobsFailed: 0, startFrame: 0, log: [], logTruncated: false, ended: false };
    const shiftRun = isShiftRun();
    gameEvents.emit('job:complete', ${JSON.stringify(taxiComplete)});
    const scored = runState.score;
    shownResults = [];
    showRunResult = result => shownResults.push(result);
    finishRun('time');
    return { shiftRun, scored, result: shownResults[0], bests: savedBests, hud: runModes.daily.hud(runState) };
  })()`);
  ok(challenge.shiftRun === true, 'a daily run counts as a shift-scored run');
  ok(challenge.scored === expectedPoints, 'daily job completions use shift scoring');
  ok(challenge.result.mode === 'daily' && challenge.result.titleKey === 'chal.done.daily' && challenge.result.complete === true
    && challenge.result.medal === run(`challengeMedal('taxi', ${expectedPoints}, 5)`) && challenge.result.bestBefore === null, 'the daily result keeps its mode and takes medal and best from the challenge layer');
  ok(Object.keys(challenge.bests).length === 0, 'a challenge run never writes shiftBests');
  ok(typeof challenge.hud === 'string' && challenge.hud.length > 0, 'the daily HUD reuses the shift HUD');
  ok(run("typeof runModes.weekly.start === 'function' && runModes.weekly.result === runModes.daily.result"), 'weekly shares the challenge mode');
  const abandoned = run(`(() => { runState.ended = false; shownResults = []; finishRun('quit'); return shownResults[0]; })()`);
  ok(abandoned.titleKey === 'shift.abandoned' && abandoned.complete === false, 'an abandoned challenge uses the shift abandoned title');
  const busted = run(`(() => { runState.ended = false; shownResults = []; finishRun('busted'); return shownResults[0]; })()`);
  ok(busted.titleKey === 'shift.busted' && busted.complete === false, 'a challenge ended by an arrest names the cause');
}

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
