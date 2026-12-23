const bldgs = [];
const NO_BLDG = 0xFFFFFFFF;
const bldgIdx = new Uint32Array(MAP_W * MAP_H).fill(NO_BLDG);
const lotTileIsBuilding = (x, y) => tileAt(x, y) === BUILDING && lmGrid[gi(x, y)] === 255;
const lotSegments = arr => {
  const out = []; let s = 0;
  for (let v = 1; v <= arr.length; v++) if (v === arr.length || arr[v] !== arr[s]) { out.push([s, v - 1]); s = v; }
  return out;
};
function bakeLot(xa, xb, ya, yb, villaLot) {
  const isB = lotTileIsBuilding;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++)
    if (isB(x, y)) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (!n) return;
  const rowCnt = y => { let c = 0; for (let x = x0; x <= x1; x++) if (isB(x, y)) c++; return c; };
  const colCnt = x => { let c = 0; for (let y = y0; y <= y1; y++) if (isB(x, y)) c++; return c; };
  let guard = 0;
  while (x1 - x0 >= 1 && y1 - y0 >= 1 && guard++ < 24) {
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const ct = rowCnt(y0), cb = rowCnt(y1), cl = colCnt(x0), cr = colCnt(x1);
    if (ct === w && cb === w && cl === h && cr === h) break;
    const m = Math.min(ct, cb, cl, cr);
    if (m === ct) y0++; else if (m === cb) y1--; else if (m === cl) x0++; else x1--;
  }
  let full = x1 - x0 >= 1 && y1 - y0 >= 1;
  for (let y = y0; y <= y1 && full; y++) for (let x = x0; x <= x1; x++) if (!isB(x, y)) { full = false; break; }
  if (full) {
    const footprint = villaLot ? spCityBakeVilla(x0, y0, x1, y1) : { x0, y0, x1, y1 };
    if (footprint) addLotBuilding(footprint);
  }
  courtLotLeftovers(xa, xb, ya, yb);
}
function courtLotLeftovers(xa, xb, ya, yb) {
  const isB = lotTileIsBuilding;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    if (!isB(x, y) || bldgIdx[gi(x, y)] !== NO_BLDG) continue;
    const cellX = Math.floor(x / PERIOD), cellY = Math.floor(y / PERIOD);
    const k = blockKind(cellX, cellY), hh = hash2(x + 21, y + 33);
    const residentialTreeStep = districtAt(cellX, cellY) === RESIDENTIAL ? 4 : 7;
    const treed = (k === RES_KIND && hh % residentialTreeStep === 0) || (k === OFF_KIND && hh % 23 === 0) || (k === VILLA_KIND && hh % 9 === 0) || (k === HOTEL_KIND && hh % 6 === 0);
    grid[gi(x, y)] = treed && !islandTileRefusesTree(x, y) ? TREE : COURT;
  }
}
const islandTileRefusesTree = (x, y) => IS_ISLAND && (spCityOnPortApron(x, y) || !spCityVillaTileTakesTree(x, y));
function addLotBuilding({ x0, y0, x1, y1, lot }) {
  const id = bldgs.length;
  const building = { x0, y0, x1, y1, h: hash2(x0 * 7 + y0 * 3 + 1, x1 * 5 + y1 * 11 + 2) };
  if (lot) building.lot = lot;
  bldgs.push(building);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bldgIdx[gi(x, y)] = id;
}
function bakeSpCityVillaArea() {
  for (const { xa, xb, ya, yb } of spCityVillaLots) bakeLot(xa, xb, ya, yb, true);
  if (spCityVillaBox) courtLotLeftovers(spCityVillaBox.minX, spCityVillaBox.maxX, spCityVillaBox.minY, spCityVillaBox.maxY);
}
function bakeBuildings() {
  for (const [ya, yb] of lotSegments(LOTY)) for (const [xa, xb] of lotSegments(LOTX)) {
    if (IS_ISLAND && spCityLotInVillaArea(xa, xb, ya, yb)) continue;
    bakeLot(xa, xb, ya, yb, false);
  }
  if (IS_ISLAND) bakeSpCityVillaArea();
  for (const b of bldgs) {
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1, area = w * h;
    const midx = (b.x0 + b.x1) >> 1, midy = (b.y0 + b.y1) >> 1;
    b.district = districtAt(Math.floor(midx / PERIOD), Math.floor(midy / PERIOD));
    b.kind = blockKind(Math.floor(midx / PERIOD), Math.floor(midy / PERIOD));
    b.face = walkableTile(tileAt(midx, b.y1 + 1)) ? 0 : walkableTile(tileAt(b.x1 + 1, midy)) ? 1
           : walkableTile(tileAt(b.x0 - 1, midy)) ? 2 : walkableTile(tileAt(midx, b.y0 - 1)) ? 3 : -1;
    const downtown = b.district === DOWNTOWN;
    if (b.kind === HOTEL_KIND) b.style = 'hotel';
    else if (b.kind === VILLA_KIND) b.style = 'villa';
    else if (b.kind === RES_KIND) b.style = b.district === RESIDENTIAL && area <= 24 ? 'house' : 'apartment';
    else if (b.kind === OFF_KIND) b.style = area >= (downtown ? 12 : 20) ? 'tower' : 'shop';
    else if (b.kind === CHINA_KIND) b.style = area >= 20 ? 'pagoda' : 'chinashop';
    else b.style = area >= 20 ? 'warehouse' : 'workshop';
    const storeyVariation = b.district !== RESIDENTIAL && (b.style === 'apartment' || b.style === 'tower' || b.style === 'hotel') ? (b.h >>> 4) % 3 * 4 : 0;
    b.lift = { house: 7, apartment: 11, shop: 9, tower: 16, warehouse: 9, workshop: 8, pagoda: 10, chinashop: 9, hotel: 12, villa: 8 }[b.style] + storeyVariation + (downtown && b.style === 'tower' ? 8 : 0);
    const pal = downtown && b.style === 'tower' ? TOWER_COLORS : [RES_COLORS, OFF_COLORS, IND_COLORS, CHINA_COLORS, HOTEL_COLORS, VILLA_COLORS][b.kind];
    b.col = pal[b.h % pal.length];
  }
}
bakeBuildings();
