const MINIMAP_STEP = IS_ISLAND ? 2 : 1;
const cityMini = document.createElement('canvas');
cityMini.width = Math.ceil(MAP_W / MINIMAP_STEP); cityMini.height = Math.ceil(MAP_H / MINIMAP_STEP);
registerCanvasCacheReset(bakeCityMinimap);
const hexToRgb = hex => parseInt(hex.slice(1), 16);
const MINIMAP_TILE_RGB = new Map([[ROAD, '#3a3d45'], [SIDEWALK, '#8a9098'], [ALLEY, '#2b2d33'], [GRASS, '#3f8a3a'], [TREE, '#3f8a3a'], [WATER, '#2f6b9e'],
  [COURT, '#79807a'], [SAND, '#d8c48a'], [QUAY, '#9a958a'], [PROP, '#b8642e']].map(([tile, hex]) => [tile, hexToRgb(hex)]));
const minimapDistrictRgb = Object.fromEntries(Object.entries(DISTRICT_PALETTE).map(([district, entry]) => [district, hexToRgb(entry.minimap)]));
const minimapTileRgb = (tile, x, y) => MINIMAP_TILE_RGB.get(tile) ?? minimapDistrictRgb[districtOfTile(x, y)];
const RACE_OBSTACLE_MINIMAP_COLOR = '#fff36b';
function markRaceObstaclesOnMinimap(m, raceMap) {
  m.fillStyle = RACE_OBSTACLE_MINIMAP_COLOR;
  for (const [tx, ty] of raceMap.obstacles) m.fillRect(tx - 1, ty - 1, 3, 3);
}
function bakeCityMinimap() {
  const m = cityMini.getContext('2d');
  const pixels = minimapPixels(grid, MAP_W, MAP_H, MINIMAP_STEP, minimapTileRgb);
  m.putImageData(new ImageData(pixels.data, pixels.w, pixels.h), 0, 0);
  m.save();
  m.scale(1 / MINIMAP_STEP, 1 / MINIMAP_STEP);
  for (const lm of landmarks) {
    m.fillStyle = { police: '#4a6fd2', hospital: '#e84a4a', fire: '#e07a2a', bank: '#e0c04a', market: '#3ab0a0', pizzeria: '#ff8a3a', gunshop: '#c04ad2', army: '#6a8a3a', mechanic: '#c8d23a' }[lm.type];
    m.fillRect(lm.x0, lm.y0, lm.x1 - lm.x0 + 1, lm.y1 - lm.y0 + 1);
  }
  m.fillStyle = '#c9a24a';
  for (let along = 0; RAIL_ENABLED && along < RAIL_LOOP_LEN; along += T / 2) {
    const p = railPointAt(along);
    m.fillRect(Math.floor(p.x / T), Math.floor(p.y / T), 1, 1);
  }
  if (activeRaceMap()) markRaceObstaclesOnMinimap(m, activeRaceMap());
  m.restore();
}
bakeCityMinimap();
const miniEl = document.getElementById('mini');
const mctx = miniEl ? miniEl.getContext('2d') : null;
function paintMinimap(el, g) {
  const W = el.width, H = el.height, sc = Math.min(W / MAP_W, H / MAP_H);
  const ox = (W - MAP_W * sc) / 2, oy = (H - MAP_H * sc) / 2;
  const rk = sc / (160 / Math.max(MAP_W, MAP_H));
  g.clearRect(0, 0, W, H);
  g.drawImage(cityMini, 0, 0, cityMini.width, cityMini.height, ox, oy, MAP_W * sc, MAP_H * sc);
  const dot = (wx, wy, col, r) => { g.fillStyle = col; g.beginPath(); g.arc(ox + wx / T * sc, oy + wy / T * sc, r * rk, 0, TAU); g.fill(); };
  for (const c of cars) if (c.role === 'police') dot(c.x, c.y, '#3a7bff', 2.2);
  for (const p of peds) if (p.role === 'cop') dot(p.x, p.y, '#3a7bff', 1.8);
  for (const c of cars) if (c.role === 'armycar') dot(c.x, c.y, '#7da03e', 2.2);
  for (const p of peds) if (p.role === 'soldier') dot(p.x, p.y, '#7da03e', 1.8);
  if (taxiActive()) { const t = taxiTarget(); if (t) dot(t.x, t.y, taxi.phase === 'pickup' ? '#ffd23a' : '#5ee06a', 2.6); }
  if (pizzaActive()) { const t = pizzaTarget(); if (t) dot(t.x, t.y, pizza.phase === 'pickup' ? '#ff8a3a' : '#ff5a5a', 2.6); }
  if (truckerActive()) { const t = truckerTarget(); if (t) dot(t.x, t.y, truckerGuideColor(), 2.6); }
  if (typeof phoneFetch !== 'undefined' && phoneFetch) dot(phoneFetch.car.x, phoneFetch.car.y, PHONE_FETCH_COLOR, 2.8);
  if (typeof gifts !== 'undefined' && gifts.door) dot(gifts.door.x, gifts.door.y, '#ffd23a', 2.6);
  if (rescueActive()) { const t = rescueTarget(); if (t) dot(t.x, t.y, rescue.phase === 'pickup' ? '#ff6a6a' : '#6ad0ff', 2.6); }
  if (patrolActive()) for (const target of patrolTargets()) dot(target.x, target.y, '#4a8aff', 2.6);
  for (const f of fires) dot(f.x, f.y, frame % 20 < 10 ? '#ff8a2a' : '#ffd23a', 2.6);
  if (netActive()) for (const g2 of net.players.values()) if (!g2.down) dot(g2.x, g2.y, '#5ad0ff', 2.6);
  dot(player.x, player.y, '#7dff5a', 2.6);
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = Math.max(1, rk);
  g.strokeRect(ox + camX / T * sc, oy + camY / T * sc, vw / T * sc, vh / T * sc);
}
function drawMinimap() {
  if (frame % 3 !== 0) return;
  if (mctx) paintMinimap(miniEl, mctx);
  if (mapFullOpen && mfctx) paintMinimap(miniFull, mfctx);
}

const mapFullEl = document.getElementById('mapFull');
const miniFull = document.getElementById('miniFull');
const mfctx = miniFull ? miniFull.getContext('2d') : null;
let mapFullOpen = false;
function sizeMapFull() {
  if (!miniFull || !mapFullEl) return;
  const cs = getComputedStyle(mapFullEl);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const maxW = innerWidth - padX, maxH = innerHeight - padY, ar = MAP_W / MAP_H;
  let w = maxW, h = w / ar;
  if (h > maxH) { h = maxH; w = h * ar; }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  miniFull.style.width = w + 'px'; miniFull.style.height = h + 'px';
  miniFull.width = Math.round(w * dpr); miniFull.height = Math.round(h * dpr);
}
function openMapFull() {
  if (!mapFullEl || mapFullOpen || !started) return;
  mapFullOpen = true;
  sizeMapFull();
  mapFullEl.classList.remove('hidden');
  if (mfctx) paintMinimap(miniFull, mfctx);
}
function closeMapFull() {
  if (!mapFullOpen) return;
  mapFullOpen = false;
  if (mapFullEl) mapFullEl.classList.add('hidden');
}
if (miniEl) {
  miniEl.addEventListener('click', openMapFull);
  miniEl.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); openMapFull(); }, { passive: false });
}
const mapCloseBtn = document.getElementById('mapClose');
if (mapCloseBtn) mapCloseBtn.addEventListener('click', closeMapFull);
if (mapFullEl) mapFullEl.addEventListener('click', e => { if (e.target === mapFullEl || e.target === miniFull) closeMapFull(); });
addEventListener('resize', () => { if (mapFullOpen) { sizeMapFull(); if (mfctx) paintMinimap(miniFull, mfctx); } });
