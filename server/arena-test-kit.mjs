import crypto from 'node:crypto';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

export function loadCity(roomCode, arenaJson) {
  const context = vm.createContext(stubs.makeSimStubs(roomCode, 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
  if (arenaJson !== undefined) context.ARENA_JSON = arenaJson;
  vm.runInContext(BUNDLE, context, { timeout: 5000 });
  return { run: expression => vm.runInContext(expression, context) };
}

export function cityDigest(run) {
  const hash = crypto.createHash('sha256');
  for (const gridName of ['grid', 'districtGrid', 'lmGrid']) hash.update(Buffer.from(run(`Array.from(${gridName})`)));
  hash.update(run(`JSON.stringify({
    edges: edges.map(e => [e.a, e.b]),
    signals: nodes.map(n => n.signal ? 1 : 0),
    landmarks: landmarks.map(l => [l.type, l.x0, l.y0, l.door.x, l.door.y])
  })`));
  return hash.digest('hex');
}
