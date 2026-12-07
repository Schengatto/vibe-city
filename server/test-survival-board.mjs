import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
import { settle, answerByPath, okAnswers, startCalls, makeRunClientContext } from './run-client-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function makeElement(tagName, root) {
  const element = {
    tagName, className: '', ownText: '', children: [], parent: null, attributes: {}, onclick: null,
    get textContent() { return element.ownText + element.children.map(child => child.textContent).join(''); },
    set textContent(value) {
      for (const child of element.children) child.parent = null;
      element.children = [];
      element.ownText = String(value);
    },
    get isConnected() {
      let top = element;
      while (top.parent) top = top.parent;
      return top === root.element;
    },
    appendChild(node) { node.parent = element; element.children.push(node); return node; },
    append(...nodes) { for (const node of nodes) element.appendChild(node); },
    setAttribute(name, value) { element.attributes[name] = String(value); },
  };
  return element;
}
const findAll = (root, predicate) => root.children.flatMap(child => (predicate(child) ? [child] : []).concat(findAll(child, predicate)));
const byTag = (root, tagName) => findAll(root, node => node.tagName === tagName);

const survivalRunSource = readSource('runs/survival-run.js');
const survivalBoardSource = readSource('runs/survival-board.js');

function makeContext({ fetchHandler = () => Promise.reject(new Error('offline')), playerName = 'Ada' } = {}) {
  const rootHolder = { element: null };
  const elements = { '#boardTabs': makeElement('div', rootHolder), '#boardContent': makeElement('div', rootHolder) };
  rootHolder.element = elements['#boardContent'];
  const fetchCalls = [];
  const context = vm.createContext({
    console,
    document: { createElement: tagName => makeElement(tagName, rootHolder) },
    $: selector => elements[selector] || null,
    t: (key, params) => (params ? key + JSON.stringify(params) : key),
    makeIcon: name => Object.assign(makeElement('svg', rootHolder), { attributes: { icon: name } }),
    playerName,
    formatBoardDate: ms => 'D' + new Date(ms).getUTCDate(),
    runClient: { boardsUrl: (id, limit, name) => `http://board.test/boards?id=${id}&limit=${limit}${name ? '&name=' + name : ''}` },
    fetch: url => { fetchCalls.push(url); return fetchHandler(url); },
  });
  vm.runInContext(`
    var matchElapsedFrames = 0;
    var survivalRun = null;
    var submitted = [];
    var hidden = 0;
    var submitRankedRun = (session, log, job) => submitted.push({ session, log, job });
    var hideRunBoardStatus = () => { hidden++; };
    ${extractTopLevel(readSource('missions/shift.js'), 'SHIFT_JOBS')}
    ${extractTopLevel(survivalRunSource, 'survivalElapsedFrames')}
    ${extractTopLevel(survivalRunSource, 'formatSurvivalTime')}
  `, context);
  for (const file of ['runs/survival.js', 'ui/board-tabs.js', 'ui/boards-ui.js']) vm.runInContext(readSource(file), context, { filename: file });
  vm.runInContext(readSource('ui/public-board.js'), context, { filename: 'ui/public-board.js' });
  vm.runInContext(survivalBoardSource, context, { filename: 'runs/survival-board.js' });
  const run = source => vm.runInContext(source, context);
  return { run, elements, fetchCalls };
}
const answerOf = body => () => Promise.resolve({ json: () => Promise.resolve(body) });
const rowTexts = table => byTag(byTag(table, 'tbody')[0], 'tr').map(row => row.children.map(cell => cell.textContent));
const ENTRIES = [
  { rank: 1, name: 'Bea', value: 402000, ms: 402000, at: Date.UTC(2026, 11, 3), meta: { score: 5560, wave: 7, kills: { cop: 24, soldier: 7 } } },
  { rank: 2, name: '<img src=x>', value: 61000, ms: 61000, at: Date.UTC(2026, 11, 4), meta: { score: 900, wave: 2, kills: { cop: 3, soldier: 0 } } },
  { rank: 3, name: 'Cy', value: 30000, ms: 30000, at: Date.UTC(2026, 11, 5) },
];

console.log('1) run log and submit gating');
{
  const { run } = makeContext();
  run("survivalRun = { startFrame: 100, wave: 7, kills: { cop: 14, soldier: 3 }, ended: true, endKind: 'busted', endFrame: 24220 }");
  const log = run('buildSurvivalRunLog(survivalRun)');
  const expectedScore = run('survivalScore(24120, { cop: 14, soldier: 3 })');
  ok(JSON.stringify(log) === JSON.stringify({ v: 1, frames: 24120, end: 'busted', kills: { cop: 14, soldier: 3 }, score: expectedScore }), `log matches the spec shape (${JSON.stringify(log)})`);
  run("submitSurvivalRun({ id: 's1' })");
  ok(run('submitted.length') === 1 && run('submitted[0].job') === null && run('submitted[0].session.id') === 's1' && run('submitted[0].log.frames') === 24120, 'a finished survival goes through submitRankedRun without a job');
  run("survivalRun.endFrame = 699; submitSurvivalRun({ id: 's2' })");
  ok(run('submitted.length') === 1 && run('hidden') === 1, 'runs under 600 frames are not submitted');
  run("survivalRun.endFrame = 700; submitSurvivalRun({ id: 's3' })");
  ok(run('submitted.length') === 2 && run('submitted[1].log.frames') === 600, 'exactly 600 frames is submitted');
  run("survivalRun = null; submitSurvivalRun({ id: 's4' })");
  ok(run('submitted.length') === 2 && run('hidden') === 2, 'no survival state submits nothing');
}

console.log('2) survival tab registered after shifts');
{
  const { run } = makeContext();
  ok(JSON.stringify(run('boardTabs.map(tab => tab.id)')) === '["global","singleplayer","missions","shifts","survival"]', 'survival is the tab right after shifts');
  ok(run('boardTabs[4].labelKey') === 'board.survival' && run('boardTabs[4].shortLabelKey') === 'board.survivalShort', 'survival tab label keys');
}

console.log('3) board rows');
{
  const { run, elements, fetchCalls } = makeContext({ fetchHandler: answerOf({ ok: true, id: 'survival:all', total: 3, entries: ENTRIES, me: { rank: 3, value: 30000 } }), playerName: 'Cy' });
  run("renderBoardPanel('survival')");
  await settle();
  ok(fetchCalls[0] === 'http://board.test/boards?id=survival:all&limit=50&name=Cy', `reads survival:all with the player name (${fetchCalls[0]})`);
  const table = byTag(elements['#boardContent'], 'table')[0];
  ok(!!table, 'a table is rendered');
  const headers = byTag(table, 'th').map(cell => cell.textContent);
  ok(JSON.stringify(headers) === JSON.stringify(['#', 'surv.col.name', 'surv.stat.time', 'surv.stat.wave', 'surv.col.kills', 'surv.col.date']), `columns #, Name, Time, Wave, Kills, Date (${headers})`);
  const rows = rowTexts(table);
  ok(rows.length === 3, 'one row per entry, the player row is not duplicated');
  ok(JSON.stringify(rows[0].slice(1)) === JSON.stringify(['Bea', '6:42', '7', '31', 'D3']), `row shows name, time, wave, total kills and date (${rows[0]})`);
  ok(rows[1][1] === '<img src=x>' && byTag(table, 'img').length === 0, 'names are plain text, never markup');
  ok(JSON.stringify(rows[2].slice(2)) === JSON.stringify(['0:30', '', '', 'D5']), 'an entry without meta shows empty wave and kills');
  const playerRow = byTag(byTag(table, 'tbody')[0], 'tr')[2];
  ok(playerRow.className === 'me', 'the player row is highlighted');
}

console.log('4) player outside the shown rows, empty and offline states');
{
  const { run, elements } = makeContext({ fetchHandler: answerOf({ ok: true, id: 'survival:all', total: 80, entries: ENTRIES.slice(0, 2), me: { rank: 77, value: 15000 } }) });
  run("renderBoardPanel('survival')");
  await settle();
  const rows = rowTexts(byTag(elements['#boardContent'], 'table')[0]);
  ok(rows.length === 3 && rows[2][0] === '77' && rows[2][2] === '0:15', 'the player row is appended with its rank and time');
}
{
  const { run, elements } = makeContext({ fetchHandler: answerOf({ ok: true, id: 'survival:all', total: 0, entries: [] }) });
  run("renderBoardPanel('survival')");
  await settle();
  ok(elements['#boardContent'].textContent.includes('board.emptyTitle') && elements['#boardContent'].textContent.includes('surv.boardEmptyHint'), 'empty board shows the survival empty state');
}
{
  const { run, elements, fetchCalls } = makeContext();
  run("renderBoardPanel('survival')");
  await settle();
  ok(elements['#boardContent'].textContent.includes('board.offlineTitle'), 'offline board shows the offline state');
  byTag(elements['#boardContent'], 'button').find(button => button.textContent.includes('board.retry')).onclick();
  await settle();
  ok(fetchCalls.length === 2, 'retry reloads the board');
}

console.log('5) source guards');
const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
const scriptIndex = file => html.indexOf(`<script src="js/${file}"></script>`);
ok(scriptIndex('runs/survival-board.js') > scriptIndex('ui/boards-ui.js') && scriptIndex('ui/boards-ui.js') > 0, 'index.html loads survival-board.js after boards-ui.js');
ok(!survivalBoardSource.includes('innerHTML'), 'survival-board.js never uses innerHTML');
ok(survivalBoardSource.split('\n').length <= 180, 'survival-board.js stays under 180 lines');

console.log('6) run client: survival token and submit hand-off');
const SURVIVAL_CONFIG = { mode: 'survival', roomCode: 'PSURV1', mutators: [] };
const client = makeRunClientContext(answerByPath(okAnswers));
const runInClient = source => vm.runInContext(source, client.context);
const rankedRequest = config => JSON.stringify(runInClient(`rankedRunRequest(${JSON.stringify(config)})`));
ok(rankedRequest(SURVIVAL_CONFIG) === JSON.stringify(SURVIVAL_CONFIG), 'survival request carries roomCode and empty mutators only');
ok(rankedRequest({ ...SURVIVAL_CONFIG, mutators: ['fog'] }) === 'null', 'survival with mutators asks no token');
client.context.configForTest = SURVIVAL_CONFIG;
runInClient("var survivalSubmits = []; var submitSurvivalRun = session => survivalSubmits.push(session); gameEvents.enabled = true; runConfig = configForTest; gameEvents.emit('run:start', {});");
await settle();
runInClient("gameEvents.emit('run:end', { mode: 'survival', score: 30000, complete: true });");
ok(startCalls(client.calls).length === 1 && runInClient('survivalSubmits.length === 1 && !!survivalSubmits[0].tokenRequest'), 'a finished survival asks a token and hands the session to submitSurvivalRun');
runInClient("gameEvents.emit('run:start', {}); gameEvents.emit('run:end', { mode: 'survival', score: 30000, complete: false });");
ok(runInClient('survivalSubmits.length') === 1, 'an incomplete survival is never submitted');
runInClient("showRunBoardStatus('ranked', { boards: [{ id: 'survival:all', rank: 4, improved: true }], job: null })");
ok(client.element.textContent === 'board.status.label  surv.rankAll:4,shift.job.null   board.newBest', `survival result shows the all-time survival rank (${client.element.textContent})`);

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
