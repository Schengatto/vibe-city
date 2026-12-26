import vm from 'node:vm';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaCodecSource = [readSource('arena/arena-def.js'), readSource('arena/arena-rules.js'), extractTopLevel(readSource('core/storage-move.js'), 'parseHashParams'), extractTopLevel(readSource('core/storage-move.js'), 'hashWithout'), ''].join('\n');
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const roomFromUrlSource = readSource('core/core.js').replace(/\r/g, '').match(/const ROOM_FROM_URL = [\s\S]*?\n\}\)\(\);\n/)[0];
const bootSource = roomFromUrlSource + readSource('race/race-maps.js') + readSource('arena/arena-boot.js');
const arenaDef = { v: 1, name: 'Room arena', size: 'P', seed: 'ROOM01', edits: { roads: [], blocks: [], landmarks: [] } };
const reference = vm.createContext({});
vm.runInContext(arenaCodecSource, reference);
const { json: arenaJson, id: arenaIdValue } = vm.runInContext('parseArenaJson(' + JSON.stringify(JSON.stringify(arenaDef)) + ')', reference);
const otherArenaDef = { ...arenaDef, seed: 'ROOM02' };
const { json: otherArenaJson } = vm.runInContext('parseArenaJson(' + JSON.stringify(JSON.stringify(otherArenaDef)) + ')', reference);
const otherId = arenaIdValue.split('').reverse().join('') === arenaIdValue ? '000000000000' : arenaIdValue.split('').reverse().join('');

function createPage(hash, storedEntries = {}, extra = {}) {
  const storage = new Map(Object.entries(storedEntries));
  const reads = [];
  const calls = { reloads: 0, shutdowns: 0, fetches: [], panels: 0, errors: [], statuses: [], sent: [] };
  const location = { hash, reload: () => { calls.reloads++; } };
  const context = vm.createContext({
    location, calls, URLSearchParams,
    localStorage: { getItem: key => { reads.push(key); return storage.has(key) ? storage.get(key) : null; } },
    store: { set: (key, value) => storage.set('vibeCity.' + key, JSON.stringify(value)) },
    runApiBase: () => 'https://api.test',
    fetch: async url => { calls.fetches.push(url); return { ok: true, json: async () => ({ ok: true, id: arenaIdValue, arena: arenaDef }) }; },
    showJoinPanel: () => { calls.panels++; },
    reportJoinError: error => { calls.errors.push(error); },
    showJoinStatus: text => { calls.statuses.push(text); },
    t: key => key,
    net: { hello: { code: 'PABCDE' }, pass: 'pw' },
    netShutdown: () => { calls.shutdowns++; },
    netSend: message => { calls.sent.push({ ...message, shutdownsBefore: calls.shutdowns }); },
    ...extra,
  });
  vm.runInContext(arenaCodecSource + bootSource + '\n' + readSource('arena/arena-room.js'), context);
  return { context, storage, reads, calls, location, run: expression => vm.runInContext(expression, context) };
}
const cacheEntry = (id, json) => ({ 'vibeCity.arenaRoomCache': JSON.stringify({ id, json }) });

console.log('1) boot state');
const plain = createPage('#room=PABCDE');
ok(plain.run('ARENA_ROOM_BOOT.state') === 'none' && plain.run('ACTIVE_ARENA_ID') === null && !('ARENA_JSON' in plain.context) && plain.reads.join() === 'vibeCity.spIntent', 'no arena param: state none, nothing set, only the pending run is read');
const pendingRun = (code, mode) => ({ 'vibeCity.spIntent': JSON.stringify({ code, runConfig: { mode, roomCode: code } }) });
const raceMapPage = createPage('#room=MTYRE9', pendingRun('MTYRE9', 'race'));
ok(raceMapPage.run('ARENA_ROOM_BOOT.state') === 'none' && raceMapPage.run('ACTIVE_ARENA_ID') === null && raceMapPage.run("ARENA_JSON === canonicalArenaJson(raceMapFor('MTYRE9').arena)"), 'a pending race on a race map sets its arena and is no arena room');
const defaultCityPages = [
  ['#room=MTYRE9', {}], ['#room=MTYRE9', pendingRun('MTYRE9', 'shift')], ['#room=MTYRE9', { 'vibeCity.spIntent': JSON.stringify({ code: 'MTYRE9' }) }],
  ['#room=MWEAV7', pendingRun('MTYRE9', 'race')], ['#room=PHRBR2', pendingRun('PHRBR2', 'race')], ['#room=MTYRE9', { 'vibeCity.spIntent': '{broken' }], ['', pendingRun('MTYRE9', 'race')],
];
ok(defaultCityPages.every(([hash, stored]) => !('ARENA_JSON' in createPage(hash, stored).context)), 'free play, other runs, other codes, other tracks and broken storage keep the default city');
const arenaKeyPage = createPage('#room=MTYRE9&arena=' + arenaIdValue, pendingRun('MTYRE9', 'race'));
ok(arenaKeyPage.run('ARENA_ROOM_BOOT.state') === 'missing' && !('ARENA_JSON' in arenaKeyPage.context), 'an arena key wins over a pending race');
const ready = createPage('#room=PABCDE&arena=' + arenaIdValue, cacheEntry(arenaIdValue, arenaJson));
ok(ready.run('ARENA_ROOM_BOOT.state') === 'ready' && ready.run('ACTIVE_ARENA_ID') === arenaIdValue && ready.context.ARENA_JSON === arenaJson, 'cached arena for the id: ARENA_JSON and the active id are set');
const missing = createPage('#room=PABCDE&arena=' + arenaIdValue, cacheEntry(otherId, arenaJson));
ok(missing.run('ARENA_ROOM_BOOT.state') === 'missing' && missing.run('ACTIVE_ARENA_ID') === null && !('ARENA_JSON' in missing.context), 'cache holds another arena: state missing, nothing set');
ok(createPage('#room=PABCDE&arena=' + arenaIdValue).run('ARENA_ROOM_BOOT.state') === 'missing', 'empty cache: state missing');
const forged = createPage('#room=PABCDE&arena=' + otherId, cacheEntry(otherId, arenaJson));
ok(forged.run('ARENA_ROOM_BOOT.state') === 'missing' && !('ARENA_JSON' in forged.context), 'cached json whose hash differs from the id: state missing, so it is fetched again');
const corrupted = createPage('#room=PABCDE&arena=' + arenaIdValue, cacheEntry(arenaIdValue, '{"v":1'));
ok(corrupted.run('ARENA_ROOM_BOOT.state') === 'missing' && corrupted.run('ACTIVE_ARENA_ID') === null, 'cached json that does not decode: state missing');
ok(createPage('#room=PABCDE&arena=NOT-AN-ID').run('ARENA_ROOM_BOOT.state') === 'bad', 'malformed arena param: state bad');
ok(createPage('#room=PABCDE&arena=' + arenaIdValue, { 'vibeCity.arenaRoomCache': '{oops' }).run('ARENA_ROOM_BOOT.state') === 'missing', 'unreadable cache entry counts as missing');

console.log('2) hash builder');
ok(plain.run("arenaRoomHash('PABCDE', null)") === 'room=PABCDE', 'no arena: bare room hash');
const builtHash = plain.run(`arenaRoomHash('PABCDE', '${arenaIdValue}')`);
ok(builtHash === 'room=PABCDE&arena=' + arenaIdValue, 'arena: room plus arena param');
ok(createPage('#' + builtHash, cacheEntry(arenaIdValue, arenaJson)).run('ACTIVE_ARENA_ID') === arenaIdValue && /room=([a-z0-9]{4,12})/i.exec(builtHash)[1] === 'PABCDE', 'built hash round-trips through the boot and the room code parser');

console.log('3) fetch and cache');
const fetched = createPage('#room=PABCDE');
const reordered = { edits: arenaDef.edits, seed: 'ROOM01', size: 'P', name: '  Room arena ', v: 1 };
fetched.context.fetch = async url => { fetched.calls.fetches.push(url); return { ok: true, json: async () => ({ ok: true, id: arenaIdValue, arena: reordered }) }; };
const fetchResult = await fetched.run(`arenaRoomFetch('${arenaIdValue}')`);
ok(fetchResult.ok === true && fetched.calls.fetches[0] === 'https://api.test/arenas/' + arenaIdValue, 'fetches runApiBase() + /arenas/<id>');
ok(JSON.parse(fetched.storage.get('vibeCity.arenaRoomCache')).json === arenaJson, 'caches the canonical json, whatever key order or name padding the server sent');
const fetchWith = async (fetchImpl, id = arenaIdValue, extra = {}) => {
  const page = createPage('#room=PABCDE', {}, { fetch: fetchImpl, ...extra });
  return { result: await page.run(`arenaRoomFetch('${id}')`), page };
};
const respond = (status, body) => async () => ({ ok: status === 200, json: async () => body });
ok((await fetchWith(respond(404, { ok: false }))).result.error === 'noarena', '404: noarena');
ok((await fetchWith(async () => { throw new Error('offline'); })).result.error === 'noarena', 'network failure: noarena');
ok((await fetchWith(async () => ({ ok: true, json: async () => { throw new Error('html'); } }))).result.error === 'noarena', 'unparsable body: noarena');
ok((await fetchWith(respond(200, {}), arenaIdValue, { runApiBase: () => null })).result.error === 'noarena', 'no server configured: noarena');
const tampered = await fetchWith(respond(200, { ok: true, id: otherId, arena: arenaDef }), otherId);
ok(tampered.result.error === 'arenabad' && !tampered.page.storage.has('vibeCity.arenaRoomCache'), 'arena whose hash differs from the id: arenabad, nothing cached');
ok((await fetchWith(respond(200, { ok: true, id: otherId, arena: arenaDef }))).result.error === 'arenabad', 'response for another id: arenabad');
ok((await fetchWith(respond(200, { ok: true, id: arenaIdValue, arena: { ...arenaDef, size: 'X' } }))).result.error === 'arenabad', 'arena that does not decode: arenabad');
let unsafeRequested = false;
const unsafe = await fetchWith(async () => { unsafeRequested = true; return { ok: false }; }, '../admin');
ok(unsafe.result.error === 'arenabad' && !unsafeRequested, 'malformed id: arenabad without any request');
const noStorage = await fetchWith(respond(200, { ok: true, id: arenaIdValue, arena: arenaDef }), arenaIdValue, { store: { set() {} } });
ok(noStorage.result.error === 'noarena', 'cache that cannot be written: noarena instead of a reload loop');

console.log('4) boot flow');
const missingBoot = createPage('#room=PABCDE&arena=' + arenaIdValue);
missingBoot.run('arenaRoomBoot()');
await settle();
ok(missingBoot.calls.panels === 1 && missingBoot.calls.statuses[0] === 'join.connecting' && missingBoot.calls.reloads === 1 && missingBoot.storage.has('vibeCity.arenaRoomCache'), 'missing: join panel, fetch, cache, reload');
const lostBoot = createPage('#room=PABCDE&arena=' + arenaIdValue, {}, { fetch: respond(404, { ok: false }) });
lostBoot.run('arenaRoomBoot()');
await settle();
ok(lostBoot.calls.errors.join() === 'noarena' && lostBoot.calls.reloads === 0, 'fetch failure: join panel with noarena, no reload');
const staleBoot = createPage('#room=PABCDE&arena=' + arenaIdValue, cacheEntry(arenaIdValue, otherArenaJson));
staleBoot.run('arenaRoomBoot()');
await settle();
ok(staleBoot.calls.fetches.length === 1 && staleBoot.calls.reloads === 1 && JSON.parse(staleBoot.storage.get('vibeCity.arenaRoomCache')).json === arenaJson, 'wrong json cached for the id: one fetch replaces it, then one reload');
ok(createPage('#room=PABCDE&arena=' + arenaIdValue, Object.fromEntries(staleBoot.storage)).run('ARENA_ROOM_BOOT.state') === 'ready', 'the reloaded page boots ready on the refetched copy');
const staleAgain = createPage('#room=PABCDE&arena=' + arenaIdValue, cacheEntry(arenaIdValue, otherArenaJson), { fetch: respond(200, { ok: true, id: arenaIdValue, arena: otherArenaDef }) });
staleAgain.run('arenaRoomBoot()');
await settle();
ok(staleAgain.calls.errors.join() === 'arenabad' && staleAgain.calls.reloads === 0, 'fresh copy that also fails verification: arenabad, no reload');
const unstable = createPage('#room=PABCDE&arena=' + arenaIdValue);
unstable.context.store = { set: (key, value) => unstable.storage.set('vibeCity.' + key, JSON.stringify({ ...value, json: otherArenaJson })) };
unstable.run('arenaRoomBoot()');
await settle();
ok(unstable.calls.errors.join() === 'noarena' && unstable.calls.reloads === 0, 'cached copy that does not verify after the write: noarena instead of a reload loop');
const badBoot = createPage('#room=PABCDE&arena=NOT-AN-ID');
badBoot.run('arenaRoomBoot()');
ok(badBoot.calls.errors.join() === 'arenabad' && badBoot.calls.fetches.length === 0 && badBoot.calls.reloads === 0, 'malformed id: join panel with arenabad, no fetch, no reload');

console.log('5) ok mismatch self-heal');
ok(plain.run("arenaRoomMismatch({ t: 'ok' })") === false, 'no arena on either side: join');
ok(plain.run(`arenaRoomMismatch({ t: 'ok', arenaId: '${arenaIdValue}' })`) === true, 'room has an arena the page lacks: mismatch');
ok(ready.run(`arenaRoomMismatch({ t: 'ok', arenaId: '${arenaIdValue}' })`) === false, 'same arena: join');
ok(ready.run("arenaRoomMismatch({ t: 'ok' })") === true, 'page has an arena the room lacks: mismatch');
plain.run(`arenaRoomRedirect({ t: 'ok', arenaId: '${arenaIdValue}' })`);
ok(plain.calls.shutdowns === 1 && plain.location.hash === 'room=PABCDE&arena=' + arenaIdValue && plain.calls.reloads === 1, 'redirect shuts down and reloads into the room with its arena');
ok(JSON.stringify(plain.calls.sent) === JSON.stringify([{ t: 'leave', shutdownsBefore: 0 }]), 'redirect leaves the room before it closes the socket');
ok(plain.storage.get('vibeCity.joinIntent') === JSON.stringify({ code: 'PABCDE', pass: 'pw', auto: true }), 'redirect stores an auto join intent that keeps the password');
ready.run("arenaRoomRedirect({ t: 'ok' })");
ok(ready.location.hash === 'room=PABCDE', 'room without an arena: reload drops the arena param');
const menuPage = createPage('#room=PABCDE&arena=' + arenaIdValue, cacheEntry(arenaIdValue, arenaJson));
menuPage.run('arenaRoomBackToMenu()');
ok(menuPage.location.hash === '#room=PABCDE' && menuPage.calls.reloads === 1, 'back to menu drops the arena param and keeps the room');
const resultSource = readSource('ui/result-screen.js');
ok((resultSource.match(/\$\('#runMenu'\)\.onclick = arenaRoomBackToMenu;/g) || []).length === 2 && !resultSource.includes("$('#runMenu').onclick = () => location.reload()"), 'both result screens go back to the menu without the arena');
const joinSource = readSource('ui/ui-join.js');
ok(/const inviteArenaId = joinInvite\.code === code \? joinInvite\.arenaId : null;\n\s*if \(code !== ROOM_CODE \|\| \(inviteArenaId && inviteArenaId !== ACTIVE_ARENA_ID\) \|\| activeRaceMap\(\)\) \{\n\s*store\.set\('joinIntent', \{ code, pass \}\);\n\s*arenaRoomReload\(code, inviteArenaId\);/.test(joinSource), 'join reloads into the pasted invite arena and away from a race map');
ok(joinSource.includes("joinInvite = { code: parseInviteCode(pasted), arenaId: parseInviteArena(pasted) };"), 'paste remembers the invite arena');

console.log('6) wiring');
const netSource = readSource('net/net-connect.js');
ok(/if \(m\.t === 'ok' && arenaRoomMismatch\(m\)\) \{ settled = true; clearTimeout\(timer\); netQueueEnd\(\); arenaRoomRedirect\(m\); return; \}\n\s*if \(m\.t === 'ok'\)/.test(netSource), 'a mismatching ok redirects before joining');
ok(/function inviteLink\(\) \{ return location\.href\.split\('#'\)\[0\] \+ '#' \+ arenaRoomHash\(ROOM_CODE, ACTIVE_ARENA_ID\); \}/.test(readSource('net/net-hud.js')), 'invite link keeps the arena');
ok(/function replayFreePlay\(\) \{[\s\S]*?store\.set\('spIntent', intent\);\n\s*arenaRoomReload\(ROOM_CODE, ACTIVE_ARENA_ID\);\n\}/.test(readSource('ui/result-screen.js')), 'replay keeps the arena');
const startupSource = readSource('ui/ui-startup.js');
ok(/^else if \(ARENA_ROOM_BOOT\.state === 'missing' \|\| ARENA_ROOM_BOOT\.state === 'bad'\) arenaRoomBoot\(\);\nelse if \(_spIntent/m.test(startupSource), 'startup resolves the arena before any intent and keeps intents for the next reload');
ok(/netJoin\(_joinIntent\.code, _joinIntent\.pass \|\| '', /.test(startupSource), 'auto join uses the stored password');
const pageHtml = readSource('../index.html');
ok(pageHtml.indexOf('js/arena/arena-room.js') < pageHtml.indexOf('js/ui/ui-startup.js') && pageHtml.indexOf('js/arena/arena-room.js') > pageHtml.indexOf('js/runs/run-client.js'), 'arena-room.js loads before ui-startup.js');

console.log('7) host worker on the arena');
const blobs = new Map(), revoked = [];
class FakeWorker {
  constructor(url, options) { this.url = url; this.options = options; this.posted = []; this.terminated = false; FakeWorker.last = this; }
  postMessage(message) { this.posted.push(message); }
  terminate() { this.terminated = true; }
}
class FakeURL extends URL {
  static createObjectURL(blob) { const url = 'blob:host/' + blobs.size; blobs.set(url, blob); return url; }
  static revokeObjectURL(url) { revoked.push(url); }
}
function startHostPage(activeArenaId) {
  const context = vm.createContext({
    URL: FakeURL, Worker: FakeWorker, Blob: class { constructor(parts, options) { this.text = parts.join(''); this.type = options.type; } },
    ROOM_CODE: 'PABCDE', ACTIVE_ARENA_ID: activeArenaId, ACTIVE_ARENA: activeArenaId ? JSON.parse(arenaJson) : null,
    net: { url: 'ws://localhost:8787', myId: 'p1', token: 'tok' },
    document: { baseURI: 'https://game.test/play/', querySelector: () => ({ content: 'js/sim-worker.js' }) },
    netSend() {}, netOnSnapshot() {}, rtcHostSendFrame() {}, rtcHostCloseAll() {},
  });
  vm.runInContext([readSource('arena/arena-def.js'), readSource('arena/arena-preview.js'), readSource('sim/sim-host.js')].join('\n'), context);
  context.simHostStart();
  return context;
}
const arenaHost = startHostPage(arenaIdValue);
const arenaWorker = FakeWorker.last;
const workerBlob = blobs.get(arenaWorker.url);
ok(workerBlob && workerBlob.type === 'text/javascript' && arenaWorker.options.name === 'PABCDE', 'arena host worker runs from a blob, still named after the room');
const workerScope = { imported: [] };
vm.runInNewContext(workerBlob.text, { self: workerScope, importScripts: (...urls) => workerScope.imported.push(...urls) });
ok(workerScope.ARENA_JSON === arenaJson && workerScope.SIM_BASE_URL === 'https://game.test/play/js/', 'blob sets self.ARENA_JSON to the canonical arena and self.SIM_BASE_URL');
ok(workerScope.imported.join() === 'https://game.test/play/js/sim-worker.js', 'blob imports the absolute worker url');
ok(arenaWorker.posted[0].type === 'start' && arenaWorker.posted[0].code === 'PABCDE', 'start message is unchanged');
arenaHost.simHostStop();
ok(arenaWorker.terminated && revoked.join() === arenaWorker.url, 'stopping the worker revokes the blob url');
startHostPage(null);
ok(FakeWorker.last.url === 'js/sim-worker.js' && blobs.size === 1, 'no arena: plain worker url, no blob');

console.log('8) error strings');
ok(/const NET_ERRS = \[[^\]]*'noarena', 'arenabad', 'reload'\];/.test(readSource('ui/ui-host.js')), 'NET_ERRS lists noarena, arenabad and reload');
const STR = new Function('localStorage', 'navigator', 'document', readSource('core/i18n.js') + '\n;return STR;')({ getItem: () => null, setItem() {} }, { language: 'it' }, undefined);
for (const key of ['net.err.noarena', 'net.err.arenabad']) {
  ok(typeof STR.en[key] === 'string' && typeof STR.it[key] === 'string' && STR.en[key] !== STR.it[key], key + ' exists in EN and IT');
  ok(!/\bturn[oi]\b/i.test(STR.it[key]), key + ' IT text avoids turno/turni');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
