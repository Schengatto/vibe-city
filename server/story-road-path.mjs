export const ROAD_PATH_SOURCE = `
  var ROAD_PATH_LANE_OFFSET = 30, ROAD_PATH_SAMPLE_PX = 40;
  var roadPathPoint = (edge, t, direction) => {
    const point = edgePos(edge, t), tangent = edgeTangent(edge, t);
    return [point.x - tangent.y * direction * ROAD_PATH_LANE_OFFSET, point.y + tangent.x * direction * ROAD_PATH_LANE_OFFSET];
  };
  var roadPathSampleEdge = (path, edge, from, to, direction) => {
    const length = dist(nodes[edge.a].x, nodes[edge.a].y, nodes[edge.b].x, nodes[edge.b].y);
    const samples = Math.max(1, Math.ceil(Math.abs(to - from) * length / ROAD_PATH_SAMPLE_PX));
    for (let sample = 1; sample <= samples; sample++) path.push(roadPathPoint(edge, from + (to - from) * sample / samples, direction));
  };
  var roadPathTo = (fromX, fromY, goal) => {
    const route = storyRouteTo(goal.x, goal.y), spot = nearestRoadSpot(fromX, fromY), path = [];
    let edgeIndex = spot.edgeIndex, direction = storyShorterDirection(route, spot), from = spot.t;
    for (let exits = 0; exits < edges.length; exits++) {
      const edge = edges[edgeIndex], onGoalEdge = edgeIndex === route.goal.edgeIndex;
      const to = onGoalEdge ? route.goal.t : direction > 0 ? 1 : 0;
      roadPathSampleEdge(path, edge, from, to, direction);
      if (onGoalEdge) break;
      const exit = storyRouteExit(route, direction > 0 ? edge.b : edge.a, { edgeIndex, direction });
      edgeIndex = exit.edgeIndex; direction = exit.direction; from = direction > 0 ? 0 : 1;
    }
    const beside = edgePos(edges[route.goal.edgeIndex], route.goal.t);
    path.push([beside.x, beside.y]);
    return path;
  };
`;
