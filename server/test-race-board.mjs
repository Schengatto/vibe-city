import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readSource, extractTopLevel } from './render-test-kit.mjs';
import { settle } from './run-client-test-kit.mjs';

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

const raceSource = readSource('race/race.js');
const raceBoardSource = readSource('race/race-board.js');
const survivalRunSource = readSource('runs/survival-run.js');

function makeContext({ fetchHandler = () => Promise.reject(new Error('offline')), playerName = 'Ada' } = {}) {
  const rootHolder = { element: null };
  const elements = { '#boardTabs': makeElement('div', rootHolder), '#boardContent': makeElement('div', rootHolder) };
  rootHolder.element = elements['#boardContent'];
  const fetchCalls = [];
  const launches = [];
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
    launchRun: config => launches.push(config),
  });
  vm.runInContext(`
    ${extractTopLevel(readSource('missions/shift.js'), 'SHIFT_JOBS')}
    ${extractTopLevel(survivalRunSource, 'formatSurvivalTime')}
    ${extractTopLevel(raceSource, 'raceId')}
    ${extractTopLevel(raceSource, 'formatRaceTime')}
  `, context);
  for (const file of ['runs/survival.js', 'ui/board-tabs.js', 'ui/boards-ui.js', 'ui/public-board.js', 'runs/survival-board.js', 'race/race-track.js', 'race/race-panel.js']) {
    vm.runInContext(readSource(file), context, { filename: file });
  }
  vm.runInContext(raceBoardSource, context, { filename: 'race/race-board.js' });
  const run = source => vm.runInContext(source, context);
  return { run, elements, fetchCalls, launches };
}
const answerOf = body => () => Promise.resolve({ json: () => Promise.resolve(body) });
const rowTexts = table => byTag(byTag(table, 'tbody')[0], 'tr').map(row => row.children.map(cell => cell.textContent));
const trackButtons = elements => byTag(elements['#boardContent'], 'button').filter(button => button.textContent.startsWith('race.track.'));
const ghostsButton = elements => byTag(elements['#boardContent'], 'button').find(button => button.textContent === 'race.boardRaceGhosts');
const ENTRIES = [
  { rank: 1, name: 'Bea', value: 83456 },
  { rank: 2, name: '<img src=x>', value: 90120 },
  { rank: 3, name: 'Cy', value: 125000 },
];

console.log('1) races tab registered after survival');
{
  const { run } = makeContext();
  ok(JSON.stringify(run('boardTabs.map(tab => tab.id)')) === '["global","singleplayer","missions","shifts","survival","races"]', 'races is the tab right after survival');
  ok(run('boardTabs[5].labelKey') === 'board.races' && run('boardTabs[5].shortLabelKey') === 'board.racesShort', 'races tab label keys');
}

console.log('2) track choice and rows');
{
  const { run, elements, fetchCalls } = makeContext({ fetchHandler: answerOf({ ok: true, entries: ENTRIES, me: { rank: 3, value: 125000 } }), playerName: 'Cy' });
  run("renderBoardPanel('races')");
  await settle();
  const buttons = trackButtons(elements);
  ok(buttons.length === 4, 'four track choices');
  ok(buttons[0].textContent === 'race.track.0 · race.time.day' && buttons[2].textContent === 'race.track.2 · race.time.night', `choices show track name and time of day (${buttons[0].textContent})`);
  ok(buttons[0].attributes['aria-pressed'] === 'true' && buttons[1].attributes['aria-pressed'] === 'false', 'the first track starts selected');
  ok(fetchCalls[0] === 'http://board.test/boards?id=race:PHRBR2:0&limit=10&name=Cy', `reads the first track board with limit 10 (${fetchCalls[0]})`);
  const table = byTag(elements['#boardContent'], 'table')[0];
  const headers = byTag(table, 'th').map(cell => cell.textContent);
  ok(JSON.stringify(headers) === JSON.stringify(['#', 'race.col.name', 'race.col.time']), `columns #, Name, Time (${headers})`);
  const rows = rowTexts(table);
  ok(rows.length === 3 && rows[0][1] === 'Bea' && rows[0][2] === '1:23.45', `rows show name and race time (${rows[0]})`);
  ok(rows[1][1] === '<img src=x>' && byTag(table, 'img').length === 0, 'names are plain text, never markup');
  ok(byTag(byTag(table, 'tbody')[0], 'tr')[2].className === 'me', 'the player row is highlighted');
  buttons[2].onclick();
  await settle();
  ok(fetchCalls[1] === 'http://board.test/boards?id=race:GRNG72:2&limit=10&name=Cy', `picking a track reads its board (${fetchCalls[1]})`);
  ok(trackButtons(elements)[2].attributes['aria-pressed'] === 'true', 'the picked track is marked');
  run("renderBoardPanel('races')");
  await settle();
  ok(fetchCalls[2].includes('id=race:GRNG72:2') && trackButtons(elements)[2].attributes['aria-pressed'] === 'true', 'the choice is kept when the tab is rendered again');
}

console.log('3) player outside the top 10, empty and offline states');
{
  const { run, elements } = makeContext({ fetchHandler: answerOf({ ok: true, entries: ENTRIES, me: { rank: 42, value: 200000 } }) });
  run("renderBoardPanel('races')");
  await settle();
  const rows = rowTexts(byTag(elements['#boardContent'], 'table')[0]);
  ok(rows.length === 5 && rows[4][0] === '42' && rows[4][1].startsWith('Ada') && rows[4][2] === '3:20.00', `the player row is appended with rank and time (${rows[4]})`);
}
{
  const { run, elements } = makeContext({ fetchHandler: answerOf({ ok: true, entries: [] }) });
  run("renderBoardPanel('races')");
  await settle();
  ok(elements['#boardContent'].textContent.includes('board.emptyTitle') && elements['#boardContent'].textContent.includes('race.boardEmptyHint'), 'empty board shows the race empty state');
}
{
  const { run, elements, fetchCalls } = makeContext();
  run("renderBoardPanel('races')");
  await settle();
  ok(elements['#boardContent'].textContent.includes('board.offlineTitle'), 'offline board shows the offline state');
  byTag(elements['#boardContent'], 'button').find(button => button.textContent.includes('board.retry')).onclick();
  await settle();
  ok(fetchCalls.length === 2, 'retry reloads the board');
}

console.log('4) race these ghosts');
{
  const { run, elements, launches } = makeContext();
  run("renderBoardPanel('races')");
  await settle();
  trackButtons(elements)[3].onclick();
  ghostsButton(elements).onclick();
  ok(launches.length === 1, 'the action launches one run');
  ok(JSON.stringify(launches[0]) === JSON.stringify({ mode: 'race', roomCode: 'MBRDG9', race: 3, ghost: 'world', mutators: [] }), `launches the picked race against the world ghosts (${JSON.stringify(launches[0])})`);
}

console.log('5) source guards');
{
  ok(!/innerHTML/.test(raceBoardSource), 'race-board.js never writes markup');
  ok(!/^\s*\/\/|\/\*/m.test(raceBoardSource), 'race-board.js has no code comments');
  ok(raceBoardSource.split('\n').length <= 180, 'race-board.js stays under 180 lines');
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const scriptIndex = file => html.indexOf(`<script src="js/${file}"></script>`);
  ok(html.includes('<script src="js/runs/survival-board.js"></script>\n  <script src="js/race/race-board.js"></script>'), 'index.html loads race-board.js right after survival-board.js');
  ok(scriptIndex('race/race-board.js') > scriptIndex('race/race-panel.js'), 'race-board.js loads after race-panel.js');
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
