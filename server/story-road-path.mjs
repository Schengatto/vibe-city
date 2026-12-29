export const ROAD_PATH_SOURCE = `
  var ROAD_PATH_LANE_OFFSET = 30, ROAD_PATH_SAMPLE_PX = 40;
  var roadRouteLegs = (fromX, fromY, goal) => {
    const route = storyRouteTo(goal.x, goal.y), spot = nearestRoadSpot(fromX, fromY), legs = [];
    let edgeIndex = spot.edgeIndex, direction = storyShorterDirection(route, spot), from = spot.t;
    for (let exits = 0; exits < edges.length; exits++) {
      const edge = edges[edgeIndex], onGoalEdge = edgeIndex === route.goal.edgeIndex;
      legs.push({ edge, from, to: onGoalEdge ? route.goal.t : direction > 0 ? 1 : 0, direction });
      if (onGoalEdge) break;
      ({ edgeIndex, direction } = storyRouteExit(route, direction > 0 ? edge.b : edge.a, { edgeIndex, direction }));
      from = direction > 0 ? 0 : 1;
    }
    return legs;
  };
  var roadLanePoint = ({ edge, direction }, t, laneOffset) => {
    const point = edgePos(edge, t), tangent = edgeTangent(edge, t), sideways = direction * laneOffset;
    return { x: point.x - tangent.y * sideways, y: point.y + tangent.x * sideways };
  };
  var roadLegPoints = (leg, { laneOffset, samplesOf, firstSample }) => {
    const samples = samplesOf(leg), points = [];
    for (let sample = firstSample; sample <= samples; sample++) {
      points.push(roadLanePoint(leg, leg.from + (leg.to - leg.from) * sample / samples, laneOffset));
    }
    return points;
  };
  var roadSamplesByLength = ({ edge, from, to }) => {
    const length = dist(nodes[edge.a].x, nodes[edge.a].y, nodes[edge.b].x, nodes[edge.b].y);
    return Math.max(1, Math.ceil(Math.abs(to - from) * length / ROAD_PATH_SAMPLE_PX));
  };
  var roadPathTo = (fromX, fromY, goal) => {
    const legs = roadRouteLegs(fromX, fromY, goal), last = legs[legs.length - 1];
    const drivenLane = { laneOffset: ROAD_PATH_LANE_OFFSET, samplesOf: roadSamplesByLength, firstSample: 1 };
    return [...legs.flatMap(leg => roadLegPoints(leg, drivenLane)), roadLanePoint(last, last.to, 0)];
  };
`;
