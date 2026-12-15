import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';
import { settle } from './run-client-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const html = readSource('../index.html');
const i18nSource = readSource('core/i18n.js');
const EVENT_NOW = Date.UTC(2026, 11, 10);
const CLOSED_NOW = Date.UTC(2026, 5, 10);
const BOARD_FILES = ['ui/public-board.js', 'events/xmas-board.js'];

function makeContext({ now = EVENT_NOW, best = null, boardAnswer = null, files = ['events/xmas-panel.js'], extraModes = true } = {}) {
  const classLists = {};
  const element = id => classLists[id] || (classLists[id] = { id, textContent: '', hidden: null,
    classList: { toggle: (name, force) => { classLists[id].hidden = force; } } });
  const launched = [], panels = [], boardRenders = [], tabs = [], rows = [], storeWrites = {};
  const context = vm.createContext({
    $: selector => element(selector.slice(1)),
    t: (key, params) => (params ? key + JSON.stringify(params) : key),
    store: { get: (key, fallback) => (key in storeWrites ? storeWrites[key] : fallback), set: (key, value) => { storeWrites[key] = value; } },
    Date: class extends Date { static now() { return now; } },
    launchRun: config => launched.push(config),
    showPanel: id => panels.push(id),
    renderBoardPanel: id => boardRenders.push(id),
    registerBoardTab: tab => tabs.push(tab),
    arenaRoomBackToMenu: () => { storeWrites.reloaded = true; },
    formatRunScore: value => 'S' + value,
    formatBoardDate: ms => 'D' + new Date(ms).getUTCDate(),
    boardRankLabel: rank => '#' + rank,
    createBoardNameCell: name => name,
    createBoardSkeleton: () => ({ skeleton: true }),
    createBoardNode: () => ({ children: [], textContent: '', isConnected: true, appendChild(node) { this.children.push(node); } }),
    createBoardTable: headers => ({ table: { headers }, body: {} }),
    appendBoardRow: (body, cells, className) => rows.push({ cells, className }),
    createBoardState: state => state,
    fetchPublicShiftBoard: async url => { context.requestedUrl = url; return boardAnswer; },
    runClient: { boardsUrl: (id, limit, name) => `${id}|${limit}|${name}` },
    playerName: 'Cy',
    ROOM_FROM_URL: '',
    xmasRunConfig: () => ({ mode: 'xmas' }),
    readXmasBest: () => best,
    spExtraModesOn: () => extraModes,
  });
  for (const pureFile of ['race/race-track.js', 'events/xmas-event.js']) vm.runInContext(readSource(pureFile), context);
  for (const file of files) vm.runInContext(readSource(file), context);
  return { context, run: code => vm.runInContext(code, context), classLists, launched, panels, boardRenders, tabs, rows, storeWrites };
}

console.log('1) hub card visibility follows the event window');
{
  const open = makeContext();
  open.run('syncXmasCard()');
  ok(open.classLists.xmasBtn.hidden === false, 'card visible during the event');
  const closed = makeContext({ now: CLOSED_NOW });
  closed.run('syncXmasCard()');
  ok(closed.classLists.xmasBtn.hidden === true, 'card hidden outside the event');
  const afterEvent = makeContext({ now: Date.UTC(2027, 0, 20) });
  afterEvent.run('syncXmasCard()');
  ok(afterEvent.classLists.xmasBtn.hidden === true, 'card hidden after the event even while the board is still visible');
  const gated = makeContext({ extraModes: false });
  gated.run('syncXmasCard()');
  ok(gated.classLists.xmasBtn.hidden === true, 'card hidden during the event when spExtraModes is off');
}

console.log('2) panel best line and launch guard');
{
  const withoutBest = makeContext();
  withoutBest.run('renderXmasPanel()');
  ok(withoutBest.classLists.xmasBest.textContent === 'xmas.noBest', 'no record shows xmas.noBest');
  const withBest = makeContext({ best: 1800 });
  withBest.run('renderXmasPanel()');
  ok(withBest.classLists.xmasBest.textContent === 'xmas.best{"score":"S1800"}', `record shows the formatted best (${withBest.classLists.xmasBest.textContent})`);
  withBest.run('launchXmasRun()');
  ok(withBest.launched.length === 1 && withBest.launched[0].mode === 'xmas', 'launch starts the xmas run during the event');
  const closed = makeContext({ now: CLOSED_NOW });
  closed.run('launchXmasRun()');
  ok(closed.launched.length === 0, 'launch does nothing when the event is closed');
  withBest.run('openXmasBoard()');
  ok(withBest.panels[0] === 'boardPanel' && withBest.boardRenders[0] === 'xmas', 'board button opens the xmas board tab');
}

console.log('3) result board button returns to the board after the reload');
{
  const harness = makeContext();
  harness.run('leaveRunToXmasBoard()');
  ok(harness.storeWrites.xmasBoardIntent === true && harness.storeWrites.reloaded === true, 'intent saved before leaving the run');
  harness.run('resumeXmasBoardIntent()');
  ok(harness.storeWrites.xmasBoardIntent === false && harness.boardRenders[0] === 'xmas', 'intent consumed and board opened');
  harness.run('resumeXmasBoardIntent()');
  ok(harness.boardRenders.length === 1, 'board not opened twice');
  const closed = makeContext({ now: Date.UTC(2027, 1, 20) });
  closed.run('leaveRunToXmasBoard()');
  closed.run('resumeXmasBoardIntent()');
  ok(closed.boardRenders.length === 0, 'board not opened once its window has passed');
}

console.log('4) board tab registration and rows');
{
  const visible = makeContext({ files: BOARD_FILES });
  ok(visible.tabs.length === 1 && visible.tabs[0].id === 'xmas' && visible.tabs[0].labelKey === 'board.xmas' && visible.tabs[0].shortLabelKey === 'board.xmasShort', 'tab registered while the board is visible');
  ok(makeContext({ now: Date.UTC(2027, 0, 20), files: BOARD_FILES }).tabs.length === 1, 'tab still registered in the January grace window');
  ok(makeContext({ now: CLOSED_NOW, files: BOARD_FILES }).tabs.length === 0, 'tab not registered outside the board window');

  const answer = { ok: true, entries: [{ rank: 1, name: 'Bea', value: 2500, meta: { gifts: 14 }, at: EVENT_NOW }, { rank: 2, name: 'Al', value: 900 }], me: { rank: 9, value: 400 } };
  const board = makeContext({ files: BOARD_FILES, boardAnswer: answer });
  const view = { children: [], appendChild(node) { this.children.push(node); } };
  board.tabs[0].render(view);
  await settle();
  ok(board.context.requestedUrl === 'xmas:2026:v2|50|Cy', `reads the xmas board of the event year (${board.context.requestedUrl})`);
  ok(board.rows.length === 3, 'one row per entry plus the player row when outside the list');
  ok(JSON.stringify(board.rows[0].cells.map(cell => cell[1])) === JSON.stringify(['#1', 'Bea', 'S2500', '14', 'D10']), 'row shows rank, name, score, gifts and date');
  ok(board.rows[1].cells[3][1] === '' && board.rows[1].cells[4][1] === '', 'entry without meta shows empty gifts and date');
  ok(board.rows[2].className === 'me' && board.rows[2].cells[0][1] === '#9', 'player row highlighted with its rank');
  const offline = makeContext({ files: BOARD_FILES, boardAnswer: null });
  const offlineView = { children: [], appendChild(node) { this.children.push(node); } };
  offline.tabs[0].render(offlineView);
  await settle();
  ok(offline.rows.length === 0, 'offline board renders no rows');
}

console.log('5) markup, wiring and strings');
{
  const hubStart = html.indexOf('id="spHubPanel"');
  const hub = html.slice(hubStart, html.indexOf('id="challengePanel"', hubStart));
  ok(hub.indexOf('id="survBtn"') < hub.indexOf('id="xmasBtn"') && hub.includes('<button id="xmasBtn" class="hub-card hidden">'), 'xmas card sits after survival and starts hidden');
  ok(hub.includes('#ph-gift') && hub.includes('data-i18n="spHub.xmas"') && hub.includes('data-i18n="spHub.xmasSub"') && hub.includes('ico hub-caret'), 'xmas card has icon, title, subtitle and caret');
  const panel = html.slice(html.indexOf('<div id="xmasPanel"'), html.indexOf('<div id="racePanel"'));
  ok(['id="xmasBack"', 'data-i18n="xmas.title"', 'data-i18n="xmas.rules"', 'id="xmasBest"', 'id="xmasBoard"', 'id="xmasStart"'].every(part => panel.includes(part)), 'xmas panel has back, title, rules, best, board and start');
  ok(/<button id="runBoard" class="mbtn hidden" data-i18n="xmas.board">/.test(html) && html.indexOf('id="runShare"') < html.indexOf('id="runBoard"') && html.indexOf('id="runBoard"') < html.indexOf('id="runMenu"'), 'result board button sits between share and menu');
  ok(html.indexOf('js/race/race-board.js') < html.indexOf('js/events/xmas-board.js') && html.indexOf('js/events/xmas-run.js') < html.indexOf('js/events/xmas-panel.js') && html.indexOf('js/events/xmas-panel.js') < html.indexOf('js/ui/ui-sp-setup.js'), 'scripts load in dependency order');
  ok(html.indexOf('js/ui/public-board.js') > html.indexOf('js/ui/boards-ui.js') && html.indexOf('js/ui/public-board.js') < html.indexOf('js/runs/survival-board.js') && html.indexOf('js/ui/public-board.js') < html.indexOf('js/events/xmas-board.js'), 'shared public board helper loads before both board tabs');
  ok(!readSource('ui/public-board.js').includes('innerHTML') && readSource('events/xmas-board.js').split(String.fromCharCode(10)).length <= 180, 'shared helper avoids innerHTML and xmas board stays small');
  ok(readSource('ui/ui-menu.js').includes("'xmasPanel'") && /syncXmasCard\(\);\s*showPanel\('spHubPanel'\)/.test(readSource('ui/ui-menu.js')), 'hub open syncs the card and the panel is registered');
  const setup = readSource('ui/ui-sp-setup.js');
  ok(["onClick('xmasStart', launchXmasRun)", "onClick('xmasBoard', openXmasBoard)", "onClick('xmasBack', openSpHub)", "showPanel('xmasPanel')"].every(call => setup.includes(call)), 'panel buttons are wired');
  ok(readSource('ui/result-screen.js').includes("$('#runBoard').onclick = boardAction"), 'result screen wires the mode board action');
  ok(readSource('events/xmas-run.js').includes('boardAction:'), 'xmas mode declares a board action');
  const keys = ['spHub.xmas', 'spHub.xmasSub', 'xmas.title', 'xmas.rules', 'xmas.best', 'xmas.noBest', 'xmas.start', 'xmas.board', 'xmas.closed', 'xmas.hud', 'xmas.hud.deliver', 'xmas.done',
    'xmas.stat.gifts', 'xmas.stat.missed', 'xmas.rank', 'xmas.boardEmptyHint', 'board.xmas', 'board.xmasShort', 'board.xmasGifts'];
  ok(keys.every(key => i18nSource.split(`'${key}':`).length === 3), 'every xmas key exists once in it and once in en');
  const italianBlock = i18nSource.slice(i18nSource.indexOf("'xmas.title'"), i18nSource.indexOf("'board.xmasGifts'"));
  ok(!/turn[oi]/i.test(italianBlock), 'italian strings avoid turno/turni');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
