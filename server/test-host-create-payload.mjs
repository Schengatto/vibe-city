import vm from 'node:vm';
import { readNetSource, readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function startHost(...args) {
  return startHostOnArena(null, ...args);
}

function startHostOnArena(activeArenaId, ...args) {
  const context = {
    net: {}, player: {}, NET_SHIRTS: ['red'], ROOM_CODE: 'PABCDE', playerName: 'Ann', gameMinutes: 10, ACTIVE_ARENA_ID: activeArenaId,
    document: { body: { classList: { add() {} } } },
    clamp: (value, low, high) => Math.min(high, Math.max(low, value)),
    netServerUrl: () => 'ws://localhost',
    netDial: () => {},
  };
  vm.runInNewContext(extractTopLevel(readNetSource(), 'netStartHost') + '\nnetStartHost(...args);', Object.assign(context, { args }));
  return context.net;
}

console.log('1) public game');
let net = startHost('', 4, true, () => {}, { title: 'Roma', isPublic: true });
ok(net.hello.t === 'create' && net.hello.title === 'Roma' && net.hello.public === true, 'title and public sent');
ok(net.hello.pass === '', 'no password');

console.log('2) private game');
net = startHost('secret', 4, true, () => {}, { title: 'Casa', isPublic: false });
ok(net.hello.public === false && net.hello.title === 'Casa' && net.hello.pass === 'secret', 'private with password');

console.log('3) options omitted');
net = startHost('', 4, true, () => {});
ok(net.hello.public === false && net.hello.title === '', 'private, empty title');
ok(net.rejoin.code === 'PABCDE' && net.rejoin.name === 'Ann', 'rejoin unchanged');
ok(net.hello.dayNight === true, 'day/night defaults to on');

console.log('4) day/night option');
net = startHost('', 4, true, () => {}, { title: 'Roma', isPublic: true, dayNight: false });
ok(net.hello.dayNight === false, 'day/night off sent');
net = startHost('', 4, true, () => {}, { title: 'Roma', isPublic: true, dayNight: true });
ok(net.hello.dayNight === true, 'day/night on sent');

console.log('5) arena');
net = startHost('', 4, true, () => {}, { title: 'Roma', isPublic: true });
ok(!('arenaId' in net.hello), 'no arena: the create hello carries no arenaId field');
net = startHostOnArena('abc123def456', '', 4, true, () => {}, { title: 'Roma', isPublic: true });
ok(net.hello.arenaId === 'abc123def456', 'active arena: the create hello carries its arenaId');

console.log(`\n${fail ? '❌' : '✅'}  ${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
