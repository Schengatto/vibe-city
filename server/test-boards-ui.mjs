import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const { isoWeekId } = require('./boards.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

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
const byClass = (root, className) => findAll(root, node => node.className.split(' ').includes(className));

const boardsUiSource = readSource('ui/boards-ui.js');
const shiftJobsSource = extractTopLevel(readSource('missions/shift.js'), 'SHIFT_JOBS');

function makeContext({ serverUrl = 'http://board.test', fetchHandler = () => Promise.reject(new Error('offline')), playerName = 'Ada', shiftBests = {} } = {}) {
  const rootHolder = { element: null };
  const elements = { '#boardTabs': makeElement('div', rootHolder), '#boardContent': makeElement('div', rootHolder) };
  rootHolder.element = elements['#boardContent'];
  const fetchCalls = [];
  const makeStub = (tagName, className, attributes) => Object.assign(makeElement(tagName, rootHolder), { className }, { attributes });
  const context = vm.createContext({
    console,
    Date,
    document: { createElement: tagName => makeElement(tagName, rootHolder) },
    $: selector => elements[selector] || null,
    t: (key, params) => (params ? key + JSON.stringify(params) : key),
    makeIcon: (name, className) => makeStub('svg', className ? 'ico ' + className : 'ico', { icon: name }),
    createMedalTrack: (job, best) => makeStub('div', 'medal-track', { best: String(best) }),
    shiftBestEntry: job => shiftBests[job] || null,
    nextShiftMedal: (job, score) => (score < 5000 ? { medal: 'gold', threshold: 5000 } : null),
    SHIFT_JOB_ICONS: { taxi: 'taxi', pizza: 'pizza', fire: 'fire-truck', patrol: 'police-car', ambulance: 'first-aid' },
    playerName,
    formatRunScore: value => Number(value).toLocaleString('en-US'),
    runClient: { boardsUrl: (id, limit, name) => (serverUrl ? `${serverUrl}/boards?id=${id}&limit=${limit}${name ? '&name=' + name : ''}` : null) },
    fetch: url => { fetchCalls.push(url); return fetchHandler(url); },
  });
  vm.runInContext(readSource('ui/board-tabs.js'), context, { filename: 'ui/board-tabs.js' });
  vm.runInContext(`${shiftJobsSource}\n${boardsUiSource}`, context, { filename: 'ui/boards-ui.js' });
  const run = source => vm.runInContext(source, context);
  const click = label => byTag(elements['#boardContent'], 'button').find(button => button.textContent === label).onclick();
  return { run, elements, fetchCalls, click };
}
const answerOf = body => () => Promise.resolve({ json: () => Promise.resolve(body) });
const sampleEntries = [
  { rank: 1, name: 'Ada', value: 12345, ms: 1, at: Date.UTC(2026, 10, 25, 12), meta: { jobs: 7 } },
  { rank: 2, name: 'Bob', value: 900, ms: 1, at: Date.UTC(2026, 10, 3, 12) },
];
const viewOf = elements => elements['#boardContent'].children[0];
const rowTexts = table => byTag(byTag(table, 'tbody')[0], 'tr').map(row => row.children.map(cell => cell.textContent));

console.log('1) tab registered after the base tabs');
{
  const { run } = makeContext();
  ok(JSON.stringify(run('boardTabs.map(tab => tab.id)')) === '["global","singleplayer","missions","shifts"]', 'shifts is the fourth tab');
  ok(run(`boardTabs[3].labelKey`) === 'board.shifts', 'label key is board.shifts');
}

console.log('2) chip and period switching builds the board id');
{
  const { run, elements, fetchCalls, click } = makeContext({ fetchHandler: answerOf({ ok: true, entries: sampleEntries, total: 2 }) });
  run(`renderBoardPanel('shifts')`);
  await settle();
  ok(fetchCalls.length === 1 && fetchCalls[0] === 'http://board.test/boards?id=shift:taxi:all&limit=20&name=Ada', 'default is taxi all time with the nickname');
  const chips = byTag(viewOf(elements), 'button');
  ok(chips.length === 7, 'five job chips and two period chips');
  ok(chips[0].attributes['aria-pressed'] === 'true' && chips[0].className === 'boardTab active', 'taxi chip active and pressed');
  ok(chips[5].attributes['aria-pressed'] === 'true', 'all time chip pressed');
  click('shift.job.pizza');
  await settle();
  ok(fetchCalls[1].includes('id=shift:pizza:all&'), 'pizza chip loads shift:pizza:all');
  ok(byTag(viewOf(elements), 'button')[1].attributes['aria-pressed'] === 'true' && byTag(viewOf(elements), 'button')[0].attributes['aria-pressed'] === 'false', 'chip state follows the selection');
  const weekId = run('publicShiftWeekId(Date.now())');
  click('board.thisWeek{"week":"' + weekId.split('-')[1] + '"}');
  await settle();
  ok(fetchCalls[2].includes(`id=shift:pizza:${weekId}&`), 'week toggle loads the current week id');
  click('shift.job.fire');
  await settle();
  ok(fetchCalls[3].includes(`id=shift:fire:${weekId}&`) && fetchCalls.length === 4, 'one request per selection, fire keeps the week');
  ok(byTag(elements['#boardTabs'], 'button').length === 4, 'panel tab bar untouched by chip changes');
}

console.log('3) client ISO week id matches the server');
{
  const { run } = makeContext();
  const sample = [Date.UTC(2026, 11, 28), Date.UTC(2027, 0, 1), Date.UTC(2027, 0, 4), Date.UTC(2026, 10, 29, 23, 59), Date.UTC(2020, 11, 31), Date.UTC(2024, 11, 30)];
  for (let day = 0; day < 800; day++) sample.push(Date.UTC(2025, 0, 1) + day * 86400000 + 23 * 3600000);
  ok(sample.every(ms => run(`publicShiftWeekId(${ms})`) === isoWeekId(ms)), `identical on ${sample.length} timestamps`);
  ok(run(`publicShiftWeekId(${Date.UTC(2026, 10, 29, 23, 59)})`) === '2026-W48', '2026-11-29 23:59 UTC is W48');
}

console.log('4) you-card, rows and pinned player');
{
  const outside = makeContext({ fetchHandler: answerOf({ ok: true, entries: sampleEntries, total: 40, me: { rank: 31, value: 4200 } }) });
  outside.run(`renderBoardPanel('shifts')`);
  await settle();
  const area = byClass(viewOf(outside.elements), 'boardArea')[0];
  const card = area.children[0];
  ok(card.className === 'you-card' && byClass(card, 'pos')[0].textContent === '#31' && byClass(card, 'val')[0].textContent === '4,200board.unitPoints', 'you-card: world rank and record');
  ok(byClass(card, 'lbl')[0].textContent === 'board.youShiftAll{"job":"shift.job.taxi"}' && byClass(card, 'gap').length === 0, 'you-card names the job, no gap line when the player ahead is not fetched');
  const table = byTag(area, 'table')[0];
  ok(byTag(table, 'th').map(cell => cell.textContent).join(',') === '#,board.capShift,scores.score', 'headers');
  const rows = rowTexts(table);
  ok(rows.length === 4, 'two entries, a separator and the pinned player');
  ok(rows[0].join('|') === '|Ada|12,345' && rows[1].join('|') === '|Bob|900', 'medal ranks, names and localized scores');
  ok(rows[2].join('|') === '…' && rows[3].join('|') === '31|Adaboard.you|4,200', 'player outside the list is pinned last with the You tag');
  ok(byClass(table, 'me').length === 1, 'me row has the me class');

  const inside = makeContext({ fetchHandler: answerOf({ ok: true, entries: sampleEntries, total: 2, me: { rank: 2, value: 900 } }) });
  inside.run(`renderBoardPanel('shifts')`);
  await settle();
  ok(byClass(viewOf(inside.elements), 'sep').length === 0 && byClass(viewOf(inside.elements), 'me').length === 1, 'no pinned row when the player is listed, the listed row is framed');
  ok(byClass(viewOf(inside.elements), 'gap')[0].textContent === 'board.gapAhead{"gap":"11,445 board.unitPoints","name":"Ada","rank":1}', 'gap to the player ahead');

  const unranked = makeContext({ fetchHandler: answerOf({ ok: true, entries: sampleEntries, total: 2 }) });
  unranked.run(`renderBoardPanel('shifts')`);
  await settle();
  const notRanked = byClass(viewOf(unranked.elements), 'not-ranked')[0];
  ok(!!notRanked && byTag(notRanked, 'p')[0].textContent === 'board.shiftNotRankedHint{"job":"shift.job.taxi"}', 'no me field: not ranked copy');

  const anonymous = makeContext({ playerName: '', fetchHandler: answerOf({ ok: true, entries: sampleEntries, total: 2 }) });
  anonymous.run(`renderBoardPanel('shifts')`);
  await settle();
  ok(!anonymous.fetchCalls[0].includes('name='), 'name omitted when the nickname is empty');
}

console.log('5) empty, offline and loading states');
{
  const loading = makeContext({ fetchHandler: () => new Promise(() => {}) });
  loading.run(`renderBoardPanel('shifts')`);
  ok(byClass(viewOf(loading.elements), 'board-skeleton').length === 1, 'loading skeleton while waiting');

  const empty = makeContext({ fetchHandler: answerOf({ ok: true, entries: [], total: 0 }) });
  empty.run(`renderBoardPanel('shifts')`);
  await settle();
  const emptyState = byClass(viewOf(empty.elements), 'board-state')[0];
  ok(byTag(emptyState, 'b')[0].textContent === 'board.emptyTitle' && byTag(emptyState, 'p')[0].textContent === 'board.shiftEmptyHint' && byTag(viewOf(empty.elements), 'table').length === 0, 'empty board state');

  const cases = {
    'no server': { serverUrl: '' },
    'network error': {},
    'non-ok answer': { fetchHandler: answerOf({ ok: false, error: 'bad' }) },
    'non-JSON answer': { fetchHandler: () => Promise.resolve({ json: () => Promise.reject(new SyntaxError('x')) }) },
  };
  for (const [label, options] of Object.entries(cases)) {
    const offline = makeContext(options);
    offline.run(`renderBoardPanel('shifts')`);
    await settle();
    const offlineState = byClass(viewOf(offline.elements), 'board-state')[0];
    ok(byTag(offlineState, 'b')[0].textContent === 'board.offlineTitle' && byTag(offlineState, 'p')[0].textContent === 'board.shiftOfflineHint' && byClass(offlineState, 'btn-quiet').length === 1, `offline state with Retry: ${label}`);
  }
  const noServer = makeContext({ serverUrl: '' });
  noServer.run(`renderBoardPanel('shifts')`);
  await settle();
  ok(noServer.fetchCalls.length === 0, 'no request without a server');

  let attempts = 0;
  const flaky = makeContext({ fetchHandler: () => (++attempts === 1 ? Promise.reject(new Error('down')) : answerOf({ ok: true, entries: sampleEntries, total: 2 })()) });
  flaky.run(`renderBoardPanel('shifts')`);
  await settle();
  byClass(viewOf(flaky.elements), 'btn-quiet')[0].onclick();
  await settle();
  ok(flaky.fetchCalls.length === 2 && flaky.fetchCalls[1] === flaky.fetchCalls[0] && byTag(viewOf(flaky.elements), 'table').length === 1, 'Retry re-runs the same board load');
}

console.log('6) stale replies are ignored');
{
  const pending = [];
  const { run, elements, click } = makeContext({ fetchHandler: url => new Promise(resolve => pending.push({ url, resolve })) });
  const reply = (index, entries) => pending[index].resolve({ json: () => Promise.resolve({ ok: true, entries, total: entries.length }) });
  run(`renderBoardPanel('shifts')`);
  click('shift.job.pizza');
  reply(1, [{ rank: 1, name: 'Pizzaiolo', value: 5, ms: 1, at: 0 }]);
  await settle();
  reply(0, [{ rank: 1, name: 'LateTaxi', value: 9, ms: 1, at: 0 }]);
  await settle();
  const text = viewOf(elements).textContent;
  ok(text.includes('Pizzaiolo') && !text.includes('LateTaxi'), 'older reply does not overwrite the latest selection');

  const detached = makeContext({ fetchHandler: url => new Promise(resolve => pending.push({ url, resolve })) });
  const before = pending.length;
  detached.run(`renderBoardPanel('shifts')`);
  const view = viewOf(detached.elements);
  detached.elements['#boardContent'].textContent = '';
  reply(before, [{ rank: 1, name: 'Ghost', value: 1, ms: 1, at: 0 }]);
  await settle();
  ok(!view.textContent.includes('Ghost'), 'reply after the view was detached writes nothing');

  const reopened = makeContext({ fetchHandler: url => new Promise(resolve => pending.push({ url, resolve })) });
  const first = pending.length;
  reopened.run(`renderBoardPanel('shifts')`);
  reopened.run(`renderBoardPanel('shifts')`);
  reply(first, [{ rank: 1, name: 'OldView', value: 1, ms: 1, at: 0 }]);
  reply(first + 1, [{ rank: 1, name: 'NewView', value: 1, ms: 1, at: 0 }]);
  await settle();
  ok(viewOf(reopened.elements).textContent.includes('NewView') && !viewOf(reopened.elements).textContent.includes('OldView'), 'reply of a previous render of the tab is ignored');
}

console.log('7) Contro il tempo: one card per job, the selected one opens in place');
{
  const shiftBests = { taxi: { score: 3420, medal: 'silver', current: true }, fire: { score: 900, medal: null, current: false } };
  const detailEntries = Array.from({ length: 8 }, (_, index) => ({ rank: index + 1, name: 'P' + (index + 1), value: 8000 - index * 500, ms: 1, at: 0 }));
  const fetchHandler = url => {
    if (url.includes('limit=1&')) return answerOf({ ok: true, entries: [], me: url.includes('shift:taxi:') ? { rank: 7, value: 3420 } : undefined })();
    return answerOf({ ok: true, entries: detailEntries, me: { rank: 7, value: 3420 } })();
  };
  const { run, elements, fetchCalls } = makeContext({ shiftBests, fetchHandler });
  const jobs = run('SHIFT_JOBS.slice()');
  run(`renderBoardPanel('missions')`);
  const view = viewOf(elements);
  ok(view.children[0].className === 'you-slot' && view.children[1].className === 'jobs-list', 'view holds the you-slot above the job list');
  const cards = () => byClass(viewOf(elements), 'job-card');
  ok(cards().length === 5 && cards().length === jobs.length, 'five job cards');
  const cardOf = job => cards()[jobs.indexOf(job)];
  ok(cardOf('taxi').className === 'job-card open' && byClass(cardOf('taxi'), 'job-top')[0].attributes['aria-expanded'] === 'true', 'the selected job opens in place');
  ok(jobs.filter(job => job !== 'taxi').every(job => byClass(cardOf(job), 'job-open').length === 0 && byClass(cardOf(job), 'job-top')[0].attributes['aria-expanded'] === 'false'), 'other cards stay closed');
  ok(byTag(cardOf('taxi'), 'b')[0].textContent === '3,420' && byTag(byClass(cardOf('taxi'), 'nm')[0], 'small')[0].textContent === 'shift.goal.gold{"score":"5,000"}', 'record and next medal goal');
  ok(byClass(cardOf('taxi'), 'medal-track')[0].attributes.best === '3420', 'medal track follows the current record');
  ok(byTag(cardOf('fire'), 'b')[0].className === 'old' && byClass(cardOf('fire'), 'old-note')[0].textContent === 'board.oldRules' && byClass(cardOf('fire'), 'medal-track')[0].attributes.best === 'null', 'record under old rules is marked and leaves the track empty');
  ok(cardOf('pizza').className === 'job-card none' && byTag(cardOf('pizza'), 'b')[0].textContent === 'shift.noBest' && byTag(byClass(cardOf('pizza'), 'nm')[0], 'small')[0].textContent === 'board.noShiftYet', 'job without a record says so');
  ok(fetchCalls[0] === 'http://board.test/boards?id=shift:taxi:all&limit=20&name=Ada', 'the open card loads the public board');
  ok(fetchCalls.slice(1).sort().join(',') === jobs.map(job => `http://board.test/boards?id=shift:${job}:all&limit=1&name=Ada`).sort().join(','), 'one world rank request per job, limit 1');
  await settle();
  ok(byClass(cardOf('taxi'), 'world-rank')[0].textContent === 'board.rankAllShort{"rank":7}' && byClass(cardOf('pizza'), 'world-rank')[0].textContent === 'board.unranked', 'world rank from the boards me field');
  const detail = byClass(cardOf('taxi'), 'job-open')[0];
  ok(byTag(detail, 'button').length === 2, 'the open card has the period chips');
  const rows = rowTexts(byTag(detail, 'table')[0]);
  ok(rows.length === 7 && rows[4][1] === 'P5' && rows[5].join('') === '…' && rows[6].join('|') === '7|Adaboard.you|3,420', 'public top 5 and the pinned player row');
  const youCard = byClass(byClass(viewOf(elements), 'you-slot')[0], 'you-card')[0];
  ok(!!youCard && byClass(youCard, 'pos')[0].textContent === '#7' && byClass(youCard, 'gap')[0].textContent === 'board.gapAhead{"gap":"2,080 board.unitPoints","name":"P6","rank":6}', 'you-card at the top of the tab, gap to the player ahead');

  byClass(cardOf('fire'), 'job-top')[0].onclick();
  ok(cardOf('fire').className.split(' ').includes('open') && cardOf('taxi').className === 'job-card', 'selecting another card moves the open state');
  ok(fetchCalls.length === 7 && fetchCalls[6] === 'http://board.test/boards?id=shift:fire:all&limit=20&name=Ada', 'only the new open board is fetched, world ranks are kept');
  ok(byClass(cardOf('taxi'), 'world-rank')[0].textContent === 'board.rankAllShort{"rank":7}', 'world rank label survives the redraw');

  const anonymous = makeContext({ playerName: '', shiftBests, fetchHandler });
  anonymous.run(`renderBoardPanel('missions')`);
  await settle();
  ok(anonymous.fetchCalls.length === 1 && byClass(viewOf(anonymous.elements), 'world-rank').every(label => label.textContent === ''), 'no nickname: no world rank requests, empty labels');
}

console.log('8) source guard');
{
  ok(!/innerHTML/.test(boardsUiSource), 'boards-ui.js never uses innerHTML');
}

console.log(fail === 0 ? `\n✅  ${pass} ok, 0 fail` : `\n❌  ${pass} ok, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
