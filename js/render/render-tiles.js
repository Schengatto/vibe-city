function drawTile(t, px, py, x, y) {
  if (t === ROAD) {
    ctx.fillStyle = DISTRICT_PALETTE[districtOfTile(x, y)].road; ctx.fillRect(px, py, T, T);
    if ((hash2(x, y) & 7) === 0) { ctx.fillStyle = 'rgba(255,255,255,.03)'; ctx.fillRect(px + 6, py + 8, 6, 4); }
  } else if (t === SIDEWALK) {
    ctx.fillStyle = DISTRICT_PALETTE[districtOfTile(x, y)].sidewalk; ctx.fillRect(px, py, T, T);
    drawPavingSlabs(px, py, x, y);
  } else if (t === ALLEY) {
    ctx.fillStyle = DISTRICT_PALETTE[districtOfTile(x, y)].alley; ctx.fillRect(px, py, T, T);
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
    drawGrass(px, py, x, y);
  } else if (t === TREE) {
    if (treeInPlanter(x, y)) drawPlanter(px, py, x, y);
    else drawGrass(px, py, x, y);
  } else if (t === WATER) {
    drawWaterTile(px, py, x, y);
  } else if (t === SAND) {
    drawSandTile(px, py, x, y);
  } else if (t === QUAY || t === PROP) {
    drawQuayTile(px, py, x, y);
  } else if (t === COURT) {
    const k = blockKind(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
    const h = hash2(x + 9, y + 27);
    if (k === RES_KIND) {
      drawGrass(px, py, x, y);
      if (h % 6 === 0) drawBroadleaf(px + 10 + (h & 7), py + 12 + ((h >> 3) & 7), 6, BROADLEAF_PALETTES[2], tileRandom(h));
    } else if (k === OFF_KIND) {
      ctx.fillStyle = districtCourtFill('#7e838c', x, y); ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = 'rgba(0,0,0,.10)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      if (h % 11 === 0) { ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(px + 5, py + 5, 8, 3); }
    } else if (k === CHINA_KIND) {
      ctx.fillStyle = districtCourtFill('#8a6a5c', x, y); ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
    } else {
      ctx.fillStyle = districtCourtFill('#4d5058', x, y); ctx.fillRect(px, py, T, T);
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(px + (h & 15), py + ((h >> 4) & 15), 5, 3);
      if (h % 9 === 0) {
        ctx.fillStyle = '#7a5c3a'; ctx.fillRect(px + 6, py + 8, 12, 9);
        ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.fillRect(px + 6, py + 12, 12, 1);
        ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(px + 6, py + 8, 12, 2);
      }
    }
    drawDistrictCourtDetail(px, py, x, y, h);
  } else {
    if (lmGrid[gi(x, y)] !== 255) return;
    if (bldgIdx[gi(x, y)] !== 65535) return;
    ctx.fillStyle = '#565049'; ctx.fillRect(px, py, T, T);
  }
  if (t !== BUILDING) {
    if (tileAt(x, y - 1) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.20)'; ctx.fillRect(px, py, T, 5); }
    if (tileAt(x - 1, y) === BUILDING) { ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(px, py, 5, T); }
  }
}

function districtCourtFill(blockKindFill, x, y) {
  const district = districtOfTile(x, y);
  return district === MIXED ? blockKindFill : DISTRICT_PALETTE[district].court;
}
const CONTAINER_COLS =['#b5452f', '#2f6fa8', '#3f8a4a', '#c99a2e', '#7a4a8a'];
function drawDistrictCourtDetail(px, py, x, y, h) {
  const district = districtAt(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
  if (district === RESIDENTIAL) {
    if (h % 3 !== 0) return;
    ctx.fillStyle = '#3f6b35';
    for (const [dx, dy] of WATER_SIDES) if (walkableTile(tileAt(x + dx, y + dy))) edgeBand(px, py, dx, dy, 5);
    return;
  }
  if (district === CHINATOWN) {
    if (h % 5 !== 0) return;
    const lanternX = px + 8 + (h & 15), lanternY = py + 10 + ((h >> 4) & 11);
    ctx.fillStyle = '#d8342a'; ctx.beginPath(); ctx.arc(lanternX, lanternY, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8c04a'; ctx.fillRect(lanternX - 2, lanternY - 5, 4, 2);
    return;
  }
  if (district !== INDUSTRIAL && district !== PORT) return;
  if (h % 7 === 3) {
    ctx.fillStyle = 'rgba(10,10,12,.35)'; ctx.beginPath();
    ctx.ellipse(px + 8 + (h & 15), py + 10 + ((h >> 4) & 11), 6, 4, 0, 0, TAU); ctx.fill();
  }
  if (h % 13 !== 0) return;
  ctx.fillStyle = CONTAINER_COLS[h % 5]; ctx.fillRect(px + 4, py + 10, 24, 12);
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  for (let rib = 8; rib < 28; rib += 4) ctx.fillRect(px + rib, py + 10, 1, 12);
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(px + 4, py + 10, 24, 2);
}
