import { createRequire } from 'node:module';
import { bootRealPage } from './page-boot-test-kit.mjs';

const require = createRequire(import.meta.url);
const { raceArenaJson } = require('./race-cities.js');
const { createRoomSim } = require('./sim-runtime.js');
const { loadPureScript } = require('./pure-scripts.js');
const { RACE_CATALOGUE } = loadPureScript('race/race-track.js', ['RACE_CATALOGUE']);
const { RACE_MAPS } = loadPureScript('race/race-maps.js', ['RACE_MAPS']);

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};
const TICKS = 600;

function populationOf(cars, peds) {
  return {
    cars: cars.length,
    drivenByPlayer: cars.filter(car => car.driver === 'player').length,
    traffic: cars.filter(car => car.role === 'traffic').length,
    parked: cars.filter(car => car.role === 'parked').length,
    civilians: peds.filter(ped => ped.role === 'civ').length,
    peds: peds.length,
  };
}
const isAlive = population => population.traffic > 0 && population.parked > 0 && population.civilians > 0;

function checkRoom(code) {
  const sim = createRoomSim(code, { arenaJson: raceArenaJson(code) });
  sim.addPlayer('Racer', 0, 'racer');
  const atLoad = populationOf(sim._cars(), sim._peds());
  for (let tick = 0; tick < TICKS; tick++) sim.tick();
  checkPopulations(`${code} room sim`, code, atLoad, populationOf(sim._cars(), sim._peds()), 0);
}

function checkRacePage(code, race) {
  const page = bootRealPage({ runConfig: { mode: 'race', roomCode: code, race, ghost: 'none', mutators: [] } });
  const population = () => populationOf(page.read('cars'), page.read('peds'));
  const atLoad = population();
  page.read(`for (let tick = 0; tick < ${TICKS}; tick++) update();`);
  ok(page.read('raceState.phase') === 'racing', `${code} race page: the race has started after ${TICKS} ticks`);
  checkPopulations(`${code} race page`, code, atLoad, population(), 1);
}

function checkPopulations(label, code, atLoad, afterTicks, expectedCars) {
  for (const [moment, population] of [['at load', atLoad], [`after ${TICKS} ticks`, afterTicks]]) {
    if (!RACE_MAPS[code]) { ok(isAlive(population), `${label} ${moment}: traffic, parked cars and civilians ${JSON.stringify(population)}`); continue; }
    ok(population.cars === expectedCars && population.drivenByPlayer === expectedCars && population.peds === 0,
      `${label} ${moment}: ${expectedCars ? "only the player's car" : 'no car before a race starts'} and nobody on foot ${JSON.stringify(population)}`);
  }
}

RACE_CATALOGUE.forEach(({ code }, race) => {
  console.log(`${race + 1}) ${code}`);
  checkRoom(code);
  checkRacePage(code, race);
});

console.log('7) the police rules stay');
const wantedSim = createRoomSim('MTYRE9', { arenaJson: raceArenaJson('MTYRE9') });
wantedSim.addPlayer('Racer', 0, 'racer');
for (let tick = 0; tick < TICKS; tick++) {
  Object.assign(wantedSim._player('racer'), { wanted: 3, wantedHeat: 3.5, health: 100 });
  wantedSim.tick();
}
ok(wantedSim._cars().length > 0 && wantedSim._cars().every(car => car.wasPolice) && wantedSim._peds().length > 0 && wantedSim._peds().every(ped => ped.role === 'cop'), 'a wanted player on a race map still meets the police and nobody else');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
