const SP_CITY_VILLA_MIN_AREA = 76;
const SP_CITY_VILLA_MIN_SIDE = 6;
const SP_CITY_VILLA_HOUSE_SHARE = 0.6;
const SP_CITY_VILLA_POOL_DEPTH = 2;
const SP_CITY_VILLA_POOL_LENGTH = 4;
const SP_CITY_VILLA_POOL_CLEARANCE = SP_CITY_VILLA_POOL_DEPTH + 3;
const SP_CITY_VILLA_MIN_HOUSE_SIDE = 4;
const SP_CITY_LAWN = 1, SP_CITY_HEDGE = 2, SP_CITY_POOL = 3;

let spCityVillaBox = null;
let spCityVillaLots = [];
let spCityVillaLawnGrid = null;
let spCityVillaLotGrid = null;
let spCityVillaLotCount = 0;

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

const spCityVillaLotFits = (width, height) =>
  width >= SP_CITY_VILLA_MIN_SIDE && height >= SP_CITY_VILLA_MIN_SIDE && width * height >= SP_CITY_VILLA_MIN_AREA;

function spCityVillaSpans(from, to, base, spread, salt) {
  const ranges = spCityVillaRanges(from, to, base, spread, salt);
  const tail = ranges[ranges.length - 1];
  if (ranges.length < 2 || tail[1] - tail[0] + 1 >= SP_CITY_VILLA_MIN_SIDE) return ranges;
  ranges.pop();
  ranges[ranges.length - 1][1] = tail[1];
  return ranges;
}

function spCityVillaBlockTile(x, y, used) {
  const index = gi(x, y);
  return !used[index] && grid[index] === BUILDING && spCityLand[index] === SP_CITY_LANDMASS.coral;
}

function spCityKeepBiggerBlock(best, left, right, height, bottomY) {
  const width = right - left + 1;
  if (!spCityVillaLotFits(width, height) || width * height <= best.area) return;
  best.area = width * height;
  best.rect = { x0: spCityVillaBox.minX + left, x1: spCityVillaBox.minX + right, y0: bottomY - height + 1, y1: bottomY };
}

function spCityBestBlockOnRow(heights, bottomY, best) {
  const stack = [];
  for (let column = 0; column <= heights.length; column++) {
    const height = column < heights.length ? heights[column] : 0;
    while (stack.length && heights[stack[stack.length - 1]] >= height) {
      const tallest = heights[stack.pop()];
      const left = stack.length ? stack[stack.length - 1] + 1 : 0;
      spCityKeepBiggerBlock(best, left, column - 1, tallest, bottomY);
    }
    stack.push(column);
  }
}

function spCityLargestCoralBlock(used) {
  const heights = new Int32Array(spCityVillaBox.maxX - spCityVillaBox.minX + 1);
  const best = { area: 0, rect: null };
  for (let y = spCityVillaBox.minY; y <= spCityVillaBox.maxY; y++) {
    for (let column = 0; column < heights.length; column++) {
      heights[column] = spCityVillaBlockTile(spCityVillaBox.minX + column, y, used) ? heights[column] + 1 : 0;
    }
    spCityBestBlockOnRow(heights, y, best);
  }
  return best.rect;
}

function spCitySplitBlockIntoLots(block, used) {
  for (let y = block.y0; y <= block.y1; y++) used.fill(1, gi(block.x0, y), gi(block.x1, y) + 1);
  const columns = spCityVillaSpans(block.x0, block.x1, 12, 4, 5);
  const rows = spCityVillaSpans(block.y0, block.y1, 7, 2, 9);
  for (const [ya, yb] of rows) for (const [xa, xb] of columns) {
    if (spCityVillaLotFits(xb - xa + 1, yb - ya + 1)) spCityVillaLots.push({ xa, xb, ya, yb });
  }
}

function spCityBuildVillaLots() {
  spCityVillaBox = spCityFindCoralBox();
  spCityVillaLots = [];
  spCityVillaLawnGrid = new Uint8Array(MAP_W * MAP_H);
  spCityVillaLotGrid = new Uint16Array(MAP_W * MAP_H);
  spCityVillaLotCount = 0;
  if (!spCityVillaBox) return;
  const used = new Uint8Array(MAP_W * MAP_H);
  for (let block = spCityLargestCoralBlock(used); block; block = spCityLargestCoralBlock(used)) spCitySplitBlockIntoLots(block, used);
}

const spCityLotInVillaArea = (xa, xb, ya, yb) =>
  spCityVillaBox !== null && xa <= spCityVillaBox.maxX && xb >= spCityVillaBox.minX && ya <= spCityVillaBox.maxY && yb >= spCityVillaBox.minY;

function spCityMarkLawn(lot) {
  const lotNumber = ++spCityVillaLotCount;
  for (let y = lot.y0; y <= lot.y1; y++) for (let x = lot.x0; x <= lot.x1; x++) {
    const onRim = x === lot.x0 || x === lot.x1 || y === lot.y0 || y === lot.y1;
    spCityVillaLawnGrid[gi(x, y)] = onRim ? SP_CITY_HEDGE : SP_CITY_LAWN;
    spCityVillaLotGrid[gi(x, y)] = lotNumber;
  }
}

function spCityVillaTileTakesTree(x, y) {
  const lawn = spCityVillaLawnGrid[gi(x, y)];
  return lawn !== SP_CITY_POOL && lawn !== SP_CITY_HEDGE;
}

function spCityPedBoxOnVillaFeature(cx, cy, radius) {
  const x0 = Math.floor((cx - radius) / T), x1 = Math.floor((cx + radius) / T);
  const y0 = Math.floor((cy - radius) / T), y1 = Math.floor((cy + radius) / T);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && !spCityVillaTileTakesTree(tx, ty)) return true;
  }
  return false;
}

function spCityVillaPoolSide(lot, width) {
  const roomForHouse = width - SP_CITY_VILLA_POOL_CLEARANCE >= SP_CITY_VILLA_MIN_HOUSE_SIDE;
  if (!roomForHouse || hash2(lot.x0, lot.y0) % 4 === 0) return 0;
  return hash2(lot.y0 + 3, lot.x0 + 5) % 2 ? 1 : -1;
}

function spCityVillaHouseX(lot, width, houseWidth, poolSide) {
  if (poolSide > 0) return lot.x1 - SP_CITY_VILLA_POOL_DEPTH - 1 - houseWidth;
  if (poolSide < 0) return lot.x0 + SP_CITY_VILLA_POOL_DEPTH + 2;
  return lot.x0 + ((width - houseWidth) >> 1);
}

function spCityBakePool(house, poolSide) {
  const lot = house.lot;
  const poolX = poolSide > 0 ? lot.x1 - SP_CITY_VILLA_POOL_DEPTH : lot.x0 + 1;
  const centredY = ((house.y0 + house.y1 + 1) >> 1) - (SP_CITY_VILLA_POOL_LENGTH >> 1);
  const poolY = Math.max(lot.y0 + 1, Math.min(lot.y1 - SP_CITY_VILLA_POOL_LENGTH, centredY));
  for (let y = poolY; y < poolY + SP_CITY_VILLA_POOL_LENGTH; y++) for (let x = poolX; x < poolX + SP_CITY_VILLA_POOL_DEPTH; x++) {
    spCityVillaLawnGrid[gi(x, y)] = SP_CITY_POOL;
  }
}

function spCityBakeVilla(x0, y0, x1, y1) {
  const width = x1 - x0 + 1, height = y1 - y0 + 1;
  if (width < SP_CITY_VILLA_MIN_SIDE || height < SP_CITY_VILLA_MIN_SIDE || width * height < SP_CITY_VILLA_MIN_AREA) return null;
  const lot = { x0, y0, x1, y1 };
  const poolSide = spCityVillaPoolSide(lot, width);
  const shareWidth = Math.floor(width * SP_CITY_VILLA_HOUSE_SHARE);
  const houseWidth = poolSide ? Math.min(shareWidth, width - SP_CITY_VILLA_POOL_CLEARANCE) : shareWidth;
  const houseHeight = Math.floor(height * SP_CITY_VILLA_HOUSE_SHARE);
  const houseX = spCityVillaHouseX(lot, width, houseWidth, poolSide), houseY = y0 + ((height - houseHeight) >> 1);
  const house = { x0: houseX, y0: houseY, x1: houseX + houseWidth - 1, y1: houseY + houseHeight - 1, lot };
  spCityMarkLawn(lot);
  if (poolSide) spCityBakePool(house, poolSide);
  return house;
}
