const ARENA_EDITOR_TILE_COLORS = ['#3a3d45', '#8a9098', '#6a5a4a', '#3f8a3a', '#3f8a3a', '#2f6b9e', '#2b2d33', '#79807a', '#d8c48a', '#9a958a', '#b8642e'];
const ARENA_EDITOR_BUILDING_COLOR = '#6a5a4a';
const ARENA_EDITOR_LANDMARK_COLORS = { police: '#4a6fd2', hospital: '#e84a4a', fire: '#e07a2a', bank: '#e0c04a', market: '#3ab0a0', pizzeria: '#ff8a3a', gunshop: '#c04ad2', army: '#6a8a3a' };
const ARENA_EDITOR_CANVAS_BACKGROUND = '#14101f';
const ARENA_EDITOR_EDGE_COLOR = '#e8e2d0';
const ARENA_EDITOR_ROAD_ON_COLOR = '#4cc38a';
const ARENA_EDITOR_ROAD_OFF_COLOR = '#d9534f';
const ARENA_EDITOR_BLOCK_EDIT_COLOR = '#ffc24a';
const ARENA_EDITOR_TARGET_COLOR = '#ff3b30';
const ARENA_EDITOR_LOCKED_ALPHA = 0.35;

let arenaEditorTileCache = { payload: null, canvas: null };

function arenaEditorHexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

const ARENA_EDITOR_TILE_RGB = ARENA_EDITOR_TILE_COLORS.map(arenaEditorHexToRgb);
const ARENA_EDITOR_BUILDING_RGB = arenaEditorHexToRgb(ARENA_EDITOR_BUILDING_COLOR);

function arenaEditorBakeTiles(payload) {
  const canvas = document.createElement('canvas');
  canvas.width = payload.w;
  canvas.height = payload.h;
  const context = canvas.getContext('2d');
  const image = context.createImageData(payload.w, payload.h);
  for (let index = 0; index < payload.w * payload.h; index++) {
    image.data.set(ARENA_EDITOR_TILE_RGB[payload.grid[index]] || ARENA_EDITOR_BUILDING_RGB, index * 4);
    image.data[index * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function arenaEditorTilesFor(payload) {
  if (arenaEditorTileCache.payload !== payload) arenaEditorTileCache = { payload, canvas: arenaEditorBakeTiles(payload) };
  return arenaEditorTileCache.canvas;
}

function arenaEditorIsLockedEdge(a, b, nx, ny) {
  const low = Math.min(a, b), high = Math.max(a, b);
  if (high >= nx * ny) return true;
  const column = low % nx, row = Math.floor(low / nx);
  if (high - low === 1) return row === 0 || row === ny - 1;
  return column === 0 || column === nx - 1;
}

function arenaEditorStrokeEdge(context, payload, a, b) {
  const from = payload.nodes[a], to = payload.nodes[b];
  if (!from || !to) return;
  context.beginPath();
  context.moveTo(from[0], from[1]);
  context.lineTo(to[0], to[1]);
  context.stroke();
}

function arenaEditorDrawLandmarks(context, payload) {
  for (const [type, x0, y0, x1, y1] of payload.landmarks) {
    context.fillStyle = ARENA_EDITOR_LANDMARK_COLORS[type] || ARENA_EDITOR_BUILDING_COLOR;
    context.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
}

function arenaEditorDrawPayloadEdges(context, scene) {
  const { payload, unit } = scene;
  const { nx, ny } = arenaLattice(scene.def.size);
  context.strokeStyle = ARENA_EDITOR_EDGE_COLOR;
  context.lineWidth = 2 * unit;
  for (const [a, b] of payload.edges) {
    context.globalAlpha = arenaEditorIsLockedEdge(a, b, nx, ny) ? ARENA_EDITOR_LOCKED_ALPHA : 1;
    arenaEditorStrokeEdge(context, payload, a, b);
  }
  context.globalAlpha = 1;
}

function arenaEditorDrawRoadOverrides(context, scene) {
  const { payload, unit } = scene;
  context.lineWidth = 3 * unit;
  for (const [a, b, on] of scene.def.edits.roads) {
    context.strokeStyle = on ? ARENA_EDITOR_ROAD_ON_COLOR : ARENA_EDITOR_ROAD_OFF_COLOR;
    context.setLineDash(on ? [] : [4 * unit, 3 * unit]);
    arenaEditorStrokeEdge(context, payload, a, b);
  }
  context.setLineDash([]);
}

function arenaEditorStrokeCell(context, bx, by, inset) {
  const size = ARENA_EDITOR_BLOCK_SIZE;
  context.strokeRect(bx * size + inset, by * size + inset, size - 2 * inset, size - 2 * inset);
}

function arenaEditorDrawCellEdits(context, scene) {
  const { def, unit } = scene;
  context.lineWidth = 2 * unit;
  context.strokeStyle = ARENA_EDITOR_BLOCK_EDIT_COLOR;
  for (const [bx, by] of def.edits.blocks) arenaEditorStrokeCell(context, bx, by, unit);
  for (const [type, bx, by] of def.edits.landmarks) {
    context.strokeStyle = ARENA_EDITOR_LANDMARK_COLORS[type] || ARENA_EDITOR_BLOCK_EDIT_COLOR;
    arenaEditorStrokeCell(context, bx, by, 3 * unit);
  }
}

function arenaEditorDrawTarget(context, payload, target, unit) {
  if (target.kind === 'road') return arenaEditorStrokeEdge(context, payload, target.a, target.b);
  if (target.kind !== 'node') return arenaEditorStrokeCell(context, target.bx, target.by, 0);
  const node = payload.nodes[target.id];
  if (!node) return;
  context.beginPath();
  context.arc(node[0], node[1], 8 * unit, 0, Math.PI * 2);
  context.stroke();
}

function arenaEditorDrawTargets(context, scene) {
  context.strokeStyle = ARENA_EDITOR_TARGET_COLOR;
  context.lineWidth = 4 * scene.unit;
  for (const target of scene.targets) arenaEditorDrawTarget(context, scene.payload, target, scene.unit);
}

function arenaEditorDrawScene(context, scene) {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = ARENA_EDITOR_CANVAS_BACKGROUND;
  context.fillRect(0, 0, scene.pixelWidth, scene.pixelHeight);
  if (!scene.payload || !scene.view) return;
  const { view, ratio } = scene;
  context.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.ox, ratio * view.oy);
  context.imageSmoothingEnabled = false;
  context.drawImage(arenaEditorTilesFor(scene.payload), 0, 0);
  const layered = { ...scene, unit: 1 / view.scale };
  arenaEditorDrawLandmarks(context, scene.payload);
  arenaEditorDrawPayloadEdges(context, layered);
  arenaEditorDrawRoadOverrides(context, layered);
  arenaEditorDrawCellEdits(context, layered);
  arenaEditorDrawTargets(context, layered);
}
