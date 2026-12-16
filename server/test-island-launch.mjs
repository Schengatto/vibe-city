import vm from 'node:vm';
import { createRequire } from 'node:module';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readSource } from './render-test-kit.mjs';

const { createRoomSim, BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const ISLAND_CODE = 'ISLAND', DRAWS = 20;
const islandSim = nonce => createRoomSim(ISLAND_CODE, { timeout: 30000, globals: { ISLAND_SEED_NONCE: nonce } });
const sameList = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

function createStoredIntentSim(code, storedValues) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  context.localStorage.getItem = key => storedValues[key] ?? null;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  return context.__sim;
}

const alpha = islandSim('a'), beta = islandSim('b'), unsalted = createRoomSim(ISLAND_CODE, { timeout: 30000 });
ok(alpha._worldDigest() === beta._worldDigest(), 'different nonces keep the same island');
ok(alpha._worldDigest() === unsalted._worldDigest(), 'a nonce does not change the unsalted island');

const alphaDraws = alpha._drawGameplayRandom(DRAWS), betaDraws = beta._drawGameplayRandom(DRAWS);
ok(!sameList(alphaDraws, betaDraws), 'different nonces change gameplay randomness');
ok(sameList(alphaDraws, islandSim('a')._drawGameplayRandom(DRAWS)), 'the same nonce repeats the gameplay stream');
ok(!sameList(alphaDraws, unsalted._drawGameplayRandom(DRAWS)), 'a nonce changes the unsalted gameplay stream');

const storedIntentSim = createStoredIntentSim(ISLAND_CODE, { 'vibeCity.spIntent': JSON.stringify({ code: ISLAND_CODE, seedNonce: 'a' }) });
ok(sameList(storedIntentSim._drawGameplayRandom(DRAWS), alphaDraws), 'the nonce stored in the free play intent is read at boot');
const storedSaveSim = createStoredIntentSim(ISLAND_CODE, { 'vibeCity.save': JSON.stringify({ code: ISLAND_CODE, seedNonce: 'a' }) });
ok(sameList(storedSaveSim._drawGameplayRandom(DRAWS), alphaDraws), 'the nonce stored in the save is read at boot');

for (const code of ['PABC12', 'MABC12', 'GABC12']) {
  const plain = createRoomSim(code), salted = createRoomSim(code, { globals: { ISLAND_SEED_NONCE: 'a' } });
  ok(plain._worldDigest() === salted._worldDigest(), `${code} ignores the nonce: same world`);
  ok(sameList(plain._drawGameplayRandom(DRAWS), salted._drawGameplayRandom(DRAWS)), `${code} ignores the nonce: same gameplay stream`);
}
const savedPlain = createStoredIntentSim('PABC12', { 'vibeCity.save': JSON.stringify({ code: 'PABC12', seedNonce: 'a' }) });
ok(sameList(savedPlain._drawGameplayRandom(DRAWS), createRoomSim('PABC12')._drawGameplayRandom(DRAWS)), 'a P save keeps its procedural city and stream');

const freePlaySource = readSource('ui/ui-sp-setup.js');
const goStart = freePlaySource.indexOf('function startFreePlay()');
const goBody = freePlaySource.slice(goStart, freePlaySource.indexOf('\n}', goStart));
ok(goBody.includes('code: ISLAND_CODE, seedNonce: islandMakeSeedNonce()') && goBody.includes("location.hash = 'room=' + ISLAND_CODE"), 'a free play without a save starts the island with a fresh nonce');
ok(goBody.includes("if (savedFreePlay()) store.set('loadIntent', true);"), 'a free play with a save resumes it');
ok(!goBody.includes('makeSizedRoomCode') && !goBody.includes('else intent.code'), 'free play no longer builds a sized room code');
ok(!freePlaySource.includes('islandPreview') && !freePlaySource.includes('islandFreePlayEnabled'), 'the island preview flag is gone');
ok(!freePlaySource.includes('spSize') && !readSource('../index.html').includes('spSize'), 'the free play size field is gone');
ok((freePlaySource.match(/Math\.random\(\)\.toString\(36\)/g) || []).length === 1, 'the seed nonce generator lives in one helper');

const replaySource = readSource('ui/result-screen.js');
const replayStart = replaySource.indexOf('function replayFreePlay');
const replayBody = replaySource.slice(replayStart, replaySource.indexOf('\n}', replayStart));
ok(replayBody.includes('if (IS_ISLAND) intent.seedNonce = islandMakeSeedNonce();') && !replayBody.includes('Math.random'), 'play again re-salts an island game with a fresh nonce');

const gameplaySeedSource = readSource('world/island/island-gameplay-seed.js');
ok(gameplaySeedSource.includes('reseedGameplayRandom(ISLAND_SEED_NONCE)') && !readSource('world/entities.js').includes('reseedGameplayRandom'), 'the gameplay reseed lives in its own file, not in entities.js');
const scriptOrder = file => readSource('../index.html').indexOf('js/' + file);
ok(scriptOrder('world/island/island-gameplay-seed.js') > 0 && scriptOrder('world/island/island-gameplay-seed.js') < scriptOrder('world/entities.js'), 'index.html loads the gameplay reseed before entities.js');

const { handleCreate } = createRequire(import.meta.url)('./room-join');
for (const code of ['ISLAND', 'iabc12']) {
  const replies = [];
  handleCreate({ readyState: 1, send: raw => replies.push(JSON.parse(raw)) }, { code });
  ok(replies.length === 1 && replies[0].t === 'no' && replies[0].r === 'badcode', `the server refuses to create a room coded ${code}`);
}
const { createRoom: createRoomDirect } = createRequire(import.meta.url)('./room-create');
for (const code of ['ISLAND', 'iabc12', 'AB', 'TOO-LONG-CODE!']) {
  const replies = [];
  createRoomDirect({ readyState: 1, send: raw => replies.push(JSON.parse(raw)) }, { code });
  ok(replies.length === 1 && replies[0].t === 'no' && replies[0].r === 'badcode', `createRoom itself refuses the code ${code}`);
}

const startupSource = readSource('ui/ui-startup.js');
ok(startupSource.includes('ROOM_FROM_URL === _save.code') && !startupSource.includes('ISLAND_CODE'), 'a P save keeps its city: the load path compares save.code unchanged');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
