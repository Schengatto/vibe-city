import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { readUiSource, readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

function makeElement(tagName) {
  const element = {
    tagName, className: '', title: '', ownText: '', children: [], parent: null, attributes: {}, onclick: null,
    classList: { add: name => { element.className = (element.className + ' ' + name).trim(); } },
    get textContent() { return element.ownText + element.children.map(child => child.textContent).join(''); },
    set textContent(value) {
      for (const child of element.children) child.parent = null;
      element.children = [];
      element.ownText = String(value);
    },
    appendChild(node) { node.parent = element; element.children.push(node); return node; },
    append(...nodes) { for (const node of nodes) element.appendChild(node); },
    setAttribute(name, value) { element.attributes[name] = String(value); },
  };
  return element;
}
const findAll = (root, predicate) => root.children.flatMap(child => (predicate(child) ? [child] : []).concat(findAll(child, predicate)));
const byTag = (root, tagName) => findAll(root, node => node.tagName === tagName);
const byClass = (root, className) => findAll(root, node => node.className.split(' ').includes(className));
const makeIcon = (name, className) => {
  const icon = makeElement('svg');
  icon.className = className ? 'ico ' + className : 'ico';
  icon.attributes.icon = name;
  return icon;
};

const uiSource = readUiSource();
const renderLeaderboardSource = (() => {
  const start = uiSource.indexOf('async function renderLeaderboard(');
  return uiSource.slice(start, uiSource.indexOf('\n}\n', start) + 2);
})();

function makeContext({ stored = {}, serverUrl = 'ws://board.test', fetchHandler = () => Promise.reject(new Error('offline')), name = 'Ada' } = {}) {
  const elements = { '#boardTabs': makeElement('div'), '#boardContent': makeElement('div') };
  const fetchCalls = [];
  const context = vm.createContext({
    console,
    document: { createElement: makeElement },
    $: selector => elements[selector] || null,
    t: (key, params) => (params ? key + JSON.stringify(params) : key),
    makeIcon,
    store: { get: (key, fallback) => (key in stored ? stored[key] : fallback) },
    dateLocale: () => 'en-GB',
    netServerUrl: () => serverUrl,
    serverHttpBase: url => url.replace(/^ws/, 'http'),
    fetch: (url, init) => { fetchCalls.push({ url, init }); return fetchHandler(url, init); },
    playerName: name,
    formatRunScore: score => String(score),
  });
  vm.runInContext(readSource('ui/board-tabs.js'), context, { filename: 'ui/board-tabs.js' });
  const helpers = ['formatBoardDate', 'localScoreRows', 'renderScores', 'LEADERBOARD_FETCH_LIMIT', 'leaderboardUrl'].map(helper => extractTopLevel(uiSource, helper));
  vm.runInContext([...helpers, renderLeaderboardSource].join('\n'), context, { filename: 'board-renderers.js' });
  return { context, elements, fetchCalls, run: source => vm.runInContext(source, context) };
}
const viewOf = elements => elements['#boardContent'].children[0];
const bodyRows = table => byTag(byTag(table, 'tbody')[0], 'tr');
const rowTexts = table => bodyRows(table).map(row => row.children.map(cell => cell.textContent));
const serverAnswer = answer => () => Promise.resolve({ ok: true, json: () => Promise.resolve(answer) });

console.log('1) registry holds the three contexts in order');
{
  const { run, elements } = makeContext();
  ok(JSON.stringify(run('boardTabs.map(tab => tab.id)')) === '["global","singleplayer","missions"]', 'Global, Singleplayer, Missions registered in order');
  ok(JSON.stringify(run('boardTabs.map(tab => tab.labelKey)')) === '["board.global","board.singleplayer","board.missions"]', 'each tab has its board.* label key');
  ok(JSON.stringify(run('boardTabs.map(tab => tab.shortLabelKey)')) === '["board.globalShort","board.singleplayerShort","board.missionsShort"]', 'each tab has a short label for narrow screens');
  run(`registerBoardTab({ id: 'shifts', labelKey: 'board.shifts', render: view => { view.textContent = 'public shifts'; } })`);
  run(`registerBoardTab({ id: 'shifts', labelKey: 'board.shifts', render: view => { view.textContent = 'public shifts v2'; } })`);
  ok(JSON.stringify(run('boardTabs.map(tab => tab.id)')) === '["global","singleplayer","missions","shifts"]', 'a tab registered later is appended, re-registering an id replaces it');
  run(`registerBoardTab({ id: 'global', labelKey: 'board.global', shortLabelKey: 'board.globalShort', render: view => { view.textContent = 'global stub'; } })`);
  run('renderBoardPanel()');
  const buttons = elements['#boardTabs'].children;
  ok(buttons.map(button => button.textContent).join(',') === 'board.global,board.singleplayer,board.missions,board.shifts', 'tab bar shows one button per registered tab, labels through t()');
  ok(buttons[0].attributes['data-short'] === 'board.globalShort' && buttons[3].attributes['data-short'] === 'board.shifts', 'data-short carries the short label, or the full one when a tab has none');
  ok(buttons[0].className === 'boardTab active' && buttons[0].attributes['aria-pressed'] === 'true', 'first tab is active by default');
  ok(buttons.slice(1).every(button => button.className === 'boardTab' && button.attributes['aria-pressed'] === 'false'), 'other tabs are not active');
  ok(viewOf(elements).className === 'boardView' && viewOf(elements).textContent === 'global stub', 'active tab renders into a fresh boardView');
  const firstView = viewOf(elements);
  buttons[3].onclick();
  ok(elements['#boardContent'].children.length === 1 && viewOf(elements).textContent === 'public shifts v2', 'clicking a tab renders that tab only');
  ok(firstView.parent === null, 'the previous view is detached, so a late async reply cannot touch the new tab');
  ok(elements['#boardTabs'].children[3].className === 'boardTab active', 'clicked tab becomes active');
  run('renderBoardPanel()');
  ok(viewOf(elements).textContent === 'public shifts v2', 'reopening the panel keeps the last chosen tab');
  run(`renderBoardPanel('missing')`);
  ok(viewOf(elements).textContent === 'global stub', 'an unknown id falls back to the first tab');
}

console.log('1b) position summary and shared pieces');
{
  const { run } = makeContext();
  const topTen = JSON.stringify(Array.from({ length: 10 }, (_, index) => ({ rank: index + 1, name: 'P' + (index + 1), value: 500 - index * 10 })));
  const seventh = JSON.parse(run(`JSON.stringify(positionSummary(${topTen}, { rank: 7, value: 440 }))`));
  ok(seventh.rank === 7 && seventh.value === 440 && seventh.ahead.name === 'P6' && seventh.ahead.rank === 6 && seventh.ahead.gap === 10, 'rank 7 sees the rank 6 player and the gap');
  ok(JSON.parse(run(`JSON.stringify(positionSummary(${topTen}, { rank: 1, value: 500 }))`)).ahead === null, 'rank 1 has nobody ahead');
  ok(run(`positionSummary(${topTen}, null)`) === null, 'no player position gives null');
  ok(JSON.parse(run(`JSON.stringify(positionSummary(${topTen}, { rank: 23, value: 90 }))`)).ahead === null, 'rank 23 with rows 1-10 has no known player ahead');
  ok(run(`boardGapText(positionSummary(${topTen}, { rank: 1, value: 500 }), String)`) === 'board.leading', 'the leader reads the leading copy');
  ok(run(`boardGapText(positionSummary(${topTen}, { rank: 7, value: 440 }), gap => gap + ' pts')`) === 'board.gapAhead{"gap":"10 pts","name":"P6","rank":6}', 'gap copy names the player ahead and the formatted gap');
  ok(run(`boardGapText(positionSummary(${topTen}, { rank: 23, value: 90 }), String)`) === '', 'no known player ahead: no gap line');
  const medals = [1, 2, 3].map(rank => run(`boardRankLabel(${rank})`));
  ok(medals.map(label => label.attributes['aria-label']).join(',') === 'shift.medal.gold,shift.medal.silver,shift.medal.bronze', 'ranks 1-3 are medal icons labelled Gold, Silver, Bronze');
  ok(medals.every(label => label.attributes.role === 'img' && label.children[0].attributes.icon === 'medal-fill' && label.textContent === ''), 'medal ranks use the sprite icon, no emoji text');
  ok(run('boardRankLabel(4)') === '4', 'rank 4 onward is a plain number');
  const skeleton = run('createBoardSkeleton()');
  ok(skeleton.attributes.role === 'status' && skeleton.attributes['aria-label'] === 'board.loading' && byClass(skeleton, 'skel').length === 6, 'loading skeleton: a card and five rows, announced as status');
}

console.log('2) Singleplayer reads the local scores');
{
  const scores = [
    { name: 'Ada', score: 900, min: 10, date: Date.UTC(2026, 10, 2, 12) },
    { name: 'Bob', score: 500, min: 0, date: Date.UTC(2026, 10, 3, 12) },
    { name: 'Cy', score: 300, min: 5, date: Date.UTC(2026, 10, 4, 12) },
    { name: 'Dee', score: 100, min: 5, date: Date.UTC(2026, 10, 5, 12) },
  ];
  const { run, elements } = makeContext({ stored: { scores } });
  run(`renderBoardPanel('singleplayer')`);
  const view = viewOf(elements);
  const card = view.children[0];
  ok(card.className === 'you-card', 'the tab opens on the you-card');
  ok(byClass(card, 'pos')[0].textContent === '#4' && byClass(card, 'lbl')[0].textContent === 'board.youLast{"date":"05/11"}' && byClass(card, 'val')[0].textContent === '$100', 'you-card shows the last game: rank, date and cash');
  ok(byClass(card, 'gap')[0].textContent === 'board.gapAhead{"gap":"$200","name":"Cy","rank":3}', 'you-card names the player ahead and the cash gap');
  const table = byTag(view, 'table')[0];
  ok(table.className === 'boardTable' && byTag(table, 'th').map(cell => cell.textContent).join('|') === '#|board.capSingle|scores.score', 'table headers: rank, caption and score');
  const rows = rowTexts(table);
  ok(rows.length === 4 && rows[0].join('|') === '|Adacommon.min_short{"n":10}, 02/11|$900', 'first row: medal, name with duration and date, cash');
  ok(rows[1][1] === 'Bobcommon.free, 03/11', 'free play duration label');
  ok(bodyRows(table)[0].children[0].children[0].attributes['aria-label'] === 'shift.medal.gold', 'rank 1 is the gold medal');
  ok(bodyRows(table)[3].className === 'me' && byClass(bodyRows(table)[3], 'tag-you')[0].textContent === 'board.you', 'the last game row is framed and tagged You');
  ok(bodyRows(table).slice(0, 3).every(row => row.className === '' && byClass(row, 'tag-you').length === 0), 'other rows carry no tag');
  const empty = makeContext();
  empty.run(`renderBoardPanel('singleplayer')`);
  const emptyState = viewOf(empty.elements).children[0];
  ok(byTag(viewOf(empty.elements), 'table').length === 0 && emptyState.className === 'board-state' && byTag(emptyState, 'b')[0].textContent === 'board.spEmptyTitle' && byTag(emptyState, 'p')[0].textContent === 'board.spEmptyHint', 'no scores: empty state with title and hint');
}

console.log('3) Global reads the server board');
{
  const topRows = Array.from({ length: 12 }, (_, index) => ({ rank: index + 1, name: index === 3 ? ' ada ' : 'P' + (index + 1), ppm: 200 - index * 10, matches: 2, ms: 600000, best: null }));
  const answer = { qualifyMs: 180000, top: topRows };
  const { run, elements, fetchCalls } = makeContext({ fetchHandler: serverAnswer(answer) });
  run(`renderBoardPanel('global')`);
  ok(byClass(viewOf(elements), 'board-skeleton').length === 1, 'loading skeleton shown while the request runs');
  await settle();
  ok(fetchCalls.length === 1 && fetchCalls[0].url === 'http://board.test/leaderboard?limit=100' && fetchCalls[0].init.cache === 'no-store', 'fetches GET /leaderboard with the widest limit');
  const view = viewOf(elements);
  ok(byClass(view, 'board-skeleton').length === 0, 'skeleton replaced');
  const card = view.children[0];
  ok(card.className === 'you-card' && byClass(card, 'pos')[0].textContent === '#4' && byClass(card, 'val')[0].textContent === '170board.unitPpm', 'you-card shows the player rank and points per minute');
  ok(byClass(card, 'gap')[0].textContent === 'board.gapAhead{"gap":"10 board.unitPpm","name":"P3","rank":3}', 'you-card gap to the player ahead');
  const table = byTag(view, 'table')[0];
  const rows = rowTexts(table);
  ok(rows.length === 10 && rows[9][0] === '10', 'only the top 10 rows are listed');
  ok(rows[4].join('|') === '5|P5|160', 'row: rank, name, ppm');
  ok(bodyRows(table)[3].className === 'me' && byClass(bodyRows(table)[3], 'tag-you').length === 1, 'own row framed and tagged');
  ok(byClass(view, 'boardNote')[0].textContent === 'lb.note lb.qualify{"n":3}', 'note explains the qualifying time');

  const outside = makeContext({ name: 'P12', fetchHandler: serverAnswer(answer) });
  outside.run(`renderBoardPanel('global')`);
  await settle();
  const outsideRows = bodyRows(byTag(viewOf(outside.elements), 'table')[0]);
  ok(outsideRows.length === 12 && outsideRows[10].className === 'sep' && outsideRows[10].children[0].attributes.colspan === '3', 'outside the top 10: a separator row');
  ok(outsideRows[11].className === 'me' && outsideRows[11].children.map(cell => cell.textContent).join('|') === '12|P12board.you|90', 'outside the top 10: the player row is pinned last');
  ok(byClass(viewOf(outside.elements), 'gap')[0].textContent === 'board.gapAhead{"gap":"10 board.unitPpm","name":"P11","rank":11}', 'the gap uses the fetched rows beyond the top 10');

  const stranger = makeContext({ name: 'Nobody', fetchHandler: serverAnswer(answer) });
  stranger.run(`renderBoardPanel('global')`);
  await settle();
  const notRanked = viewOf(stranger.elements).children[0];
  ok(notRanked.className === 'board-state not-ranked' && byTag(notRanked, 'b')[0].textContent === 'board.notRankedTitle' && byTag(notRanked, 'p')[0].textContent === 'board.notRankedHint{"n":3}', 'not ranked: copy with the qualifying minutes above the list');
  ok(byClass(viewOf(stranger.elements), 'me').length === 0 && byClass(viewOf(stranger.elements), 'sep').length === 0, 'not ranked: no framed or pinned row');

  const noServer = makeContext({ serverUrl: null });
  noServer.run(`renderBoardPanel('global')`);
  await settle();
  const noServerState = viewOf(noServer.elements).children[0];
  ok(noServerState.className === 'board-state' && byTag(noServerState, 'p')[0].textContent === 'lb.noServer' && noServer.fetchCalls.length === 0, 'no server configured: own state, no request');

  const emptyBoard = makeContext({ fetchHandler: serverAnswer({ top: [] }) });
  emptyBoard.run(`renderBoardPanel('global')`);
  await settle();
  ok(byTag(viewOf(emptyBoard.elements).children[0], 'b')[0].textContent === 'board.emptyTitle' && byTag(viewOf(emptyBoard.elements), 'table').length === 0, 'empty server board: empty state');

  let attempts = 0;
  const failing = makeContext({ fetchHandler: () => (++attempts === 1 ? Promise.resolve({ ok: false, status: 503 }) : serverAnswer(answer)()) });
  failing.run(`renderBoardPanel('global')`);
  await settle();
  const errorState = viewOf(failing.elements).children[0];
  const retry = byClass(errorState, 'btn-quiet')[0];
  ok(byTag(errorState, 'b')[0].textContent === 'board.offlineTitle' && retry && retry.textContent === 'board.retry', 'server error: state with a Retry button');
  retry.onclick();
  await settle();
  ok(failing.fetchCalls.length === 2 && viewOf(failing.elements).children[0].className === 'you-card' && byTag(viewOf(failing.elements), 'table').length === 1, 'Retry re-runs the tab load');

  let resolveLate;
  const late = makeContext({ fetchHandler: () => new Promise(resolve => { resolveLate = resolve; }) });
  late.run(`renderBoardPanel('global')`);
  late.run(`renderBoardPanel('singleplayer')`);
  resolveLate({ ok: true, json: () => Promise.resolve(answer) });
  await settle();
  ok(byTag(viewOf(late.elements), 'table').length === 0 && byTag(viewOf(late.elements), 'b')[0].textContent === 'board.spEmptyTitle', 'a late server reply does not overwrite the tab chosen meanwhile');
}

console.log('4) markup and wiring');
{
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
  ok((html.match(/id="boardBtn"/g) || []).length === 1 && /<button id="boardBtn"[^>]*>\s*<span class="big-t" data-i18n="menu\.board">/.test(html), 'one Leaderboard menu entry');
  ok(!/id="(scoresBtn|lbBtn|scoresPanel|lbPanel|scoreTable|lbTable)"/.test(html), 'old entries and panels removed');
  ok(/id="boardPanel"[^>]*>\s*<header class="scr-head">\s*<button id="boardBack" class="back-arrow"[\s\S]*?<\/header>\s*<div id="boardTabs"[^>]*><\/div>\s*<div id="boardContent"><\/div>/.test(html), 'board panel: back arrow in the screen head, then the tab bar and the content');
  const scriptIndex = file => html.indexOf(`<script src="js/${file}"></script>`);
  ok(scriptIndex('ui/board-tabs.js') > scriptIndex('core/i18n.js') && scriptIndex('ui/board-tabs.js') < scriptIndex('runs/run-client.js') && scriptIndex('ui/board-tabs.js') < scriptIndex('missions/shift.js') && scriptIndex('ui/board-tabs.js') < scriptIndex('ui/ui-hud.js'), 'board-tabs.js loads before every script that may register a tab');
  ok(/const PANELS = \[[^\]]*'boardPanel'/.test(uiSource) && !/'scoresPanel'|'lbPanel'/.test(uiSource), 'PANELS lists boardPanel instead of the old panels');
  ok(uiSource.includes("onClick('boardBtn', () => { showPanel('boardPanel'); renderBoardPanel(); });"), 'menu entry opens the board panel');
  ok(!/innerHTML/.test(readSource('ui/board-tabs.js') + extractTopLevel(uiSource, 'renderScores') + renderLeaderboardSource + readSource('ui/boards-ui.js')), 'board renderers never use innerHTML');
  ok(!/🥇|🥈|🥉/.test(readSource('ui/board-tabs.js')), 'no medal emoji in the board renderers');
}

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
