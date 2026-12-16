import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const memoryStorage = new Map();
const context = vm.createContext(stubs.makeSimStubs('PSHIFT', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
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
  'runs/inmatch-run.js', 'ui/phone-result-card.js',
];
for (const file of jsFiles) vm.runInContext(fs.readFileSync(path.join(JS_DIR, file), 'utf8'), context, { filename: file });
const matchSource = fs.readFileSync(path.join(JS_DIR, 'ui/ui-match.js'), 'utf8').replace(/\r\n/g, '\n');
const endGameStart = matchSource.indexOf('function endGame(reason) {');
vm.runInContext(matchSource.slice(endGameStart, matchSource.indexOf('\n}\n', endGameStart) + 2), context, { filename: 'ui/ui-match.js' });
const extractFunction = (relativePath, signature, newName) => {
  const source = fs.readFileSync(path.join(JS_DIR, relativePath), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf(signature);
  const end = source.indexOf('\n}\n', start) + 2;
  return source.slice(start, end).replace(signature, newName || signature);
};
vm.runInContext(extractFunction('ui/ui-hud.js', 'function updateTimer() {'), context, { filename: 'ui/ui-hud.js' });
vm.runInContext(extractFunction('ui/ui-match.js', 'function togglePause() {'), context, { filename: 'ui/ui-match.js' });
const loopSource = fs.readFileSync(path.join(JS_DIR, 'gameplay/gameplay-loop.js'), 'utf8').replace(/\r\n/g, '\n');
const loopStart = loopSource.indexOf('function update() {');
const loopHead = loopSource.slice(loopStart, loopSource.indexOf('  if (authClient())', loopStart)) + '}';
vm.runInContext(loopHead.replace('function update() {', 'function updateMatchClock() {'), context, { filename: 'gameplay/gameplay-loop.js' });
const run = expr => vm.runInContext(expr, context);
const plain = value => JSON.parse(JSON.stringify(value));

run(`
  var missionsOn = true, calls = [], runResultShown = 0, scheduledTimers = [], sfx = { coin() {} };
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
  function armMissionForCar() { calls.push('arm'); }
  function updateMutatorBadges() {}
  function grantPistol() { calls.push('pistol'); }
  function statsTrack() {} function careerPlayFlush() {} function resetActionDock() {} function firstHintsHide() {}
  function engineGain() {} function saveScore() { return 1; } function showFreePlayResult() { calls.push('freePlayResult'); }
  function autosaveFreePlay() { calls.push('autosave'); }
  function showRunResult() { runResultShown++; }
  var endedEvents = [], missionEnds = [];
  gameEvents.on('run:end', payload => endedEvents.push(payload));
  gameEvents.on('phone:missionEnd', payload => missionEnds.push(payload));
  var makeMission = (job, index, day) => ({ id: 'call:' + day + ':' + index, index, day, job, minutes: 5, mutators: ['glassCars'] });
  var jobCar = job => ({ x: 100, y: 100, angle: 0, isTaxi: job === 'taxi', wasPolice: job === 'patrol', exploded: false });
  var beginCall = (job, index = 0, day = '2026-12-14') => {
    if (isInMatchRun()) abortInMatchRun();
    cars.length = 0; calls.length = 0; endedEvents.length = 0; missionEnds.length = 0; runResultShown = 0;
    started = true; paused = false; gameEvents.enabled = true; matchElapsedFrames = 600;
    wanted = 3; wantedHeat = 3.4; runConfig = null; runState = null;
    const car = jobCar(job);
    cars.push(car); player.car = car;
    startInMatchRun(makeMission(job, index, day), car);
    return car;
  };
  var storedProgress = day => readPhoneProgress(day);
  var captureSimInput = () => {};
  var currentPausePage = () => '';
  var pauseOverlay = makeElement();
  var makeDatasetElement = () => Object.assign(makeElement(), { dataset: {} });
  elements['#pause'] = makeDatasetElement();
  var releaseHeldInput = () => {};
  var renderPauseHeading = () => {};
`);

console.log('1) starting a call from free play');
const started = run(`(() => {
  const car = beginCall('taxi');
  return {
    mode: runConfig.mode, inMatch: isInMatchRun(), missionId: runConfig.missionId, job: runConfig.job, minutes: runConfig.minutes,
    onFoot: isOnFootTimedRun(), locked: isVehicleLockedRun(), wanted, wantedHeat, mutators: activeMutatorIds.slice(),
    ranked: rankedRunRequest(runConfig), runVehicle: car.runVehicle, jobVehicle: shiftJobVehicle === car, armed: calls.includes('arm'),
    missionsOn, started, eventsOn: gameEvents.enabled, runStateMode: runState.mode, deadline: inMatchDeadlineFrame - matchElapsedFrames,
  };
})()`);
ok(started.mode === 'call' && started.inMatch && started.missionId === 'call:2026-12-14:0', 'runConfig is a call run with the mission id');
ok(started.job === 'taxi' && started.minutes === 5 && started.runStateMode === 'call', 'job and minutes come from the mission');
ok(started.onFoot === true && started.locked === false, 'a non-patrol call lets the player leave the vehicle and is not vehicle locked');
ok(started.wanted === 0 && started.wantedHeat === 0, 'wanted level is cleared');
ok(JSON.stringify(started.mutators) === '["glassCars"]', 'the mission mutator is applied');
ok(started.ranked === null, 'a call never starts a ranked submit');
ok(started.runVehicle === true && started.jobVehicle === true && started.armed === true && started.missionsOn === true, 'the job vehicle is claimed and missions are armed');
ok(started.deadline === 5 * 3600, 'the deadline is five minutes of frames away');
ok(started.started === true && started.eventsOn === true, 'free play keeps running');
const patrolOnFoot = run(`(() => { beginCall('patrol'); const state = { onFoot: isOnFootTimedRun(), pistol: calls.includes('pistol') }; abortInMatchRun(); return state; })()`);
ok(patrolOnFoot.onFoot === false && patrolOnFoot.pistol === true, 'a patrol call is not on-foot timed and grants the pistol');

const countdown = run(`(() => {
  beginCall('taxi');
  const atStart = { text: $('#timer').textContent, hidden: $('#timer').classes.has('hidden') };
  matchElapsedFrames += 60 * 60; tickInMatchRun();
  const afterOneMinute = { text: $('#timer').textContent, low: $('#timer').classes.has('low') };
  matchElapsedFrames = inMatchDeadlineFrame - 30 * 60; tickInMatchRun();
  const lastHalfMinute = { text: $('#timer').textContent, low: $('#timer').classes.has('low') };
  abortInMatchRun();
  return { atStart, afterOneMinute, lastHalfMinute, hiddenAfter: $('#timer').classes.has('hidden') };
})()`);
ok(countdown.atStart.text === '⏱ 5:00' && countdown.atStart.hidden === false, 'the call shows the five minute countdown in the timer');
ok(countdown.afterOneMinute.text === '⏱ 4:00' && countdown.afterOneMinute.low === false, 'sixty seconds in, the countdown shows 4:00');
ok(countdown.lastHalfMinute.text === '⏱ 0:30' && countdown.lastHalfMinute.low === true, 'the last minute is flagged low');
ok(countdown.hiddenAfter === true, 'the timer is hidden again when the call ends');

console.log('2) the vehicle lost mid-call ends only the call');
const wrecked = run(`(() => {
  beginCall('taxi');
  endGame('wrecked');
  return {
    started, eventsOn: gameEvents.enabled, runConfig, runState, mutators: activeMutatorIds.length, runResultShown,
    done: storedProgress('2026-12-14').done, ended: endedEvents.length, endedComplete: endedEvents[0].complete, reasons: missionEnds.map(end => end.reason),
    cardHidden: $('#phoneResult').classes.has('hidden'), cardTitle: $('#phoneResultTitle').textContent,
    jobVehicle: shiftJobVehicle, shiftHudHidden: $('#shiftHud').classes.has('hidden'),
  };
})()`);
ok(wrecked.started === true && wrecked.eventsOn === true, 'started and game events stay on');
ok(wrecked.runConfig === null && wrecked.runState === null && wrecked.mutators === 0, 'run state and mutators are reset');
ok(wrecked.runResultShown === 0, 'the full-screen result panel is not shown');
ok(wrecked.done.length === 0, 'a failed call writes no progress');
ok(wrecked.ended === 1 && wrecked.endedComplete === false && JSON.stringify(wrecked.reasons) === '["wrecked"]', 'run:end and phone:missionEnd fire once with the reason');
ok(wrecked.cardHidden === false && wrecked.cardTitle.includes('run over'), 'the small card explains the early end');
ok(wrecked.jobVehicle === null && wrecked.shiftHudHidden === true, 'the vehicle lock and the shift hud are released');

console.log('3) the deadline completes the call');
const completed = run(`(() => {
  const car = beginCall('pizza', 1);
  runState.score = 4000; runState.jobsDone = 3; runState.jobsFailed = 1;
  matchElapsedFrames = inMatchDeadlineFrame - 1; tickInMatchRun();
  const early = { done: storedProgress('2026-12-14').done.length, config: !!runConfig };
  matchElapsedFrames = inMatchDeadlineFrame; tickInMatchRun(); tickInMatchRun();
  const progress = storedProgress('2026-12-14');
  return {
    early, done: progress.done, best: progress.bests[1], ended: endedEvents.length, mode: endedEvents[0].mode, complete: endedEvents[0].complete,
    medal: endedEvents[0].medal, newBest: endedEvents[0].newBest, jobsDone: endedEvents[0].jobsDone, reasons: missionEnds.map(end => end.reason),
    cardHidden: $('#phoneResult').classes.has('hidden'), score: $('#phoneResultScore').textContent, jobs: $('#phoneResultJobs').textContent,
    bestLine: $('#phoneResultBest').textContent, title: $('#phoneResultTitle').textContent, runResultShown, runVehicle: car.runVehicle,
    started, eventsOn: gameEvents.enabled, runConfig, hideTimer: scheduledTimers[scheduledTimers.length - 1].delay,
  };
})()`);
ok(completed.early.done === 0 && completed.early.config === true, 'one frame before the deadline nothing ends');
ok(JSON.stringify(plain(completed.done)) === '[1]' && completed.best === 4000, 'the deadline records the mission as done with its score');
ok(completed.ended === 1 && completed.mode === 'call' && completed.complete === true && completed.jobsDone === 3, 'run:end is emitted once with mode call');
ok(completed.medal !== null && completed.newBest === true, 'a completed call carries a medal and a new best');
ok(JSON.stringify(completed.reasons) === '["time"]', 'phone:missionEnd reports time');
ok(completed.cardHidden === false && completed.score.includes('4,000') && completed.jobs === 'Jobs ✓ 3   ✗ 1', 'the card shows medal, score and jobs');
ok(completed.bestLine === 'New best' && completed.title === 'Call completed', 'the card shows the best line and title');
ok(completed.hideTimer === 8000, 'the card auto-hides after 8 seconds');
ok(completed.runResultShown === 0 && completed.started === true && completed.eventsOn === true && completed.runConfig === null, 'free play continues without a result panel');
ok(completed.runVehicle === false, 'the job vehicle is released');

console.log('4) card tap and timer hide it');
const hidden = run(`(() => {
  const card = $('#phoneResult');
  card.onclick();
  const afterTap = card.classes.has('hidden');
  card.classes.delete('hidden');
  scheduledTimers[scheduledTimers.length - 1].callback();
  return { afterTap, afterTimer: card.classes.has('hidden') };
})()`);
ok(hidden.afterTap === true && hidden.afterTimer === true, 'tapping or waiting hides the card');

console.log('5) a second completion keeps the best score');
const second = run(`(() => {
  beginCall('pizza', 1);
  runState.score = 1000;
  matchElapsedFrames = inMatchDeadlineFrame; tickInMatchRun();
  const progress = storedProgress('2026-12-14');
  return { best: progress.bests[1], newBest: endedEvents[0].newBest, bestBefore: endedEvents[0].bestBefore, bestLine: $('#phoneResultBest').textContent };
})()`);
ok(second.best === 4000 && second.newBest === false && second.bestBefore === 4000, 'a lower score does not replace the best');
ok(second.bestLine === 'Best 4,000', 'the card shows the local best');

console.log('6) quitting aborts the call, then the normal quit runs');
const quit = run(`(() => {
  beginCall('ambulance', 2);
  runState.score = 900;
  endGame('quit');
  return {
    started, autosaved: calls.includes('autosave'), freePlayResult: calls.includes('freePlayResult'), runConfig, runState, mutators: activeMutatorIds.length,
    ended: endedEvents.length, reasons: missionEnds.map(end => end.reason), done: storedProgress('2026-12-14').done.includes(2),
  };
})()`);
ok(quit.started === false && quit.autosaved === true && quit.freePlayResult === true, 'the normal quit path runs and autosaves free play');
ok(quit.runConfig === null && quit.runState === null && quit.mutators === 0, 'the call is gone after quit');
ok(quit.ended === 0 && JSON.stringify(quit.reasons) === '["cancel"]' && quit.done === false, 'abort emits no run:end, only a cancel, and writes no progress');

console.log('7) reload mid-call loses nothing');
const reloaded = run(`(() => {
  beginCall('fire', 0);
  runState.score = 700;
  return storedProgress('2026-12-14').done.includes(0);
})()`);
ok(reloaded === false, 'progress is written only at finish');

console.log('8) missions switch is restored');
const missionsSwitch = run(`(() => {
  beginCall('taxi', 0); abortInMatchRun();
  missionsOn = false;
  beginCall('taxi', 0); missionsOn = false;
  const during = missionsOn;
  matchElapsedFrames = inMatchDeadlineFrame; tickInMatchRun();
  return { during, after: missionsOn };
})()`);
ok(missionsSwitch.after === false, 'missionsOn is false again after finish when it was false before');
const missionsKept = run(`(() => { missionsOn = true; beginCall('taxi', 0); abortInMatchRun(); return missionsOn; })()`);
ok(missionsKept === true, 'missionsOn stays true after abort when it was true before');

console.log('9) day rollover keeps the acceptance day');
const rollover = run(`(() => {
  const nextDayMs = Date.UTC(2026, 11, 21, 0, 5);
  beginCall('taxi', 1, '2026-12-20');
  runState.score = 2500;
  matchElapsedFrames = inMatchDeadlineFrame; tickInMatchRun();
  return {
    todayDone: storedProgress(phoneDayId(nextDayMs)).done.length, acceptedDay: storedProgress('2026-12-20').done.includes(1),
    acceptedBest: storedProgress('2026-12-20').bests[1],
  };
})()`);
ok(rollover.acceptedDay === true && rollover.acceptedBest === 2500, 'the mission is credited to the day it was accepted');
ok(rollover.todayDone === 0, 'the new UTC day starts with no missions done');

console.log('9b) a call leaves free-play progress and mutators untouched');
const progressScenario = finishCall => run(`(() => {
  applyMutators(['crowds', 'tightClock']);
  taxi.rides = 7; pizza.jobs = 5; rescue.jobs = 4; firejob.jobs = 3; patrol.arrests = 6; trucker.deliveries = 8;
  const counters = () => [taxi.rides, pizza.jobs, rescue.jobs, firejob.jobs, patrol.arrests, trucker.deliveries];
  const levels = () => [jobLevel(taxi.rides), jobLevel(pizza.jobs), jobLevel(rescue.jobs), jobLevel(firejob.jobs), jobLevel(patrol.arrests), jobLevel(trucker.deliveries)];
  const before = { counters: counters(), levels: levels(), mutators: activeMutatorIds.slice(), tuning: TUNING.civilianCap };
  beginCall('taxi');
  const during = { counters: counters(), mutators: activeMutatorIds.slice() };
  taxi.rides = 2; pizza.jobs = 1; trucker.deliveries = 1;
  ${finishCall}
  const after = { counters: counters(), levels: levels(), mutators: activeMutatorIds.slice(), tuning: TUNING.civilianCap };
  resetMutators();
  return { before, during, after };
})()`);
for (const [label, finishCall] of [
  ['finishing by time', 'runState.score = 500; matchElapsedFrames = inMatchDeadlineFrame; tickInMatchRun();'],
  ['aborting', 'abortInMatchRun();'],
  ['quitting', "endGame('quit');"],
]) {
  const scenario = progressScenario(finishCall);
  ok(scenario.during.counters.slice(2).every(value => value === 0) && JSON.stringify(scenario.during.mutators) === '["glassCars"]', `${label}: the call runs on its own counters and mutator`);
  ok(JSON.stringify(scenario.after.counters) === JSON.stringify(scenario.before.counters) && JSON.stringify(scenario.after.levels) === JSON.stringify(scenario.before.levels), `${label}: totals and ladder levels are restored`);
  ok(JSON.stringify(scenario.after.mutators) === JSON.stringify(scenario.before.mutators) && scenario.after.tuning === scenario.before.tuning, `${label}: the free-play mutators and tuning are restored`);
}
const savedWhileQuitting = run(`(() => {
  applyMutators(['crowds']); taxi.rides = 9;
  beginCall('pizza');
  let captured = null;
  autosaveFreePlay = () => { captured = { rides: taxi.rides, mutators: activeMutatorIds.slice() }; };
  endGame('quit');
  resetMutators();
  return captured;
})()`);
ok(savedWhileQuitting.rides === 9 && JSON.stringify(savedWhileQuitting.mutators) === '["crowds"]', 'the quit autosave already sees the restored progress');

console.log('9c) the match timer stays out of a call');
const matchTimer = run(`(() => {
  gameMinutes = 1; timeLeft = 5;
  beginCall('taxi');
  for (let tick = 0; tick < 10; tick++) updateMatchClock();
  const during = { timeLeft, callAlive: isInMatchRun(), ended: endedEvents.length, ranOut: calls.includes('freePlayResult'), text: $('#timer').textContent };
  matchElapsedFrames = inMatchDeadlineFrame; tickInMatchRun();
  const afterCall = { hidden: $('#timer').classes.has('hidden'), text: $('#timer').textContent, timeLeft };
  timeLeft = 1; updateMatchClock();
  const matchEnds = calls.includes('freePlayResult');
  gameMinutes = 0;
  return { during, afterCall, matchEnds };
})()`);
ok(matchTimer.during.timeLeft === 5 && matchTimer.during.callAlive && matchTimer.during.ended === 0 && !matchTimer.during.ranOut, 'the match clock neither counts down nor ends the call');
ok(/^⏱ [45]:\d\d$/.test(matchTimer.during.text), 'the timer shows the call countdown during the call');
ok(matchTimer.afterCall.hidden === false && matchTimer.afterCall.text === '⏱ 0:01', 'the match timer display is back after the call');
ok(matchTimer.matchEnds === true, 'the match timer ends the match normally once the call is over');

console.log('9d) the pause quit label');
const quitLabels = run(`(() => {
  const labelFor = () => { started = true; paused = false; togglePause(); return $('#quitBtn').textContent; };
  beginCall('taxi');
  const inCall = labelFor();
  abortInMatchRun();
  runConfig = { mode: 'shift' };
  const inShift = labelFor();
  runConfig = null;
  const inFreePlay = labelFor();
  return { inCall, inShift, inFreePlay, pause: t('pause.quit'), shift: t('shift.quit') };
})()`);
ok(quitLabels.inCall === quitLabels.pause && quitLabels.inFreePlay === quitLabels.pause, 'a call and free play show the end-and-save label');
ok(quitLabels.inShift === quitLabels.shift && quitLabels.shift !== quitLabels.pause, 'a shift run keeps its own quit label');

console.log('10) the loop tick and the xp table');
ok(/typeof tickInMatchRun === 'function'\) tickInMatchRun\(\)/.test(loopSource), 'the sim loop ticks the in-match run behind a typeof guard');
const rankSource = fs.readFileSync(path.join(JS_DIR, 'ui/rank.js'), 'utf8');
ok(/call: 50/.test(rankSource), 'a completed call grants base xp 50');
const html = fs.readFileSync(path.join(JS_DIR, '..', 'index.html'), 'utf8');
const tags = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]);
ok(tags.indexOf('js/runs/inmatch-run.js') === tags.indexOf('js/challenges/challenge-run.js') + 1, 'inmatch-run.js loads right after challenge-run.js');
ok(tags.indexOf('js/challenges/phone-progress.js') < tags.indexOf('js/runs/inmatch-run.js'), 'phone progress loads before the in-match run');
ok(html.includes('id="phoneResult"'), 'the result card markup is in the page');
const cssTop = selector => Number(new RegExp(selector + ' \\{[^}]*?\\btop:(\\d+)px').exec(html)[1]);
ok(cssTop('#phoneResult') >= cssTop('#toast') + 44, 'the desktop result card sits below the toast');
ok(/body\.touch #phoneCall, body\.touch #phoneResult \{ top:34vh;/.test(html), 'the touch layout still places the card by viewport height');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
