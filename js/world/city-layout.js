const T = 32;
const PERIOD = 14;
const ACTIVE_ARENA = decodeArenaGlobal(globalThis.ARENA_JSON);
if (typeof globalThis.ARENA_JSON === 'string' && !ACTIVE_ARENA) throw arenaDecodeError(globalThis.ARENA_JSON);
const CITY_CODE = ACTIVE_ARENA ? ACTIVE_ARENA.size + ACTIVE_ARENA.seed : ROOM_CODE;
if (ACTIVE_ARENA) random.reset(hashStr(CITY_CODE));
const _mapDims = MAP_DIMS[String(CITY_CODE).charAt(0)] || MAP_DIMS.P;
const MAP_W = _mapDims[0], MAP_H = _mapDims[1];
const ISLAND_CODE = 'ISLAND';
const IS_ISLAND = String(CITY_CODE).charAt(0) === 'I';
const CITY_W = MAP_W;
const WORLD_W = MAP_W * T, WORLD_H = MAP_H * T;
const HALF_ROAD = 2.1 * T;
const LANE = 18;

const ROAD = 0, SIDEWALK = 1, BUILDING = 2, GRASS = 3, TREE = 4, WATER = 5, ALLEY = 6, COURT = 7, SAND = 8, QUAY = 9, PROP = 10;
const grid = new Uint8Array(MAP_W * MAP_H);
const gi = (x, y) => y * MAP_W + x;

const RES_COLORS = ['#7d5b46','#8a6d52','#89746a','#9a8466','#8f6f5a','#96826f','#7a5a5a','#847b6a'];
const OFF_COLORS = ['#5d6b78','#6b6f7a','#4f5a68','#556170','#5f7a72','#7a6a86','#665a72','#5a6d6b'];
const TOWER_COLORS = ['#6f93ad','#7d9bb0','#5f88a8','#8a9aa8','#9aa6b0','#6a8fa0','#7fa3bf','#8c98a4'];
const IND_COLORS = ['#5f6b5a','#736256','#6d5f6b','#82755a','#6a7d6a','#8a8478'];
const CHINA_COLORS = ['#9e2b25', '#b8352c', '#2f7d62', '#3a8f70', '#c9a23a', '#8c2a2a'];
const HOTEL_COLORS = ['#e8b7b0', '#f0cf9e', '#a9d6c8', '#b9c8ea', '#f2e1a6', '#e3a9c4', '#9fd0d8', '#f0b99a'];
const VILLA_COLORS = ['#f0e4cc', '#efd9c0', '#e6ddd0', '#f3e8d2', '#dfe6d4', '#efd6cf'];
const hash2 = (a, b) => (((a | 0) * 73856093) ^ ((b | 0) * 19349663)) >>> 0;
const RES_KIND = 0, OFF_KIND = 1, IND_KIND = 2, CHINA_KIND = 3, HOTEL_KIND = 4, VILLA_KIND = 5;
const MIXED = 0, RESIDENTIAL = 1, INDUSTRIAL = 2, CHINATOWN = 3, PORT = 4, DOWNTOWN = 5, HOTEL = 6, VILLA = 7, GOLF_COURSE = 8;
const DISTRICT_KINDS = [-1, RES_KIND, IND_KIND, CHINA_KIND, IND_KIND, OFF_KIND, HOTEL_KIND, VILLA_KIND, -1];
const DISTRICT_COLS = Math.ceil(MAP_W / PERIOD), DISTRICT_ROWS = Math.ceil(MAP_H / PERIOD);
const districtGrid = new Uint8Array(DISTRICT_COLS * DISTRICT_ROWS);
const arenaPaintedCells = new Uint8Array(DISTRICT_COLS * DISTRICT_ROWS);
const districtAt = (bx, by) => bx >= 0 && by >= 0 && bx < DISTRICT_COLS && by < DISTRICT_ROWS ? districtGrid[by * DISTRICT_COLS + bx] : MIXED;
const districtSeeds = [];
let portSide = -1, portHarbourFirst = false;
const districtRandom = mulberry32(hashStr(CITY_CODE + ':DISTRICTS'));
const blockKind = (bx, by) => {
  const district = districtAt(bx, by);
  if (DISTRICT_KINDS[district] >= 0) return DISTRICT_KINDS[district];
  return hash2(bx + 13, by + 29) % 2 ? RES_KIND : OFF_KIND;
};
const LOTX = new Uint16Array(MAP_W), LOTY = new Uint16Array(MAP_H);
(function bakeLots() {
  const bake = (arr, len, salt) => {
    let seg = 0, end = -1;
    for (let v = 0; v < len; v++) {
      if (v > end) { seg++; end = v + 2 + hash2(v * 7 + salt, seg * 13 + salt * 5) % 4; }
      arr[v] = seg;
    }
  };
  bake(LOTX, MAP_W, 1); bake(LOTY, MAP_H, 3);
})();
const ROOF_COLS = ['#8a4a3a', '#96604a', '#7a5a48', '#6d5242', '#5f6066', '#585c64'];
const AWNING_COLS = ['#c0392b', '#2e86c0', '#27ae60', '#d68910'];
const BUILD_CAT = 0, PARK_CAT = 1, PLAZA_CAT = 2;
function blockCat(bx, by) {
  const arenaCat = arenaBlockCat(bx, by); if (arenaCat !== undefined) return arenaCat;
  const h = hash2(bx + 7, by + 3) % 9, district = cellTouchesRail(bx, by) ? MIXED : districtAt(bx, by);
  const industrial = district === INDUSTRIAL || district === PORT;
  const park = h === 0 || (h === 6 && !industrial) || (h === 8 && district === RESIDENTIAL);
  if (park) return district === DOWNTOWN ? PLAZA_CAT : PARK_CAT;
  if (h === 3 && !industrial) return PLAZA_CAT;
  return BUILD_CAT;
}
const blockHasPond  = (bx, by) => hash2(bx + 1, by + 8) % 3 === 0;
