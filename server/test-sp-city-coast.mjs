import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const MAP_W = 736, MAP_H = 896;
const loadOptions = { timeout: 30000 };

function bundleContext(code, { peace = false } = {}) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  if (peace) {
    const spIntent = JSON.stringify({ code, violence: false });
    context.localStorage = { getItem: key => (key === 'vibeCity.spIntent' ? spIntent : null), setItem() {}, removeItem() {} };
  }
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, loadOptions);
  return expression => vm.runInContext(expression, context);
}

const read = bundleContext('ISLAND');
const land = read('spCityLand');
const grid = read('grid');
const { PROP } = read('({ PROP })');
const landmass = read('SP_CITY_LANDMASS');
const landmassOf = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? 0 : land[y * MAP_W + x]);

console.log('--- port coast');
const quayReport = read(`(() => {
  let quay = 0, outsidePort = 0, offApron = 0, grassOnApron = 0, treesOnApron = 0, propsOffApron = 0;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const tile = grid[gi(x, y)], onApron = spCityZoneAt(x, y) === PORT && spCitySeaDistanceAt(x, y) <= 3;
    if (tile === GRASS && onApron) grassOnApron++;
    if (tile === TREE && onApron) treesOnApron++;
    if (tile === PROP && !onApron) propsOffApron++;
    if (tile !== QUAY) continue;
    quay++;
    if (spCityZoneAt(x, y) !== PORT) outsidePort++;
    if (spCitySeaDistanceAt(x, y) > 3) offApron++;
  }
  return { quay, outsidePort, offApron, grassOnApron, treesOnApron, propsOffApron };
})()`);
ok(quayReport.quay >= 450, `at least 450 quay tiles (${quayReport.quay})`);
ok(quayReport.outsidePort === 0, 'every quay tile is in the PORT zone');
ok(quayReport.offApron === 0, 'every quay tile is within 3 tiles of the sea');
ok(quayReport.grassOnApron === 0, `no PORT-zone grass within 3 tiles of the sea (${quayReport.grassOnApron})`);
ok(quayReport.treesOnApron === 0, `no PORT-zone tree within 3 tiles of the sea (${quayReport.treesOnApron})`);
ok(quayReport.propsOffApron === 0, `every port prop tile sits on the quay apron (${quayReport.propsOffApron})`);

const props = read('JSON.parse(JSON.stringify(portProps))');
const cranes = props.filter(prop => prop.kind === 'crane').length;
ok(props.length >= 6 && cranes >= 2, `at least 6 port props with at least 2 cranes (${props.length} props, ${cranes} cranes)`);
const propsOnProp = props.every(prop => {
  for (let y = prop.y0; y <= prop.y1; y++) for (let x = prop.x0; x <= prop.x1; x++) if (grid[y * MAP_W + x] !== PROP) return false;
  return true;
});
ok(propsOnProp, 'every port prop covers PROP tiles');
ok(props.every(prop => prop.sea.length === 2 && Math.abs(prop.sea[0]) + Math.abs(prop.sea[1]) === 1), 'every port prop faces the sea along one axis');

console.log('--- Pelican army base');
const pelicanTiles = [];
for (let index = 0; index < land.length; index++) if (land[index] === landmass.pelican) pelicanTiles.push([index % MAP_W, Math.floor(index / MAP_W)]);
const inIsland = read('(x, y) => inArmyIsland(x, y)');
ok(pelicanTiles.every(([x, y]) => inIsland(x, y)), `inArmyIsland is true for all ${pelicanTiles.length} Pelican land tiles`);
let landOutside = 0, inIslandOutside = 0;
for (let index = 0; index < land.length; index++) {
  if (!land[index] || land[index] === landmass.pelican) continue;
  landOutside++;
  if (inIsland(index % MAP_W, Math.floor(index / MAP_W))) inIslandOutside++;
}
ok(landOutside > 0 && inIslandOutside === 0, `inArmyIsland is false on the ${landOutside} land tiles outside Pelican`);

const armies = read(`landmarks.filter(l => l.type === 'army').map(l => ({ x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1 }))`);
ok(armies.length === 1, 'exactly one army landmark');
const army = armies[0];
let armyOnPelican = !!army;
for (let y = army ? army.y0 : 0; army && y <= army.y1; y++) for (let x = army.x0; x <= army.x1; x++) if (landmassOf(x, y) !== landmass.pelican) armyOnPelican = false;
ok(armyOnPelican, 'the army landmark stands entirely on Pelican land');

const gate = read(`({
  node: spCityPelicanGateNode,
  onPelican: spCityLandmassAt(Math.floor(nodes[spCityPelicanGateNode].x / T), Math.floor(nodes[spCityPelicanGateNode].y / T)) === SP_CITY_LANDMASS.pelican,
  linked: armyZone.gateApproach === nodes[spCityPelicanGateNode],
  superblock: armyZone.superblock,
  flags: SP_CITY_BRIDGES.map(bridge => bridge.pelican),
  linkedEdges: nodes[spCityPelicanGateNode].edges.length,
})`);
ok(gate.node >= 0 && gate.onPelican && gate.linked, 'the Pelican gate node is exported and is the army gateApproach');
ok(gate.linkedEdges >= 1, 'the Pelican gate node is on the road network');
ok(gate.superblock === null, 'the army zone has no superblock');
ok(gate.flags.filter(Boolean).length === 1 && gate.flags[0] === true, 'only the first bridge carries the pelican flag');

console.log('--- scaled landmarks');
const counts = read(`landmarks.reduce((acc, l) => { acc[l.type] = (acc[l.type] || 0) + 1; return acc; }, {})`);
ok(counts.police >= 4 && counts.hospital >= 4, `at least 4 police and 4 hospitals (${counts.police}, ${counts.hospital})`);
const east = read(`['police', 'hospital'].map(type => landmarks.filter(l => l.type === type && spCityLandmassAt(l.x0, l.y0) === SP_CITY_LANDMASS.east).length)`);
ok(east[0] >= 1 && east[1] >= 1, `police and hospital each stand on the east island (${east})`);
const offLand = read(`landmarks.filter(l => { for (let y = l.y0; y <= l.y1; y++) for (let x = l.x0; x <= l.x1; x++) if (spCityLandmassAt(x, y) === 0) return true; return false; }).length`);
ok(offLand === 0, 'every landmark stands on land');
const services = read('SERVICE_COUNT');
ok(services.police === 4 && services.bank === 2 && services.army === 1, `service counts double except the army (${JSON.stringify(services)})`);
const mainland = bundleContext('PTEST1');
ok(mainland('SERVICE_COUNT.police') === 2 && mainland(`landmarks.filter(l => l.type === 'police').length`) === 2, 'P cities keep two police stations and two service cars each');

console.log('--- peace');
let peaceError = null, peace = null;
try { peace = bundleContext('ISLAND', { peace: true }); } catch (error) { peaceError = error; }
ok(peaceError === null, 'the peaceful island loads without throwing');
ok(peace && peace('armyZone') === null && peace(`landmarks.filter(l => l.type === 'army').length`) === 0, 'the peaceful island has no army zone or army landmark');
ok(peace && peace(`(() => { for (let index = 0; index < spCityLand.length; index++) if (spCityLand[index] === SP_CITY_LANDMASS.pelican && grid[index] === BUILDING) return false; return true; })()`), 'Pelican has no buildings without the army');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
