import { pathToFileURL } from 'node:url';
import { arenaOf, buildRaceMapCity, withoutObstacles } from './race-map-city.mjs';
import { placeRaceObstacles } from './race-map-obstacles.mjs';
import { raceMapFigures } from './race-map-figures.mjs';

const USAGE = 'node tools/gen-race-map.mjs <room code> <catalogue index> <name> <seed> <columns kept, 0,3,7> <rows kept, 0,3,6>';
const ROADS_PER_LINE = 12;

export function removedStreets(city, columnsKept, rowsKept) {
  const runsAlongKeptLine = ({ a, b }) => b - a === 1
    ? rowsKept.includes(Math.floor(a / city.latticeColumns))
    : columnsKept.includes(a % city.latticeColumns);
  return city.streets
    .filter(street => !street.ring && !city.deadNodes.includes(street.a) && !city.deadNodes.includes(street.b) && !runsAlongKeptLine(street))
    .map(street => [street.a, street.b, 0]);
}

export function generateRaceMap({ code, index, name, seed, columnsKept, rowsKept }) {
  const defaultCity = buildRaceMapCity(code, arenaOf(name, seed, []));
  const arena = arenaOf(name, seed, removedStreets(defaultCity, columnsKept, rowsKept));
  const city = buildRaceMapCity(code, withoutObstacles(arena));
  const track = city.track(index);
  if (!track) return { arena, city, track, obstacles: [], figures: null };
  const obstacles = placeRaceObstacles(city, track);
  return { arena, city, track, obstacles, figures: raceMapFigures(defaultCity, city, track, obstacles) };
}

function rowsOfData(items) {
  const lines = [];
  for (let first = 0; first < items.length; first += ROADS_PER_LINE) {
    lines.push('        ' + items.slice(first, first + ROADS_PER_LINE).map(item => JSON.stringify(item).replaceAll('"', "'")).join(', ') + ',');
  }
  return lines.join('\n');
}

export function raceMapSource(code, { arena, obstacles }) {
  return `  ${code}: {
    arena: {
      v: 1, name: '${arena.name}', size: 'M', seed: '${arena.seed}',
      edits: { blocks: [], landmarks: [], roads: [
${rowsOfData(arena.edits.roads)}
      ] },
    },
    obstacles: [
${rowsOfData(obstacles)}
    ],
  },`;
}

function runFromCommandLine([code, index, name, seed, columns, rows]) {
  if (!rows) {
    console.error(USAGE);
    process.exit(1);
  }
  const numbers = text => text.split(',').map(Number);
  const map = generateRaceMap({ code, index: Number(index), name, seed, columnsKept: numbers(columns), rowsKept: numbers(rows) });
  if (map.track) console.log(raceMapSource(code, map));
  console.error(JSON.stringify({ arenaErrors: map.city.arenaErrors, ...map.figures }, null, 1));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) runFromCommandLine(process.argv.slice(2));
