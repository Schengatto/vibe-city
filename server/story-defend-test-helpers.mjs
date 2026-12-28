import { createUiSim } from './story-ui-test-helpers.mjs';

export const DEFEND_STEP = { type: 'defend', target: 'qiuCar', place: 'qiuCarDefend', waves: [2, 3, 4], line: 'story.paperDragon.line1' };

const HELPERS = `
  var shots = 0, realFire = fireCrookBullet;
  fireCrookBullet = (...args) => { shots++; return realFire(...args); };
  var defendState = () => storyMission.stepState;
  var defendedCar = () => storyVehicle('qiuCar');
  var defendPlace = STORY_PLACES.qiuCarDefend;
  var distanceToCar = person => dist(person.x, person.y, defendedCar().x, defendedCar().y);
  var assailants = () => peds.filter(person => person.storyAssault);
  function putAtCar(attacker, offsetX = 80) { attacker.x = defendedCar().x + offsetX; attacker.y = defendedCar().y; }
  function sendPlayerAway() { player.x = STORY_PLACES.qiuDragon.x; player.y = STORY_PLACES.qiuDragon.y; }
  function scareWave() { defendState().attackers.forEach(attacker => { attacker.panic = 60; }); }
`;

export function createDefendSim(options) {
  const sim = createUiSim(options);
  sim.run(HELPERS);
  sim.startDefend = (waves = DEFEND_STEP.waves) => {
    sim.reset();
    sim.run('sendPlayerAway(); shots = 0; bullets.length = 0');
    return sim.startMission([{ ...DEFEND_STEP, waves }]);
  };
  sim.tickHealthy = (ticks, perTick = '') => {
    for (let spent = 0; spent < ticks && sim.run('isStoryActive()'); spent++) {
      sim.run(`player.health = 100; ${perTick}`);
      sim.tick(1);
    }
  };
  sim.attackerCount = () => sim.run('defendState().attackers.length');
  sim.lastEnd = () => sim.run("storyEnds.length ? storyEnds.at(-1).outcome + ' ' + storyEnds.at(-1).reasonKey : null");
  return sim;
}
