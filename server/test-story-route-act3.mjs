import { createChecker } from './story-runtime-test-helpers.mjs';
import { createStorySim } from './story-test-kit.mjs';

const { ok, finish } = createChecker();
const sim = createStorySim();
const { run } = sim;

const ALL_BRIDGES = [718, 729, 739];
const [VERA_ELECTION, SOUTH_BRIDGE, ELECTION_GOAL] = ['veraElection', 'southBridge', 'electionGoal']
  .map(key => run(`({ x: STORY_PLACES.${key}.x, y: STORY_PLACES.${key}.y })`));

run(`
  var referenceDistances = (goal, closed) => {
    const distances = nodes.map(() => Infinity), goalEdge = edges[goal.edgeIndex];
    const lower = (node, distance) => {
      if (distance >= distances[node]) return false;
      distances[node] = distance;
      return true;
    };
    lower(goalEdge.a, goal.t * goalEdge.len);
    lower(goalEdge.b, (1 - goal.t) * goalEdge.len);
    for (let changed = true; changed;) {
      changed = false;
      edges.forEach(({ a, b, len }, index) => {
        if (closed.includes(index)) return;
        const lowered = [lower(a, distances[b] + len), lower(b, distances[a] + len)];
        changed = changed || lowered.includes(true);
      });
    }
    return distances;
  };
  var sampleSpot = index => ({ edgeIndex: index * 37 % edges.length, t: (index % 9 + 1) / 10 });
  var differingSpots = (closed, search) => Array.from({ length: 200 }, (_, index) => sampleSpot(index)).filter(goal => {
    const expected = referenceDistances(goal, closed);
    return search(goal).some((distance, node) => distance !== expected[node] && !(Math.abs(distance - expected[node]) < 1e-6));
  }).length;
  var roadBetween = (from, to, closed) => storyRoadDistance(storyRouteTo(to.x, to.y, new Set(closed)), from.x, from.y);
  var walkToGoal = (route, startNode) => {
    let node = startNode, edgeIndex = nodes[node].edges[0];
    let arrival = { edgeIndex, direction: edges[edgeIndex].a === node ? -1 : 1 };
    const used = [];
    for (let exits = 0; exits < nodes.length; exits++) {
      const exit = storyRouteExit(route, node, arrival);
      used.push(exit.edgeIndex);
      if (exit.edgeIndex === route.goal.edgeIndex) return { used, arrived: true };
      node = exit.direction > 0 ? edges[exit.edgeIndex].b : edges[exit.edgeIndex].a;
      arrival = exit;
    }
    return { used, arrived: false };
  };
`);

console.log('1) the spider looks along its route');
const { ahead, behind } = run(`(() => {
  const spot = STORY_PLACES.spiderStart, mission = STORY_MISSIONS.find(def => def.key === 'businessCard');
  const goal = STORY_PLACES[mission.steps[0].place], route = storyRouteTo(goal.x, goal.y);
  const roadLeftFrom = shift => storyRoadDistance(route, spot.x + Math.cos(spot.angle) * shift, spot.y + Math.sin(spot.angle) * shift);
  return { ahead: roadLeftFrom(100), behind: roadLeftFrom(-100) };
})()`);
ok(ahead < behind, `spiderStart: driving forward shortens the road (${Math.round(ahead)} px against ${Math.round(behind)} px)`);
for (const violence of [true, false]) {
  const free = createStorySim({ violence }).run(`(() => {
    const car = storyBuildVehicle('spider', STORY_PLACES.spiderStart);
    return car.livery === 'spider' && !boxHits(car.x, car.y, car.w / 2, car.h / 2);
  })()`);
  ok(free, `the spider is free of walls at its spot with violence ${violence ? 'on' : 'off'}`);
}

console.log('2) the search against a reference search');
ok(run('differingSpots([], goal => storyNodeDistances(goal, new Set()))') === 0, 'with an empty set 200 spots give the reference distances');
ok(run('differingSpots([], goal => storyNodeDistances(goal))') === 0, 'without a second argument too');
ok(run(`differingSpots(${JSON.stringify(ALL_BRIDGES)}, goal => storyNodeDistances(goal, new Set(${JSON.stringify(ALL_BRIDGES)})))`) === 0,
  'with three edges closed the distances are those of the reference without them');
ok(run(`differingSpots([], goal => storyNodeDistances(goal, new Set(${JSON.stringify(ALL_BRIDGES)})))`) > 0, 'and the closed edges change them');

console.log('3) measured distances around closed bridges');
const measured = (label, from, to, closed, expected) => {
  const distance = run(`roadBetween(${from}, ${to}, ${JSON.stringify(closed)})`);
  ok(Math.abs(distance - expected) <= expected * 0.01, `${label}: ${Math.round(distance)} px against ${expected}`);
};
measured('golfBriefcase to phoneNineteenth', 'STORY_PLACES.golfBriefcase', 'STORY_PLACES.phoneNineteenth', [718], 26214);
measured('veraElection to southBridge', JSON.stringify(VERA_ELECTION), JSON.stringify(SOUTH_BRIDGE), ALL_BRIDGES, 18506);
measured('southBridge to electionGoal', JSON.stringify(SOUTH_BRIDGE), JSON.stringify(ELECTION_GOAL), ALL_BRIDGES, 9184);

console.log('4) a route never uses a closed edge');
for (const goal of [VERA_ELECTION, SOUTH_BRIDGE, ELECTION_GOAL]) {
  const { lost, trespassing } = run(`(() => {
    const route = storyRouteTo(${goal.x}, ${goal.y}, new Set(${JSON.stringify(ALL_BRIDGES)}));
    const walks = nodes.map((node, index) => walkToGoal(route, index));
    return {
      lost: walks.filter(walk => !walk.arrived).length,
      trespassing: walks.filter(walk => walk.used.some(edgeIndex => route.closedEdges.has(edgeIndex) && edgeIndex !== route.goal.edgeIndex)).length,
    };
  })()`);
  ok(lost === 0 && trespassing === 0, `goal ${goal.x},${goal.y}: every junction arrives over open edges (${lost} lost, ${trespassing} over a closed edge)`);
}

console.log('5) a goal on a closed bridge');
for (const edgeIndex of ALL_BRIDGES) {
  const found = run(`(() => {
    const middle = edgePos(edges[${edgeIndex}], 0.5);
    const route = storyRouteTo(middle.x, middle.y, new Set(${JSON.stringify(ALL_BRIDGES)}));
    return route.goal.edgeIndex === ${edgeIndex} && isFinite(storyExitCost(route, edges[${edgeIndex}].a, ${edgeIndex}))
      && nodes.every((node, index) => walkToGoal(route, index).arrived);
  })()`);
  ok(found, `edge ${edgeIndex}: the goal edge is never skipped`);
}

console.log('6) a route built by hand has no closed edges');
ok(run(`(() => {
  const route = storyRouteTo(${ELECTION_GOAL.x}, ${ELECTION_GOAL.y}, new Set());
  const byHand = { goal: route.goal, nodeDistance: route.nodeDistance };
  return isFinite(storyExitCost(byHand, edges[718].a, 718));
})()`), 'every edge can be taken');

console.log('7) the limits of mission 28');
const limits = run(`(() => {
  const [toBriefcase, toExit] = STORY_MISSIONS.find(def => def.key === 'nineteenthHole').steps;
  const limitOf = (step, from) => {
    const goal = STORY_PLACES[step.place], closed = (step.roadblocks || []).map(key => STORY_ROADBLOCKS[key].edgeIndex);
    const roadPixels = storyRoadDistance(storyRouteTo(goal.x, goal.y, new Set(closed)), from.x, from.y);
    return { roadPixels, ticks: storyTimeLimitTicks(roadPixels, step.slack), closed: closed.join() };
  };
  return [limitOf(toBriefcase, STORY_PLACES.phoneNineteenth), limitOf(toExit, STORY_PLACES.golfBriefcase)];
})()`);
const withinOnePercent = (value, expected) => Math.abs(value - expected) <= expected * 0.01;
for (const [index, label, roadPixels, ticks, closed] of [[0, 'from the phone', 5117, 2431, ''], [1, 'from the briefcase', 5868, 1834, '718']]) {
  const limit = limits[index];
  ok(limit.closed === closed, `${label}: closed edges "${limit.closed}"`);
  ok(withinOnePercent(limit.roadPixels, roadPixels), `${label}: ${Math.round(limit.roadPixels)} px against ${roadPixels}`);
  ok(withinOnePercent(limit.ticks, ticks), `${label}: ${limit.ticks} ticks against ${ticks}`);
}

console.log('8) the limits of mission 31');
const envelopeLimits = run(`(() => {
  const mission = STORY_MISSIONS.find(def => def.key === 'voteTrading');
  let from = STORY_PLACES[mission.trigger.place];
  return mission.steps.filter(step => step.slack).map(step => {
    const goal = STORY_PLACES[step.place];
    const roadPixels = storyRoadDistance(storyRouteTo(goal.x, goal.y), from.x, from.y);
    from = goal;
    return { roadPixels, ticks: storyTimeLimitTicks(roadPixels, step.slack) };
  });
})()`);
ok(envelopeLimits.length === 3, 'three timed legs');
for (const [index, roadPixels, ticks] of [[0, 6147, 2920], [1, 8473, 2648], [2, 8541, 2669]]) {
  const limit = envelopeLimits[index];
  ok(withinOnePercent(limit.roadPixels, roadPixels), `envelope ${index + 1}: ${Math.round(limit.roadPixels)} px against ${roadPixels}`);
  ok(withinOnePercent(limit.ticks, ticks), `envelope ${index + 1}: ${limit.ticks} ticks against ${ticks}`);
}

console.log('9) the bus of mission 30');
const bus = run(`(() => {
  const spot = STORY_PLACES.rallyBus, goal = STORY_PLACES.busRouteEnd, route = storyRouteTo(goal.x, goal.y);
  const roadLeftFrom = shift => storyRoadDistance(route, spot.x + Math.cos(spot.angle) * shift, spot.y + Math.sin(spot.angle) * shift);
  return { ahead: roadLeftFrom(100), behind: roadLeftFrom(-100) };
})()`);
ok(bus.ahead < bus.behind, `rallyBus: driving forward shortens the road (${Math.round(bus.ahead)} px against ${Math.round(bus.behind)} px)`);
for (const violence of [true, false]) {
  const free = createStorySim({ violence }).run(`(() => {
    const car = storyBuildVehicle('rallyBus', STORY_PLACES.rallyBus);
    return car.livery === 'bus' && car.w === 88 && !boxHits(car.x, car.y, car.w / 2, car.h / 2);
  })()`);
  ok(free, `the bus is free of walls at its spot with violence ${violence ? 'on' : 'off'}`);
}

finish();
