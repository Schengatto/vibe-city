import { readSource, readCitySource, readRenderSource, readGameplaySource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

export const SOURCES = { core: readSource('core/core.js'), city: readCitySource(), render: readRenderSource(), gameplay: readGameplaySource() };
const DECLARATIONS = [
  ['core', 'TAU'], ['city', 'T'], ['city', 'hash2'], ['city', 'ROAD'], ['city', 'RES_KIND'], ['city', 'BUILD_CAT'],
  ['render', 'shade'], ['render', 'tracePolygon'], ['render', 'fillPolygon'], ['render', 'roundRect'],
  ['render', 'FLOWER_COLS'], ['render', 'BROADLEAF_PALETTES'], ['render', 'BLOSSOM_PALETTES'],
  ['render', 'CONIFER_PALETTE'], ['render', 'WATER_SIDES'], ['render', 'SOFT_SHORES'],
  ['render', 'tileRandom'], ['render', 'smoothNoise'], ['render', 'grassColor'], ['render', 'drawGrass'],
  ['render', 'drawPavingSlabs'], ['render', 'drawAsphaltGrain'], ['render', 'edgeBand'], ['render', 'fadeFromEdge'],
  ['render', 'drawWaterTile'], ['render', 'treeInPlanter'], ['render', 'planterPavingFillAt'], ['render', 'drawPlanter'], ['render', 'drawTreeShadow'],
  ['render', 'canopyLobes'], ['render', 'fillLobes'], ['render', 'drawBroadleaf'], ['render', 'drawConifer'],
  ['render', 'drawTreeOnTile'], ['render', 'drawTrees'],
  ['render', 'GLASS_COLOR'], ['render', 'BRAKE_DECELERATION'], ['render', 'drawVehicleShadow'], ['render', 'bodyPaint'],
  ['render', 'drawTyres'], ['render', 'drawGlassGlint'], ['render', 'drawSaloonCabin'], ['render', 'drawVanCabin'],
  ['gameplay', 'DENT_ZONE'], ['gameplay', 'dentLevel'], ['gameplay', 'HEADLAMP_BREAK_LEVEL'], ['gameplay', 'headlampBroken'],
  ['render', 'HEADLAMP_LIT_COLOR'], ['render', 'HEADLAMP_BROKEN_COLOR'], ['render', 'drawBrakeLights'], ['city', 'solidTile'], ['render', 'clipOutTiles'],
  ['city', 'MIXED'], ['render', 'DISTRICT_PALETTE'], ['render', 'renderDistrictAt'], ['render', 'districtOfTile'], ['render', 'districtCourtFill'],
  ['city', 'walkableTile'], ['render', 'CONTAINER_COLS'], ['render', 'drawDistrictCourtDetail'], ['render', 'drawDistrictFurniture'],
  ['render', 'POOL_SURROUND'], ['render', 'POOL_WATER_COLOR'], ['render', 'POOL_RIM_COLOR'], ['render', 'poolFits'], ['render', 'drawPool'],
  ['render', 'PALLET_COLOR'], ['render', 'drawPallet'], ['render', 'HEDGE_COLOR'], ['render', 'HEDGE_LIGHT_COLOR'],
  ['render', 'PICKET_COLOR'], ['render', 'CHAIN_RAIL_COLOR'], ['render', 'CHAIN_POST_COLOR'], ['render', 'LOT_EDGE_DEPTH'],
  ['render', 'drawLotEdges'], ['render', 'lotEdgeStart'], ['render', 'fillAcross'], ['render', 'drawHedge'],
  ['render', 'drawPicketFence'], ['render', 'drawChainFence'],
  ['render', 'drawTile'], ['city', 'AWNING_COLS'], ['render', 'drawSandTile'], ['render', 'drawQuayTile'],
  ['render', 'drawPortCrane'], ['render', 'drawContainerStack'], ['render', 'drawBollard'], ['render', 'drawBeachUmbrella'],
  ['render', 'drawBeachTowel'], ['render', 'drawPortProps'],
  ['render', 'ROAD_TILE_UNSET'], ['render', 'roadTileDistrictCache'], ['render', 'edgeDistrict'], ['render', 'roadTileDistrictAt'],
  ['render', 'roadTileDistricts'], ['render', 'markEdgeRoadTiles'], ['render', 'markTilesAround'],
  ['render', 'drawGrassQuarters'], ['render', 'districtColorAt'], ['render', 'roadColorAt'], ['render', 'treeOnSpCityLawn'], ['render', 'isInVillaLot'], ['render', 'courtKindAt'],
  ['render', 'COURT_KIND_FILLS'], ['render', 'courtKindFill'], ['render', 'districtCourtFillAt'],
];
const moduleSource = DECLARATIONS.map(([file, name]) => extractTopLevel(SOURCES[file], name)).join('\n');
const EXPORTS = ['T', 'GRASS', 'TREE', 'WATER', 'SIDEWALK', 'DISTRICT_PALETTE', 'PARK_CAT', 'PLAZA_CAT',
  'tileRandom', 'smoothNoise', 'grassColor', 'drawGrass', 'drawWaterTile', 'drawTrees', 'drawPavingSlabs', 'drawAsphaltGrain',
  'drawVehicleShadow', 'bodyPaint', 'drawSaloonCabin', 'drawVanCabin', 'drawBrakeLights', 'BUILDING', 'solidTile', 'clipOutTiles',
  'COURT', 'RESIDENTIAL', 'INDUSTRIAL', 'MIXED', 'CONTAINER_COLS', 'drawDistrictCourtDetail',
  'CHINATOWN', 'CHINA_KIND', 'RES_KIND', 'drawTile', 'drawPlanter', 'BUILD_CAT',
  'SAND', 'QUAY', 'PROP', 'AWNING_COLS', 'drawSandTile', 'drawQuayTile', 'drawPortProps'];
const loadRenderer = new Function('ctx', 'camX', 'camY', 'frame', 'MAP_W', 'MAP_H', 'grid', 'PERIOD', 'blockCat', 'blockKind', 'districtAt',
  `const gi = (x, y) => y * MAP_W + x;
   const CITY_W = MAP_W;
   const IS_ISLAND = false;
   const edges = [], nodes = [];
   const tileAt = (x, y) => x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? GRASS : grid[gi(x, y)];
   ${moduleSource}
   const vw = MAP_W * T, vh = MAP_H * T;
   return { ${EXPORTS.join(', ')} };`);

export const hasBadNumber = calls => calls.some(([, args]) => args.some(arg => typeof arg === 'number' && !Number.isFinite(arg)));
export const fillStyles = calls => calls.filter(([name]) => name === 'set:fillStyle').map(([, [value]]) => value);

export const MAP_SIZE = 8;
export function createRenderer(tileTypes, cat = 1, district = 0, kind = 0) {
  const recorder = createRecordingContext();
  const probe = loadRenderer(createRecordingContext().context, 0, 0, 0, MAP_SIZE, MAP_SIZE, [], 16, () => cat, () => kind, () => district);
  const grid = Array.from({ length: MAP_SIZE * MAP_SIZE }, (_, i) => tileTypes(i % MAP_SIZE, Math.floor(i / MAP_SIZE), probe));
  return { recorder, renderer: loadRenderer(recorder.context, 0, 0, 0, MAP_SIZE, MAP_SIZE, grid, 16, () => cat, () => kind, () => district) };
}
