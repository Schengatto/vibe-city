import { createStorySim } from './story-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const sim = createStorySim();
const { run } = sim;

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
