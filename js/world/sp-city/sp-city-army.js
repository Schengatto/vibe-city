const SP_CITY_ARMY_RING = 1;
const SP_CITY_ARMY_COAST_CLEARANCE = 2;

function spCityPelicanBox() {
  const box = { x0: MAP_W, y0: MAP_H, x1: -1, y1: -1 };
  for (let index = 0; index < spCityLand.length; index++) {
    if (spCityLand[index] !== SP_CITY_LANDMASS.pelican) continue;
    const x = index % MAP_W, y = (index - x) / MAP_W;
    box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
  }
  return box.x1 < 0 ? null : box;
}

const spCityArmyTileIsFree = (x, y) =>
  spCityLandmassAt(x, y) === SP_CITY_LANDMASS.pelican
  && grid[gi(x, y)] === GRASS
  && spCitySeaDistanceAt(x, y) >= SP_CITY_ARMY_COAST_CLEARANCE;

function spCityArmyRectFits(x0, y0) {
  for (let y = y0 - SP_CITY_ARMY_RING; y < y0 + ARMY_H + SP_CITY_ARMY_RING; y++) {
    for (let x = x0 - SP_CITY_ARMY_RING; x < x0 + ARMY_W + SP_CITY_ARMY_RING; x++) {
      if (!spCityArmyTileIsFree(x, y)) return false;
    }
  }
  return true;
}

function spCityPickArmyRect(box, gate) {
  let best = null;
  for (let y0 = box.y0; y0 + ARMY_H - 1 <= box.y1; y0++) for (let x0 = box.x0; x0 + ARMY_W - 1 <= box.x1; x0++) {
    const distance = dhypot((x0 + ARMY_W / 2) * T - gate.x, (y0 + ARMY_H / 2) * T - gate.y);
    if ((best && distance >= best.distance) || !spCityArmyRectFits(x0, y0)) continue;
    best = { x0, y0, distance };
  }
  return best;
}

function spCityPlaceArmy() {
  const box = spCityPelicanBox();
  const gate = nodes[spCityPelicanGateNode];
  if (!box || !gate) return;
  const rect = spCityPickArmyRect(box, gate);
  if (!rect) return;
  armyZone = {
    x0: rect.x0, y0: rect.y0, x1: rect.x0 + ARMY_W - 1, y1: rect.y0 + ARMY_H - 1,
    island: box, gateApproach: gate, bridge: { x: gate.x, y: gate.y }, superblock: null,
  };
}
