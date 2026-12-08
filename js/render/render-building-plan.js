function planVolumes(b, W, H, random) {
  const single = [{ x: 0, y: 0, w: W, h: H, lift: b.lift, parent: -1 }];
  let volumes = single;
  if ((b.style === 'apartment' || b.style === 'hotel') && random() < 0.6) {
    const step = 3 + Math.floor(random() * 3), baseLift = b.lift - step;
    const roofW = W - baseLift, roofH = H - baseLift;
    const coverage = 0.55 + random() * 0.25, side = Math.floor(random() * 4);
    const wingW = Math.round(roofW * coverage), wingH = Math.round(roofH * coverage);
    const wing = [
      { x: 0, y: 0, w: roofW, h: wingH },
      { x: 0, y: roofH - wingH, w: roofW, h: wingH },
      { x: 0, y: 0, w: wingW, h: roofH },
      { x: roofW - wingW, y: 0, w: wingW, h: roofH },
    ][side];
    volumes = [{ ...single[0], lift: baseLift }, { ...wing, lift: b.lift, parent: 0 }];
  } else if (b.style === 'shop' && random() < 0.3) {
    const baseLift = b.lift - 3, roofW = W - baseLift, roofH = H - baseLift;
    const back = ['north', 'west', 'east', 'south'][b.face] || 'north', alongX = back === 'north' || back === 'south';
    const roomW = Math.round(roofW * (alongX ? 0.35 + random() * 0.2 : 0.3 + random() * 0.15));
    const roomH = Math.round(roofH * (alongX ? 0.3 + random() * 0.15 : 0.35 + random() * 0.2));
    const slide = random();
    const room = {
      x: back === 'west' ? 3 : back === 'east' ? roofW - roomW - 3 : 3 + Math.round((roofW - roomW - 6) * slide),
      y: back === 'north' ? 3 : back === 'south' ? roofH - roomH - 3 : 3 + Math.round((roofH - roomH - 6) * slide),
      w: roomW, h: roomH, lift: b.lift, parent: 0,
    };
    volumes = [{ ...single[0], lift: baseLift }, room];
  } else if (b.style === 'tower') {
    const tiers = Math.min(W, H) - (b.lift - 8) >= 64 ? 3 : 2;
    const baseLift = b.lift - (tiers - 1) * 4, roofW = W - baseLift, roofH = H - baseLift;
    const inset = size => Math.round(size * (0.12 + random() * 0.13));
    const left = inset(roofW), right = inset(roofW), top = inset(roofH), bottom = inset(roofH);
    const terrace = { x: left, y: top, w: roofW - left - right, h: roofH - top - bottom, lift: baseLift + 4, parent: 0 };
    volumes = [{ ...single[0], lift: baseLift }, terrace];
    if (tiers === 3) {
      const terraceRoofW = terrace.w - 4, terraceRoofH = terrace.h - 4;
      const coreW = Math.round(terraceRoofW * (0.30 + random() * 0.15)), coreH = Math.round(terraceRoofH * (0.30 + random() * 0.15));
      const anchorX = Math.floor(random() * 3) / 2, anchorY = Math.floor(random() * 3) / 2;
      volumes.push({
        x: terrace.x + 4 + Math.round((terraceRoofW - coreW - 8) * anchorX), y: terrace.y + 4 + Math.round((terraceRoofH - coreH - 8) * anchorY),
        w: coreW, h: coreH, lift: b.lift, parent: 1,
      });
    }
  }
  const fits = volumes.every((volume, index) => {
    const roof = volumeRoof(volumes, index);
    if (roof.w < 6 || roof.h < 6) return false;
    if (volume.parent < 0) return true;
    const parentRoof = volumeRoof(volumes, volume.parent);
    return volume.x >= parentRoof.x && volume.y >= parentRoof.y
      && volume.x + volume.w <= parentRoof.x + parentRoof.w && volume.y + volume.h <= parentRoof.y + parentRoof.h;
  });
  return fits ? volumes : single;
}
function planRoofShape(b, random) {
  if (b.style === 'workshop') return random() < 0.5 ? 'sawtooth' : 'flat';
  if (b.style === 'warehouse') return 'metalGable';
  if (b.style === 'house' || b.style === 'villa') return random() < 0.55 ? 'hip' : 'gable';
  if (b.style === 'pagoda') return 'pagoda';
  return 'flat';
}
function planBuilding(b, W, H) {
  const random = buildingRandom(b.h);
  const volumes = planVolumes(b, W, H, random);
  const roofShape = planRoofShape(b, random);
  if (roofShape === 'pagoda') return { volumes, props: [], roofShape };
  const style = STYLE_ROOF[b.style];
  const roofs = volumes.map((volume, index) => volumeRoof(volumes, index));
  const reserved = volumes.map((volume, index) => volumes.filter(child => child.parent === index));
  if (roofShape === 'metalGable') {
    const roof = roofs[0];
    reserved[0].push(roof.w >= roof.h ? { x: roof.x, y: roof.y + Math.round(roof.h / 2) - 4, w: roof.w, h: 8 } : { x: roof.x + Math.round(roof.w / 2) - 4, y: roof.y, w: 8, h: roof.h });
  }
  const props = [];
  const placeOn = (index, pool, count, area = roofs[index]) => {
    for (const prop of planRoofProps(random, area, pool, count, reserved[index], props)) {
      props.push({ ...prop, volume: index });
      reserved[index].push(prop);
    }
  };
  if (b.style === 'house' || b.style === 'villa') {
    const zone = southRoofZone(roofShape, roofs[0]);
    if (zone && random() < 0.2) placeOn(0, [{ type: 'dormer', w: [9, 12], h: [8, 10], height: 3 }], 1, zone);
    if (zone && random() < 0.25) placeOn(0, [{ type: 'solar', w: [12, 18], h: [8, 11], height: 1 }], 1, zone);
    placeOn(0, style.pool, 1 + Math.floor(random() * 2));
    return { volumes, props, roofShape };
  }
  const freeArea = index => roofs[index].w * roofs[index].h - reserved[index].reduce((sum, rect) => sum + rect.w * rect.h, 0);
  const byFreeArea = volumes.map((volume, index) => index).sort((a, c) => freeArea(c) - freeArea(a));
  if (b.style === 'tower' && roofs[0].w >= 120 && roofs[0].h >= 120 && b.h % 3 === 0) {
    for (const index of byFreeArea) {
      placeOn(index, [{ type: 'helipad', w: [30, 30], h: [30, 30], height: 0 }], 1);
      if (props.length) break;
    }
  }
  const yard = b.district === INDUSTRIAL || b.district === PORT;
  const smokestackRoof = b.district === INDUSTRIAL || (b.district === PORT && b.style === 'warehouse' && random() < 0.5);
  if (smokestackRoof) placeOn(byFreeArea[0], [{ type: 'smokestack', w: [14, 16], h: [14, 16], height: 24, max: 1 }], 1);
  if (yard && b.style === 'warehouse' && random() < 0.25) placeOn(0, random() < 0.5
    ? [{ type: 'tank', w: [32, 40], h: [32, 40], height: 14, max: 1 }]
    : [{ type: 'silo', w: [20, 23], h: [46, 64], height: 30, max: 1 }, { type: 'silo', w: [46, 64], h: [20, 23], height: 30, max: 1 }], 1);
  const minimum = roofs[0].w >= 64 && roofs[0].h >= 64 ? 3 : 0;
  const busyRoofFactor = Math.min(roofs[0].w, roofs[0].h) >= 96 ? 1.7 : 1;
  const count = Math.max(minimum, Math.round(style.propDensity * busyRoofFactor * roofs[0].w * roofs[0].h / 1000));
  const totalFree = volumes.reduce((sum, volume, index) => sum + freeArea(index), 0);
  const shares = volumes.map((volume, index) => Math.round(count * freeArea(index) / totalFree));
  volumes.forEach((volume, index) => placeOn(index, style.pool, shares[index]));
  for (const index of byFreeArea) if (props.length < minimum) placeOn(index, style.pool, minimum - props.length);
  return { volumes, props, roofShape };
}
