const MATERIAL_TONES = { gravel: 0, tar: -0.36, panel: 0.06, metal: 0, tilesH: 0, tilesV: 0, brick: 0 };
const STYLE_ROOF = {
  apartment: {
    material: 'gravel', upperMaterial: 'tar', propDensity: 0.5,
    colors: ['#97928a', '#a29a8c', '#8c8a86', '#a8987e', '#8f9398', '#9c8d7c'],
    pool: [
      { type: 'stairHut', w: [20, 25], h: [17, 21], height: 10, max: 1 },
      { type: 'hvac', w: [14, 19], h: [10, 12], height: 5 },
      { type: 'hvac', w: [14, 19], h: [10, 12], height: 5 },
      { type: 'hvacBank', w: [30, 38], h: [11, 12], height: 5, max: 1 },
      { type: 'tank', w: [15, 19], h: [15, 19], height: 11, max: 1 },
      { type: 'vent', w: [5, 6], h: [5, 6], height: 3 },
      { type: 'vent', w: [5, 6], h: [5, 6], height: 3 },
      { type: 'antenna', w: [8, 10], h: [8, 10], height: 12, max: 2 },
      { type: 'dish', w: [8, 10], h: [8, 10], height: 4, max: 2 },
      { type: 'skylight', w: [8, 14], h: [6, 8], height: 1, max: 2 },
    ],
  },
  tower: {
    material: 'panel', upperMaterial: 'gravel', propDensity: 0.34,
    colors: ['#8a8f96', '#949089', '#7f868d', '#9a9a94', '#868c84'],
    pool: [
      { type: 'hvacBank', w: [32, 46], h: [11, 12], height: 5, max: 2 },
      { type: 'hvacBank', w: [11, 12], h: [32, 46], height: 5, max: 1 },
      { type: 'hvac', w: [14, 19], h: [10, 12], height: 5 },
      { type: 'stairHut', w: [18, 22], h: [16, 19], height: 10, max: 1 },
      { type: 'antenna', w: [9, 11], h: [9, 11], height: 16, max: 2 },
      { type: 'vent', w: [5, 7], h: [5, 7], height: 3 },
      { type: 'duct', w: [20, 34], h: [5, 5], height: 4, max: 2 },
      { type: 'duct', w: [5, 5], h: [20, 34], height: 4, max: 1 },
      { type: 'tank', w: [15, 19], h: [15, 19], height: 11, max: 1 },
    ],
  },
  shop: {
    material: 'tar', upperMaterial: 'tar', propDensity: 0.5, colors: ['#7a7a7c', '#857f76', '#76797f', '#8a8478'],
    pool: [
      { type: 'hvac', w: [11, 14], h: [8, 10], height: 4 },
      { type: 'hvac', w: [11, 14], h: [8, 10], height: 4 },
      { type: 'duct', w: [16, 28], h: [5, 5], height: 3, max: 2 },
      { type: 'duct', w: [5, 5], h: [16, 28], height: 3, max: 1 },
      { type: 'skylight', w: [10, 16], h: [7, 9], height: 1, max: 2 },
      { type: 'vent', w: [5, 6], h: [5, 6], height: 3 },
    ],
  },
  workshop: {
    material: 'metal', upperMaterial: 'metal', propDensity: 0.3, colors: ['#7d8288', '#86807a', '#8b9086', '#7a808c'],
    pool: [
      { type: 'vent', w: [6, 8], h: [6, 8], height: 4 },
      { type: 'stack', w: [10, 12], h: [10, 12], height: 14, max: 1 },
      { type: 'duct', w: [18, 30], h: [6, 6], height: 4, max: 2 },
      { type: 'duct', w: [6, 6], h: [18, 30], height: 4, max: 1 },
    ],
  },
  warehouse: {
    material: 'metal', upperMaterial: 'metal', propDensity: 0.14, colors: ['#6c757e', '#647a70', '#80725f', '#5d6f82', '#8a6a55', '#77797a'],
    pool: [{ type: 'vent', w: [7, 9], h: [7, 9], height: 4 }],
  },
  house: {
    material: 'tilesH', upperMaterial: 'tilesH', propDensity: 0, colors: ROOF_COLS,
    pool: [{ type: 'chimney', w: [5, 7], h: [5, 7], height: 6 }],
  },
  hotel: {
    material: 'gravel', upperMaterial: 'gravel', propDensity: 0.3,
    colors: ['#e9ded0', '#dfd3c4', '#eadfc8', '#d9d4cc'],
    pool: [
      { type: 'stairHut', w: [20, 25], h: [17, 21], height: 9, max: 1 },
      { type: 'hvac', w: [14, 19], h: [10, 12], height: 5 },
      { type: 'tank', w: [15, 19], h: [15, 19], height: 10, max: 1 },
      { type: 'skylight', w: [8, 14], h: [6, 8], height: 1, max: 2 },
    ],
  },
  villa: {
    material: 'tilesH', upperMaterial: 'tilesH', propDensity: 0, colors: ['#c8745a', '#d0805f', '#bf6a50', '#d68b66'],
    pool: [{ type: 'chimney', w: [5, 7], h: [5, 7], height: 6 }],
  },
  pagoda: {
    material: 'tilesH', upperMaterial: 'tilesH', propDensity: 0, colors: ['#a3322a', '#b23a2e', '#2f7a5c', '#348a66'],
    pool: [],
  },
  chinashop: {
    material: 'tar', upperMaterial: 'tar', propDensity: 0.4, colors: ['#7a6a60', '#86705e', '#6e6a66'],
    pool: [
      { type: 'hvac', w: [11, 14], h: [8, 10], height: 4 },
      { type: 'vent', w: [5, 6], h: [5, 6], height: 3 },
    ],
  },
};
const DOWNTOWN_TOWER_ROOF = { colors: ['#7f93a6', '#8799ab', '#76899c', '#8b9eb0'], trim: '#b8c8d8' };
const PORT_ROOF_COLORS = ['#4f7d78', '#5d8b83', '#8e4a3a', '#9b5b43', '#8d9396', '#7c8589'];
function volumeRoof(volumes, index) {
  const volume = volumes[index], wall = volume.lift - (volume.parent < 0 ? 0 : volumes[volume.parent].lift);
  return { x: volume.x, y: volume.y, w: volume.w - wall, h: volume.h - wall };
}
