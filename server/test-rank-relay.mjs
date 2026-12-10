import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { extractTopLevel, readNetSource } from './render-test-kit.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const PORT = Number(process.env.TEST_PORT) || 8802;
const CONNECT_TIMEOUT_MS = 60_000;
const MESSAGE_TIMEOUT_MS = 5_000;
const GRACE_MS = 3000;
const DISCONNECT_SETTLE_MS = 300;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const serverSource = `${read('server/server-config.js')}\n${read('server/player-fields.js')}`;
const serverContext = vm.createContext({});
vm.runInContext([
  extractTopLevel(serverSource, 'RANK_LEVEL_MAX'),
  extractTopLevel(serverSource, 'clampRank'),
  'this.clampRank = clampRank; this.RANK_LEVEL_MAX = RANK_LEVEL_MAX;',
].join('\n'), serverContext);
const { clampRank } = serverContext;

console.log('server clampRank');
const rankModule = vm.createContext({ module: {} });
vm.runInContext(read('js/ui/rank.js'), rankModule);
ok(serverContext.RANK_LEVEL_MAX === 23 && serverContext.RANK_LEVEL_MAX === rankModule.module.exports.RANK_LEVEL_MAX,
  'server RANK_LEVEL_MAX equals js/ui/rank.js');
const hostileRanks = [['5', 0], [1e9, 23], [-5, 0], [3.5, 0], [{ level: 9 }, 0], [[7], 0], [null, 0], [NaN, 0], [undefined, 0], [Infinity, 0]];
for (const [value, expected] of hostileRanks) ok(clampRank(value) === expected, `clampRank(${typeof value === 'number' ? value : JSON.stringify(value) ?? 'undefined'}) -> ${expected}`);
ok(clampRank(0) === 0 && clampRank(23) === 23 && clampRank(24) === 23 && clampRank(12) === 12, 'clampRank keeps 0..23 and clamps 24');

console.log('client ghosts and ladders');
const netSource = readNetSource();
const clientContext = vm.createContext({});
vm.runInContext(`
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  function toast() {}
  var sfx = { coin() {} };
  function $() { return null; }
  function t(key, params) { return params ? key + JSON.stringify(params) : key; }
  var gameEvents = { on() {}, emit() {} };
  function makeElement(tag) {
    return {
      tag, className: '', title: '', ownText: '', children: [],
      set textContent(value) { this.ownText = String(value); this.children = []; },
      get textContent() { return this.ownText + this.children.map(child => child.textContent).join(''); },
      set innerHTML(value) { this.ownText = ''; this.children = []; },
      appendChild(child) { this.children.push(child); return child; },
      removeAttribute(name) { if (name === 'title') this.title = ''; },
    };
  }
  var ladderBodies = { '#ladderTable tbody': makeElement('tbody'), '#goLadderTable tbody': makeElement('tbody') };
  var document = { createElement: makeElement, querySelector: selector => ladderBodies[selector] || null };
  var window = { LC_BUILD: 'b1' };
  var CITY_GEN_VERSION = 2;
  var usingTouch = false;
  var player = { x: 0, y: 0 };
  var playerName = 'Me';
  var net = { score: 10, kills: 1, deaths: 0, bounty: 0, players: new Map() };
`, clientContext);
vm.runInContext(read('js/ui/rank.js'), clientContext, { filename: 'ui/rank.js' });
vm.runInContext(read('js/missions/career.js'), clientContext, { filename: 'missions/career.js' });
vm.runInContext(['NET_SHIRTS', 'netRankLevel', 'makeGhost', 'netClientInfo', 'ladderRows', 'ladderOwnTitle', 'ladderTitleNode', 'ladderRankBadge', 'renderLadder']
  .map(name => extractTopLevel(netSource, name)).join('\n'), clientContext);
const client = code => vm.runInContext(code, clientContext);

client(`store.set('careerXp', { v: 1, xp: 999999 })`);
const myLevel = client('currentRankLevel()');
ok(client('netClientInfo().rank') === myLevel && myLevel > 0, 'netClientInfo carries currentRankLevel()');
ok(client(`makeGhost('p2', 'Bob', 1).rank`) === 0, 'makeGhost defaults rank to 0');
ok(client(`makeGhost('p2', 'Bob', 1, 7).rank`) === 7, 'makeGhost keeps a valid rank');
ok(client(`makeGhost('p2', 'Bob', 1, '<img>').rank`) === 0 && client(`makeGhost('p2', 'Bob', 1, 99).rank`) === 23,
  'makeGhost sanitises a hostile rank');
ok(/makeGhost\(pv\.id, pv\.name, pv\.sh\)/.test(netSource) && !/\bg\.rank\s*=/.test(netSource),
  'snapshot ghosts are built without a rank and no snapshot path overwrites ghost rank');
ok(/makeGhost\(p\.id, p\.name, p\.shirtIdx, p\.rank, p\.title\)/.test(netSource) && /makeGhost\(m\.id, m\.name, m\.shirtIdx, m\.rank, m\.title\)/.test(netSource),
  'roster and join ghosts take the received rank');

client(`net.players.set('p2', Object.assign(makeGhost('p2', 'Rival', 1, 5), { stats: { k: 0, d: 0, c: 0, s: 50, b: 0 } }))`);
const rows = client('ladderRows()');
ok(rows.find(row => row.me).lvl === myLevel && rows.find(row => !row.me).lvl === 5, 'ladderRows rows carry lvl');
client('renderLadder()');
for (const selector of ['#ladderTable tbody', '#goLadderTable tbody']) {
  const [rivalRow, myRow] = client(`ladderBodies['${selector}'].children`);
  const rivalCell = rivalRow.children[1], myCell = myRow.children[1];
  ok(rivalCell.ownText === 'Rival' && myCell.ownText === 'Me', `${selector}: name stays plain text`);
  const rivalBadge = rivalCell.children[0], myBadge = myCell.children[0];
  ok(rivalBadge && rivalBadge.className.includes('rankBadge') && rivalBadge.className.includes('rank-t1'), `${selector}: rival badge after the name`);
  ok(rivalBadge && rivalBadge.title === '', `${selector}: rival badge has no local XP tooltip`);
  ok(myBadge && myBadge.title !== '', `${selector}: own badge keeps its tooltip`);
}

console.log('server relay');
const server = spawn('node', ['index.js'], {
  cwd: import.meta.dirname,
  env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', STATIC_DIR: '', SIM_MODE: 'host', GRACE_MS: String(GRACE_MS) },
  stdio: ['ignore', 'ignore', 'pipe'],
});
server.stderr.on('data', chunk => process.stdout.write('  [server:err] ' + chunk));

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(readValue) {
  const deadline = performance.now() + MESSAGE_TIMEOUT_MS;
  for (;;) {
    const value = readValue();
    if (value || performance.now() > deadline) return value;
    await wait(20);
  }
}
function openOnce(pathName) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}${pathName}`);
    ws.inbox = [];
    ws.addEventListener('message', event => { try { ws.inbox.push(JSON.parse(event.data)); } catch {} });
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', reject);
  });
}
async function open(pathName = '') {
  const deadline = performance.now() + CONNECT_TIMEOUT_MS;
  for (;;) {
    try { return await openOnce(pathName); }
    catch (error) { if (performance.now() > deadline) throw error; }
    await wait(100);
  }
}
const send = (ws, message) => ws.send(JSON.stringify(message));
const lastOfType = (ws, type) => [...ws.inbox].reverse().find(message => message.t === type);
const joinsOf = (ws, id) => ws.inbox.filter(message => message.t === 'join' && message.id === id);

try {
  const code = 'RANKRL';
  const host = await open();
  send(host, { t: 'create', code, name: 'Host', max: 6, minutes: 0, rank: 1e9 });
  const hostOk = await waitFor(() => lastOfType(host, 'ok'));
  ok(!!hostOk, 'create with a hostile rank is accepted');
  const hostLink = await open('/hostlink');
  send(hostLink, { t: 'hostlink', code, token: hostOk.token });
  ok(!!await waitFor(() => lastOfType(hostLink, 'hoststart')), 'host link bound');

  const guest = await open();
  send(guest, { t: 'join', code, name: 'Guest', rank: 9 });
  const guestOk = await waitFor(() => lastOfType(guest, 'ok'));
  const hostEntry = guestOk && guestOk.players.find(entry => entry.id === hostOk.id);
  ok(hostEntry && hostEntry.rank === 23, 'roster carries the clamped creator rank');
  const guestJoin = await waitFor(() => joinsOf(host, guestOk.id)[0]);
  ok(guestJoin && guestJoin.rank === 9 && guestJoin.name === 'Guest', 'join broadcast carries the guest rank');
  const linkJoin = await waitFor(() => joinsOf(hostLink, guestOk.id)[0]);
  ok(linkJoin && linkJoin.rank === 9, 'host link join carries the guest rank');

  const oldClient = await open();
  send(oldClient, { t: 'join', code, name: 'Old' });
  const oldOk = await waitFor(() => lastOfType(oldClient, 'ok'));
  const oldJoin = oldOk && await waitFor(() => joinsOf(host, oldOk.id)[0]);
  ok(oldJoin && oldJoin.rank === 0, 'old client without rank joins with rank 0');
  const oldInRoster = oldOk && oldOk.players.find(entry => entry.id === guestOk.id);
  ok(oldInRoster && oldInRoster.rank === 9, 'roster for a later joiner carries existing ranks');

  const hostile = await open();
  send(hostile, { t: 'join', code, name: 'Evil', rank: '<b>5</b>' });
  const hostileOk = await waitFor(() => lastOfType(hostile, 'ok'));
  const hostileJoin = hostileOk && await waitFor(() => joinsOf(host, hostileOk.id)[0]);
  ok(hostileJoin && hostileJoin.rank === 0, 'hostile string rank is relayed as 0');

  guest.close();
  await wait(DISCONNECT_SETTLE_MS);
  const resumed = await open();
  send(resumed, { t: 'join', code, name: 'Guest', token: guestOk.token, rank: 14 });
  const resumedOk = await waitFor(() => lastOfType(resumed, 'ok'));
  ok(resumedOk && resumedOk.resumed === true, 'guest resumes with its token');
  const rejoin = await waitFor(() => joinsOf(host, guestOk.id)[1]);
  ok(rejoin && rejoin.rank === 14, 'resume re-broadcast carries the updated rank');
  const rosterAfterResume = await open();
  send(rosterAfterResume, { t: 'join', code: code, name: 'Late', rank: -5 });
  const lateOk = await waitFor(() => lastOfType(rosterAfterResume, 'ok'));
  const resumedEntry = lateOk && lateOk.players.find(entry => entry.id === guestOk.id);
  ok(resumedEntry && resumedEntry.rank === 14, 'roster after resume carries the stored rank');
  const lateJoin = lateOk && await waitFor(() => joinsOf(host, lateOk.id)[0]);
  ok(lateJoin && lateJoin.rank === 0, 'negative rank is clamped to 0');
} catch (error) {
  fail++;
  console.log('  XX FAIL: relay run threw', error);
} finally {
  server.kill();
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
