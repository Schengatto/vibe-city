import { RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT, loadAllCities, createChecker } from './districts-test-helpers.mjs';
const { ok, finish } = createChecker();

console.log('1) block use');
const loaded = loadAllCities();
for (const city of Object.values(loaded)) {
  city.cats = city.run('Array.from({ length: DISTRICT_COLS * DISTRICT_ROWS }, (_, i) => { const bx = i % DISTRICT_COLS, by = Math.floor(i / DISTRICT_COLS); return { cat: blockCat(bx, by), rail: cellTouchesRail(bx, by) }; })');
}

const kindMismatch = Object.entries(loaded).filter(([, { run }]) => run('bldgs.every(b => { const d = districtAt(Math.floor(((b.x0 + b.x1) >> 1) / PERIOD), Math.floor(((b.y0 + b.y1) >> 1) / PERIOD)); return d === MIXED || b.kind === DISTRICT_KINDS[d]; })') !== true).map(([code]) => code);
ok(kindMismatch.length === 0, 'blockKind follows districts' + (kindMismatch.length ? ': ' + kindMismatch.join(', ') : ''));

const PLAZA_CAT = 2, PARK_CAT = 1;
const plazas = [];
let residentialCells = 0, residentialParks = 0;
for (const [code, { districts, cats }] of Object.entries(loaded)) districts.grid.forEach((d, cell) => {
  const { cat, rail } = cats[cell];
  if (rail) return;
  if ((d === INDUSTRIAL || d === PORT) && cat === PLAZA_CAT) plazas.push(`${code}@${cell}`);
  if (d === RESIDENTIAL) { residentialCells++; if (cat === PARK_CAT) residentialParks++; }
});
ok(plazas.length === 0, 'no plazas in industrial or port cells' + (plazas.length ? ': ' + plazas.slice(0, 5).join(', ') : ''));
const parkShare = residentialParks / residentialCells;
ok(parkShare >= 0.27, `residential parks about 1/3 (${residentialParks}/${residentialCells} = ${parkShare.toFixed(3)})`);

const missingLandmarks = Object.entries(loaded).filter(([, { run }]) => run("landmarks.filter(l => l.type !== 'army').length") !== 14).map(([code]) => code);
ok(missingLandmarks.length === 0, 'all landmarks placed' + (missingLandmarks.length ? ': ' + missingLandmarks.join(', ') : ''));

console.log('2) residential and industrial looks');
const LOOK_STATS = `(() => {
  const stats = { houses: 0, buildings: 0, apartments: 0, wrongApartments: 0, trees: 0, courts: 0, industrialTrees: 0, wrongIndustrial: 0, industrialBuildings: 0 };
  for (const b of bldgs) {
    if (b.district === RESIDENTIAL) {
      stats.buildings++;
      if (b.style === 'house') stats.houses++;
      if (b.style === 'apartment') { stats.apartments++; if (b.lift !== 11) stats.wrongApartments++; }
    } else if (b.district === INDUSTRIAL || b.district === PORT) {
      stats.industrialBuildings++;
      if (b.style !== 'warehouse' && b.style !== 'workshop') stats.wrongIndustrial++;
    }
  }
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const bx = Math.floor(x / PERIOD), by = Math.floor(y / PERIOD), district = districtAt(bx, by), t = grid[gi(x, y)];
    if (blockCat(bx, by) !== BUILD_CAT) continue;
    if (district === RESIDENTIAL) { if (t === TREE) stats.trees++; else if (t === COURT) stats.courts++; }
    else if (district === INDUSTRIAL && t === TREE) stats.industrialTrees++;
  }
  return stats;
})()`;
const residentialStats = [], industrialStats = [];
for (const [code, { run, districts }] of Object.entries(loaded)) {
  const present = new Set(districts.grid);
  if (!present.has(RESIDENTIAL) && !present.has(INDUSTRIAL) && !present.has(PORT)) continue;
  const stats = run(LOOK_STATS);
  if (present.has(RESIDENTIAL)) residentialStats.push({ code, ...stats });
  if (present.has(INDUSTRIAL) || present.has(PORT)) industrialStats.push({ code, ...stats });
}
const houseShares = residentialStats.map(s => s.houses / s.buildings);
const treeShares = residentialStats.map(s => s.trees / (s.trees + s.courts));
const shareRange = shares => `${Math.min(...shares).toFixed(2)}-${Math.max(...shares).toFixed(2)}`;
ok(residentialStats.length > 0 && residentialStats.every(s => s.buildings > 0) && houseShares.every(share => share >= 0.6),
  `residential: houses >= 60% of buildings (${residentialStats.length} codes, ${shareRange(houseShares)})`);
ok(residentialStats.every(s => s.apartments > 0), 'every residential code has apartments');
ok(residentialStats.every(s => s.wrongApartments === 0), 'residential apartments all at lift 11');
const STOREY_LIFT_AUDIT = `(() => {
  const baseLift = { apartment: 11, tower: 16 }, audit = { tall: 0, wrong: 0 };
  for (const b of bldgs) {
    if (b.district === RESIDENTIAL || !(b.style in baseLift)) continue;
    audit.tall++;
    if (![0, 4, 8].includes(b.lift - baseLift[b.style])) audit.wrong++;
  }
  return audit;
})()`;
const storeyAudits = Object.values(loaded).map(({ run }) => run(STOREY_LIFT_AUDIT));
ok(storeyAudits.some(a => a.tall > 0) && storeyAudits.every(a => a.wrong === 0), 'apartment and tower storey variation is always 0, 4 or 8');
ok(residentialStats.every(s => s.trees + s.courts > 0) && treeShares.every(share => share >= 0.18 && share <= 0.32),
  `residential courts: trees 18-32% (${shareRange(treeShares)})`);
ok(industrialStats.length > 0 && industrialStats.every(s => s.wrongIndustrial === 0 && s.industrialBuildings > 0),
  `industrial and port buildings are warehouse or workshop (${industrialStats.length} codes, ${industrialStats.reduce((sum, s) => sum + s.industrialBuildings, 0)} buildings)`);
ok(industrialStats.every(s => s.industrialTrees === 0), 'no TREE in built-up industrial cells');

console.log('3) chinatown');
const CHINA_BUILDINGS = `(() => {
  const stats = { buildings: 0, wrong: 0 };
  for (const b of bldgs) {
    if (b.district !== CHINATOWN) continue;
    stats.buildings++;
    if (b.kind !== CHINA_KIND || (b.style !== 'pagoda' && b.style !== 'chinashop')) stats.wrong++;
  }
  return stats;
})()`;
const CHINA_GATE = `(() => {
  if (!chinaGate) return null;
  const tileOf = point => tileAt(Math.floor(point.x / T), Math.floor(point.y / T));
  const distanceToGate = node => Math.hypot(node.x - chinaGate.x, node.y - chinaGate.y);
  const junction = nodes.reduce((best, node) => distanceToGate(node) < distanceToGate(best) ? node : best);
  const leftTile = tileOf(chinaGate.left), rightTile = tileOf(chinaGate.right);
  return {
    onRoad: tileOf(chinaGate) === ROAD, pillarsOnSidewalk: leftTile === SIDEWALK && rightTile === SIDEWALK,
    pillarsPassable: !solidTile(Math.floor(chinaGate.left.x / T), Math.floor(chinaGate.left.y / T)) && !solidTile(Math.floor(chinaGate.right.x / T), Math.floor(chinaGate.right.y / T)),
    junctionDistrict: districtAt(Math.floor(junction.x / T / PERIOD), Math.floor(junction.y / T / PERIOD)),
    gateDistance: distanceToGate(junction) / T,
  };
})()`;
const chinaBuildingStats = [], gateWrong = [];
for (const [code, { run, districts }] of Object.entries(loaded)) {
  const hasChinatown = districts.grid.includes(CHINATOWN), gate = run(CHINA_GATE);
  if (hasChinatown) chinaBuildingStats.push({ code, ...run(CHINA_BUILDINGS) });
  if (hasChinatown !== (gate !== null)) gateWrong.push(`${code}: gate ${gate !== null} but chinatown ${hasChinatown}`);
  else if (gate && !(gate.onRoad && gate.pillarsOnSidewalk && gate.pillarsPassable && gate.junctionDistrict === CHINATOWN && Math.abs(gate.gateDistance - 4.5) < 0.01)) gateWrong.push(`${code}: ${JSON.stringify(gate)}`);
}
ok(chinaBuildingStats.length > 0 && chinaBuildingStats.every(s => s.buildings > 0 && s.wrong === 0),
  `chinatown buildings are pagoda or chinashop (${chinaBuildingStats.length} codes, ${chinaBuildingStats.reduce((sum, s) => sum + s.buildings, 0)} buildings)`);
ok(gateWrong.length === 0, 'paifang: present exactly with a chinatown, on the road, pillars on passable sidewalk, junction in chinatown' + (gateWrong.length ? ': ' + gateWrong.slice(0, 4).join('; ') : ''));

finish();
