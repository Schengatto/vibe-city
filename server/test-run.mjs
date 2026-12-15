import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUiSource, extractTopLevel } from './render-test-kit.mjs';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const read = file => fs.readFileSync(path.join(jsDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function makeContext() {
  const context = vm.createContext({ console });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var playerName = 'Ada';
    var LANG = 'en';
    var location = { hash: '', reloads: 0, reload() { this.reloads++; } };
    var store = { data: {}, set(key, value) { this.data[key] = value; } };
    var elements = {};
    var $ = selector => elements[selector] || null;
    var t = key => key;
    var ACTIVE_ARENA_ID = null;
    var IS_ISLAND = false;
    var islandMakeSeedNonce = () => 'unused';
    var ARENA_ROOM_HASH_KEY = 'arena';
    var renderWhatNext = () => {};
    var spExtraModesOn = () => true;
  `, context);
  vm.runInContext(extractTopLevel(read('core/storage-move.js'), 'hashWithout') + '\n' + read('arena/arena-room.js'), context);
  for (const file of ['core/game-events.js', 'missions/job-score.js', 'runs/run.js', 'ui/board-tabs.js', 'ui/result-screen.js']) vm.runInContext(read(file), context, { filename: file });
  return context;
}
const evaluate = (context, source) => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));

console.log('1) defaults');
let context = makeContext();
ok(evaluate(context, 'runConfig') === null && evaluate(context, 'runState') === null, 'runConfig and runState start as null');
ok(evaluate(context, 'runScoreMultiplier({ job: "taxi" })') === 1, 'runScoreMultiplier() defaults to 1');
ok(evaluate(context, 'runShareHandler') === null, 'runShareHandler defaults to null');
ok(evaluate(context, 'RUN_LOG_MAX') === 600 && evaluate(context, 'RUN_LOG_DAMAGE_MIN') === 4, 'log constants');
vm.runInContext('startRun()', context);
ok(evaluate(context, 'runState') === null, 'startRun without a runConfig does nothing');

console.log('1b) localized score format');
context = makeContext();
const formatWith = (lang, value) => { vm.runInContext(`LANG = '${lang}'`, context); return evaluate(context, `formatRunScore(${value})`); };
ok(formatWith('it', 1380) === '1.380', 'it groups four digits with a dot');
ok(formatWith('it', 4210) === '4.210', 'it 4210');
ok(formatWith('it', 999) === '999', 'it leaves three digits alone');
ok(formatWith('it', 1234567) === '1.234.567', 'it groups every thousand');
ok(formatWith('it', -590) === '-590', 'it keeps the leading minus');
ok(formatWith('it', 12.6) === '13', 'it rounds before grouping');
ok(formatWith('en', 4210) === '4,210', 'en groups with a comma');
ok(formatWith('en', -1234.4) === '-1,234', 'en negative rounds and groups');
ok(formatWith('fr', 4210) === '4,210', 'unknown language falls back to the comma');
ok(formatWith('it', 4720) === '4.720' && formatWith('en', 4720) === '4,720', 'a 4720 record reads 4.720 in it and 4,720 in en');
vm.runInContext("LANG = 'en'", context);

console.log('2) launchRun');
context = makeContext();
const launch = evaluate(context, `(() => {
  launchRun({ mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT' });
  return { intent: store.data.spIntent, hash: location.hash, reloads: location.reloads };
})()`);
ok(launch.intent.code === 'PSHIFT' && launch.intent.mins === 5 && launch.intent.violence === true && launch.intent.name === 'Ada', 'spIntent carries code, mins, violence and name');
ok(launch.intent.runConfig.job === 'taxi' && launch.hash === 'room=PSHIFT' && launch.reloads === 1, 'runConfig travels in the intent, hash set, page reloaded');
const unarmedIntent = evaluate(context, `(() => {
  launchRun({ mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', violence: false });
  return store.data.spIntent;
})()`);
ok(unarmedIntent.violence === false, 'launchRun with violence: false stores spIntent.violence === false');

console.log('3) startRun and the run log');
context = makeContext();
const started = evaluate(context, `(() => {
  const order = [];
  const modeCalls = [];
  runModes.shift = { start(config) { modeCalls.push(config.job); order.push('mode.start'); }, result() {}, hud() {} };
  globalThis.resetJobRandom = () => order.push('reset');
  globalThis.resetSimRandom = () => order.push('sim-reset');
  gameEvents.on('run:start', () => order.push('run:start'));
  gameEvents.enabled = true;
  matchElapsedFrames = 90;
  runConfig = { mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT', mutators: ['m1'] };
  startRun();
  return { order, modeCalls, state: { ...runState, log: undefined }, first: runState.log[0] };
})()`);
ok(started.order.join(',') === 'reset,sim-reset,run:start,mode.start', `resetJobRandom, resetSimRandom, then run:start, then the mode start (${started.order.join(',')})`);
ok(started.state.mode === 'shift' && started.state.job === 'taxi' && started.state.score === 0 && started.state.jobsDone === 0
  && started.state.jobsFailed === 0 && started.state.startFrame === 90 && started.state.logTruncated === false && started.state.ended === false, 'runState shape');
ok(started.first.type === 'run:start' && started.first.rules === 4 && started.first.frame === 90 && started.first.mutators.join() === 'm1', 'run:start is logged with rules, frame and mutators');

const filtered = evaluate(context, `(() => {
  gameEvents.emit('job:start', { job: 'taxi', x: 1, y: 2, pay: 45, timerTotal: 800 });
  gameEvents.emit('kill', { victimKind: 'civ' });
  gameEvents.emit('vehicle:damage', { amount: 3.9, vehicleKind: 'car' });
  gameEvents.emit('vehicle:damage', { amount: 4, vehicleKind: 'car' });
  gameEvents.emit('wanted:change', { from: 0, to: 1 });
  return runState.log.map(entry => entry.type);
})()`);
ok(filtered.join(',') === 'run:start,job:start,vehicle:damage,wanted:change', `logged types only, damage under 4 and kill dropped (${filtered.join(',')})`);
ok(evaluate(context, 'runState.log[1]') .pay === 45, 'log entries are flat {type, frame, ...payload}');

const capped = evaluate(context, `(() => {
  for (let i = 0; i < 700; i++) gameEvents.emit('wanted:change', { from: 0, to: 1 });
  return { length: runState.log.length, truncated: runState.logTruncated };
})()`);
ok(capped.length === 600 && capped.truncated === true, `log stops at 600 and sets logTruncated (${capped.length}, ${capped.truncated})`);

context = makeContext();
const noRun = evaluate(context, `(() => {
  gameEvents.enabled = true;
  gameEvents.emit('job:start', {});
  return runState;
})()`);
ok(noRun === null, 'events outside a run create no log');

console.log('4) finishRun');
context = makeContext();
const finished = evaluate(context, `(() => {
  const resultCalls = [], shown = [], ended = [];
  runModes.shift = {
    start() {},
    result(state, outcome) { resultCalls.push(outcome); return { mode: state.mode, job: state.job, titleKey: 'shift.done', score: 100, medal: null, bestBefore: null, newBest: false, complete: outcome === 'time', stats: [] }; },
  };
  globalThis.showRunResult = result => shown.push(result);
  gameEvents.on('run:end', event => ended.push(event));
  gameEvents.enabled = true;
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', target: { score: 100, from: 'friend' } };
  startRun();
  runState.jobsDone = 3; runState.jobsFailed = 1;
  finishRun('time');
  finishRun('quit');
  gameEvents.enabled = true;
  return { resultCalls, shown, ended, lastLogType: runState.log[runState.log.length - 1].type, stateEnded: runState.ended };
})()`);
ok(finished.resultCalls.join() === 'time' && finished.shown.length === 1, 'result is built and shown once, a second finishRun is ignored');
ok(finished.ended.length === 1 && finished.ended[0].jobsDone === 3 && finished.ended[0].jobsFailed === 1 && finished.ended[0].complete === true
  && finished.ended[0].mode === 'shift' && finished.ended[0].score === 100 && 'newBest' in finished.ended[0] && 'bestBefore' in finished.ended[0], 'run:end emitted once with the run summary');
ok(finished.lastLogType === 'run:end' && finished.stateEnded === true, 'run:end is the last log entry and the run is marked ended');
ok(finished.shown[0].target.score === 100 && finished.shown[0].target.from === 'friend' && finished.shown[0].target.beaten === false, 'a tie does not beat the target');

console.log('4a) input recording lifecycle');
const recordingRun = (mode, startFrame) => {
  const runContext = makeContext();
  return evaluate(runContext, `(() => {
    const calls = [];
    Object.assign(globalThis, { vw: 800, vh: 600, usingTouch: true });
    globalThis.startInputRecording = options => calls.push({ start: options });
    globalThis.stopInputRecording = () => { calls.push('stop'); return calls.some(call => call.start) ? { records: [], ticks: 7 } : null; };
    globalThis.showRunResult = () => {};
    let replayAtEnd;
    gameEvents.enabled = true;
    gameEvents.on('run:end', () => { replayAtEnd = runState.replay; });
    matchElapsedFrames = ${startFrame};
    runConfig = { mode: '${mode}', job: 'taxi', roomCode: 'PREC' };
    startRun();
    finishRun('time');
    return { calls, replayAtEnd };
  })()`);
};
const rankedRecording = recordingRun('shift', 0);
ok(JSON.stringify(rankedRecording.calls[0]) === '{"start":{"view":[800,600],"touch":true}}', 'a ranked run from a fresh boot starts recording with the view and touch mode');
ok(rankedRecording.replayAtEnd && rankedRecording.replayAtEnd.ticks === 7, 'the recording is closed into runState.replay before run:end');
ok(recordingRun('daily', 0).calls[0].start && recordingRun('weekly', 0).calls[0].start, 'daily and weekly runs are recorded');
ok(!recordingRun('race', 0).calls.some(call => call.start) && recordingRun('race', 0).replayAtEnd === null, 'a race run is not recorded');
ok(!recordingRun('shift', 120).calls.some(call => call.start), 'a run that does not start at frame 0 is not recorded');

const busAfter = evaluate(context, `(() => { gameEvents.enabled = true; finishRun('quit'); return gameEvents.enabled; })()`);
ok(busAfter === true, 'a finished run is not finished twice');

const disabledAfter = evaluate(makeContext(), `(() => {
  runModes.shift = { start() {}, result: state => ({ mode: state.mode, job: state.job, score: 5, complete: false }) };
  gameEvents.enabled = true;
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' };
  startRun();
  finishRun('quit');
  return gameEvents.enabled;
})()`);
ok(disabledAfter === false, 'finishRun disables the bus');

const targets = evaluate(makeContext(), `(() => {
  runModes.shift = { start() {}, result: () => ({ mode: 'shift', job: 'taxi', score: 101, complete: true }) };
  const shown = [];
  globalThis.showRunResult = result => shown.push(result);
  gameEvents.enabled = true;
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', target: { score: 100, from: 'daily' } };
  startRun();
  finishRun('time');
  gameEvents.enabled = true;
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' };
  startRun();
  finishRun('time');
  return shown.map(result => result.target);
})()`);
ok(targets[0].beaten === true && targets[0].tie === false && targets[1] === null, 'beaten when the score is higher; target is null without a target');

const tieRun = evaluate(makeContext(), `(() => {
  t = key => key + '!';
  runModes.shift = { start() {}, result: (state, outcome) => ({ mode: 'shift', job: 'taxi', score: 100, complete: outcome === 'time' }) };
  const shown = [];
  globalThis.showRunResult = result => shown.push(result);
  for (const outcome of ['time', 'quit']) {
    gameEvents.enabled = true;
    runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', target: { score: 100, from: 'daily' } };
    startRun();
    finishRun(outcome);
  }
  return { equal: shown[0].target, quitEqual: shown[1].target, lines: [runTargetLine(shown[0].target, 'shift'), runTargetLine({ score: 5, from: 'A', beaten: true, tie: false }, 'shift'), runTargetLine({ score: 5, from: 'A', beaten: false, tie: false }, 'shift'), runTargetLine(null, 'shift')] };
})()`);
ok(tieRun.equal.tie === true && tieRun.equal.beaten === false, 'an equal score is a tie and not beaten');
ok(tieRun.quitEqual.tie === true, 'finishRun marks an equal score as a tie for a higher-is-better mode');
ok(tieRun.lines[0] === 'ch.targetTie!' && tieRun.lines[1] === 'ch.targetBeaten!' && tieRun.lines[2] === 'ch.targetMissed!' && tieRun.lines[3] === '', 'runTargetLine picks tie, beaten, missed and an empty line without a target');

const lowerRuns = evaluate(makeContext(), `(() => {
  const outcomes = { fast: { score: 90000, complete: true }, slow: { score: 110000, complete: true }, dnf: { score: 30000, complete: false } };
  runModes.timed = {
    lowerIsBetter: true, start() {},
    result: (state, outcome) => Object.assign({ mode: 'timed', job: null, bestBefore: 100000, newBest: outcomes[outcome].complete && runBeats('timed', outcomes[outcome].score, 100000) }, outcomes[outcome]),
  };
  const shown = [];
  globalThis.showRunResult = result => shown.push(result);
  for (const outcome of Object.keys(outcomes)) {
    gameEvents.enabled = true;
    runConfig = { mode: 'timed', roomCode: 'PRACE1', target: { score: 100000, from: 'Bo' } };
    startRun();
    finishRun(outcome);
  }
  return {
    results: shown.map(result => ({ beaten: result.target.beaten, newBest: result.newBest, line: runBestLine(result) })),
    shiftHigherWins: runBeats('shift', 101, 100) && !runBeats('shift', 99, 100),
  };
})()`);
ok(lowerRuns.results[0].newBest === true && lowerRuns.results[0].beaten === true && lowerRuns.results[0].line.includes('(−10,000)'), 'lowerIsBetter: a faster time is a new best with a negative delta and beats a higher target');
ok(lowerRuns.results[1].newBest === false && lowerRuns.results[1].beaten === false, 'lowerIsBetter: a slower time is not a best and misses the target');
ok(lowerRuns.results[2].beaten === false && lowerRuns.results[2].line === '', 'lowerIsBetter: a DNF never beats the target and has no best line');
ok(lowerRuns.shiftHigherWins, 'higher score still wins for modes without lowerIsBetter');

console.log('5) results screen and unregistered modes');
const resultScreenSetup = `
  const makeElement = () => {
    const classes = new Set();
    const element = {
      ownText: '', onclick: null, children: [], className: '', attributes: {},
      get textContent() { return this.ownText + this.children.map(child => child.textContent).join(''); },
      set textContent(value) { this.ownText = String(value); this.children = []; },
      append(...nodes) { this.children.push(...nodes); }, appendChild(node) { this.children.push(node); },
      setAttribute(name, value) { this.attributes[name] = String(value); },
    };
    element.classList = { add: name => classes.add(name), remove: name => classes.delete(name), toggle: (name, force) => (force ? classes.add(name) : classes.delete(name)), contains: name => classes.has(name) };
    return element;
  };
  document = { createElement: makeElement };
  makeIcon = (name, className) => ({ textContent: '', icon: name, iconClass: className || '' });
  const resultIds = ['#runResultPanel', '#runResultTitle', '#runResultScore', '#runResultUnit', '#runResultMedal', '#runResultTrack', '#runResultBest', '#runResultTarget', '#runResultSub', '#runResultRows',
    '#runResultStats', '#runResultMutators', '#runResultMutatorChips', '#runResultNote', '#runRetry', '#runShare', '#runBoard', '#runMenu', '#shiftHud'];
  for (const id of resultIds) elements[id] = makeElement();
  for (const id of ['#runResultPanel', '#runResultUnit', '#runResultTrack', '#runResultBest', '#runResultTarget', '#runResultSub', '#runResultRows', '#runResultMutators', '#runResultNote', '#runShare']) elements[id].classList.add('hidden');
  const isHidden = id => elements[id].classList.contains('hidden');
  const panelState = () => ({
    title: elements['#runResultTitle'].textContent, titleIcon: elements['#runResultTitle'].children[0].icon,
    score: elements['#runResultScore'].textContent, unit: elements['#runResultUnit'].textContent, unitHidden: isHidden('#runResultUnit'),
    medal: elements['#runResultMedal'].textContent, medalIcon: elements['#runResultMedal'].children[0].icon + ' ' + elements['#runResultMedal'].children[0].iconClass,
    medalMissing: elements['#runResultMedal'].children[1].className === 'none',
    track: elements['#runResultTrack'].children.map(child => child.trackOf), trackHidden: isHidden('#runResultTrack'),
    best: elements['#runResultBest'].textContent, bestHidden: isHidden('#runResultBest'),
    target: elements['#runResultTarget'].textContent, targetHidden: isHidden('#runResultTarget'),
    sub: elements['#runResultSub'].textContent, subHidden: isHidden('#runResultSub'),
    rows: elements['#runResultRows'].children.flatMap(table => table.children[1].children.map(row => row.className + ':' + row.children.map(cell => cell.textContent).join('|'))), rowsHidden: isHidden('#runResultRows'),
    stats: elements['#runResultStats'].children.map(row => row.children.map(cell => cell.textContent)),
    mutators: elements['#runResultMutatorChips'].children.map(chip => chip.className + ':' + chip.textContent), mutatorsHidden: isHidden('#runResultMutators'),
    note: elements['#runResultNote'].textContent, noteHidden: isHidden('#runResultNote'),
    shareHidden: isHidden('#runShare'), panelHidden: isHidden('#runResultPanel'), hudHidden: isHidden('#shiftHud'),
  });
`;
const shownResult = evaluate(makeContext(), `(() => {
  ${resultScreenSetup}
  const calls = [];
  t = (key, params) => (params && !key.startsWith('ch.') ? key + '|' + Object.values(params).join('|') : key);
  launchRun = config => calls.push(['launch', config.job]);
  gameEvents.enabled = true;
  runModes.shift = { resultIcon: result => 'icon-' + result.job, resultTrack: result => ({ textContent: '', trackOf: result.job + ':' + result.score + ':' + result.bestBefore }) };
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' };
  const complete = { mode: 'shift', job: 'taxi', titleKey: 'shift.done', score: 4210, medal: 'silver', bestBefore: 3590, newBest: true, complete: true, stats: [{ key: 'shift.jobsDone', value: 14 }, { key: 'shift.jobsFailed', value: 2 }], target: null };
  showRunResult(complete);
  const newBest = panelState();
  elements['#runRetry'].onclick(); elements['#runMenu'].onclick();
  showRunResult({ ...complete, score: 3000, medal: 'bronze', newBest: false, target: { score: 2500, from: 'Marco', beaten: true } });
  const behind = panelState();
  showRunResult({ ...complete, bestBefore: null });
  const first = panelState();
  showRunResult({ ...complete, titleKey: 'shift.abandoned', medal: null, complete: false, newBest: false });
  const quit = panelState();
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT', mutators: ['lowGravity', 'rain'] };
  showRunResult({ ...complete, newBest: false });
  const withMutators = panelState();
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' };
  runModes.shift = {};
  showRunResult(complete);
  const noTrack = panelState();
  runShareHandler = () => null;
  showRunResult(complete);
  const nullHandlerHides = panelState().shareHidden && elements['#runShare'].onclick === null;
  runShareHandler = result => () => calls.push(['share', result.score]);
  showRunResult(complete);
  elements['#runShare'].onclick();
  return { newBest, behind, first, quit, withMutators, noTrack, withShare: panelState(), nullHandlerHides, calls, reloads: location.reloads };
})()`);
ok(shownResult.newBest.title === 'shift.done|shift.job.taxi' && shownResult.newBest.titleIcon === 'icon-taxi', 'title: the mode icon and the job-named copy');
ok(shownResult.newBest.score === '4,210' && shownResult.newBest.unit === 'result.points' && !shownResult.newBest.unitHidden, 'score is a plain localized number with its unit');
ok(shownResult.newBest.medal === 'shift.medal.silver' && shownResult.newBest.medalIcon === 'medal-fill medal silver' && !shownResult.newBest.medalMissing, 'medal badge: filled icon in the medal colour and the medal word');
ok(JSON.stringify(shownResult.newBest.track) === '["taxi:4210:3590"]' && !shownResult.newBest.trackHidden, 'the mode builds the medal track from the score and the previous best');
ok(shownResult.newBest.best === 'shift.newBest (+620)' && !shownResult.newBest.bestHidden, 'new best line carries the positive delta');
ok(JSON.stringify(shownResult.newBest.stats) === '[["shift.jobsDone","14"],["shift.jobsFailed","2"]]', 'stats rows render in order');
ok(shownResult.newBest.targetHidden && shownResult.newBest.shareHidden && !shownResult.newBest.panelHidden && shownResult.newBest.hudHidden, 'no target slot or Share without data, panel shown, shift HUD hidden');
ok(shownResult.newBest.mutatorsHidden && shownResult.newBest.noteHidden && shownResult.newBest.subHidden && shownResult.newBest.rowsHidden, 'a clean finished run has no mutator list, no note and no free play rows');
ok(shownResult.behind.best === 'shift.bestDelta|3,590|−590' && !shownResult.behind.bestHidden, 'a worse run shows the best value and the signed delta');
ok(shownResult.behind.targetHidden === true, 'target slot stays hidden while the challenge keys are not in the catalogue');
ok(shownResult.first.best === 'shift.firstRun', 'first run line when there is no previous best');
ok(shownResult.quit.medal === 'result.noMedal' && shownResult.quit.medalIcon === 'medal medal missing' && shownResult.quit.medalMissing, 'abandoned run: outlined medal and the no-medal word');
ok(shownResult.quit.bestHidden === true && shownResult.quit.title === 'shift.abandoned|shift.job.taxi', 'abandoned run: abandoned title, no best line');
ok(shownResult.quit.note === 'result.quitNote' && !shownResult.quit.noteHidden, 'abandoned run: note that records and boards stay as they were');
ok(JSON.stringify(shownResult.withMutators.mutators) === '["mut-chip:mut.lowGravity","mut-chip:mut.rain"]' && !shownResult.withMutators.mutatorsHidden, 'mutators of the run are listed by name, no icons');
ok(shownResult.withMutators.note === 'result.mutatorsNote' && !shownResult.withMutators.noteHidden, 'a finished run with mutators gets the mutators note');
ok(shownResult.noTrack.trackHidden && shownResult.noTrack.titleIcon === 'flag-checkered' && JSON.stringify(shownResult.noTrack.track) === '[]', 'a mode without track or icon hooks hides the track and uses the flag');
ok(shownResult.calls[0][0] === 'launch' && shownResult.calls[0][1] === 'taxi' && shownResult.reloads === 1, 'Retry relaunches the run config and Menu reloads');
ok(shownResult.withShare.shareHidden === false && shownResult.calls[1][0] === 'share' && shownResult.calls[1][1] === 4210, 'Share appears when the handler returns an action, and the button runs it');
ok(shownResult.nullHandlerHides === true, 'a handler returning null hides Share and clears its click');

const targetShown = evaluate(makeContext(), `(() => {
  ${resultScreenSetup}
  t = (key, params) => key.startsWith('ch.') ? key + '|' + params.score + '|' + params.from : key;
  runConfig = { mode: 'shift', job: 'taxi', roomCode: 'PSHIFT' };
  const base = { mode: 'shift', job: 'taxi', titleKey: 'shift.done', score: 4820, medal: 'silver', bestBefore: 1, newBest: true, complete: true, stats: [] };
  showRunResult({ ...base, target: { score: 4500, from: 'Marco', beaten: true } });
  const beaten = panelState();
  showRunResult({ ...base, target: { score: 5000, from: 'Marco', beaten: false } });
  const missed = panelState();
  showRunResult({ ...base, score: 5000, target: { score: 5000, from: 'Marco', beaten: false, tie: true } });
  return { beaten, missed, tie: panelState() };
})()`);
ok(targetShown.beaten.target === 'ch.targetBeaten|4,500|Marco' && !targetShown.beaten.targetHidden, 'target slot renders t(key, {score, from})');
ok(targetShown.missed.target === 'ch.targetMissed|5,000|Marco', 'target slot picks the missed key when not beaten');
ok(targetShown.tie.target === 'ch.targetTie|5,000|Marco', 'target slot picks the tie key when the score is equal');

context = makeContext();
const unregistered = evaluate(context, `(() => {
  ${resultScreenSetup}
  gameEvents.enabled = true;
  runConfig = { mode: 'unknown', roomCode: 'PSHIFT' };
  startRun();
  runState.score = 42;
  finishRun('quit');
  return panelState();
})()`);
ok(unregistered.title === 'result.gameOver' && unregistered.score === '42' && unregistered.bestHidden === true && !unregistered.panelHidden, 'unregistered mode still gets the results screen');
const freePlay = evaluate(makeContext(), `(() => {
  ${resultScreenSetup}
  t = (key, params) => (params ? key + '|' + Object.values(params).join('|') : key);
  store.get = (key, fallback) => (key in store.data ? store.data[key] : fallback);
  store.data.scores = [{ name: 'Bo', score: 900 }, { name: 'Ada', score: 700 }, { name: 'Cy', score: 500 }, { name: 'Di', score: 300 }, { name: 'Ed', score: 100 }];
  localScoreRows = scores => scores.map((score, index) => ({ rank: index + 1, name: score.name, value: score.score }));
  cash = 500; player = { score: 1234 }; gameMinutes = 5; violenceOn = true; dayNightOn = false; activeMutatorIds = ['lowGravity']; ROOM_CODE = 'ABC123';
  showFreePlayResult('time', 3);
  const ranked = panelState();
  elements['#runRetry'].onclick();
  const replay = { intent: store.data.spIntent, hash: location.hash, reloads: location.reloads };
  activeMutatorIds = []; gameMinutes = 0;
  showFreePlayResult('quit', 0);
  const unranked = panelState();
  elements['#runMenu'].onclick();
  const reloads = location.reloads;
  IS_ISLAND = true; ROOM_CODE = 'ISLAND'; islandMakeSeedNonce = () => 'fresh1';
  let islandStarts = 0; startFreePlay = () => { islandStarts++; };
  showFreePlayResult('quit', 0);
  elements['#runRetry'].onclick();
  const islandReplay = store.data.spIntent;
  return { ranked, replay, unranked, reloads, islandReplay, islandStarts };
})()`);
ok(freePlay.ranked.title === 'result.timeUp' && freePlay.ranked.titleIcon === 'timer' && freePlay.ranked.score === '$500' && !freePlay.ranked.panelHidden, 'free play time up: timer title and the cash as the big number');
ok(freePlay.ranked.unit === 'result.freeUnitTimed|1,234|5' && freePlay.ranked.medal === 'result.rank|3' && freePlay.ranked.medalIcon === 'trophy ' && !freePlay.ranked.medalMissing, 'points and minutes under the cash, trophy badge with the local rank');
ok(freePlay.ranked.sub === 'result.rankLine|Ada|3' && JSON.stringify(freePlay.ranked.rows) === '[":|Ada|$700","me:|result.thisRun|$500",":4|Di|$300"]', 'the local neighbours of the run, the run row framed');
ok(JSON.stringify(freePlay.ranked.mutators) === '["mut-chip:mut.lowGravity"]' && freePlay.ranked.trackHidden && freePlay.ranked.noteHidden, 'free play lists its mutators, no medal track and no note');
ok(freePlay.replay.intent.code === 'ABC123' && freePlay.replay.intent.mins === 5 && freePlay.replay.intent.violence === true && freePlay.replay.intent.dayNight === false && freePlay.replay.intent.name === 'Ada', 'Play again stores the same map, duration and toggles');
ok(JSON.stringify(freePlay.replay.intent.mutators) === '["lowGravity"]' && freePlay.replay.hash === 'room=ABC123' && freePlay.replay.reloads === 1, 'Play again keeps the mutators and reloads on the same room code');
ok(freePlay.unranked.title === 'result.gameOver' && freePlay.unranked.titleIcon === 'flag-checkered' && freePlay.unranked.unit === 'result.freeUnit|1,234', 'free play quit: flag title, points without minutes in open games');
ok(freePlay.unranked.medal === 'result.unranked' && freePlay.unranked.medalMissing && freePlay.unranked.sub === 'result.noRankLine' && freePlay.unranked.rowsHidden && freePlay.unranked.mutatorsHidden, 'outside the top 10: muted badge, no neighbour rows, no mutators');
ok(freePlay.reloads === 2, 'Menu reloads to the menu');
ok(freePlay.replay.intent.seedNonce === undefined && freePlay.islandStarts === 1, 'Play again on the island goes through the free play launcher (resume or fresh) and leaves other sizes unsalted');

ok(!read('runs/run.js').includes('showRunFallbackResult') && !read('runs/run.js').includes('#gameOver'), 'the game over fallback is gone');

console.log('6) wiring guards');
const ui = readUiSource();
const endGameBody = ui.slice(ui.indexOf('function endGame('), ui.indexOf('function startMatch('));
ok(endGameBody.indexOf('if (runConfig) { finishRun(reason); return; }') > 0
  && endGameBody.indexOf('if (runConfig) { finishRun(reason); return; }') < endGameBody.indexOf('saveScore()'), 'endGame leaves through finishRun before saveScore when runConfig is set');
ok(/saveScore\(\)/.test(endGameBody), 'endGame still calls saveScore for free play');
ok(endGameBody.includes('if (!netActive()) { showFreePlayResult(reason, rank); sfx.coin(); return; }') && endGameBody.indexOf('saveScore()') < endGameBody.indexOf('showFreePlayResult(') && endGameBody.indexOf('showFreePlayResult(') < endGameBody.indexOf("$('#gameOver')"), 'free play ends on the results screen, #gameOver is left to multiplayer');
ok(ui.includes('runConfig = _spIntent.runConfig || null;') && ui.indexOf('runConfig = _spIntent.runConfig || null;') < ui.indexOf('startMatch(false);', ui.indexOf('runConfig = _spIntent.runConfig')), 'startup branch sets runConfig before startMatch(false)');
ok(/if \(runConfig\) startRun\(\);/.test(ui), 'startMatch starts the run');
ok(ui.includes("t(runConfig && !isInMatchRun() ? (runConfig.mode === 'race' ? 'race.quit' : 'shift.quit') : 'pause.quit')"), 'pause relabels Quit in a run');
ok(read('core/save.js').includes('function canSave() { return started && !netActive() && !runConfig && !survivalRun; }'), 'canSave is false in a run');
const html = read('../index.html');
ok(html.indexOf('js/missions/job-score.js') < html.indexOf('js/runs/run.js') && html.indexOf('js/runs/run.js') < html.indexOf('js/ui/ui-hud.js'), 'index.html loads run.js after job-score.js and before ui-*.js');
ok(html.indexOf('js/runs/run.js') < html.indexOf('js/ui/result-screen.js') && html.indexOf('js/ui/result-screen.js') < html.indexOf('js/ui/ui-hud.js'), 'index.html loads result-screen.js between run.js and ui-*.js');
ok(!/innerHTML/.test(read('ui/result-screen.js')) && !/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(read('ui/result-screen.js')), 'result screen builds nodes without innerHTML or emoji');

console.log('7) survival mode');
const survivalSetup = `
  store.get = function (key, fallback) { return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : fallback; };
  var survivalRun = null;
  var roomCounter = 0;
  var toasts = [];
  var toast = text => toasts.push(text);
  var setInterval = () => 1;
  var clearInterval = () => {};
  var makeSizedRoomCode = size => size + 'ROOM' + (++roomCounter);
  var startSurvivalRun = () => { survivalRun = { startFrame: matchElapsedFrames, wave: 1, kills: { cop: 0, soldier: 0 }, ended: false, endKind: null, endFrame: null }; };
`;
const makeSurvivalContext = () => {
  const context = makeContext();
  vm.runInContext(survivalSetup, context);
  for (const file of ['runs/survival.js', 'core/import-validators.js', 'runs/survival-run.js']) vm.runInContext(read(file), context, { filename: file });
  return context;
};
const survivalRuns = evaluate(makeSurvivalContext(), `(() => {
  const playSurvival = (frames, kills, endKind, outcome) => {
    matchElapsedFrames = 600;
    runConfig = survivalRunConfig();
    startRun();
    matchElapsedFrames = 600 + frames;
    Object.assign(survivalRun, { kills, endKind, endFrame: matchElapsedFrames, ended: true });
    return buildRunResult(runState, outcome);
  };
  const first = playSurvival(15000, { cop: 6, soldier: 2 }, 'dead', 'down');
  const storedAfterFirst = store.get('survivalBest', null);
  const shorter = playSurvival(9000, { cop: 9, soldier: 0 }, 'busted', 'down');
  const sameTimeMorePoints = playSurvival(15000, { cop: 7, soldier: 2 }, 'dead', 'down');
  return {
    first, storedAfterFirst, shorter, sameTimeMorePoints, stored: store.get('survivalBest', null),
    firstLine: runBestLine(first), formatted: formatRunValue('survival', 250000), retryRoom: runModes.survival.retryConfig(runConfig).roomCode, lastRoom: runConfig.roomCode,
  };
})()`);
ok(survivalRuns.first.complete === true && survivalRuns.first.score === 250000 && survivalRuns.first.medal === 'silver' && survivalRuns.first.titleKey === 'surv.result.dead', 'a 4:10 death completes the run with the silver medal and the Wasted title');
ok(survivalRuns.first.bestBefore === null && survivalRuns.first.newBest === true && survivalRuns.firstLine === 'surv.firstRun', 'the first run is a new best with the first-run line');
ok(JSON.stringify(survivalRuns.first.stats.map(stat => stat.key + '=' + stat.value)) === JSON.stringify(['surv.stat.time=4:10', 'surv.stat.wave=5', 'surv.stat.cops=6', 'surv.stat.soldiers=2', 'surv.stat.points=2,950']), 'stats list time, wave, cops, soldiers and points');
ok(survivalRuns.storedAfterFirst.ms === 250000 && survivalRuns.storedAfterFirst.score === 2950 && survivalRuns.storedAfterFirst.wave === 5 && survivalRuns.storedAfterFirst.kills.cop === 6, 'the personal best is stored locally');
ok(survivalRuns.shorter.titleKey === 'surv.result.busted' && survivalRuns.shorter.bestBefore === 250000 && survivalRuns.shorter.newBest === false && survivalRuns.shorter.medal === 'bronze', 'a shorter busted run keeps the best and shows its own medal');
ok(survivalRuns.sameTimeMorePoints.newBest === true && survivalRuns.stored.score === 3000, 'an equal time with more points replaces the best');
ok(survivalRuns.formatted === '4:10', 'survival scores format as m:ss');
ok(survivalRuns.retryRoom !== survivalRuns.lastRoom && survivalRuns.retryRoom.startsWith('P'), 'retry asks for a fresh small room code');

const survivalQuit = evaluate(makeSurvivalContext(), `(() => {
  runConfig = survivalRunConfig();
  startRun();
  matchElapsedFrames = 9000;
  finishRun('quit');
  return { ended: runState.ended, reloads: location.reloads, stored: store.get('survivalBest', null), enabled: gameEvents.enabled };
})()`);
ok(survivalQuit.ended === true && survivalQuit.reloads === 1 && survivalQuit.stored === null && survivalQuit.enabled === false, 'quitting survival returns to the menu with no result and no best saved');

const survivalScreen = evaluate(makeSurvivalContext(), `(() => {
  ${resultScreenSetup}
  const launches = [];
  launchRun = config => launches.push(config);
  runConfig = survivalRunConfig();
  startRun();
  matchElapsedFrames = 3600;
  Object.assign(survivalRun, { kills: { cop: 1, soldier: 0 }, endKind: 'dead', endFrame: 3600, ended: true });
  finishRun('down');
  const shown = panelState();
  elements['#runRetry'].onclick();
  return { shown, launches, hud: runModes.survival.hud(runState) };
})()`);
ok(!survivalScreen.shown.panelHidden && survivalScreen.shown.titleIcon === 'shield-chevron' && survivalScreen.shown.score === '1:00' && survivalScreen.shown.unitHidden, 'the results screen shows the survived time under the survival icon');
ok(survivalScreen.launches.length === 1 && survivalScreen.launches[0].mode === 'survival' && survivalScreen.launches[0].roomCode === 'PROOM2', 'Retry launches a new survival run on a fresh room');

const survivalHud = evaluate(makeSurvivalContext(), `(() => {
  const at = frames => survivalHudParts({ startFrame: 0, endFrame: frames });
  return { start: at(0), late: at(3599), second: at(3600) };
})()`);
ok(survivalHud.start.wave === 1 && survivalHud.start.time === '0:00' && survivalHud.start.nextIn === '1:00' && survivalHud.start.progress === 0, 'HUD starts on wave 1 with a minute to the next wave');
ok(survivalHud.late.wave === 1 && survivalHud.late.nextIn === '0:01', 'the countdown rounds up to whole seconds');
ok(survivalHud.second.wave === 2 && survivalHud.second.time === '1:00' && survivalHud.second.nextIn === '1:00', 'wave 2 starts at 1:00');
ok(read('../index.html').indexOf('js/runs/survival-run.js') > read('../index.html').indexOf('js/ui/result-screen.js'), 'index.html loads survival-run.js after result-screen.js');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
