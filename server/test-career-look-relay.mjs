import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { extractTopLevel, readNetSource } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const PORT = Number(process.env.TEST_PORT) || 8813;
const CONNECT_TIMEOUT_MS = 60_000;
const MESSAGE_TIMEOUT_MS = 5_000;
const GRACE_MS = 3000;
const DISCONNECT_SETTLE_MS = 300;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const { clampLook } = require('./player-fields.js');
const { SHIRTS } = require('./server-config.js');
const { CAREER_TITLES } = require('../js/missions/career-rewards.js');
const emptyLook = { shirt: null, title: null };

console.log('clampLook_rejects_hostile');
const hostileLooks = [
  ['string shirt', { shirt: '3', title: null }, null],
  ['fractional shirt', { shirt: 3.5, title: null }, null],
  ['negative shirt', { shirt: -1, title: null }, null],
  ['shirt equal to SHIRTS', { shirt: SHIRTS, title: null }, null],
  ['empty object', {}, null],
  ['null', null, null],
  ['undefined', undefined, null],
  ['array', [5, 'jobs'], null],
  ['string', 'jobs', null],
  ['number', 7, null],
  ['proto title', { shirt: 1, title: '__proto__' }, 1],
  ['constructor title', { shirt: 1, title: 'constructor' }, 1],
  ['id form title', { shirt: 1, title: 'title:jobs' }, 1],
  ['huge title', { shirt: 1, title: 'x'.repeat(1e4) }, 1],
  ['unknown title', { shirt: 1, title: 'nope' }, 1],
  ['object title', { shirt: 1, title: { toString: () => 'jobs' } }, 1],
  ['inherited fields', Object.create({ shirt: 4, title: 'jobs' }), null],
];
for (const [label, value, expectedShirt] of hostileLooks) {
  const look = clampLook(value);
  ok(look.title === null && look.shirt === expectedShirt, `${label} -> title null, shirt ${expectedShirt}`);
}
ok(JSON.stringify(clampLook(JSON.parse('{"__proto__":{"shirt":4,"title":"jobs"}}'))) === JSON.stringify(emptyLook), 'JSON __proto__ key grants nothing');
ok(clampLook({ shirt: 0, title: 'jobs' }).shirt === 0 && clampLook({ shirt: SHIRTS - 1, title: null }).shirt === SHIRTS - 1, 'shirt bounds 0 and SHIRTS-1 accepted');
ok(CAREER_TITLES.every(title => clampLook({ shirt: 2, title: title.name }).title === title.name), 'every career title name is accepted');
ok(SHIRTS === 12, 'server SHIRTS is 12');

console.log('client ghost, hello and ladder');
const netSource = readNetSource();
const clientContext = vm.createContext({});
vm.runInContext(`
  var storeData = {};
  var store = {
    get(key, fallback) { return Object.prototype.hasOwnProperty.call(storeData, key) ? JSON.parse(storeData[key]) : fallback; },
    set(key, value) { storeData[key] = JSON.stringify(value); },
  };
  function t(key) { return key; }
  var usingTouch = false;
  var window = { LC_BUILD: 'b1' };
  var player = { x: 0, y: 0 };
  var currentLookValue = { shirt: 6, title: 'jobs' };
  function currentRankLevel() { return 3; }
  function makeElement(tag) {
    return { tag, className: '', ownText: '', children: [],
      set textContent(value) { this.ownText = String(value); },
      get textContent() { return this.ownText; },
      appendChild(child) { this.children.push(child); return child; } };
  }
  var document = { createElement: makeElement };
`, clientContext);
vm.runInContext(read('js/ui/rank.js'), clientContext);
vm.runInContext(['NET_SHIRTS', 'netRankLevel', 'makeGhost', 'netClientInfo', 'ladderOwnTitle', 'ladderTitleNode']
  .map(name => extractTopLevel(netSource, name)).join('\n'), clientContext);
const client = code => vm.runInContext(code, clientContext);
ok(client('netClientInfo().look === undefined'), 'hello has no look when currentLook is absent');
client(`function currentLook() { return currentLookValue; }`);
ok(JSON.stringify(client('netClientInfo().look')) === '{"shirt":6,"title":"jobs"}', 'hello carries currentLook()');
ok(client(`makeGhost('p2', 'Bob', 1).title`) === null, 'makeGhost title defaults to null');
ok(client(`makeGhost('p2', 'Bob', 1, 4, 'jobs').title`) === 'jobs', 'makeGhost keeps the title');
ok(client(`makeGhost('p2', 'Bob', 1, 4, { x: 1 }).title`) === null, 'makeGhost drops a non-string title');
ok(/makeGhost\(pv\.id, pv\.name, pv\.sh\)/.test(netSource), 'snapshot ghosts keep the old signature');
ok(client('ladderOwnTitle()') === 'jobs', 'own ladder title comes from currentLook()');
ok(client(`ladderTitleNode({ title: 'jobs' })`) === null, 'no title node without lookTitleLabel');
client(`function lookTitleLabel(name) { return name ? '<b>' + name + '</b>' : ''; }`);
const titleNode = client(`ladderTitleNode({ title: 'jobs' })`);
ok(titleNode && titleNode.ownText === '<b>jobs</b>' && titleNode.className === 'ladder-title', 'title node uses textContent');
ok(client(`ladderTitleNode({ title: null })`) === null, 'no title node for a player without a title');
const ladderSource = read('js/net/net-hud.js');
ok(!/ladderTitleNode[\s\S]{0,400}innerHTML/.test(ladderSource), 'title rendering never uses innerHTML');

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
const entryIn = (okMessage, id) => okMessage.players.find(entry => entry.id === id);

async function joinAs(code, hello) {
  const ws = await open();
  send(ws, { t: 'join', code, ...hello });
  const joined = await waitFor(() => lastOfType(ws, 'ok'));
  return { ws, joined };
}

try {
  const code = 'LOOKRL';
  const host = await open();
  send(host, { t: 'create', code, name: 'Host', max: 8, minutes: 0 });
  const hostOk = await waitFor(() => lastOfType(host, 'ok'));
  ok(hostOk && hostOk.shirtIdx === 0, 'creator without look takes slot 0');

  console.log('join_preferred_shirt_free');
  const guest = await joinAs(code, { name: 'Guest', look: { shirt: 5, title: 'jobs' } });
  ok(guest.joined && guest.joined.shirtIdx === 5, 'second player asking shirt 5 gets 5');
  const guestJoin = await waitFor(() => joinsOf(host, guest.joined.id)[0]);
  ok(guestJoin && guestJoin.shirtIdx === 5 && guestJoin.title === 'jobs', 'join broadcast carries shirt and title');

  console.log('join_preferred_shirt_taken');
  const taken = await joinAs(code, { name: 'Taken', look: { shirt: 0, title: 'legend' } });
  ok(taken.joined && taken.joined.shirtIdx === 2, 'shirt held by the creator falls back to the join-order slot');
  const takenAgain = await joinAs(code, { name: 'Again', look: { shirt: 5 } });
  ok(takenAgain.joined && takenAgain.joined.shirtIdx === 3, 'shirt held by a guest falls back to the join-order slot');

  console.log('roster_relays_title');
  const guestInRoster = entryIn(taken.joined, guest.joined.id);
  ok(guestInRoster && guestInRoster.title === 'jobs' && guestInRoster.shirtIdx === 5, 'roster carries title and shirt of earlier players');
  const hostInRoster = entryIn(guest.joined, hostOk.id);
  ok(hostInRoster && hostInRoster.title === null, 'roster title is null without a look');
  const takenInRoster = entryIn(takenAgain.joined, taken.joined.id);
  ok(takenInRoster && takenInRoster.title === 'legend', 'roster carries a later title');

  console.log('hostile hello');
  const hostile = await joinAs(code, { name: 'Evil', look: { shirt: '4', title: '__proto__' } });
  ok(hostile.joined && hostile.joined.shirtIdx === 4, 'hostile shirt falls back to the join-order slot');
  const hostileJoin = await waitFor(() => joinsOf(host, hostile.joined.id)[0]);
  ok(hostileJoin && hostileJoin.title === null, 'hostile title is relayed as null');
  const stringLook = await joinAs(code, { name: 'Str', look: 'jobs' });
  const stringJoin = await waitFor(() => joinsOf(host, stringLook.joined.id)[0]);
  ok(stringJoin && stringJoin.title === null && stringLook.joined.shirtIdx === 5, 'non-object look is ignored');

  console.log('rejoin_refreshes_look');
  guest.ws.close();
  await wait(DISCONNECT_SETTLE_MS);
  const resumed = await open();
  send(resumed, { t: 'join', code, name: 'Guest', token: guest.joined.token, look: { shirt: 9, title: 'legend' } });
  const resumedOk = await waitFor(() => lastOfType(resumed, 'ok'));
  ok(resumedOk && resumedOk.resumed === true && resumedOk.shirtIdx === 9, 'resume takes the preferred free shirt');
  const rejoin = await waitFor(() => joinsOf(host, guest.joined.id)[1]);
  ok(rejoin && rejoin.title === 'legend' && rejoin.shirtIdx === 9, 'resume re-broadcast carries the new title and shirt');

  resumed.close();
  await wait(DISCONNECT_SETTLE_MS);
  const resumedTaken = await open();
  send(resumedTaken, { t: 'join', code, name: 'Guest', token: guest.joined.token, look: { shirt: 0 } });
  const resumedTakenOk = await waitFor(() => lastOfType(resumedTaken, 'ok'));
  ok(resumedTakenOk && resumedTakenOk.shirtIdx === 9, 'resume keeps the held shirt when the preferred one is taken');
  const rejoinTaken = await waitFor(() => joinsOf(host, guest.joined.id)[2]);
  ok(rejoinTaken && rejoinTaken.title === null && rejoinTaken.shirtIdx === 9, 'resume without a valid title clears the title');
} catch (error) {
  fail++;
  console.log('  XX FAIL: relay run threw', error);
} finally {
  server.kill();
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
