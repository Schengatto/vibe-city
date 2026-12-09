import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
const { createRoomSim, BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const PINNED_WORLDS = {
  PABC12: { digest: 1383486452, sig: 1435807789 },
  MABC12: { digest: -1446696950, sig: -1777514409 },
  GABC12: { digest: 2002528312, sig: -308584263 },
  PQRS77: { digest: 529498372, sig: 1183657397 },
  PSHIFT: { digest: 280793753, sig: 1366078252 },
  PXMAS: { digest: -1512243949, sig: 1124771283 },
  PHRBR2: { digest: 1454701741, sig: 1231325236 },
  MTWN42: { digest: 908725922, sig: -1904667926 },
  GRNG72: { digest: -451845799, sig: 1130135714 },
  MBRDG9: { digest: -1622296701, sig: 1803337898 },
  ISLAND: { digest: -1594376764, sig: -936390796 },
};
const PEACE_WORLD = { code: 'PABC12', digest: -1760913245, sig: -567724716 };

function createPeaceRoomSim(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  const savedValues = { 'vibeCity.spIntent': JSON.stringify({ code, violence: false }) };
  context.localStorage.getItem = key => savedValues[key] ?? null;
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  return context.__sim;
}

function checkWorld(label, sim, pinned) {
  const digest = sim._worldDigest(), { sig } = sim.worldInfo();
  console.log(`${label} digest=${digest} sig=${sig}`);
  ok(digest === pinned.digest, `${label}: world digest is unchanged`);
  ok(sig === pinned.sig, `${label}: grid and landmark signature is unchanged`);
}

for (const [code, pinned] of Object.entries(PINNED_WORLDS)) checkWorld(code, createRoomSim(code, { timeout: 30000 }), pinned);
checkWorld(`${PEACE_WORLD.code} (violence off)`, createPeaceRoomSim(PEACE_WORLD.code), PEACE_WORLD);

const violentSim = createRoomSim(PEACE_WORLD.code), peaceSim = createPeaceRoomSim(PEACE_WORLD.code);
ok(violentSim._worldDigest() !== peaceSim._worldDigest(), 'violence off generates a different world from violence on');
ok(createRoomSim('PABC12')._worldDigest() === violentSim._worldDigest(), 'the digest is deterministic across sims');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
