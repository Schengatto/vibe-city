import { readFileSync } from 'node:fs';
import { loadCity } from './arena-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaDef = (size, seed, edits = {}) => ({
  v: 1, name: 'Check arena', size, seed,
  edits: { roads: [], blocks: [], landmarks: [], ...edits },
});
const loadArena = def => loadCity('CROOM1', JSON.stringify(def));
const errorsOf = def => loadArena(def).run('arenaCityErrors()');
const hasError = (errors, code, at) => errors.some(error => error.code === code && (at === undefined || JSON.stringify(error.at) === JSON.stringify(at)));

const roomOnly = loadCity('PFALL1').run;
ok(roomOnly('ACTIVE_ARENA === null') && roomOnly('arenaCityErrors().length') === 0, 'a room without an arena has no city errors');

for (const size of ['P', 'M', 'G']) for (const seed of ['CHK001', 'CHK002', 'CHK003', 'CHK004']) {
  const errors = errorsOf(arenaDef(size, seed));
  ok(errors.length === 0, `edit-free arena ${size} ${seed} has no city errors ${JSON.stringify(errors)}`);
}

const base = arenaDef('G', 'CHK001');
const facts = loadArena(base).run(`(() => {
  const armyNode = nodes.findIndex(node => !node.live);
  const armyI = armyNode % NX, armyJ = (armyNode - armyI) / NX;
  const id = (i, j) => j * NX + i;
  const clearOfArmy = (i0, j0, i1, j1) => armyI < i0 || armyI > i1 || armyJ < j0 || armyJ > j1;
  const corners = [];
  for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) corners.push([i, j]);
  const spot = corners.find(([i, j]) => i + 1 < NX - 1 && j + 1 < NY - 1 && clearOfArmy(i - 2, j - 2, i + 3, j + 3));
  const groupRoads = [], patchRoads = [];
  let hollowCell = null;
  if (spot) {
    const [i0, j0] = spot;
    for (const j of [j0, j0 + 1]) groupRoads.push([id(i0 - 1, j), id(i0, j), 0], [id(i0, j), id(i0 + 1, j), 1], [id(i0 + 1, j), id(i0 + 2, j), 0]);
    for (const i of [i0, i0 + 1]) groupRoads.push([id(i, j0 - 1), id(i, j0), 0], [id(i, j0), id(i, j0 + 1), 1], [id(i, j0 + 1), id(i, j0 + 2), 0]);
    for (const [first, second] of groupRoads) patchRoads.push([first, second, 0]);
    const nearCorner = nodes[id(i0 - 1, j0 - 1)], farCorner = nodes[id(i0 + 2, j0 + 2)];
    hollowCell = [Math.round((nearCorner.x + farCorner.x) / 2 / T / PERIOD), Math.round((nearCorner.y + farCorner.y) / 2 / T / PERIOD)];
  }
  const cells = [];
  for (let by = 2; by < DISTRICT_ROWS - 2; by++) for (let bx = 2; bx < DISTRICT_COLS - 2; bx++) cells.push([bx, by]);
  return {
    NX, deadNodes: nodes.flatMap((node, k) => (node.live ? [] : [k])),
    groupRoads, patchRoads, hollowCell,
    railCell: cells.find(([bx, by]) => cellTouchesRail(bx, by)),
    quietCell: cells.find(([bx, by]) => !cellTouchesRail(bx, by)),
  };
})()`);

ok(facts.groupRoads.length === 12 && facts.patchRoads.length === 12, 'the base city has room for a 2x2 node group and a 3x3 face patch away from the army island');

const isolated = errorsOf(arenaDef('G', 'CHK001', { roads: facts.groupRoads }));
ok(hasError(isolated, 'roads-disconnected'), 'isolating a 2x2 node group gives roads-disconnected ' + JSON.stringify(isolated));

const hollow = errorsOf(arenaDef('G', 'CHK001', { roads: facts.patchRoads }));
ok(hasError(hollow, 'block-unreachable'), 'dropping the streets of a 3x3 face patch gives block-unreachable ' + JSON.stringify(hollow));

const [hollowX, hollowY] = facts.hollowCell;
const hollowBlocks = [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [hollowX + dx, hollowY + dy, 'industrial']));
const doorlessBank = ['bank', hollowX, hollowY];
const doorless = errorsOf(arenaDef('G', 'CHK001', { roads: facts.patchRoads, blocks: hollowBlocks, landmarks: [doorlessBank] }));
ok(hasError(doorless, 'landmark-no-door', doorlessBank), 'a bank in the middle of the hollow patch gives landmark-no-door ' + JSON.stringify(doorless));

ok(facts.deadNodes.length === 2, 'the full base takes two nodes ' + JSON.stringify(facts.deadNodes));
for (const deadNode of facts.deadNodes) {
  const addedRoad = [deadNode - facts.NX, deadNode, 1], removedRoad = [deadNode - facts.NX, deadNode, 0];
  const added = errorsOf(arenaDef('G', 'CHK001', { roads: [addedRoad] }));
  ok(hasError(added, 'road-on-army', addedRoad), `a road added on dead node ${deadNode} gives road-on-army ` + JSON.stringify(added));
  const removed = errorsOf(arenaDef('G', 'CHK001', { roads: [removedRoad] }));
  ok(removed.length === 0, `a road removed on dead node ${deadNode} gives no error ` + JSON.stringify(removed));
}

const publishedArenas = JSON.parse(readFileSync(new URL('./fixtures/published-arenas.json', import.meta.url), 'utf8'));
for (const [arenaId, definition] of Object.entries(publishedArenas)) {
  const errors = errorsOf(definition);
  ok(errors.length === 0, `published arena ${arenaId} has no city errors ` + JSON.stringify(errors));
}

const railBlock = [...facts.railCell, 'park'];
const railErrors = errorsOf(arenaDef('G', 'CHK001', { blocks: [railBlock] }));
ok(hasError(railErrors, 'block-on-rail', railBlock), 'a block edit on a rail cell gives block-on-rail ' + JSON.stringify(railErrors));

const bankEdit = ['bank', ...facts.quietCell];
const parkBank = loadArena(arenaDef('G', 'CHK001', { blocks: [[...facts.quietCell, 'park']], landmarks: [bankEdit] })).run;
ok(hasError(parkBank('arenaCityErrors()'), 'landmark-no-room', bankEdit), 'a bank on a park cell gives landmark-no-room');
ok(parkBank("landmarks.filter(landmark => landmark.type === 'bank').length") === 2, 'the city still has 2 banks');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
