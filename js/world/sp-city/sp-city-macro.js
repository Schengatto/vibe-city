const SP_CITY_LANDMASS = { west: 1, east: 2, beach: 3, pelican: 4, golf: 5, coral: 6 };

const spCityChain = (points, radius) => ({
  points: points.map(([fx, fy]) => [fx * MAP_W, fy * MAP_H]),
  radius,
});

const SP_CITY_LANDS = {
  west: [
    spCityChain([[0.30, 0.07], [0.33, 0.22], [0.31, 0.40], [0.33, 0.58], [0.31, 0.74], [0.33, 0.90]], 70),
    spCityChain([[0.17, 0.09], [0.22, 0.12]], 48),
    spCityChain([[0.20, 0.56], [0.17, 0.86]], 55),
  ],
  east: [spCityChain([[0.75, 0.06], [0.79, 0.25], [0.80, 0.45], [0.77, 0.65], [0.72, 0.86]], 52)],
  beach: [spCityChain([[0.815, 0.07], [0.855, 0.25], [0.865, 0.45], [0.835, 0.65], [0.775, 0.87]], 22)],
  pelican: [spCityChain([[0.555, 0.15]], 24)],
  golf: [spCityChain([[0.56, 0.33], [0.62, 0.42]], 32)],
  coral: [spCityChain([[0.49, 0.57], [0.57, 0.57]], 26)],
};

const SP_CITY_BRIDGES = [
  [0.15, 0.40, 0.565, true],
  [0.38, 0.40, 0.72],
  [0.57, 0.40, 0.72],
  [0.72, 0.40, 0.72],
  [0.86, 0.40, 0.70],
].map(([fy, fromFx, toFx, pelican]) => ({ fy: fy * MAP_H, fromFx: fromFx * MAP_W, toFx: toFx * MAP_W, pelican: pelican === true }));
