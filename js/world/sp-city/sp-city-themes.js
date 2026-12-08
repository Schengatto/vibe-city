const SP_CITY_VILLA_MIN_AREA = 76;
const SP_CITY_VILLA_MIN_SIDE = 6;
const SP_CITY_VILLA_HOUSE_SHARE = 0.6;
const SP_CITY_VILLA_POOL_MARGIN = 2;
const SP_CITY_LAWN = 1, SP_CITY_HEDGE = 2, SP_CITY_POOL = 3;

let spCityVillaBox = null;
let spCityVillaLots = [];
let spCityVillaLawnGrid = null;

function spCityVillaRanges(from, to, base, spread, salt) {
  const ranges = [];
  let start = from;
  while (start <= to) {
    const end = Math.min(to, start + base + hash2(start * 7 + salt, salt * 13) % spread - 1);
    ranges.push([start, end]);
    start = end + 1;
  }
  return ranges;
}

function spCityFindCoralBox() {
  const box = { minX: MAP_W, maxX: -1, minY: MAP_H, maxY: -1 };
  for (let index = 0; index < spCityLand.length; index++) {
    if (spCityLand[index] !== SP_CITY_LANDMASS.coral) continue;
    const x = index % MAP_W, y = (index - x) / MAP_W;
    box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x);
    box.minY = Math.min(box.minY, y); box.maxY = Math.max(box.maxY, y);
  }
  return box.maxX < 0 ? null : box;
}

function spCityBuildVillaLots() {
  spCityVillaBox = spCityFindCoralBox();
  spCityVillaLots = [];
  spCityVillaLawnGrid = new Uint8Array(MAP_W * MAP_H);
  if (!spCityVillaBox) return;
  const columns = spCityVillaRanges(spCityVillaBox.minX, spCityVillaBox.maxX, 12, 4, 5);
  const rows = spCityVillaRanges(spCityVillaBox.minY, spCityVillaBox.maxY, 9, 3, 9);
  for (const [ya, yb] of rows) for (const [xa, xb] of columns) spCityVillaLots.push({ xa, xb, ya, yb });
}

const spCityLotInVillaArea = (xa, xb, ya, yb) =>
  spCityVillaBox !== null && xa <= spCityVillaBox.maxX && xb >= spCityVillaBox.minX && ya <= spCityVillaBox.maxY && yb >= spCityVillaBox.minY;

function spCityMarkLawn(lot) {
  for (let y = lot.y0; y <= lot.y1; y++) for (let x = lot.x0; x <= lot.x1; x++) {
    const onRim = x === lot.x0 || x === lot.x1 || y === lot.y0 || y === lot.y1;
    spCityVillaLawnGrid[gi(x, y)] = onRim ? SP_CITY_HEDGE : SP_CITY_LAWN;
  }
}

function spCityBakePool(house) {
  const lot = house.lot;
  const sides = [
    { margin: lot.x1 - house.x1, x0: house.x1 + 1, x1: house.x1 + 1, y0: house.y0, y1: house.y1 },
    { margin: house.x0 - lot.x0, x0: house.x0 - 1, x1: house.x0 - 1, y0: house.y0, y1: house.y1 },
    { margin: lot.y1 - house.y1, x0: house.x0, x1: house.x1, y0: house.y1 + 1, y1: house.y1 + 1 },
    { margin: house.y0 - lot.y0, x0: house.x0, x1: house.x1, y0: house.y0 - 1, y1: house.y0 - 1 },
  ];
  const widest = sides.reduce((best, side) => (side.margin > best.margin ? side : best));
  if (widest.margin < SP_CITY_VILLA_POOL_MARGIN || hash2(house.x0, house.y0) % 4 === 0) return;
  for (let y = widest.y0; y <= widest.y1; y++) for (let x = widest.x0; x <= widest.x1; x++) spCityVillaLawnGrid[gi(x, y)] = SP_CITY_POOL;
}

function spCityBakeVilla(x0, y0, x1, y1) {
  const width = x1 - x0 + 1, height = y1 - y0 + 1;
  if (width < SP_CITY_VILLA_MIN_SIDE || height < SP_CITY_VILLA_MIN_SIDE || width * height < SP_CITY_VILLA_MIN_AREA) return null;
  const houseWidth = Math.floor(width * SP_CITY_VILLA_HOUSE_SHARE), houseHeight = Math.floor(height * SP_CITY_VILLA_HOUSE_SHARE);
  const houseX = x0 + ((width - houseWidth) >> 1), houseY = y0 + ((height - houseHeight) >> 1);
  const lot = { x0, y0, x1, y1 };
  const house = { x0: houseX, y0: houseY, x1: houseX + houseWidth - 1, y1: houseY + houseHeight - 1, lot };
  spCityMarkLawn(lot);
  spCityBakePool(house);
  return house;
}
