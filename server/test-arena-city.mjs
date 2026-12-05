import { loadCity, cityDigest } from './arena-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const arenaDef = (overrides = {}, edits = {}) => ({
  v: 1, name: 'Test arena', size: 'P', seed: 'S33D01',
  ...overrides,
  edits: { roads: [], blocks: [], landmarks: [], ...edits },
});
const loadArena = (roomCode, def) => loadCity(roomCode, typeof def === 'string' ? def : JSON.stringify(def));
const digestOf = (roomCode, def) => cityDigest(loadArena(roomCode, def).run);

const plain = loadArena('PROOM2', arenaDef());
ok(cityDigest(plain.run) === cityDigest(loadCity('PS33D01').run), 'edit-free arena equals the room-code city of size + seed');
ok(plain.run('CITY_CODE') === 'PS33D01' && plain.run('ACTIVE_ARENA.seed') === 'S33D01', 'arena drives the city code');

const roomOnly = loadCity('PFALL1');
ok(roomOnly.run('ACTIVE_ARENA === null && CITY_CODE === ROOM_CODE && arenaPlacementErrors.length === 0'), 'no arena keeps the room code and no placement errors');

const streetFacts = plain.run(`(() => {
  const present = new Set(edges.map(e => e.a + ':' + e.b));
  const streets = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const a = j * NX + i;
    if (i < NX - 1 && j > 0 && j < NY - 1) streets.push([a, a + 1]);
    if (j < NY - 1 && i > 0 && i < NX - 1) streets.push([a, a + NX]);
  }
  const live = ([a, b]) => nodes[a].live && nodes[b].live;
  const isPresent = ([a, b]) => present.has(a + ':' + b);
  return { present: streets.find(s => isPresent(s)), absent: streets.find(s => live(s) && !isPresent(s)) };
})()`);
ok(Array.isArray(streetFacts.present) && Array.isArray(streetFacts.absent), 'edit-free city has a present and an absent non-ring street');

const hasEdge = (run, [a, b]) => run(`edges.some(e => e.a === ${a} && e.b === ${b})`);
const roadOff = loadArena('PROOM3', arenaDef({}, { roads: [[...streetFacts.present, 0]] }));
ok(!hasEdge(roadOff.run, streetFacts.present), 'road edit 0 removes a present street');
const roadOn = loadArena('PROOM3', arenaDef({}, { roads: [[...streetFacts.absent, 1]] }));
ok(hasEdge(roadOn.run, streetFacts.absent), 'road edit 1 adds an absent street');

const edgeKeysOf = run => run('edges.map(e => e.a + ":" + e.b)');
const neighbourEdit = [2, 10, 0];
const neighbourDef = arenaDef({}, { roads: [neighbourEdit] });
const plainKeys = new Set(edgeKeysOf(plain.run));
const firstKeys = edgeKeysOf(loadArena('PROOM3', neighbourDef).run);
const secondKeys = edgeKeysOf(loadArena('PROOM4', neighbourDef).run);
const changedKeys = [...plainKeys].filter(key => !firstKeys.includes(key)).concat(firstKeys.filter(key => !plainKeys.has(key)));
const sideEffects = changedKeys.filter(key => key !== '2:10');
ok(sideEffects.length > 0, 'a road edit can also change a neighbouring street (accepted behaviour)');
ok(JSON.stringify(firstKeys) === JSON.stringify(secondKeys), 'the neighbouring side effect is identical on every load');

const [parkCell, chinaCell] = plain.run(`(() => {
  const cells = [];
  for (let by = 2; by < DISTRICT_ROWS - 2; by++) for (let bx = 2; bx < DISTRICT_COLS - 2; bx++) if (!cellTouchesRail(bx, by)) cells.push([bx, by]);
  return [cells[0], cells[cells.length - 1]];
})()`);
const blocks = loadArena('PROOM4', arenaDef({}, { blocks: [[...parkCell, 'park'], [...chinaCell, 'chinatown']] })).run;
ok(blocks(`blockCat(${parkCell}) === PARK_CAT`), 'park block edit makes the cell a park');
ok(blocks(`districtAt(${chinaCell}) === CHINATOWN && blockCat(${chinaCell}) === BUILD_CAT`), 'chinatown block edit sets the district and building category');

const [hospitalX, hospitalY] = plain.run(`(() => { const h = landmarks.find(l => l.type === 'hospital'); return [h.x0, h.y0]; })()`);
const hospitalCell = [Math.floor(hospitalX / 14), Math.floor(hospitalY / 14)];
const fixed = loadArena('PROOM5', arenaDef({}, { landmarks: [['hospital', ...hospitalCell]] })).run;
const fixedHospital = fixed(`landmarks.find(l => l.type === 'hospital' && l.arena === true) || null`);
ok(!!fixedHospital, 'landmark edit places a fixed hospital');
ok(!!fixedHospital && Math.floor(fixedHospital.x0 / 14) === hospitalCell[0] && Math.floor(fixedHospital.y0 / 14) === hospitalCell[1], 'fixed hospital origin lies inside its cell');
ok(fixed(`landmarks.filter(l => l.type === 'hospital').length`) === 2, 'hospital count stays 2 with one fixed');
ok(fixed('arenaPlacementErrors.length') === 0, 'fitting landmark edit reports no placement error');

const cramped = loadArena('PROOM6', arenaDef({}, { landmarks: [['police', 0, 0]] })).run;
ok(JSON.stringify(cramped('arenaPlacementErrors')) === JSON.stringify([{ code: 'landmark-no-room', at: ['police', 0, 0] }]), 'landmark edit with no room reports landmark-no-room');
ok(cramped(`landmarks.filter(l => l.type === 'police').length`) === 2 && cramped(`landmarks.some(l => l.arena)`) === false, 'no-room landmark falls back to the full random count');

const editedDef = arenaDef({}, {
  roads: [[...streetFacts.present, 0], [...streetFacts.absent, 1]],
  blocks: [[...parkCell, 'park'], [...chinaCell, 'chinatown']],
  landmarks: [['hospital', ...hospitalCell]],
});
const editedDigest = digestOf('ROOMA1', editedDef);
ok(editedDigest === digestOf('XQ7Z9K', editedDef), 'same arena gives the same city in different rooms');
ok(editedDigest === digestOf('ROOMA1', editedDef), 'same arena gives the same city on reload');
const reordered = {
  edits: { landmarks: editedDef.edits.landmarks, blocks: [...editedDef.edits.blocks].reverse(), roads: [...editedDef.edits.roads].reverse() },
  seed: editedDef.seed, size: editedDef.size, name: '  ' + editedDef.name + ' ', v: 1,
};
ok(digestOf('ROOMA1', JSON.stringify(reordered, null, 2)) === editedDigest, 'reordered keys, edits and whitespace give the same city');

const large = loadArena('PROOM1', arenaDef({ size: 'G' })).run;
ok(large('MAP_W') === 368 && large('MAP_H') === 368, 'arena size G gives a 368x368 map');

const oversized = arenaDef({}, { roads: Array.from({ length: 3000 }, () => [1, 2, 1]) });
const undecodable = {
  'malformed JSON': ['{', 'without a name'],
  'text over the parse cap': ['x'.repeat(16384 * 8 + 1), 'without a name'],
  'definition over 16 KB': [JSON.stringify(oversized), '"Test arena"'],
  'unknown version': [JSON.stringify(arenaDef({ v: 2 })), '"Test arena"'],
};
for (const [label, [text, declaredName]] of Object.entries(undecodable)) {
  let message = null;
  try { loadCity('PFALL1', text); } catch (error) { message = String(error.message); }
  ok(!!message && message.includes(`Arena ${declaredName}`) && message.includes('does not decode'), label + ' throws instead of falling back (' + message + ')');
}
const badNameCity = loadArena('PFALL1', arenaDef({ name: 'zero​width' }));
ok(badNameCity.run('ACTIVE_ARENA.seed') === 'S33D01', 'generation does not run the store name check');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
