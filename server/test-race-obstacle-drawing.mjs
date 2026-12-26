import { bootRealPage } from './page-boot-test-kit.mjs';
import { createCoverageContext } from './coverage-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};
const TILE = 32, CORNER_REACH = 6, COVERED_MIN = 0.95;
const cornerDistance = sample => Math.max(Math.min(sample.x, TILE - sample.x), Math.min(sample.y, TILE - sample.y));

function bootTrack(code, race) {
  const page = bootRealPage({ runConfig: { mode: 'race', roomCode: code, race, ghost: 'none', mutators: [] } });
  page.read('globalThis.quayTiles = 0; drawQuayTile = () => { quayTiles++; }; vw = T; vh = T;');
  return page;
}

function drawTileAt(page, tx, ty, drawing) {
  const coverage = createCoverageContext(TILE);
  page.read('globalThis').coverageContext = coverage.context;
  page.read(`ctx = coverageContext; camX = ${tx} * T; camY = ${ty} * T; quayTiles = 0; ${drawing}`);
  return coverage.uncoveredSamples();
}

function checkObstacles(code, race) {
  const page = bootTrack(code, race);
  const obstacles = JSON.parse(page.read('JSON.stringify(activeRaceMap().obstacles)'));
  const groundHoles = [], quayDraws = [], wideHoles = [];
  let leastCovered = 1;
  for (const [tx, ty] of obstacles) {
    groundHoles.push(...drawTileAt(page, tx, ty, `drawTile(grid[gi(${tx}, ${ty})], 0, 0, ${tx}, ${ty})`));
    if (page.read('quayTiles')) quayDraws.push([tx, ty]);
    const holes = drawTileAt(page, tx, ty, 'drawRaceObstacles()');
    wideHoles.push(...holes.filter(sample => cornerDistance(sample) > CORNER_REACH));
    leastCovered = Math.min(leastCovered, 1 - holes.length / TILE ** 2);
  }
  ok(new Set(obstacles.map(([, , kind]) => kind)).size === 2, `${code}: both kinds are drawn without an error`);
  ok(groundHoles.length === 0 && quayDraws.length === 0, `${code}: asphalt under all ${obstacles.length} obstacles, never the quay`);
  ok(leastCovered >= COVERED_MIN && wideHoles.length === 0, `${code}: an obstacle covers at least ${(leastCovered * 100).toFixed(1)}% of its tile, only rounded corners stay free`);
  checkMinimap(page, code, obstacles);
}

function checkMinimap(page, code, obstacles) {
  ok(page.read('minimapTileRgb(PROP, 0, 0) !== minimapTileRgb(ROAD, 0, 0)') && page.read('hexToRgb(RACE_OBSTACLE_MINIMAP_COLOR) !== minimapTileRgb(ROAD, 0, 0)'), `${code}: the minimap colour of an obstacle is not the road colour`);
  const marks = [], minimapContext = { fillRect: (x, y, width, height) => marks.push({ x, y, width, height, color: minimapContext.fillStyle }) };
  page.read('globalThis').minimapContext = minimapContext;
  page.read('markRaceObstaclesOnMinimap(minimapContext, activeRaceMap())');
  const isMarked = ([tx, ty]) => marks.some(mark => tx >= mark.x && tx < mark.x + mark.width && ty >= mark.y && ty < mark.y + mark.height && mark.color === page.read('RACE_OBSTACLE_MINIMAP_COLOR'));
  ok(obstacles.every(isMarked), `${code}: every obstacle is marked on the minimap`);
}

console.log('1) obstacles of the race maps');
checkObstacles('MTYRE9', 4);
checkObstacles('MWEAV7', 5);

console.log('2) a city without a race map');
const oldTrack = bootTrack('PHRBR2', 0);
oldTrack.read('drawTile(PROP, 0, 0, 0, 0)');
ok(oldTrack.read('quayTiles') === 1, 'a port prop still stands on the quay');
oldTrack.read('ctx = new Proxy({}, { get: () => { throw new Error("painted"); } }); drawRaceObstacles();');
ok(oldTrack.read('activeRaceMap()') === null, 'no obstacle is painted');

console.log('3) track names');
for (const language of ['en', 'it']) {
  const names = JSON.parse(oldTrack.read(`JSON.stringify(RACE_CATALOGUE.map((unused, index) => STR.${language}['race.track.' + index] || null))`));
  ok(names.length === 6 && names.every(Boolean) && new Set(names).size === names.length, `${language}: ${names.join(', ')}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
