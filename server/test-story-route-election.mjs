import { createChecker } from './story-runtime-test-helpers.mjs';
import { createStorySim } from './story-test-kit.mjs';

const { ok, finish } = createChecker();
const { run } = createStorySim();
const LAST_OPEN_BRIDGE_EDGE = 748;

run(`
  var electionSteps = STORY_MISSIONS.find(def => def.key === 'electionNight').steps;
  var closedByStep = index => electionSteps[index].roadblocks.map(key => STORY_ROADBLOCKS[key].edgeIndex);
  var roadOfStep = (index, from, extraClosed = []) => {
    const goal = STORY_PLACES[electionSteps[index].place];
    return storyRoadDistance(storyRouteTo(goal.x, goal.y, new Set([...closedByStep(index), ...extraClosed])), from.x, from.y);
  };
`);

console.log('1) the way of mission 39');
for (const [index, from, expected] of [[0, 'veraElection', 18506], [1, 'southBridge', 9184]]) {
  const measured = run(`roadOfStep(${index}, STORY_PLACES.${from})`);
  ok(Math.abs(measured - expected) <= expected * 0.01, `leg ${index + 1}: ${Math.round(measured)} px against ${expected}`);
}
ok(!Number.isFinite(run(`roadOfStep(1, STORY_PLACES.southBridge, [${LAST_OPEN_BRIDGE_EDGE}])`)), `the goal is out of reach with edge ${LAST_OPEN_BRIDGE_EDGE} closed too`);

console.log('2) the car looks along its route at both spots');
for (const spotKey of ['electionCar', 'electionCarSpare']) {
  const { ahead, behind } = run(`(() => {
    const spot = STORY_PLACES.${spotKey};
    const roadLeftFrom = shift => roadOfStep(0, { x: spot.x + Math.cos(spot.angle) * shift, y: spot.y + Math.sin(spot.angle) * shift });
    return { ahead: roadLeftFrom(100), behind: roadLeftFrom(-100) };
  })()`);
  ok(ahead < behind, `${spotKey}: driving forward shortens the road (${Math.round(ahead)} px against ${Math.round(behind)} px)`);
}

console.log('3) it fits at both spots');
for (const violence of [true, false]) {
  const sim = createStorySim({ violence });
  for (const spotKey of ['electionCar', 'electionCarSpare']) {
    const free = sim.run(`(() => {
      const car = storyBuildVehicle('electionCar', STORY_PLACES.${spotKey});
      return car.livery === 'spider' && !boxHits(car.x, car.y, car.w / 2, car.h / 2);
    })()`);
    ok(free, `${spotKey} is free of walls with violence ${violence ? 'on' : 'off'}`);
  }
}

finish();
