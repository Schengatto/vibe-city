const DISTRICT_PALETTE = {
  [MIXED]: { road: '#33363d', roadWear: 'rgba(255,255,255,.05)', sidewalk: '#9aa0a8', alley: '#2b2d33', grass: [[58, 116, 52], [102, 160, 72]], court: '#7e838c', minimap: '#6a5a4a', lamp: '#ffbe6e' },
  [RESIDENTIAL]: { road: '#393a3e', roadWear: 'rgba(255,255,255,.05)', sidewalk: '#d6c8a8', alley: '#3b3731', grass: [[74, 142, 58], [128, 194, 86]], court: '#b8ab8e', minimap: '#7da364', lamp: '#fff2d6' },
  [INDUSTRIAL]: { road: '#46474a', roadWear: 'rgba(222,212,186,.22)', sidewalk: '#b0a68f', alley: '#3a3833', grass: [[112, 108, 74], [150, 142, 98]], court: '#6b675e', minimap: '#b08a3a', lamp: '#ffa040' },
  [CHINATOWN]: { road: '#36353a', roadWear: 'rgba(255,255,255,.05)', sidewalk: '#a4584a', alley: '#33282a', grass: [[58, 116, 52], [102, 160, 72]], court: '#8a6a5c', minimap: '#a8352e', lamp: '#ff6a3a' },
  [PORT]: { road: '#3e4043', roadWear: 'rgba(210,205,190,.16)', sidewalk: '#848c88', alley: '#2e3233', grass: [[70, 110, 72], [104, 146, 100]], court: '#62666a', minimap: '#2f7368', lamp: '#ffa040' },
  [DOWNTOWN]: { road: '#2a2c31', roadWear: 'rgba(255,255,255,.03)', sidewalk: '#5e6168', alley: '#24262b', grass: [[48, 104, 50], [88, 146, 72]], court: '#55585f', minimap: '#5a7894', lamp: '#e8f0ff' },
  [HOTEL]: { road: '#3b3d44', roadWear: 'rgba(255,255,255,.05)', sidewalk: '#e6d9c4', alley: '#34363c', grass: [[96, 160, 92], [150, 208, 124]], court: '#d4c7ae', minimap: '#e8a9b8', lamp: '#ffe2b0' },
  [VILLA]: { road: '#3d3f43', roadWear: 'rgba(255,255,255,.05)', sidewalk: '#dcd2bc', alley: '#37383c', grass: [[104, 170, 84], [162, 216, 110]], court: '#c9be9f', minimap: '#9bd07a', lamp: '#fff2d6' },
  [GOLF_COURSE]: { road: '#3a3d40', roadWear: 'rgba(255,255,255,.04)', sidewalk: '#bcc7a4', alley: '#33373a', grass: [[84, 156, 74], [140, 204, 96]], court: '#9fb584', minimap: '#6fbf5a', lamp: '#f4f0d0' },
};
const RESIDENTIAL_VERGE_COLOR = '#6d9a4c';
const renderDistrictAt = (bx, by) => IS_ISLAND ? spCityRenderDistrictAt(bx, by) : districtAt(bx, by);
const districtOfTile = (x, y) => renderDistrictAt(Math.floor(x / PERIOD), Math.floor(y / PERIOD));
const districtColorAt = (x, y, key) => IS_ISLAND ? spCityBlendedPaletteColor(x, y, key) : DISTRICT_PALETTE[districtOfTile(x, y)][key];

function districtCellsInView() {
  const span = PERIOD * T, cellsById = new Map();
  for (let by = Math.floor(camY / span); by <= Math.floor((camY + vh) / span); by++) {
    for (let bx = Math.floor(camX / span); bx <= Math.floor((camX + vw) / span); bx++) {
      const id = renderDistrictAt(bx, by);
      cellsById.set(id, (cellsById.get(id) || []).concat([[bx, by]]));
    }
  }
  return cellsById;
}
function paintOffDecks(paint) {
  if (!IS_ISLAND) return paint();
  ctx.save(); clipOutSpCityDecks();
  paint();
  ctx.restore();
}
function paintByDistrict(paint) {
  paintOffDecks(() => paintDistrictCells(paint));
}
function paintDistrictCells(paint) {
  const cellsById = districtCellsInView(), span = PERIOD * T;
  if (cellsById.size === 1) return paint(cellsById.keys().next().value);
  for (const [id, cells] of cellsById) {
    ctx.save(); ctx.beginPath();
    for (const [bx, by] of cells) ctx.rect(bx * span - camX, by * span - camY, span, span);
    ctx.clip(); paint(id); ctx.restore();
  }
}
