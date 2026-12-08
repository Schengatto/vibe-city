const WORLD_BUCKET_TILES = 64;
const WORLD_BUCKET_PX = WORLD_BUCKET_TILES * T;
const EMPTY_BUCKET = [];

function makeSpatialBuckets(cellPx) {
  return { cellPx, cols: Math.ceil(WORLD_W / cellPx), rows: Math.ceil(WORLD_H / cellPx), cells: new Map() };
}
function clampBucketCell(cell, limit) {
  return Math.min(limit - 1, Math.max(0, cell));
}
function bucketCellRange(buckets, x0, y0, x1, y1) {
  const { cellPx, cols, rows } = buckets;
  return {
    firstCol: clampBucketCell(Math.floor(x0 / cellPx), cols), lastCol: clampBucketCell(Math.floor(x1 / cellPx), cols),
    firstRow: clampBucketCell(Math.floor(y0 / cellPx), rows), lastRow: clampBucketCell(Math.floor(y1 / cellPx), rows),
  };
}
function appendToBucketCell(buckets, key, index) {
  const cell = buckets.cells.get(key);
  if (!cell) { buckets.cells.set(key, [index]); return; }
  cell.push(index);
  if (cell[cell.length - 2] > index) cell.sort((a, b) => a - b);
}
function bucketInsertRect(buckets, index, x0, y0, x1, y1) {
  const { firstCol, lastCol, firstRow, lastRow } = bucketCellRange(buckets, x0, y0, x1, y1);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = firstCol; col <= lastCol; col++) appendToBucketCell(buckets, row * buckets.cols + col, index);
  }
}
function bucketQueryRect(buckets, x0, y0, x1, y1) {
  const { firstCol, lastCol, firstRow, lastRow } = bucketCellRange(buckets, x0, y0, x1, y1);
  const touchedCells = [];
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = firstCol; col <= lastCol; col++) {
      const cell = buckets.cells.get(row * buckets.cols + col);
      if (cell) touchedCells.push(cell);
    }
  }
  if (touchedCells.length === 0) return EMPTY_BUCKET;
  if (touchedCells.length === 1) return touchedCells[0];
  return [...new Set(touchedCells.flat())].sort((a, b) => a - b);
}

function bucketWorldItems(items, rectOf) {
  const buckets = makeSpatialBuckets(WORLD_BUCKET_PX);
  items.forEach((item, index) => bucketInsertRect(buckets, index, ...rectOf(item)));
  return buckets;
}
const buildingBucketRect = b => [b.x0 * T, b.y0 * T, (b.x1 + 1) * T, (b.y1 + 1) * T];
const pointBucketRect = p => [p.x, p.y, p.x, p.y];
function edgeBucketRect(e) {
  const A = nodes[e.a], B = nodes[e.b];
  return [
    Math.min(A.x, B.x, e.cx) - HALF_ROAD, Math.min(A.y, B.y, e.cy) - HALF_ROAD,
    Math.max(A.x, B.x, e.cx) + HALF_ROAD, Math.max(A.y, B.y, e.cy) + HALF_ROAD,
  ];
}

const worldBldgBuckets = bucketWorldItems(bldgs, buildingBucketRect);
const worldEdgeBuckets = bucketWorldItems(edges, edgeBucketRect);
const worldNodeBuckets = bucketWorldItems(nodes, pointBucketRect);
const worldDecoBuckets = bucketWorldItems(roadDeco, pointBucketRect);
const worldCrosswalkBuckets = bucketWorldItems(crosswalks, pointBucketRect);
const worldBuildingMaxLift = bldgs.reduce((maxLift, b) => Math.max(maxLift, b.lift), 0);
