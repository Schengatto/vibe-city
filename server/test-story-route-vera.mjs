import { createChecker } from './story-runtime-test-helpers.mjs';
import { createStorySim } from './story-test-kit.mjs';

const { ok, finish } = createChecker();
const { run } = createStorySim();

const LIMITS = {
  anonymousSource: [[6867, 3262], [7170, 2241], [10569, 3303], [9115, 2848]],
  specialEdition: [[5001, 1875], [7214, 2705], [6067, 2275], [6779, 2542], [6675, 2503], [2471, 927]],
  protectedSource: [[7503, 2814]],
};
const withinOnePercent = (value, expected) => Math.abs(value - expected) <= expected * 0.01;
const limitsOf = key => run(`(() => {
  const mission = STORY_MISSIONS.find(def => def.key === '${key}');
  let from = STORY_PLACES[mission.trigger.place];
  return mission.steps.flatMap(step => {
    if (!step.place) return [];
    const goal = STORY_PLACES[step.place], start = from;
    from = goal;
    if (!step.slack) return [];
    const roadPixels = storyRoadDistance(storyRouteTo(goal.x, goal.y), start.x, start.y);
    return [{ roadPixels, ticks: storyTimeLimitTicks(roadPixels, step.slack) }];
  });
})()`);

console.log('1) the limits of missions 32, 34 and 35');
for (const [key, expected] of Object.entries(LIMITS)) {
  const limits = limitsOf(key);
  ok(limits.length === expected.length, `${key}: ${limits.length} timed legs`);
  expected.forEach(([roadPixels, ticks], index) => {
    const limit = limits[index];
    ok(withinOnePercent(limit.roadPixels, roadPixels) && withinOnePercent(limit.ticks, ticks),
      `${key} leg ${index + 1}: ${Math.round(limit.roadPixels)} px, ${limit.ticks} ticks against ${roadPixels} px, ${ticks}`);
  });
}

console.log('2) the cars of missions 33 and 34 look along their route');
for (const [spotKey, goalKey] of [['lambertiCar', 'harlanKraneMeeting'], ['newsVan', 'newspaperOne']]) {
  const { ahead, behind } = run(`(() => {
    const spot = STORY_PLACES.${spotKey}, goal = STORY_PLACES.${goalKey}, route = storyRouteTo(goal.x, goal.y);
    const roadLeftFrom = shift => storyRoadDistance(route, spot.x + Math.cos(spot.angle) * shift, spot.y + Math.sin(spot.angle) * shift);
    return { ahead: roadLeftFrom(100), behind: roadLeftFrom(-100) };
  })()`);
  ok(ahead < behind, `${spotKey}: driving forward shortens the road (${Math.round(ahead)} px against ${Math.round(behind)} px)`);
}

console.log('3) the van fits at its spot');
for (const violence of [true, false]) {
  const free = createStorySim({ violence }).run(`(() => {
    const car = storyBuildVehicle('newsVan', STORY_PLACES.newsVan);
    return car.livery === 'market' && !boxHits(car.x, car.y, car.w / 2, car.h / 2);
  })()`);
  ok(free, `the news van is free of walls at its spot with violence ${violence ? 'on' : 'off'}`);
}

finish();
