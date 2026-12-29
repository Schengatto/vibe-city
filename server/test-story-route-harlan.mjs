import { createChecker } from './story-runtime-test-helpers.mjs';
import { createStorySim } from './story-test-kit.mjs';

const { ok, finish } = createChecker();
const { run } = createStorySim();

const withinOnePercent = (value, expected) => Math.abs(value - expected) <= expected * 0.01;
const roadBetween = (fromKey, toKey) => run(`(() => {
  const from = STORY_PLACES.${fromKey}, goal = STORY_PLACES.${toKey};
  return storyRoadDistance(storyRouteTo(goal.x, goal.y), from.x, from.y);
})()`);

console.log('1) the roads to the three cars of mission 36');
for (const [from, to, expected] of [['harlanBadge', 'fleeingCarOne', 2260], ['fleeingCarOne', 'fleeingCarTwo', 3325], ['fleeingCarTwo', 'fleeingCarThree', 3398]]) {
  const measured = roadBetween(from, to);
  ok(withinOnePercent(measured, expected), `${from} to ${to}: ${Math.round(measured)} px against ${expected}`);
}

console.log('2) the limits of missions 37 and 38');
for (const [key, from, to, expected, ticks] of [['lostEvidence', 'evidenceVan', 'burnLot', 5311, 1992], ['doubleShift', 'prisonerCell', 'prisonerSafeHouse', 7699, 2406]]) {
  const step = `STORY_MISSIONS.find(def => def.key === '${key}').steps.find(candidate => candidate.place === '${to}')`;
  const measured = roadBetween(from, to), limit = run(`storyTimeLimitTicks(${measured}, ${step}.slack)`);
  ok(withinOnePercent(measured, expected) && withinOnePercent(limit, ticks), `${key}: ${Math.round(measured)} px, ${limit} ticks against ${expected} px, ${ticks}`);
}
ok(run("!STORY_MISSIONS.find(def => def.key === 'doubleShift').steps[0].slack"), 'the way to the cells has no limit');

console.log('3) the vehicles of missions 37 and 38 look along their route');
for (const [spotKey, goalKey] of [['evidenceVan', 'burnLot'], ['patrolDouble', 'prisonerCell']]) {
  const { ahead, behind } = run(`(() => {
    const spot = STORY_PLACES.${spotKey}, goal = STORY_PLACES.${goalKey}, route = storyRouteTo(goal.x, goal.y);
    const roadLeftFrom = shift => storyRoadDistance(route, spot.x + Math.cos(spot.angle) * shift, spot.y + Math.sin(spot.angle) * shift);
    return { ahead: roadLeftFrom(100), behind: roadLeftFrom(-100) };
  })()`);
  ok(ahead < behind, `${spotKey}: driving forward shortens the road (${Math.round(ahead)} px against ${Math.round(behind)} px)`);
}

console.log('4) they fit at their spots');
for (const violence of [true, false]) {
  const sim = createStorySim({ violence });
  for (const [vehicleKey, look] of [['evidenceVan', "car.livery === 'armored'"], ['patrolDouble', 'car.wasPolice === true']]) {
    const free = sim.run(`(() => {
      const car = storyBuildVehicle('${vehicleKey}', STORY_PLACES.${vehicleKey});
      return ${look} && !boxHits(car.x, car.y, car.w / 2, car.h / 2);
    })()`);
    ok(free, `${vehicleKey} is free of walls at its spot with violence ${violence ? 'on' : 'off'}`);
  }
}

finish();
