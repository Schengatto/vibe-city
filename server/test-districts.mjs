import { MIXED, RESIDENTIAL, INDUSTRIAL, CHINATOWN, PORT, DOWNTOWN, loadAllCities, createChecker } from './districts-test-helpers.mjs';
const { ok, finish } = createChecker();

console.log('1) block use');
const loaded = loadAllCities();
for (const city of Object.values(loaded)) {
  city.cats = city.run('Array.from({ length: DISTRICT_COLS * DISTRICT_ROWS }, (_, i) => { const bx = i % DISTRICT_COLS, by = Math.floor(i / DISTRICT_COLS); return { cat: blockCat(bx, by), rail: cellTouchesRail(bx, by) }; })');
}

const kindMismatch = Object.entries(loaded).filter(([, { run }]) => run('bldgs.every(b => { const d = districtAt(Math.floor(((b.x0 + b.x1) >> 1) / PERIOD), Math.floor(((b.y0 + b.y1) >> 1) / PERIOD)); return d === MIXED || b.kind === DISTRICT_KINDS[d]; })') !== true).map(([code]) => code);
ok(kindMismatch.length === 0, 'blockKind follows districts' + (kindMismatch.length ? ': ' + kindMismatch.join(', ') : ''));

const PLAZA_CAT = 2, PARK_CAT = 1;
const plazas = [], downtownParks = [];
let residentialCells = 0, residentialParks = 0, downtownPlazas = 0;
for (const [code, { districts, cats }] of Object.entries(loaded)) districts.grid.forEach((d, cell) => {
  const { cat, rail } = cats[cell];
  if (rail) return;
  if ((d === INDUSTRIAL || d === PORT) && cat === PLAZA_CAT) plazas.push(`${code}@${cell}`);
  if (d === RESIDENTIAL) { residentialCells++; if (cat === PARK_CAT) residentialParks++; }
  if (d === DOWNTOWN && cat === PARK_CAT) downtownParks.push(`${code}@${cell}`);
  if (d === DOWNTOWN && cat === PLAZA_CAT) downtownPlazas++;
});
ok(plazas.length === 0, 'no plazas in industrial or port cells' + (plazas.length ? ': ' + plazas.slice(0, 5).join(', ') : ''));
const parkShare = residentialParks / residentialCells;
ok(parkShare >= 0.27, `residential parks about 1/3 (${residentialParks}/${residentialCells} = ${parkShare.toFixed(3)})`);
ok(downtownParks.length === 0, `downtown no parks (${downtownPlazas} downtown plazas)` + (downtownParks.length ? ': ' + downtownParks.slice(0, 5).join(', ') : ''));

const missingLandmarks = Object.entries(loaded).filter(([, { run }]) => run("landmarks.filter(l => l.type !== 'army').length") !== 14).map(([code]) => code);
ok(missingLandmarks.length === 0, 'all landmarks placed' + (missingLandmarks.length ? ': ' + missingLandmarks.join(', ') : ''));

const LANDMARK_DISTRICTS = `landmarks.map(l => ({ type: l.type, district: districtAt(Math.floor(l.cx / T / PERIOD), Math.floor(l.cy / T / PERIOD)) }))`;
const landmarkDistricts = Object.values(loaded).map(({ run, districts }) => ({ placed: run(LANDMARK_DISTRICTS), hasDowntown: districts.grid.includes(DOWNTOWN) }));
const districtsOfType = (placed, type) => placed.filter(l => l.type === type).map(l => l.district);
const downtownBankDistricts = landmarkDistricts.filter(city => city.hasDowntown).flatMap(city => districtsOfType(city.placed, 'bank'));
const bankShare = downtownBankDistricts.filter(district => district === DOWNTOWN).length / downtownBankDistricts.length;
ok(bankShare >= 0.6, `preference: banks in downtown ${bankShare.toFixed(3)} of ${downtownBankDistricts.length}`);
const pairSpread = (placed, type) => new Set(districtsOfType(placed, type)).size >= 2;
const spreadShare = landmarkDistricts.filter(city => pairSpread(city.placed, 'police') && pairSpread(city.placed, 'hospital')).length / landmarkDistricts.length;
ok(spreadShare >= 0.75, `preference: police pair and hospital pair in different districts on ${spreadShare.toFixed(3)} of codes`);

console.log('2) building looks per theme');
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
    else if ((district === INDUSTRIAL || district === PORT) && t === TREE) stats.industrialTrees++;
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
    const downtownBonus = b.district === DOWNTOWN && b.style === 'tower' ? 8 : 0;
    if (![0, 4, 8].includes(b.lift - baseLift[b.style] - downtownBonus)) audit.wrong++;
  }
  return audit;
})()`;
const storeyAudits = Object.values(loaded).map(({ run }) => run(STOREY_LIFT_AUDIT));
ok(storeyAudits.some(a => a.tall > 0) && storeyAudits.every(a => a.wrong === 0), 'apartment and tower storey variation is always 0, 4 or 8');
ok(residentialStats.every(s => s.trees + s.courts > 0) && treeShares.every(share => share >= 0.18 && share <= 0.32),
  `residential courts: trees 18-32% (${shareRange(treeShares)})`);
ok(industrialStats.length > 0 && industrialStats.every(s => s.wrongIndustrial === 0 && s.industrialBuildings > 0),
  `industrial and port buildings are warehouse or workshop (${industrialStats.length} codes, ${industrialStats.reduce((sum, s) => sum + s.industrialBuildings, 0)} buildings)`);
ok(industrialStats.every(s => s.industrialTrees === 0), 'industrial no trees: no TREE in built-up industrial or port cells');

const THEME_LOOKS = `(() => {
  const looks = { downtown: 0, downtownTowers: 0, downtownLift: 0, midtown: 0, midtownWrong: 0, midtownTowers: 0, midtownLift: 0 };
  for (const b of bldgs) {
    const tower = b.style === 'tower';
    if (b.district === DOWNTOWN) { looks.downtown++; if (tower) { looks.downtownTowers++; looks.downtownLift += b.lift; } }
    if (b.district !== MIXED) continue;
    looks.midtown++;
    if (['house', 'warehouse', 'workshop'].includes(b.style)) looks.midtownWrong++;
    if (tower) { looks.midtownTowers++; looks.midtownLift += b.lift; }
  }
  return looks;
})()`;
const themeLooks = Object.entries(loaded).map(([code, { run }]) => ({ code, ...run(THEME_LOOKS) }));
const total = key => themeLooks.reduce((sum, looks) => sum + looks[key], 0);
const towerShares = themeLooks.map(looks => looks.downtownTowers / looks.downtown), towerShare = total('downtownTowers') / total('downtown');
const downtownMeanLift = total('downtownLift') / total('downtownTowers'), midtownMeanLift = total('midtownLift') / total('midtownTowers');
ok(themeLooks.every(looks => looks.downtown > 0) && towerShare >= 0.6 && downtownMeanLift > midtownMeanLift,
  `downtown towers: ${towerShare.toFixed(3)} of buildings are towers (per code ${shareRange(towerShares)}), mean lift ${downtownMeanLift.toFixed(1)} over midtown ${midtownMeanLift.toFixed(1)}`);
const midtownWrong = themeLooks.filter(looks => looks.midtownWrong > 0).map(looks => `${looks.code} ${looks.midtownWrong}`);
ok(total('midtown') > 0 && midtownWrong.length === 0, `midtown no houses or warehouses (${total('midtown')} buildings)` + (midtownWrong.length ? ': ' + midtownWrong.slice(0, 6).join(', ') : ''));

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
  const junction = nodes.filter(node => node.sharesSignalOf === undefined).reduce((best, node) => distanceToGate(node) < distanceToGate(best) ? node : best);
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

console.log('4) district seeds without a free cell');
const { run: seedRun } = Object.values(loaded)[0];
const emptySeed = seedRun('(() => { const before = districtSeeds.length; const seed = addDistrictSeed([], MIXED, 0, 0); return { seed, added: districtSeeds.length - before }; })()');
ok(emptySeed.seed === null && emptySeed.added === 0, 'a district seed with no free cell is skipped');
ok(seedRun('placeDowntownSeed([])') === null, 'downtown seed with no seedable cell is skipped');

finish();
