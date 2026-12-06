import { spawn } from 'node:child_process';

const PORT = Number(process.env.TEST_PORT) || 8813;
const CONNECT_TIMEOUT_MS = 60_000;
const MESSAGE_TIMEOUT_MS = 5_000;
const GRACE_MS = 3000;
const DISCONNECT_SETTLE_MS = 300;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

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
  ok(stringJoin && stringJoin.title === null, 'non-object look is ignored');

  console.log('fallback_shirt_unique');
  ok(stringLook.joined.shirtIdx === 6, 'join-order slot 5 held by Guest moves the fallback to the next free slot');
  const unique = await joinAs(code, { name: 'Uniq', look: { shirt: 6 } });
  ok(unique.joined && unique.joined.shirtIdx === 7, 'join-order slot 6 now held by Str also moves on to slot 7');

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
