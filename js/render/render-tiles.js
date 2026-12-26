function drawTile(t, px, py, x, y) {
  if (t === ROAD) {
    ctx.fillStyle = roadColorAt(x, y); ctx.fillRect(px, py, T, T);
    if ((hash2(x, y) & 7) === 0) { ctx.fillStyle = 'rgba(255,255,255,.03)'; ctx.fillRect(px + 6, py + 8, 6, 4); }
  } else if (t === SIDEWALK) {
    ctx.fillStyle = districtColorAt(x, y, 'sidewalk'); ctx.fillRect(px, py, T, T);
    drawPavingSlabs(px, py, x, y);
  } else if (t === ALLEY) {
    ctx.fillStyle = districtColorAt(x, y, 'alley'); ctx.fillRect(px, py, T, T);
    const h = hash2(x, y);
    ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fillRect(px + (h & 15), py + ((h >> 4) & 15), 3, 3);
    ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(px + ((h >> 8) & 15), py + ((h >> 12) & 11), 2, 2);
    if (h % 13 === 0) {
      const wy = tileAt(x, y - 1) === BUILDING ? 6 : (tileAt(x, y + 1) === BUILDING ? T - 8 : 14);
      ctx.fillStyle = '#3a3f4a'; ctx.beginPath();
      ctx.arc(px + 9, py + wy, 4, 0, TAU); ctx.arc(px + 15, py + wy + 1, 3.4, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(px + 7, py + wy - 3, 3, 2);
    }
  } else if (t === GRASS) {
    const district = districtOfTile(x, y);
    drawGrass(px, py, x, y, district);
    drawDistrictFurniture(GRASS, px, py, x, y, district);
  } else if (t === TREE) {
    const district = districtOfTile(x, y);
    if (district === DOWNTOWN || treeInPlanter(x, y)) drawPlanter(px, py, x, y, district);
    else drawGrass(px, py, x, y, district);
  } else if (t === WATER) {
    drawWaterTile(px, py, x, y);
  } else if (t === SAND) {
    drawSandTile(px, py, x, y);
  } else if (t === PROP && raceObstacleAt(x, y)) {
    drawRaceObstacleGround(px, py, x, y);
  } else if (t === QUAY || t === PROP) {
    drawQuayTile(px, py, x, y);
  } else if (t === COURT) {
    const k = courtKindAt(x, y);
    const h = hash2(x + 9, y + 27), district = districtOfTile(x, y);
    if (k === RES_KIND) {
      drawGrass(px, py, x, y, district);
      if (h % 6 === 0) drawBroadleaf(px + 10 + (h & 7), py + 12 + ((h >> 3) & 7), 6, BROADLEAF_PALETTES[2], tileRandom(h));
    } else if (k === HOTEL_KIND) {
      ctx.fillStyle = districtCourtFillAt(courtKindFill(k), district, x, y); ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = 'rgba(160,120,90,.18)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      if (h % 5 === 0) drawBroadleaf(px + 10 + (h & 7), py + 12 + ((h >> 3) & 7), 6, BROADLEAF_PALETTES[2], tileRandom(h));
    } else if (k === VILLA_KIND) {
      drawVillaLawnTile(px, py, x, y, district);
    } else if (k === OFF_KIND) {
      ctx.fillStyle = districtCourtFillAt(courtKindFill(k), district, x, y); ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = 'rgba(0,0,0,.10)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      if (h % 11 === 0) { ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(px + 5, py + 5, 8, 3); }
    } else if (k === CHINA_KIND) {
      ctx.fillStyle = districtCourtFillAt(courtKindFill(k), district, x, y); ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
    } else {
      ctx.fillStyle = districtCourtFillAt(courtKindFill(k), district, x, y); ctx.fillRect(px, py, T, T);
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(px + (h & 15), py + ((h >> 4) & 15), 5, 3);
      if (h % 9 === 0) {
        ctx.fillStyle = '#7a5c3a'; ctx.fillRect(px + 6, py + 8, 12, 9);
        ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fillRect(px + 6, py + 12, 12, 1);
        ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(px + 6, py + 8, 12, 2);
      }
    }
    drawDistrictFurniture(COURT, px, py, x, y, district, h);
  } else {
    if (lmGrid[gi(x, y)] !== 255) return;
    if (bldgIdx[gi(x, y)] !== NO_BLDG) return;
    ctx.fillStyle = '#565049'; ctx.fillRect(px, py, T, T);
  }
  if (t !== BUILDING) {
    if (tileAt(x, y - 1) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.20)'; ctx.fillRect(px, py, T, 5); }
    if (tileAt(x - 1, y) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(px, py, 5, T); }
  }
}

const isInVillaLot = (x, y) => IS_ISLAND && spCityVillaLotGrid[gi(x, y)] > 0;
const courtKindAt = (x, y) => isInVillaLot(x, y) ? VILLA_KIND : blockKind(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
const COURT_KIND_FILLS = { [HOTEL_KIND]: '#dccfb4', [OFF_KIND]: '#7e838c', [CHINA_KIND]: '#8a6a5c' };
const courtKindFill = kind => COURT_KIND_FILLS[kind] || '#4d5058';
function districtCourtFill(blockKindFill, district) {
  return district === MIXED ? blockKindFill : DISTRICT_PALETTE[district].court;
}
function districtCourtFillAt(blockKindFill, district, x, y) {
  return IS_ISLAND ? spCityBlendedCourtColor(x, y, blockKindFill) : districtCourtFill(blockKindFill, district);
}
