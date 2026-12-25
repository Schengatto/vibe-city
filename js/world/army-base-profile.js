const COMPACT_ARMY_BASE = Object.freeze({
  full: false, width: 26, height: 20, columns: 1,
  tanks: 1, jeeps: 2, yardReinforcements: 3, reinforcementJeeps: 1,
});
const FULL_ARMY_BASE = Object.freeze({
  full: true, width: 40, height: 26, columns: 2,
  tanks: 3, jeeps: 4, yardReinforcements: 6, reinforcementJeeps: 2,
});

const BOARD_CITIES = Object.freeze([
  'PHRBR2', 'MTWN42', 'GRNG72', 'MBRDG9', 'PXMAS', 'PSHIFT',
  ...Object.values(RACE_MAPS).map(map => map.arena.size + map.arena.seed),
]);
const RUNNING_CHALLENGE_CITIES = Object.freeze([
  '8VS2BJ', 'RFJGN9', 'BEAT2M', 'NBCS4Z', 'R6XZ9Y', 'CTNDYX', '8MQDK2',
  'MDUZTC', 'MG7FVH',
]);

const armyBaseProfileFor = cityCode =>
  BOARD_CITIES.includes(cityCode) || RUNNING_CHALLENGE_CITIES.includes(cityCode) ? COMPACT_ARMY_BASE : FULL_ARMY_BASE;

const ARMY_BASE = armyBaseProfileFor(CITY_CODE);

function armyReinforcements() {
  const { yardReinforcements, reinforcementJeeps } = survivalRun ? COMPACT_ARMY_BASE : ARMY_BASE;
  return { soldiers: yardReinforcements, jeeps: reinforcementJeeps };
}
