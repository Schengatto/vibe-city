import { loadCity } from './arena-test-kit.mjs';
import { createChecker } from './districts-test-helpers.mjs';

const { ok, finish } = createChecker();
const GUARANTEED_COUNT = 2;
const SWEEP_CODES = ['P', 'M', 'G'].flatMap(size => Array.from({ length: 20 }, (_, index) => size + 'LMG' + String(index).padStart(2, '0')));
const countsOf = run => run(`({ police: landmarks.filter(l => l.type === 'police').length, hospital: landmarks.filter(l => l.type === 'hospital').length })`);
const describeCounts = counts => `police ${counts.police}, hospital ${counts.hospital}`;

console.log('1) generated cities');
const short = SWEEP_CODES.map(code => ({ code, counts: countsOf(loadCity(code).run) }))
  .filter(({ counts }) => counts.police < GUARANTEED_COUNT || counts.hospital < GUARANTEED_COUNT);
ok(short.length === 0, `${SWEEP_CODES.length} codes have at least two police stations and two hospitals` + short.map(({ code, counts }) => ` ${code} (${describeCounts(counts)})`).join(','));

console.log('1b) greater Libre City');
const island = loadCity('ISLAND').run;
const islandCounts = countsOf(island);
ok(islandCounts.police >= 2 * GUARANTEED_COUNT && islandCounts.hospital >= 2 * GUARANTEED_COUNT, 'ISLAND doubles the guaranteed police and hospitals (' + describeCounts(islandCounts) + ')');
const eastCountOf = type => island(`landmarks.filter(l => l.type === '${type}' && spCityLandmassAt(l.x0, l.y0) === SP_CITY_LANDMASS.east).length`);
const eastCounts = { police: eastCountOf('police'), hospital: eastCountOf('hospital') };
ok(eastCounts.police >= 1 && eastCounts.hospital >= 1, 'ISLAND has a police station and a hospital on the east island (' + describeCounts(eastCounts) + ')');

console.log('2) stress arena');
const KEPT_AREAS = [[6, 9], [3, 7]];
const keptCell = (bx, by) => KEPT_AREAS.some(([ax, ay]) => bx >= ax && bx <= ax + 1 && by >= ay && by <= ay + 1);
const parkBlocks = keep => {
  const blocks = [];
  for (let by = 0; by < 14; by++) for (let bx = 0; bx < 14; bx++) if (!keep(bx, by)) blocks.push([bx, by, 'park']);
  return blocks;
};
const arenaJson = blocks => JSON.stringify({ v: 1, name: 'Stress arena', size: 'P', seed: 'S33D01', edits: { roads: [], blocks, landmarks: [] } });
const PAIR_GAPS = `['police', 'hospital'].map(type => { const pair = landmarks.filter(l => l.type === type); return pair.length > 1 ? Math.round(dist(pair[0].cx, pair[0].cy, pair[1].cx, pair[1].cy)) : 0; })`;
const loadStress = (roomCode, blocks) => {
  try {
    const { run } = loadCity(roomCode, arenaJson(blocks));
    return { counts: countsOf(run), pairGaps: run(PAIR_GAPS), guaranteed: run('JSON.stringify(GUARANTEED_LANDMARKS)') };
  } catch (error) { return { error: String(error.message) }; }
};

const stress = loadStress('PSTRS1', parkBlocks(keptCell));
ok(!stress.error, 'two building areas load without throwing' + (stress.error ? ': ' + stress.error : ''));
ok(!!stress.counts && stress.counts.police >= GUARANTEED_COUNT && stress.counts.hospital >= GUARANTEED_COUNT, 'two building areas hold two police stations and two hospitals' + (stress.counts ? ' (' + describeCounts(stress.counts) + ')' : ''));
ok(stress.guaranteed === JSON.stringify(['police', 'hospital']), `guaranteed landmarks are police and hospital (${stress.guaranteed})`);
const relaxedGaps = (stress.pairGaps || []).filter(gap => gap >= 900 && gap < 1700);
ok(relaxedGaps.length > 0, `the stress arena forces the relaxed scan (police and hospital pair gaps ${stress.pairGaps} px)`);

const roomless = loadStress('PSTRS2', parkBlocks(() => false));
ok(!roomless.error, 'an all-park arena loads without throwing' + (roomless.error ? ': ' + roomless.error : ''));
ok(!!roomless.counts && roomless.counts.police < GUARANTEED_COUNT, 'an all-park arena gets fewer police stations' + (roomless.counts ? ' (' + describeCounts(roomless.counts) + ')' : ''));

finish();
