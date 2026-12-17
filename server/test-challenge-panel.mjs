import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readUiSource } from './render-test-kit.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(rootDir, file), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

const context = vm.createContext({ console });
vm.runInContext(`
  var storedBests = {};
  var store = { get: (key, fallback) => (key === 'dailyBests' ? storedBests : fallback) };
  var t = (key, params) => (params ? key + ':' + Object.values(params).join(',') : key);
  var formatRunScore = value => 'S' + value;
`, context);
for (const file of ['js/challenges/challenge-def.js', 'js/challenges/challenge-panel.js']) vm.runInContext(read(file), context, { filename: file });
const run = source => JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context));

const DAILY_NOON = Date.UTC(2026, 11, 3, 12);
const local = run(`({ daily: challengeById(currentChallengeIds(${DAILY_NOON}).daily), weekly: challengeById(currentChallengeIds(${DAILY_NOON}).weekly) })`);

console.log('1) countdown');
ok(run('challengeCountdownMs(10000, 0, 4000)') === 6000, 'countdown is the time left to the end');
ok(run('challengeCountdownMs(10000, 3000, 4000)') === 3000, 'server offset shifts the clock');
ok(run('challengeCountdownMs(10000, 0, 20000)') === 0, 'countdown never goes below zero');
ok(run('formatChallengeCountdown(((5 * 60 + 7) * 60 + 9) * 1000)') === '05:07:09', 'under a day: HH:MM:SS');
ok(run('formatChallengeCountdown(((2 * 24 + 3) * 60 + 4) * 60000 + 59000)') === 'chal.days:2 03:04', 'a day or more: days plus HH:MM');
ok(run('formatChallengeCountdown(0)') === '00:00:00', 'zero formats as 00:00:00');

console.log('2) stale detection');
ok(local.daily && local.weekly, 'local defs exist on ' + new Date(DAILY_NOON).toISOString());
ok(run(`isStaleChallenge(${JSON.stringify(local.daily)}, ${JSON.stringify(local.daily)})`) === false, 'same def is not stale');
ok(run('isStaleChallenge(null, null)') === false, 'both missing is not stale');
ok(run(`isStaleChallenge(null, ${JSON.stringify(local.daily)})`) === true, 'server without the def is stale');
for (const [field, value] of [['id', 'daily:2026-12-04'], ['roomCode', 'XXXXXX'], ['job', 'fire'], ['mutators', ['tightClock']]]) {
  ok(run(`isStaleChallenge(${JSON.stringify({ ...local.daily, [field]: value })}, ${JSON.stringify(local.daily)})`) === true, `different ${field} is stale`);
}

console.log('3) panel model');
const answerOf = overrides => JSON.stringify({ ok: true, now: DAILY_NOON, daily: local.daily, weekly: local.weekly, ...overrides });
const online = run(`challengePanelModel(${answerOf({})}, ${DAILY_NOON - 4000})`);
ok(online.status === 'online' && online.offsetMs === 4000, 'matching answer is online with the server offset');
ok(same(online.defs, local), 'online model renders the local defs at the server time');
const stale = run(`challengePanelModel(${answerOf({ daily: { ...local.daily, roomCode: 'ZZZZZZ' } })}, ${DAILY_NOON})`);
ok(stale.status === 'stale' && same(stale.defs.daily, local.daily), 'mismatching server def is stale and never rendered');
const offline = run(`challengePanelModel(null, ${DAILY_NOON})`);
ok(offline.status === 'practice' && offline.offsetMs === 0 && same(offline.defs, local), 'no answer is practice on local defs');
ok(run(`challengePanelModel({ ok: true, now: 'soon' }, ${DAILY_NOON})`).status === 'practice', 'answer without a numeric now is practice');
ok(run(`challengePanelModel(null, ${Date.UTC(2026, 10, 30, 12)})`).defs.daily === null, 'daily before the first challenge day is unavailable');

console.log('4) run config');
const config = run(`challengeRunConfig(${JSON.stringify(local.daily)}, false)`);
ok(same(config, { mode: 'daily', challengeId: local.daily.id, job: local.daily.job, minutes: local.daily.minutes, roomCode: local.daily.roomCode, mutators: local.daily.mutators }), 'ranked config copies the challenge rules');
ok(run(`challengeRunConfig(${JSON.stringify(local.weekly)}, true)`).practice === true, 'practice config is flagged');

console.log('5) rank and standing');
ok(run('challengeRankText(null, true)') === '—', 'no board answer: dash');
ok(run('challengeRankText({ entries: [], total: 40, me: { rank: 7, value: 900 } }, false)') === '#7', 'player on the board: #rank');
ok(run('challengeRankText({ entries: [], total: 140 }, true)') === '100+', 'played but outside the top 100: 100+');
ok(run('challengeRankText({ entries: [], total: 140 }, false)') === '—', 'never played: dash');
ok(run(`challengeStandingText(null, null)`) === 'chal.notPlayed', 'no best: not played yet');
ok(run(`challengeStandingText({ entries: [], total: 40, me: { rank: 7, value: 900 } }, null)`) === 'chal.best:S900 · chal.rankOf:#7,40', 'server best with rank of total');
ok(run(`challengeStandingText(null, { score: 500 })`) === 'chal.best:S500 · chal.rank:—', 'offline local best without rank');
vm.runInContext(`storedBests = { '${local.daily.id}': { score: 750 }, broken: { score: 'x' } }`, context);
ok(run(`challengeLocalBest('${local.daily.id}')`).score === 750, 'local best read from dailyBests');
ok(run(`challengeLocalBest('broken')`) === null && run(`challengeLocalBest('toString')`) === null, 'invalid or inherited entries are ignored');

console.log('6) wiring');
const html = read('index.html');
const indexOf = needle => html.indexOf(needle);
ok(indexOf('id="spHubPanel"') < indexOf('id="spNewGameBtn"') && indexOf('id="spNewGameBtn"') < indexOf('id="challengeBtn"'), 'challenge card sits in the singleplayer hub, right after new game');
ok(indexOf('id="challengePanel"') > 0 && indexOf('id="challengeList"') > 0 && indexOf('id="challengeReload"') > 0, 'challenge panel markup present');
const scriptAt = file => indexOf(`<script src="js/${file}"></script>`);
ok(['challenges/challenge-def.js', 'runs/run-client.js', 'ui/boards-ui.js'].every(file => scriptAt(file) > 0 && scriptAt(file) < scriptAt('challenges/challenge-panel.js')), 'panel loads after its dependencies');
ok(scriptAt('challenges/challenge-panel.js') < scriptAt('challenges/challenge-cards.js') && scriptAt('challenges/challenge-cards.js') < scriptAt('ui/ui-hud.js'), 'panel and cards load before ui-*.js');
ok(scriptAt('missions/shift.js') > 0 && scriptAt('missions/shift.js') < scriptAt('challenges/challenge-run.js'), 'challenge run modes load after shift.js');
const ui = readUiSource();
ok(/'challengePanel'/.test(ui.match(/const PANELS = \[[^\]]*\]/)[0]), 'PANELS lists the challenge panel');
ok(/function openSpHub\(\)[\s\S]{0,400}renderChallengeButton\(\)/.test(ui), 'openSpHub refreshes the challenge countdown');
ok(!/innerHTML/.test(read('js/challenges/challenge-cards.js')) && !/innerHTML/.test(read('js/challenges/challenge-panel.js')), 'challenge UI never writes innerHTML');
const i18n = read('js/core/i18n.js');
const usedKeys = new Set([...read('js/challenges/challenge-cards.js').matchAll(/'(chal\.[a-zA-Z.]*[a-zA-Z])'/g), ...read('js/challenges/challenge-panel.js').matchAll(/'(chal\.[a-zA-Z.]*[a-zA-Z])'/g)].map(match => match[1]));
const catalogCount = key => (i18n.match(new RegExp(`'${key.replace(/\./g, '\\.')}':`, 'g')) || []).length;
ok([...usedKeys].every(key => catalogCount(key) === 2), 'every literal chal key is in both catalogs');
ok(['daily', 'weekly'].every(kind => ['chal.kind.', 'chal.play.', 'chal.city.', 'chal.done.'].every(prefix => catalogCount(prefix + kind) === 2)), 'per-kind chal keys are in both catalogs');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
