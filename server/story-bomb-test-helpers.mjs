import { createRequire } from 'node:module';
import { createRuntimeSim } from './story-runtime-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
export const RALLY = STORY_MISSIONS.find(mission => mission.id === 30);
export const BOMB = RALLY.steps[0].speedBomb;

const BOMB_HELPERS = `
  var bus = null;
  var startRally = () => {
    const spot = STORY_PLACES.rallyBus;
    bus = storyBuildVehicle('rallyBus', spot);
    cars.push(bus);
    player.health = 100;
    startStoryMission(STORY_MISSIONS.find(mission => mission.id === ${RALLY.id}), bus);
    seatTestPlayerIn(bus);
  };
  var bombTicks = (count, speed) => {
    for (let tick = 0; tick < count && storyMission; tick++) {
      if (speed !== undefined) bus.speed = speed;
      matchElapsedFrames++;
      tickStory();
    }
  };
  var bombState = () => (storyMission ? storyMission.stepState.bomb : {});
  var armBus = () => bombTicks(1, ${BOMB.arm});
  var leaveTheBus = () => { player.car.driver = null; player.car.role = 'parked'; player.car = null; player.y += 60; };
  var carBesideTheBus = (along, across = 0) => {
    const cos = Math.cos(bus.angle), sin = Math.sin(bus.angle);
    const car = makeParked(bus.x + cos * along - sin * across, bus.y + sin * along + cos * across, bus.angle);
    cars.push(car);
    return car;
  };
  var removeCarsButTheBus = () => { for (let i = cars.length - 1; i >= 0; i--) if (cars[i] !== bus) cars.splice(i, 1); };
  var emptyStreet = () => { removeCarsButTheBus(); peds.length = 0; };
  var endReason = () => (storyEnds.at(-1) ? storyEnds.at(-1).reasonKey : null);
`;

const ROUTE_DRIVER = `
  var SAMPLES_PER_EDGE = 40, LOOK_AHEAD = 90, CRUISE_SPEED = 3.5, STEER_DEAD_ZONE = 0.03;
  var routePoints = (from, goalPlace) => {
    const route = storyRouteTo(goalPlace.x, goalPlace.y), spot = nearestRoadSpot(from.x, from.y);
    const points = [];
    const walk = (edgeIndex, start, end) => {
      for (let sample = 0; sample <= SAMPLES_PER_EDGE; sample++) {
        const point = edgePos(edges[edgeIndex], start + (end - start) * sample / SAMPLES_PER_EDGE);
        points.push({ x: point.x, y: point.y });
      }
    };
    let edgeIndex = spot.edgeIndex, direction = storyShorterDirection(route, spot), start = spot.t;
    while (edgeIndex !== route.goal.edgeIndex) {
      walk(edgeIndex, start, direction > 0 ? 1 : 0);
      const node = direction > 0 ? edges[edgeIndex].b : edges[edgeIndex].a;
      ({ edgeIndex, direction } = storyRouteExit(route, node, { edgeIndex, direction }));
      start = direction > 0 ? 0 : 1;
    }
    walk(edgeIndex, start, route.goal.t);
    return points;
  };
  var path = [], pathIndex = 0;
  var followPath = () => {
    const gapTo = point => Math.hypot(point.x - bus.x, point.y - bus.y);
    while (pathIndex < path.length - 1 && gapTo(path[pathIndex]) < LOOK_AHEAD) pathIndex++;
    const turn = angDiff(bus.angle, Math.atan2(path[pathIndex].y - bus.y, path[pathIndex].x - bus.x));
    __curInput.ax = Math.abs(turn) > STEER_DEAD_ZONE ? Math.sign(turn) : 0;
    __curInput.ay = bus.speed < CRUISE_SPEED ? -1 : 0;
  };
`;

export function createBombSim(options) {
  const sim = createRuntimeSim(options);
  sim.run(BOMB_HELPERS);
  sim.run(ROUTE_DRIVER);
  sim.startRally = () => {
    sim.reset();
    sim.run('__curInput.ax = 0; __curInput.ay = 0; startRally(); emptyStreet()');
  };
  sim.isActive = () => sim.run('isStoryActive()');
  sim.bomb = () => sim.run('bombState()');
  sim.reason = () => sim.run('endReason()');
  return sim;
}
