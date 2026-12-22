function drawCornice(x, y, w, h, color) {
  if (w < 8 || h < 8) return;
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(x + 3, y + 3, w - 5, 3); ctx.fillRect(x + 3, y + 6, 3, h - 8);
  ctx.strokeStyle = 'rgba(0,0,0,.42)'; ctx.lineWidth = 1; ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
  ctx.fillStyle = shade(color, 0.30); ctx.fillRect(x, y, w, 2); ctx.fillRect(x, y, 2, h);
  ctx.fillStyle = shade(color, -0.35); ctx.fillRect(x, y + h - 2, w, 2); ctx.fillRect(x + w - 2, y + 2, 2, h - 2);
  ctx.fillStyle = 'rgba(0,0,0,.30)';
  for (let k = 6; k < w - 3; k += 6) { ctx.fillRect(x + k, y, 1, 2); ctx.fillRect(x + k, y + h - 2, 1, 2); }
  for (let k = 6; k < h - 3; k += 6) { ctx.fillRect(x, y + k, 2, 1); ctx.fillRect(x + w - 2, y + k, 2, 1); }
}
function sawtoothTeeth(w, h) {
  const alongX = w >= h, across = alongX ? h : w, count = Math.max(1, Math.ceil(across / 16));
  return Array.from({ length: count }, (unused, index) => {
    const start = Math.round(index * across / count), end = Math.round((index + 1) * across / count);
    return alongX ? { x: 0, y: start, w, h: end - start } : { x: start, y: 0, w: end - start, h };
  });
}
function axisFiller(alongX, x, y) {
  return (along, across, length, depth) => alongX ? ctx.fillRect(x + along, y + across, length, depth) : ctx.fillRect(x + across, y + along, depth, length);
}
function drawRoofEdge(x, y, w, h, color) {
  ctx.fillStyle = shade(color, 0.30); ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
  ctx.fillStyle = shade(color, -0.50); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
}
function drawMetalRoof(b, x, y, w, h, color) {
  const alongX = w >= h, span = alongX ? w : h, depth = alongX ? h : w, band = axisFiller(alongX, x, y);
  const planes = gableRoofPlanes(x, y, w, h), random = buildingRandom(b.h ^ 0x2c1b3c6d);
  const ribs = materialPattern(alongX ? 'metal' : 'metalH');
  for (const [plane, side] of [[planes.a, alongX ? 'north' : 'west'], [planes.b, alongX ? 'south' : 'east']]) {
    fillPolygon(plane, shade(color, ROOF_PLANE_TONES[side]));
    ctx.fillStyle = ribs; ctx.beginPath(); tracePolygon(plane); ctx.fill();
  }
  const ridge = Math.round(depth / 2), period = 4 * (3 + Math.floor(random() * 3));
  for (let along = Math.round(period / 2); along < span - 6; along += period) {
    ctx.fillStyle = 'rgba(176,218,236,.55)'; band(along, 2, 3, ridge - 5); band(along, ridge + 3, 3, depth - ridge - 5);
    ctx.fillStyle = 'rgba(255,255,255,.40)'; band(along, 2, 1, ridge - 5); band(along, ridge + 3, 1, depth - ridge - 5);
    ctx.fillStyle = 'rgba(10,14,24,.30)'; band(along + 3, 2, 1, ridge - 5); band(along + 3, ridge + 3, 1, depth - ridge - 5);
  }
  for (let patch = 2 + Math.floor(random() * 5); patch > 0; patch--) {
    const radius = 3 + random() * Math.min(w, h) * 0.14, spotX = x + random() * w, spotY = y + random() * h;
    const rust = ctx.createRadialGradient(spotX, spotY, 0, spotX, spotY, radius);
    rust.addColorStop(0, 'rgba(150,76,28,.25)'); rust.addColorStop(1, 'rgba(150,76,28,0)');
    const left = Math.max(x, spotX - radius), top = Math.max(y, spotY - radius);
    ctx.fillStyle = rust; ctx.fillRect(left, top, Math.min(x + w, spotX + radius) - left, Math.min(y + h, spotY + radius) - top);
  }
  ctx.fillStyle = 'rgba(10,14,24,.30)'; band(0, ridge + 2, span, 2);
  ctx.fillStyle = shade(color, 0.10); band(0, ridge - 2, span, 4);
  ctx.fillStyle = shade(color, 0.40); band(0, ridge - 2, span, 1);
  ctx.fillStyle = shade(color, -0.45); band(0, ridge + 1, span, 1);
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  for (let slot = 2; slot < span - 2; slot += 3) band(slot, ridge - 1, 2, 2);
  drawRoofEdge(x, y, w, h, color);
}
function drawSawtoothRoof(b, x, y, w, h, color) {
  const alongX = w >= h, span = alongX ? w : h, ribs = materialPattern(alongX ? 'metal' : 'metalH'), band = axisFiller(alongX, x, y);
  sawtoothTeeth(w, h).forEach((tooth, index) => {
    const start = alongX ? tooth.y : tooth.x, depth = alongX ? tooth.h : tooth.w;
    const glass = Math.max(2, Math.round(depth * 0.32)), slope = depth - glass;
    ctx.fillStyle = shade(color, -0.12); band(0, start + glass, span, slope);
    ctx.fillStyle = ribs; band(0, start + glass, span, slope);
    const fade = alongX ? ctx.createLinearGradient(0, y + start + glass, 0, y + start + depth) : ctx.createLinearGradient(x + start + glass, 0, x + start + depth, 0);
    fade.addColorStop(0, 'rgba(255,255,255,.10)'); fade.addColorStop(1, 'rgba(8,12,20,.38)');
    ctx.fillStyle = fade; band(0, start + glass, span, slope);
    ctx.fillStyle = '#8cc2da'; band(0, start, span, glass);
    ctx.fillStyle = '#4a7a92';
    for (let mullion = 3; mullion < span - 1; mullion += 5) band(mullion, start, 1, glass);
    ctx.fillStyle = '#dff3fb'; band(0, start + glass - 1, span, 1);
    if (index > 0) { ctx.fillStyle = 'rgba(8,12,20,.42)'; band(0, start, span, Math.min(2, glass - 1)); }
    ctx.fillStyle = shade(color, 0.38); band(0, start + glass, span, 1);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; band(0, start + depth - 1, span, 1);
  });
  drawRoofEdge(x, y, w, h, color);
}
function isDowntownTower(b) {
  return b.style === 'tower' && b.district === DOWNTOWN;
}
function buildingRoofPalette(b) {
  if (isDowntownTower(b)) return DOWNTOWN_TOWER_ROOF.colors;
  return b.district === PORT ? PORT_ROOF_COLORS : STYLE_ROOF[b.style].colors;
}
function buildingRoofColor(b) {
  const palette = buildingRoofPalette(b);
  return palette[(b.h >>> 7) % palette.length];
}
function buildingTrimColor(b) {
  return isDowntownTower(b) ? DOWNTOWN_TOWER_ROOF.trim : b.col;
}
function drawVolumeRoof(b, volume, wall, ox, oy, roofMaterial, roofShape) {
  const x = ox + volume.x, y = oy + volume.y, roofW = volume.w - wall, roofH = volume.h - wall;
  const roofColor = buildingRoofColor(b);
  if (roofShape === 'sawtooth') return drawSawtoothRoof(b, x, y, roofW, roofH, roofColor);
  if (roofShape === 'metalGable') return drawMetalRoof(b, x, y, roofW, roofH, roofColor);
  if (roofShape === 'hip' || roofShape === 'gable') return drawHouseRoof(x, y, roofW, roofH, roofColor, roofShape);
  if (roofShape === 'pagoda') return drawPagodaRoof(x, y, roofW, roofH, roofColor);
  const tone = (volume.lift - b.lift) * 0.015 + (MATERIAL_TONES[roofMaterial] || 0);
  drawRoofSurface(x, y, roofW, roofH, shade(roofColor, tone), roofMaterial);
  drawCornice(x, y, roofW, roofH, buildingTrimColor(b));
}
function drawVolumeShadow(child, wall, parentRoof, ox, oy) {
  ctx.save();
  ctx.beginPath(); ctx.rect(ox + parentRoof.x, oy + parentRoof.y, parentRoof.w, parentRoof.h); ctx.clip();
  fillPolygon(buildingShadowPolygon(ox + child.x, oy + child.y, child.w, child.h, wall * SHADOW_LENGTH_PER_LIFT), 'rgba(10,14,24,.28)');
  ctx.restore();
}
function drawVolumeDetails(b, plan, index, ox, oy, wallOf) {
  const roof = volumeRoof(plan.volumes, index);
  for (const child of plan.volumes) if (child.parent === index) drawVolumeShadow(child, wallOf(child), roof, ox, oy);
  ctx.save();
  ctx.beginPath(); ctx.rect(ox + roof.x, oy + roof.y, roof.w, roof.h); ctx.clip();
  for (const prop of plan.props) if (prop.volume === index) drawRoofProp(prop, ox, oy, buildingRoofColor(b));
  ctx.restore();
}
function plannedBuildingUnits(b, px, py, W, H) {
  const plan = planBuilding(b, W, H), { volumes, roofShape } = plan;
  const style = STYLE_ROOF[b.style];
  const wallOf = volume => volume.lift - (volume.parent < 0 ? 0 : volumes[volume.parent].lift);
  const swapped = (b.h >>> 11) % 2 === 1;
  const units = volumes.flatMap((volume, index) => [
    () => drawBuildingWalls(b, px + volume.x, py + volume.y, volume.w, volume.h, wallOf(volume)),
    () => drawVolumeRoof(b, volume, wallOf(volume), px, py, (index === 0) !== swapped ? style.material : style.upperMaterial, index === 0 ? roofShape : 'flat'),
    () => drawVolumeDetails(b, plan, index, px, py, wallOf),
  ]);
  units.push(() => drawFacade(b, px, py, W, H, volumes[0].lift));
  return units;
}
function visibleBuildingUnits(b) {
  const px = b.x0 * T - camX, py = b.y0 * T - camY;
  const W = (b.x1 - b.x0 + 1) * T, H = (b.y1 - b.y0 + 1) * T;
  if (px + W < 0 || py + H < 0 || px > vw || py > vh) return null;
  return plannedBuildingUnits(b, px, py, W, H);
}
function drawBuildingUnits(units, firstUnit, hasTime) {
  for (let unit = firstUnit; unit < units.length; unit++) {
    units[unit]();
    if (!hasTime()) return unit + 1;
  }
  return null;
}
function drawBuildings(resumeAt = 0, hasTime = () => true) {
  const firstIndex = resumeAt ? resumeAt.index : 0;
  for (const index of bucketQueryRect(worldBldgBuckets, camX, camY, camX + vw, camY + vh)) {
    if (index < firstIndex) continue;
    const resumed = Boolean(resumeAt) && index === firstIndex;
    const units = resumed ? resumeAt.units : visibleBuildingUnits(bldgs[index]);
    const nextUnit = units && drawBuildingUnits(units, resumed ? resumeAt.unit : 0, hasTime);
    if (nextUnit) return { index, units, unit: nextUnit };
  }
  return null;
}
