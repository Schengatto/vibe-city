const landmarks = [];
const lmGrid = new Uint8Array(MAP_W * MAP_H).fill(255);
function rectAllBuilding(x0, y0, w, h) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++)
    if (tileAt(x, y) !== BUILDING || lmGrid[gi(x, y)] !== 255 || inArmyZone(x, y)) return false;
  return true;
}
function landmarkDoor(lm) {
  for (let d = 1; d < 10; d++) {
    for (let x = lm.x0 - d; x <= lm.x1 + d; x++) {
      if (walkableTile(tileAt(x, lm.y1 + d))) return { x: (x + 0.5) * T, y: (lm.y1 + d + 0.5) * T };
      if (walkableTile(tileAt(x, lm.y0 - d))) return { x: (x + 0.5) * T, y: (lm.y0 - d + 0.5) * T };
    }
    for (let y = lm.y0 - d; y <= lm.y1 + d; y++) {
      if (walkableTile(tileAt(lm.x1 + d, y))) return { x: (lm.x1 + d + 0.5) * T, y: (y + 0.5) * T };
      if (walkableTile(tileAt(lm.x0 - d, y))) return { x: (lm.x0 - d + 0.5) * T, y: (y + 0.5) * T };
    }
  }
  return { x: lm.cx, y: lm.cy };
}
function carveArmyBase(lm) {
  for (let x = lm.x0; x <= lm.x1; x++) { grid[gi(x, lm.y0)] = BUILDING; grid[gi(x, lm.y1)] = BUILDING; }
  for (let y = lm.y0; y <= lm.y1; y++) { grid[gi(lm.x0, y)] = BUILDING; grid[gi(lm.x1, y)] = BUILDING; }
  for (let y = lm.y0 + 1; y < lm.y1; y++) for (let x = lm.x0 + 1; x < lm.x1; x++)
    grid[gi(x, y)] = SIDEWALK;
  lm.layout = armyBaseLayout(lm);
  for (const r of lm.layout.buildings)
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) grid[gi(x, y)] = BUILDING;
  const dtx = Math.floor(lm.door.x / T), dty = Math.floor(lm.door.y / T);
  const dl = Math.abs(dtx - lm.x0), dr = Math.abs(dtx - lm.x1);
  const dt = Math.abs(dty - lm.y0), db = Math.abs(dty - lm.y1);
  const m = Math.min(dl, dr, dt, db);
  let g, out;
  if (m === dt || m === db) {
    const gy = m === dt ? lm.y0 : lm.y1, gx = clamp(dtx - 2, lm.x0 + 1, lm.x1 - 5);
    g = Array.from({ length: 5 }, (_, k) => [gx + k, gy]); out = { x: 0, y: m === dt ? -1 : 1 };
  } else {
    const gx = m === dl ? lm.x0 : lm.x1, gy = clamp(dty - 2, lm.y0 + 1, lm.y1 - 5);
    g = Array.from({ length: 5 }, (_, k) => [gx, gy + k]); out = { x: m === dl ? -1 : 1, y: 0 };
  }
  for (const [x, y] of g) {
    grid[gi(x, y)] = SIDEWALK;
    let cx = x + out.x, cy = y + out.y, steps = 0;
    while (steps++ < 24 && cx > 1 && cy > 1 && cx < MAP_W - 2 && cy < MAP_H - 2 &&
           lmGrid[gi(cx, cy)] === 255 && !walkableTile(tileAt(cx, cy))) {
      grid[gi(cx, cy)] = SIDEWALK;
      cx += out.x; cy += out.y;
    }
  }
  lm.gate = { x: (g[0][0] + g[4][0] + 1) / 2 * T, y: (g[0][1] + g[4][1] + 1) / 2 * T };
  lm.guardDuties = armyGuardDuties(lm, out);
}
function armyBaseLayout(lm) {
  const rect = (ix0, iy0, ix1, iy1) => ({ x0: lm.x0 + ix0, y0: lm.y0 + iy0, x1: lm.x0 + ix1, y1: lm.y0 + iy1 });
  const layout = {
    interior: rect(1, 1, ARMY_W - 2, ARMY_H - 2),
    lawns: [rect(3, 3, 11, 8), rect(14, 3, 22, 8), rect(3, 11, 11, 16), rect(14, 11, 22, 16)],
    barracks: [rect(3, 3, 11, 4), rect(3, 7, 11, 8)],
    musterYard: rect(3, 5, 11, 6),
    headquarters: rect(15, 4, 21, 7),
    motorPool: rect(3, 11, 11, 14),
    garage: rect(3, 15, 11, 16),
    helipad: rect(14, 11, 19, 16),
    depot: rect(20, 11, 22, 16),
    flagpole: { x: (lm.x0 + 18.5) * T, y: (lm.y0 + 8.5) * T },
  };
  layout.buildings = [...layout.barracks, layout.headquarters, layout.garage, layout.depot];
  return layout;
}
function armyGuardDuties(lm, gateOutward) {
  const lateral = { x: -gateOutward.y, y: gateOutward.x };
  const towardCentre = Math.sign((lm.cx - lm.gate.x) * lateral.x + (lm.cy - lm.gate.y) * lateral.y) || 1;
  const besideGate = (depth, side) => ({
    x: lm.gate.x - gateOutward.x * depth * T + lateral.x * towardCentre * side * T,
    y: lm.gate.y - gateOutward.y * depth * T + lateral.y * towardCentre * side * T,
  });
  const sentry = { ...besideGate(1.5, 3), facing: datan2(gateOutward.y, gateOutward.x), booth: besideGate(1.1, 4) };
  const near = 2.5 * T;
  const left = lm.x0 * T + near, right = (lm.x1 + 1) * T - near;
  const top = lm.y0 * T + near, bottom = (lm.y1 + 1) * T - near;
  const patrolRoute = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
  return [{ post: sentry }, { route: patrolRoute }];
}
function registerLandmark(def, x0, y0) {
  const lm = { type: def.type, x0, y0, x1: x0 + def.w - 1, y1: y0 + def.h - 1, cx: (x0 + def.w / 2) * T, cy: (y0 + def.h / 2) * T };
  lm.door = landmarkDoor(lm);
  const id = landmarks.length; landmarks.push(lm);
  for (let y = y0; y <= lm.y1; y++) for (let x = x0; x <= lm.x1; x++) lmGrid[gi(x, y)] = id;
  return lm;
}
function sameTypeClearance(def, x0, y0) {
  const cx = (x0 + def.w / 2) * T, cy = (y0 + def.h / 2) * T;
  return landmarks.reduce((nearest, l) => l.type === def.type ? Math.min(nearest, dist(l.cx, l.cy, cx, cy)) : nearest, Infinity);
}
const LANDMARK_SPACING = 1700, LANDMARK_RELAXED_SPACING = 900;
const LANDMARK_RANDOM_TRIES = 500, LANDMARK_PREFERRED_TRIES = 300;
const GUARANTEED_LANDMARKS = ['police', 'hospital'];
const LANDMARK_DISTRICT_PREFERENCE = { bank: [DOWNTOWN], market: [CHINATOWN, MIXED], gunshop: [MIXED, INDUSTRIAL] };
function fitsLandmark(def, x0, y0, spacing) {
  return rectAllBuilding(x0 - 1, y0 - 1, def.w + 2, def.h + 2) && spCityLandmarkSiteAllowed(def, x0, y0) && sameTypeClearance(def, x0, y0) >= spacing;
}
function landmarkDistrictAt(def, x0, y0) {
  return districtAt(Math.floor((x0 + def.w / 2) / PERIOD), Math.floor((y0 + def.h / 2) / PERIOD));
}
function sameTypeDistricts(def) {
  if (!GUARANTEED_LANDMARKS.includes(def.type)) return [];
  return landmarks.filter(l => l.type === def.type).map(l => landmarkDistrictAt(def, l.x0, l.y0));
}
function landmarkDistrictSuits(def, x0, y0, avoidedDistricts) {
  const district = landmarkDistrictAt(def, x0, y0), preferred = LANDMARK_DISTRICT_PREFERENCE[def.type];
  return (!preferred || preferred.includes(district)) && !avoidedDistricts.includes(district);
}
function randomLandmarkSpot(def) {
  const avoidedDistricts = sameTypeDistricts(def);
  for (let attempt = 0; attempt < LANDMARK_RANDOM_TRIES; attempt++) {
    const x0 = rndi(6, MAP_W - def.w - 6), y0 = rndi(6, MAP_H - def.h - 6);
    if (attempt < LANDMARK_PREFERRED_TRIES && !landmarkDistrictSuits(def, x0, y0, avoidedDistricts)) continue;
    if (fitsLandmark(def, x0, y0, LANDMARK_SPACING)) return { x0, y0 };
  }
  return null;
}
function widestLandmarkSpot(def, spacing) {
  let best = null;
  for (let y0 = 6; y0 <= MAP_H - def.h - 6; y0++) for (let x0 = 6; x0 <= MAP_W - def.w - 6; x0++) {
    if (!fitsLandmark(def, x0, y0, spacing)) continue;
    const clearance = sameTypeClearance(def, x0, y0);
    if (!best || clearance > best.clearance) best = { x0, y0, clearance };
  }
  return best;
}
function fallbackLandmarkSpot(def) {
  const spot = widestLandmarkSpot(def, LANDMARK_SPACING);
  if (spot || !GUARANTEED_LANDMARKS.includes(def.type)) return spot;
  return widestLandmarkSpot(def, LANDMARK_RELAXED_SPACING);
}
function placeLandmarks() {
  const placed = placeArenaLandmarks();
  for (const def of LM_DEFS) for (let k = placed[def.type] || 0; k < spCityScaledLandmarkCount(def.count); k++) {
    const spot = (k === 0 && spCityEastLandmarkSpot(def)) || randomLandmarkSpot(def) || fallbackLandmarkSpot(def);
    if (spot) registerLandmark(def, spot.x0, spot.y0);
  }
}
function placeArmyBase() {
  if (!armyZone) return;
  const { x0, y0, x1, y1 } = armyZone;
  const lm = { type: 'army', x0, y0, x1, y1,
               cx: (x0 + (x1 - x0 + 1) / 2) * T, cy: (y0 + (y1 - y0 + 1) / 2) * T };
  const { bridge } = armyZone, bridgeTileX = Math.floor(bridge.x / T), bridgeTileY = Math.floor(bridge.y / T);
  lm.door = bridgeTileY < y0 || bridgeTileY > y1
    ? { x: (bridgeTileX + 0.5) * T, y: bridge.y + (bridgeTileY < y0 ? T : -T) }
    : { x: bridge.x + (bridgeTileX < x0 ? T : -T), y: (bridgeTileY + 0.5) * T };
  const id = landmarks.length; landmarks.push(lm);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) lmGrid[gi(x, y)] = id;
  carveArmyBase(lm);
}
placeLandmarks();
placeArmyBase();
placeMechanics();
