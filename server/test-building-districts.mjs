import { readSource, readCitySource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';
import { loadAllCities, createChecker, DOWNTOWN, INDUSTRIAL, PORT, MIXED } from './districts-test-helpers.mjs';

const { ok, finish } = createChecker();
const SOURCES = { core: readSource('core/core.js'), city: readCitySource(), render: readRenderSource() };
const RENDER_NAMES = [
  'shade', 'SHADOW_LENGTH_PER_LIFT', 'tracePolygon', 'fillPolygon', 'buildingShadowPolygon', 'tileRandom', 'buildingRandom',
  'rectsOverlap', 'planRoofProps', 'drawPropBox', 'drawRoundPropShadow', 'drawRoofProp', 'STYLE_ROOF', 'volumeRoof',
  'planVolumes', 'planRoofShape', 'southRoofZone', 'planBuilding', 'STORAGE_TANK_MIN_SIZE', 'drawStorageTank', 'drawSiloCap', 'drawSiloGroup',
  'DOWNTOWN_TOWER_ROOF', 'isDowntownTower', 'PORT_ROOF_COLORS', 'buildingRoofPalette', 'buildingRoofColor', 'buildingTrimColor',
];
const moduleSource = [
  extractTopLevel(SOURCES.core, 'TAU'), extractTopLevel(SOURCES.city, 'ROOF_COLS'), extractTopLevel(SOURCES.city, 'MIXED'),
  ...RENDER_NAMES.map(name => extractTopLevel(SOURCES.render, name)),
].join('\n');
const loadRenderer = new Function('ctx', `${moduleSource}\nreturn { planBuilding, volumeRoof, drawRoofProp, STORAGE_TANK_MIN_SIZE, STYLE_ROOF, buildingRoofColor, buildingTrimColor };`);
const renderer = loadRenderer(createRecordingContext().context);

const cities = loadAllCities();
const pick = run => run(`bldgs.map(b => ({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, h: b.h, lift: b.lift, face: b.face,
  style: b.style, district: b.district, col: b.col }))`);
const buildings = Object.values(cities).flatMap(({ run }) => pick(run));
const towerColors = Object.values(cities)[0].run('typeof TOWER_COLORS === "undefined" ? [] : TOWER_COLORS.slice()');
const officeColors = Object.values(cities)[0].run('OFF_COLORS.slice()');
const planOf = b => renderer.planBuilding(b, (b.x1 - b.x0 + 1) * 32, (b.y1 - b.y0 + 1) * 32);
const propsOfType = (plan, ...types) => plan.props.filter(prop => types.includes(prop.type));
const isStorageTank = prop => prop.type === 'tank' && Math.min(prop.w, prop.h) >= renderer.STORAGE_TANK_MIN_SIZE;
const isYardWarehouse = b => b.style === 'warehouse' && (b.district === INDUSTRIAL || b.district === PORT);

console.log('1) downtown towers: glass and steel, helipads');
const downtownTowers = buildings.filter(b => b.district === DOWNTOWN && b.style === 'tower');
const wrongColor = downtownTowers.filter(b => !towerColors.includes(b.col));
ok(downtownTowers.length > 0 && wrongColor.length === 0, `${downtownTowers.length} downtown towers use TOWER_COLORS (${wrongColor.length} wrong)`);
const midtownTowers = buildings.filter(b => b.district === MIXED && b.style === 'tower');
ok(midtownTowers.every(b => officeColors.includes(b.col)), `${midtownTowers.length} midtown towers keep OFF_COLORS`);
const midtownRoofColors = new Set(midtownTowers.map(renderer.buildingRoofColor));
const sharedRoofs = downtownTowers.filter(b => midtownRoofColors.has(renderer.buildingRoofColor(b)));
ok(midtownTowers.every(b => renderer.STYLE_ROOF.tower.colors.includes(renderer.buildingRoofColor(b))), 'midtown tower roofs keep the tower roof palette');
ok(midtownRoofColors.size > 0 && sharedRoofs.length === 0, `downtown tower roofs in cold steel, none shared with midtown (${sharedRoofs.length} shared)`);
ok(!/random/i.test(['isDowntownTower', 'buildingRoofColor', 'buildingTrimColor'].map(name => extractTopLevel(SOURCES.render, name)).join('\n')),
  'tower roof and trim colours use no randomness');
ok(midtownTowers.every(b => renderer.buildingTrimColor(b) === b.col) && downtownTowers.every(b => renderer.buildingTrimColor(b) !== b.col),
  'steel trim on downtown towers only');
const bigRoofTowers = downtownTowers.map(planOf).filter(plan => {
  const roof = renderer.volumeRoof(plan.volumes, 0);
  return roof.w >= 120 && roof.h >= 120;
});
const helipadShare = bigRoofTowers.filter(plan => propsOfType(plan, 'helipad').length > 0).length / bigRoofTowers.length;
ok(bigRoofTowers.length >= 8 && helipadShare >= 0.25, `${bigRoofTowers.length} downtown towers with roof >= 120x120: helipad share ${helipadShare.toFixed(3)} >= 0.25`);

console.log('2) industrial and port warehouses: tanks and silos');
const yardWarehouses = buildings.filter(isYardWarehouse);
const yardPlans = yardWarehouses.map(planOf);
const roundPropShare = yardPlans.filter(plan => propsOfType(plan, 'tank', 'silo').length > 0).length / yardPlans.length;
ok(yardPlans.length >= 20 && roundPropShare >= 0.15, `${yardPlans.length} industrial/port warehouses: tank or silo share ${roundPropShare.toFixed(3)} >= 0.15`);
ok(yardPlans.some(plan => propsOfType(plan, 'silo').length) && yardPlans.some(plan => plan.props.some(isStorageTank)), 'both silos and storage tanks appear');
const crowded = yardPlans.filter(plan => propsOfType(plan, 'silo').length > 1 || plan.props.filter(isStorageTank).length > 1);
const plannedSilos = yardPlans.flatMap(plan => propsOfType(plan, 'silo'));
const singleSilos = plannedSilos.filter(prop => Math.floor(Math.max(prop.w, prop.h) / Math.min(prop.w, prop.h)) < 2);
ok(plannedSilos.length > 0 && singleSilos.length === 0, `${plannedSilos.length} planned silo groups fit at least two cylinders (${singleSilos.length} too short)`);
ok(crowded.length === 0,`at most one silo group and one storage tank per roof (${crowded.length} crowded)`);
const elsewhere = buildings.filter(b => !isYardWarehouse(b)).map(planOf);
ok(elsewhere.every(plan => propsOfType(plan, 'silo').length === 0 && !plan.props.some(isStorageTank)),
  `${elsewhere.length} other buildings: no silos or storage tanks`);
const portWarehouses = yardWarehouses.filter(b => b.district === PORT).map(planOf);
ok(portWarehouses.length > 0 && portWarehouses.some(plan => propsOfType(plan, 'smokestack').length === 1), `${portWarehouses.length} port warehouses: some carry a smokestack`);

console.log('3) drawers');
const drawCalls = prop => {
  const recorder = createRecordingContext();
  loadRenderer(recorder.context).drawRoofProp(prop, 10, 10);
  return recorder.calls;
};
const finite = calls => calls.every(([, args]) => args.every(arg => typeof arg !== 'number' || Number.isFinite(arg)));
const fills = calls => calls.filter(([name]) => name === 'set:fillStyle').map(([, [value]]) => value).filter(value => typeof value === 'string');
const waterTank = drawCalls({ type: 'tank', x: 4, y: 4, w: 17, h: 17, height: 11 });
const storageTank = drawCalls({ type: 'tank', x: 4, y: 4, w: 30, h: 30, height: 14 });
const SILO_FIXTURES = [[22, 46, 2], [23, 46, 2], [22, 64, 2], [64, 22, 2], [20, 64, 3]];
const siloDraws = SILO_FIXTURES.map(([w, h, cylinders]) => ({ w, h, cylinders, calls: drawCalls({ type: 'silo', x: 4, y: 4, w, h, height: 30 }) }));
const silos = siloDraws.flatMap(draw => draw.calls);
const litHalves = calls => calls.filter(([name, args]) => name === 'arc' && args[3] === 0.75 * Math.PI);
const wrongSlots = siloDraws.filter(({ w, h, cylinders, calls }) => {
  const centres = litHalves(calls).map(([, [cx, cy]]) => w >= h ? cx : cy);
  const spacing = centres.slice(1).map((centre, index) => centre - centres[index]);
  return centres.length !== cylinders || spacing.some(gap => gap < Math.min(w, h) - 0.01);
});
ok(finite(storageTank) && finite(silos), 'storage tank and silo drawn with finite numbers only');
ok(fills(storageTank).some(color => !fills(waterTank).includes(color)), 'storage tank uses its own colours, not the water tank ones');
ok(wrongSlots.length === 0, `silo groups draw one non-overlapping cylinder per slot, at least two (${wrongSlots.map(({ w, h }) => `${w}x${h}`).join(', ') || 'all fixtures ok'})`);

finish();
