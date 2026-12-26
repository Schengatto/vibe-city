import { createChecker } from './story-runtime-test-helpers.mjs';
import { OIL_MISSION, startOilMission } from './story-oil-test-helpers.mjs';

const { ok, finish } = createChecker();
const HELD_TICKS = 5287;
const FALL_TICKS = 3000;
const SPEECH_TICKS = 3000;

const REMOVE_THE_POLICE = `for (let i = cars.length - 1; i >= 0; i--) if (cars[i].role === 'police') cars.splice(i, 1);
  for (let i = peds.length - 1; i >= 0; i--) if (peds[i].role === 'cop') peds.splice(i, 1)`;

const COP_BESIDE_THE_LORRY = 'peds.length = 0; peds.push(makePed(player.x, player.y + 30, "cop"))';
const COPS_NEAR_THE_LORRY = `peds.length = 0;
  [[80, 0], [-110, 40], [0, 150]].forEach(([x, y]) => peds.push(makePed(player.x + x, player.y + y, 'cop')));
  addPoliceCar(player.x + 200, player.y, Math.PI)`;

const startWithoutCops = settings => {
  const sim = startOilMission(settings);
  sim.run('TUNING.copsPerStar = 0; storyMission.deadlineFrame = null');
  sim.run(REMOVE_THE_POLICE);
  return sim;
};

const finishAtTheGoal = sim => {
  sim.run("parkOilTruckAt('oilTruckGoal')");
  sim.tick(1);
};

console.log('1) the leg of mission 18');
{
  const sim = startOilMission();
  ok(sim.run('storyMission.step.trail && storyMission.step.holdStars === 2'), 'the lorry leaves a trail and holds 2 stars');
  ok(sim.run('storyMission.deadlineFrame - matchElapsedFrames') <= HELD_TICKS, `the time limit is at most ${HELD_TICKS} ticks`);
  ok(sim.run('wanted') === 2, 'the step starts with 2 stars');
}

console.log('2) the stars are held for the whole step');
{
  const sim = startWithoutCops();
  sim.tick(HELD_TICKS);
  ok(sim.run('isStoryActive() && wanted') === 2, `still 2 stars after ${HELD_TICKS} ticks`);
  finishAtTheGoal(sim);
  ok(sim.run('storyMission.step.type') === 'say' && sim.run('wanted') === 0, 'no star once the step ends');
  sim.tick(SPEECH_TICKS);
  ok(sim.run(`!isStoryActive() && storyProgress.done.includes(${OIL_MISSION.id})`) && sim.run('wanted') === 0, 'and none after the mission');
}

console.log('3) a third star falls back');
{
  const sim = startWithoutCops();
  sim.run('wanted = 3; wantedHeat = 3.5; crimeCd = 540');
  sim.tick(500);
  ok(sim.run('wanted') === 3, 'the third star lasts its cooldown');
  sim.tick(FALL_TICKS);
  ok(sim.run('wanted') === 2, 'then it falls to 2 and no lower');
  sim.run('wanted = 3; wantedHeat = 3.5; crimeCd = 540');
  finishAtTheGoal(sim);
  ok(sim.run('wanted') === 3, 'stars earned above the gift stay when the step ends');
}

console.log('4) a lost star comes back');
{
  const sim = startWithoutCops();
  sim.run('wanted = 0; wantedHeat = 0; crimeCd = 0');
  sim.tick(1);
  ok(sim.run('wanted') === 2 && sim.run('crimeCd') > 500, 'the stars are raised again');
}

console.log('5) an officer beside a lorry that stands still');
{
  const sim = startOilMission();
  sim.run(COP_BESIDE_THE_LORRY);
  sim.tick(2);
  ok(sim.run('downT > 0 && storyEnds.at(-1).reasonKey') === 'story.fail.down', 'the player is arrested and the mission fails');
  sim.tick(5);
  ok(sim.run('wanted') === 0 && sim.run('!isStoryActive()'), 'no star is left or raised again');
  ok(sim.run(`storyTriggerSpots().some(spot => spot.id === ${OIL_MISSION.id})`), 'the mission is available again');
}

console.log('6) a lorry that keeps moving');
{
  const sim = startOilMission();
  for (let step = 0; step < 60; step++) {
    sim.run(`parkOilTruckAt('oilTruck', 3); ${COP_BESIDE_THE_LORRY}`);
    sim.tick(1);
  }
  ok(sim.run('downT === 0 && isStoryActive()'), 'is not arrested');
}

console.log('7) at the goal with officers near');
{
  const sim = startOilMission();
  sim.run(`parkOilTruckAt('oilTruckGoal'); ${COPS_NEAR_THE_LORRY}`);
  sim.tick(SPEECH_TICKS);
  ok(sim.run('downT') === 0 && sim.run('storyEnds.at(-1).outcome') === 'passed', 'Ferro ends his words and the mission passes');
}

console.log('8) a rolling arrival with the police alongside');
{
  const sim = startOilMission();
  sim.run('storyMission.deadlineFrame = null; TUNING.copFireCdMin = TUNING.copFireCdMax = 100000');
  const rollBesideThePolice = (distance, speed) => sim.run(`(function () {
    parkOilTruckAt('oilTruckGoal', ${speed});
    const lorry = storyVehicle('oilTruck');
    lorry.x -= ${distance}; lorry.angle = 0; player.x = lorry.x;
    ${COP_BESIDE_THE_LORRY};
    cars.filter(car => car.role === 'police').forEach(car => cars.splice(cars.indexOf(car), 1));
    addPoliceCar(lorry.x, lorry.y + 30, 0);
  })()`);
  let distance = 300;
  for (; distance > 0 && sim.run("isStoryActive() && storyMission.step.type === 'reach'"); distance -= 3) {
    rollBesideThePolice(distance, 3);
    sim.tick(1);
  }
  ok(distance > 100 && sim.run("isStoryActive() && storyMission.step.type === 'say'"), 'the lorry arrives without braking');
  ok(sim.run('wanted') === 0 && sim.run("!peds.some(ped => ped.role === 'cop')"), 'the stars and the officers go');
  sim.run("storyVehicle('oilTruck').speed = 0");
  sim.tick(SPEECH_TICKS);
  ok(sim.run('downT') === 0 && sim.run('storyEnds.at(-1).outcome') === 'passed', 'nobody arrests the player and the mission passes');
}

console.log('9) police off');
{
  const sim = startOilMission({ police: false });
  sim.tick(1);
  sim.run("storyVehicle('oilTruck').y -= 200; player.y -= 200");
  sim.tick(1);
  ok(sim.run('storyMission.stepState.trail.length') >= 2, 'the lorry leaves a trail');
  ok(sim.run('wanted') === 0, 'and there is no star');
}

finish();
