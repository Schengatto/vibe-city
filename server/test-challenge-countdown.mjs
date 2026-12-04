import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUiSource } from './render-test-kit.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(rootDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const LOCAL_NOON = Date.UTC(2026, 11, 3, 12);
const context = vm.createContext({ console, setImmediate });
vm.runInContext(`
  var fakeNow = ${LOCAL_NOON};
  Date.now = () => fakeNow;
  var timers = new Map();
  var nextTimerId = 1;
  var setInterval = (callback, ms) => { timers.set(nextTimerId, { callback, ms }); return nextTimerId++; };
  var clearInterval = timerId => { timers.delete(timerId); };
  var AbortSignal = { timeout: () => undefined };
  var fetchCalls = [];
  var fetch = url => new Promise(resolve => fetchCalls.push({ url, reply: value => resolve({ json: async () => value }) }));
  var countdownLog = [];
  var standings = [];
  var panelRenders = 0;
  var playerName = 'ann';
  var store = { get: (key, fallback) => fallback };
  var t = (key, params) => (params ? key + ':' + Object.values(params).join(',') : key);
  var formatRunScore = value => 'S' + value;
  var $ = () => null;
  var PANELS = ['menuPanel', 'challengePanel'];
  var startPublicGamesPolling = () => {};
  var stopPublicGamesPolling = () => {};
  var runApiBase = () => 'https://api.test';
  var runClient = { boardsUrl: (boardId, limit, name) => 'https://api.test/boards?id=' + boardId + '&name=' + name };
  function renderChallengeLoading() {}
  function renderChallengePanel() { panelRenders++; }
  function renderChallengeStanding(kind) { standings.push(kind); }
  function setChallengeCountdown(kind, ms) { countdownLog.push({ kind, text: formatChallengeCountdown(ms) }); }
`, context);
for (const file of ['js/challenges/challenge-def.js', 'js/challenges/challenge-panel.js']) vm.runInContext(read(file), context, { filename: file });
const showPanelSource = readUiSource().match(/function showPanel\(id\) \{[\s\S]*?\n\}/)[0];
vm.runInContext(showPanelSource, context, { filename: 'js/ui/ui-menu.js#showPanel' });

const run = source => vm.runInContext(source, context);
const flush = () => new Promise(resolve => setImmediate(resolve));
const challengeFetches = () => context.fetchCalls.filter(call => call.url.endsWith('/challenges'));
const boardFetches = () => context.fetchCalls.filter(call => call.url.includes('/boards?'));
const lastDailyText = () => context.countdownLog.filter(entry => entry.kind === 'daily').at(-1)?.text;
const serverAnswer = serverNow => JSON.parse(run(`JSON.stringify({ ok: true, now: ${serverNow}, daily: challengeById(currentChallengeIds(${serverNow}).daily), weekly: challengeById(currentChallengeIds(${serverNow}).weekly) })`));
const tick = count => {
  for (let step = 0; step < count; step++) {
    context.fakeNow += 1000;
    for (const timer of [...context.timers.values()]) timer.callback();
  }
};

const dailyEnd = run(`challengeById(currentChallengeIds(${LOCAL_NOON}).daily).endsAt`);
const serverNow = dailyEnd - 5000;

console.log('1) countdown uses the server offset');
run('openChallengePanel()');
ok(challengeFetches().length === 1 && context.timers.size === 0, 'opening fetches /challenges with no ticker running yet');
challengeFetches()[0].reply(serverAnswer(serverNow));
await flush();
ok(context.timers.size === 1 && [...context.timers.values()][0].ms === 1000, 'one 1 s ticker starts after the answer');
ok(lastDailyText() === '00:00:05', 'daily countdown follows server now, not the local clock (got ' + lastDailyText() + ')');
ok(dailyEnd - LOCAL_NOON > 3600000, 'the local clock alone would show hours left');
ok(boardFetches().length === 2, 'online answer loads both boards');
for (const call of boardFetches()) call.reply({ ok: true, entries: [] });
await flush();
ok(context.standings.length === 2, 'board answers while open render the standing');

console.log('2) refetch at zero');
tick(4);
ok(lastDailyText() === '00:00:01' && challengeFetches().length === 1, 'ticks count down without refetching');
tick(1);
ok(challengeFetches().length === 2, 'reaching zero refetches /challenges');
ok(context.timers.size === 0, 'ticker stops while the refetch is pending');
tick(3);
ok(challengeFetches().length === 2, 'no further refetch while waiting: exactly one');
challengeFetches()[1].reply(serverAnswer(dailyEnd + 1000));
await flush();
ok(context.timers.size === 1, 'refetch answer restarts exactly one ticker');
ok(lastDailyText() === '23:59:59', 'countdown restarts on the next daily (got ' + lastDailyText() + ')');

console.log('3) close stops the ticker and drops late answers');
const standingsBeforeClose = context.standings.length;
const countdownsBeforeClose = context.countdownLog.length;
run("showPanel('challengePanel')");
ok(context.timers.size === 1, 'showing the challenge panel again keeps the ticker');
run("showPanel('menuPanel')");
ok(context.timers.size === 0, 'switching panel closes the challenge panel ticker');
for (const call of boardFetches().slice(2)) call.reply({ ok: true, entries: [] });
await flush();
ok(boardFetches().length === 4 && context.standings.length === standingsBeforeClose, 'late board answers after close are dropped');
tick(5);
ok(context.countdownLog.length === countdownsBeforeClose && challengeFetches().length === 2, 'no ticks and no fetches after close');

const rendersBeforeLate = context.panelRenders;
run('openChallengePanel()');
run('closeChallengePanel()');
challengeFetches()[2].reply(serverAnswer(context.fakeNow));
await flush();
ok(context.panelRenders === rendersBeforeLate && context.timers.size === 0, 'late /challenges answer after close neither renders nor starts a ticker');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
