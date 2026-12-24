import { createStorySim } from './story-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const MAX_PLACE_ROAD_DISTANCE = 150;
const PLACE_BOX = 10;
const VEHICLE_BOX = 23;

const sim = createStorySim();
const { run } = sim;

const roadDistanceBetween = (fromKey, toKey) => run(`(() => {
  const to = STORY_PLACES.${toKey}, from = STORY_PLACES.${fromKey};
  return storyRoadDistance(storyRouteTo(to.x, to.y), from.x, from.y);
})()`);

console.log('1) every story place sits on a free spot near a road');
{
  const placeRows = run(`Object.keys(STORY_PLACES).map(key => {
    const place = STORY_PLACES[key];
    return {
      key,
      isVehicleSpot: place.angle !== undefined,
      blocked: boxHits(place.x, place.y, ${PLACE_BOX}, ${PLACE_BOX}),
      vehicleBlocked: boxHits(place.x, place.y, ${VEHICLE_BOX}, ${VEHICLE_BOX}),
      onRoad: tileTypeAt(place.x, place.y) === ROAD,
      roadDistance: nearestRoadSpot(place.x, place.y).distance,
    };
  })`);
  ok(placeRows.length === 23, 'the map has 23 story places');
  for (const row of placeRows) {
    ok(!row.blocked, `${row.key}: free of solid tiles`);
    ok(row.roadDistance < MAX_PLACE_ROAD_DISTANCE, `${row.key}: road within ${MAX_PLACE_ROAD_DISTANCE} px (${Math.round(row.roadDistance)})`);
    if (!row.isVehicleSpot) continue;
    ok(row.onRoad, `${row.key}: the tile under the car is road`);
    ok(!row.vehicleBlocked, `${row.key}: the car box is free`);
  }
}

console.log('2) road distance matches the measured values');
{
  const checks = [
    ['spawnPhone', 'miloHouse', 4181, 0.01],
    ['taxiStand', 'taxiDrop', 2971, 0.03],
    ['sal', 'chinatown', 5431, 0.01],
    ['woundedMan', 'doctor', 6054, 0.01],
  ];
  for (const [from, to, expected, tolerance] of checks) {
    const measured = roadDistanceBetween(from, to);
    ok(Math.abs(measured - expected) <= expected * tolerance, `${from} to ${to}: ${Math.round(measured)} px against ${expected}`);
  }
}

console.log('3) time limits');
{
  ok(run('storyTimeLimitTicks(4181, 1.5)') === 1568, '4181 px with slack 1.5 gives 1568 ticks');
  ok(run('storyTimeLimitTicks(2971, 1.25)') === 928, '2971 px with slack 1.25 gives 928 ticks');
  ok(run('STORY_PACE_PX_PER_TICK') === 4, 'the pace is 4 px per tick');
}

console.log('4) following the exits from every junction reaches the goal edge');
{
  const result = run(`(() => {
    const bankLot = STORY_PLACES.bankLot, route = storyRouteTo(bankLot.x, bankLot.y);
    const reach = startNode => {
      let node = startNode, arrivalEdge = nodes[node].edges[0];
      let arrival = { edgeIndex: arrivalEdge, direction: edges[arrivalEdge].a === node ? -1 : 1 };
      for (let exits = 1; exits <= nodes.length; exits++) {
        const exit = storyRouteExit(route, node, arrival);
        if (exit.edgeIndex === route.goal.edgeIndex) return exits;
        node = exit.direction > 0 ? edges[exit.edgeIndex].b : edges[exit.edgeIndex].a;
        arrival = exit;
      }
      return Infinity;
    };
    const exitCounts = nodes.map((node, index) => reach(index));
    return { nodeCount: nodes.length, worst: Math.max(...exitCounts), unreached: exitCounts.filter(count => !isFinite(count)).length };
  })()`);
  ok(result.nodeCount === 537, 'the island has 537 junctions');
  ok(result.unreached === 0, 'no junction fails to reach the goal edge');
  ok(result.worst <= 537, `the longest walk takes ${result.worst} exits, at most 537`);
}

console.log('5) a car crosses a link shorter than SHORT_LINK_LENGTH and keeps getting closer');
{
  const result = run(`(() => {
    const savedNodes = nodes.splice(0), savedEdges = edges.splice(0);
    const addNode = (x, y) => nodes.push({ x, y, edges: [] }) - 1;
    const addEdge = (a, b) => {
      const A = nodes[a], B = nodes[b];
      edges.push({ a, b, cx: (A.x + B.x) / 2, cy: (A.y + B.y) / 2, len: Math.hypot(B.x - A.x, B.y - A.y) });
      A.edges.push(edges.length - 1); B.edges.push(edges.length - 1);
    };
    const start = addNode(0, 0), firstJunction = addNode(500, 0), secondJunction = addNode(530, 0);
    const goalNode = addNode(1100, 0), sideNode = addNode(500, 300);
    addEdge(start, firstJunction); addEdge(firstJunction, secondJunction); addEdge(secondJunction, goalNode); addEdge(firstJunction, sideNode);
    const goal = { edgeIndex: 2, t: 0.5, distance: 0 };
    const route = { goal, nodeDistance: storyNodeDistances(goal) };
    const chooseExit = (nodeIndex, arrival) => storyRouteExit(route, nodeIndex, arrival);
    const car = makeTrafficCar(0, 1, 0.5);
    car.speed = 3;
    const goalPoint = edgePos(edges[2], 0.5), visited = [0], gaps = [];
    for (let step = 0; step < 600 && car.edge !== 2; step++) {
      advanceAlongRoad(car, chooseExit);
      if (visited[visited.length - 1] !== car.edge) visited.push(car.edge);
      if (step % 20 === 0) gaps.push(Math.hypot(car.x - goalPoint.x, car.y - goalPoint.y));
    }
    const shortLinkLength = edges[1].len;
    nodes.splice(0, nodes.length, ...savedNodes); edges.splice(0, edges.length, ...savedEdges);
    return { visited, gaps, shortLinkLength, limit: SHORT_LINK_LENGTH };
  })()`);
  ok(result.shortLinkLength < result.limit, `the link is ${result.shortLinkLength} px, under ${result.limit}`);
  ok(JSON.stringify(Array.from(result.visited)) === '[0,2]', `the car goes from the first road over the link to the goal edge: ${Array.from(result.visited)}`);
  const gaps = Array.from(result.gaps);
  ok(gaps.every((gap, index) => index === 0 || gap < gaps[index - 1] + 1), 'the distance to the goal never grows');
}

console.log('6) the goal edge of bankLot cannot be skipped');
{
  const goalLength = run(`(() => { const lot = STORY_PLACES.bankLot; return edges[storyRouteTo(lot.x, lot.y).goal.edgeIndex].len; })()`);
  const limit = run('SHORT_LINK_LENGTH');
  ok(goalLength >= limit, `bankLot goal edge is ${Math.round(goalLength)} px, at least ${limit}`);
}

console.log('7) the test kit');
{
  sim.putPlayer(1000, 1500);
  ok(run('player.x') === 1000 && run('player.y') === 1500, 'putPlayer places the player');
  const framesBefore = run('matchElapsedFrames');
  sim.tick(3);
  ok(run('matchElapsedFrames') === framesBefore + 3, 'tick runs the simulation update');
  ok(run('policeOn') === true && run('violenceOn') === true, 'violence and police are on by default');
  const quiet = createStorySim({ violence: false, police: false });
  ok(quiet.run('peaceMode()') === true && quiet.run('policeOn') === false, 'the options switch violence and police off');
  run("toast('hello')");
  ok(sim.calls('toast').length === 1 && sim.calls('toast')[0][0] === 'hello', 'stub calls are recorded');
}

run(`function withStoryTestGraph(nodePoints, edgeSpecs, body) {
  const savedNodes = nodes.splice(0), savedEdges = edges.splice(0);
  nodePoints.forEach(([x, y]) => nodes.push({ x, y, edges: [] }));
  edgeSpecs.forEach(([a, b, len]) => {
    edges.push({ a, b, len, cx: (nodes[a].x + nodes[b].x) / 2, cy: (nodes[a].y + nodes[b].y) / 2 });
    nodes[a].edges.push(edges.length - 1); nodes[b].edges.push(edges.length - 1);
  });
  try { return body(); } finally { nodes.splice(0, nodes.length, ...savedNodes); edges.splice(0, edges.length, ...savedEdges); }
}`);

console.log('8) goal edge checks on a small graph');
{
  const exitsAtGoalEdgeEnds = run(`withStoryTestGraph([[0, 0], [1000, 0], [500, 100]], [[0, 1, 1000], [1, 2, 200], [2, 0, 200]], () => {
    const goal = { edgeIndex: 0, t: 0.25, distance: 7 };
    const route = { goal, nodeDistance: storyNodeDistances(goal) };
    const noArrival = { edgeIndex: -1, direction: 1 };
    return { atStart: storyRouteExit(route, 0, noArrival), atEnd: storyRouteExit(route, 1, noArrival) };
  })`);
  ok(exitsAtGoalEdgeEnds.atStart.edgeIndex === 0 && exitsAtGoalEdgeEnds.atStart.direction === 1, 'at the start end the goal edge costs t*len (250) and beats the 650 detour');
  ok(exitsAtGoalEdgeEnds.atEnd.edgeIndex === 1 && exitsAtGoalEdgeEnds.atEnd.direction === 1, 'at the far end the goal edge costs (1-t)*len (750) and loses to the 650 detour');

  const spotDistances = run(`withStoryTestGraph([[0, 0], [1000, 0], [500, 100]], [[0, 1, 1000], [1, 2, 200], [2, 0, 200]], () => {
    const route = { goal: { edgeIndex: 0, t: 0.25, distance: 7 }, nodeDistance: storyNodeDistances({ edgeIndex: 0, t: 0.25 }) };
    const originalNearestRoadSpot = nearestRoadSpot;
    const distanceFromSpot = t => {
      nearestRoadSpot = () => ({ edgeIndex: 0, t, distance: 3 });
      return storyRoadDistance(route, 0, 0);
    };
    try { return { before: distanceFromSpot(0.1), after: distanceFromSpot(0.6) }; } finally { nearestRoadSpot = originalNearestRoadSpot; }
  })`);
  ok(spotDistances.before === 160, `a spot before the goal on its edge is 3 + 7 + 150 away: ${spotDistances.before}`);
  ok(spotDistances.after === 360, `a spot after the goal on its edge is 3 + 7 + 350 away: ${spotDistances.after}`);

  const exitAtMeetingNode = (secondLegLength, arrivalEdge) => run(`withStoryTestGraph([[0, 0], [1000, 0], [500, 100]], [[0, 1, 1000], [0, 2, 100], [2, 1, ${secondLegLength}]], () => {
    const goal = { edgeIndex: 0, t: 0.5, distance: 0 };
    const route = { goal, nodeDistance: storyNodeDistances(goal) };
    return storyRouteExit(route, 2, { edgeIndex: ${arrivalEdge}, direction: 1 }).edgeIndex;
  })`);
  ok(exitAtMeetingNode(100, 1) === 2, 'a tie never sends the car back along the edge it arrived on (arrived by edge 1)');
  ok(exitAtMeetingNode(100, 2) === 1, 'a tie never sends the car back along the edge it arrived on (arrived by edge 2)');
  ok(exitAtMeetingNode(200, 1) === 1, 'going back is taken when it is strictly the shortest');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
