import vm from 'node:vm';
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
const goStart = freePlaySource.indexOf("onClick('spGo'");
const goBody = freePlaySource.slice(goStart, freePlaySource.indexOf('\n});', goStart));
ok(goBody.includes('const code = ISLAND_CODE;') && goBody.includes('seedNonce') && !goBody.includes("$('#spSize')") && !goBody.includes('makeSizedRoomCode'), 'free play intent uses the island code');

const startupSource = readSource('ui/ui-startup.js');
ok(startupSource.includes('ROOM_FROM_URL === _save.code') && !startupSource.includes('ISLAND_CODE'), 'a P save keeps its city: the load path compares save.code unchanged');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
