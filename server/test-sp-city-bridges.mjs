import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function bundleContext(code) {
  const context = stubs.makeSimStubs(code, 900, { setTimeout, clearTimeout, setInterval, clearInterval });
  vm.createContext(context);
  vm.runInContext(BUNDLE, context, { timeout: 30000 });
  return context;
}

const island = bundleContext('ISLAND');
const read = expression => vm.runInContext(expression, island);
const T = read('T'), MAP_W = read('MAP_W'), rowY = read('rowY');
const WATER = read('WATER'), GRASS = read('GRASS'), ROAD = read('ROAD'), SIDEWALK = read('SIDEWALK');
const grid = read('grid'), nodes = read('nodes'), edges = read('edges');
const decks = read('spCityBridgeDecks'), bridgeRows = read('spCityBridgeRows'), bridgeEdgeSet = read('spCityBridgeEdgeSet');
const onBridge = (tx, ty) => read(`spCityOnBridge(${tx}, ${ty})`);
const bridgeRowTiles = bridgeRows.map(j => Math.floor(rowY[j] / T));
const decksOfRow = rowTile => decks.filter(deck => deck.y0 < rowTile && rowTile < deck.y1);
const waterTilesBesideDeck = deck => {
  let count = 0;
  for (let ty = deck.y0 - 1; ty <= deck.y1 + 1; ty++) for (let tx = deck.x0; tx <= deck.x1; tx++) {
    if (ty >= deck.y0 && ty <= deck.y1) continue;
    if (grid[ty * MAP_W + tx] === WATER) count++;
  }
  return count;
};

console.log('--- decks');
ok(bridgeRows.length === 5, 'five bridge rows exist');
for (const rowTile of bridgeRowTiles) {
  const rowDecks = decksOfRow(rowTile);
  ok(rowDecks.length >= 1, `bridge row ${rowTile} has a deck (${rowDecks.length})`);
  ok(rowDecks.every(deck => waterTilesBesideDeck(deck) >= 20), `bridge row ${rowTile} decks have at least 20 water tiles beside them`);
}
const deckTiles = [];
for (const deck of decks) for (let ty = deck.y0; ty <= deck.y1; ty++) for (let tx = deck.x0; tx <= deck.x1; tx++) if (onBridge(tx, ty)) deckTiles.push([tx, ty]);
ok(deckTiles.length > 100, `deck tiles are flagged (${deckTiles.length})`);
ok(deckTiles.every(([tx, ty]) => [ROAD, SIDEWALK].includes(grid[ty * MAP_W + tx])), 'every deck tile is road or sidewalk');
ok(deckTiles.every(([tx, ty]) => read(`spCityLandmassAt(${tx}, ${ty})`) === 0), 'every deck tile stands over sea');
ok(decks.every(deck => bridgeRowTiles.some(rowTile => deck.y0 < rowTile && rowTile < deck.y1)), 'every deck belongs to a bridge row');

console.log('--- the Pelican bridge');
const [pelicanRow] = bridgeRowTiles;
const pelicanDecks = decksOfRow(pelicanRow);
const pelicanDeck = pelicanDecks[0];
const pelicanLandmass = read('SP_CITY_LANDMASS.pelican');
ok(pelicanDecks.length === 1 && read(`spCityLandmassAt(${pelicanDeck.x1 + 1}, ${pelicanRow})`) === pelicanLandmass, 'its deck ends where Pelican land begins');
ok(!onBridge(pelicanDeck.x1 + 3, pelicanRow), 'the road on Pelican land is not a deck');

console.log('--- shore notch');
const land = read('spCityLand'), seaDistance = read('spCitySeaDistance'), vergeReach = read('SP_CITY_VERGE');
const shoreFountains = new Set();
for (let index = 0; index < grid.length; index++) if (land[index] && grid[index] === WATER) {
  const x = index % MAP_W, y = (index - x) / MAP_W;
  if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => grid[(y + dy) * MAP_W + x + dx] === GRASS && seaDistance[(y + dy) * MAP_W + x + dx] <= vergeReach)) shoreFountains.add(index);
}
ok(shoreFountains.size === 0, `no pond is clipped by the shore verge (${shoreFountains.size} tiles)`);
const bridgeheadWater = [[300, 118], [300, 119], [300, 120], [301, 120]].filter(([tx, ty]) => grid[ty * MAP_W + tx] === WATER);
ok(bridgeheadWater.length === 0, 'no water notch at the Pelican bridge mainland end');

console.log('--- other room codes');
for (const code of ['PABC12', 'MABC12', 'GABC12']) {
  const city = bundleContext(code);
  const probe = expression => vm.runInContext(expression, city);
  ok(probe('spCityBridgeDecks.length') === 0, `${code} has no decks`);
  ok(probe('spCityOnBridge(100, 100)') === false && probe('spCityOnBridge(-1, 5)') === false, `${code} has no bridge tiles`);
}

console.log('--- signals');
const touchesBridge = node => node.edges.some(index => bridgeEdgeSet.has(index));
const nodeOnDeck = node => onBridge(Math.floor(node.x / T), Math.floor(node.y / T));
const deckNodes = nodes.filter(nodeOnDeck);
ok(deckNodes.length > 0 && deckNodes.every(node => !node.signal), `no node on a deck has a signal (${deckNodes.length} deck nodes)`);
const bridgeheadJunctions = nodes.filter(node => touchesBridge(node) && !nodeOnDeck(node) && node.edges.length >= 3);
ok(bridgeheadJunctions.length > 0, `bridgehead land junctions with 3+ edges exist (${bridgeheadJunctions.length})`);
ok(bridgeheadJunctions.some(node => node.signal), `bridgehead land junctions can carry a signal (${bridgeheadJunctions.filter(node => node.signal).length} of ${bridgeheadJunctions.length})`);

console.log('--- spawn rules');
const SAMPLES = 2000, REACH = 14 * T;
const sampleNear = (helper, bridgeEdge) => {
  const middle = edges[bridgeEdge];
  const x = (nodes[middle.a].x + nodes[middle.b].x) / 2, y = nodes[middle.a].y;
  const picks = [];
  for (let i = 0; i < SAMPLES; i++) {
    const spot = read(`${helper}(${x}, ${y}, 0, ${REACH})`);
    if (spot) picks.push(spot);
  }
  return picks;
};
const tileOf = spot => [Math.floor(spot.x / T), Math.floor(spot.y / T)];
const deckEdgeByRow = new Map();
for (const index of bridgeEdgeSet) {
  const edge = edges[index], x = (nodes[edge.a].x + nodes[edge.b].x) / 2, y = nodes[edge.a].y;
  if (onBridge(Math.floor(x / T), Math.floor(y / T)) && !deckEdgeByRow.has(y)) deckEdgeByRow.set(y, index);
}
const midDeckEdges = [...deckEdgeByRow.values()];
ok(midDeckEdges.length === 5, `there is one deck edge to sample per bridge (${midDeckEdges.length})`);
let walkOnDeck = 0, parkOnDeck = 0, walkSamples = 0, parkSamples = 0;
for (const bridgeEdge of midDeckEdges) {
  const walks = sampleNear('randomWalkNear', bridgeEdge), parks = sampleNear('randomParkingNear', bridgeEdge);
  walkSamples += walks.length; parkSamples += parks.length;
  walkOnDeck += walks.filter(spot => onBridge(...tileOf(spot))).length;
  parkOnDeck += parks.filter(spot => onBridge(...tileOf(spot))).length;
}
ok(walkSamples > 5000 && walkOnDeck === 0, `randomWalkNear never lands on a deck (${walkSamples} samples, ${walkOnDeck} on decks)`);
ok(parkSamples > 3000 && parkOnDeck === 0, `randomParkingNear never lands on a deck (${parkSamples} samples, ${parkOnDeck} on decks)`);
const walkable = (tx, ty) => [ROAD, SIDEWALK].includes(grid[ty * MAP_W + tx]);
ok(deckTiles.some(([tx, ty]) => walkable(tx, ty)), 'pedestrians can still walk on deck tiles (they are walkable)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
