const STORY_TRAIL_SPACING = 90;
const STORY_TRAIL_MAX_POINTS = 60;
const STORY_TRAIL_ARRIVAL_RADIUS = 70;

function storyTrailState(stepState) {
  if (!stepState.trail) Object.assign(stepState, { trail: [], trailFollowers: new Map() });
  return stepState;
}

function storyTrailTick(car) {
  if (!storyMission || !car) return;
  const { trail } = storyTrailState(storyMission.stepState);
  const newest = trail[trail.length - 1];
  if (newest && dist(car.x, car.y, newest.x, newest.y) < STORY_TRAIL_SPACING) return;
  trail.push({ x: car.x, y: car.y, number: newest ? newest.number + 1 : 0 });
  if (trail.length > STORY_TRAIL_MAX_POINTS) trail.shift();
}

function storyNearestTrailNumber(trail, car) {
  const distanceTo = point => dist(car.x, car.y, point.x, point.y);
  return trail.reduce((nearest, point) => distanceTo(point) < distanceTo(nearest) ? point : nearest).number;
}

function storyTrailPointPassed(car, point, newer) {
  const distanceToPoint = dist(car.x, car.y, point.x, point.y);
  return distanceToPoint < STORY_TRAIL_ARRIVAL_RADIUS || (!!newer && dist(car.x, car.y, newer.x, newer.y) < distanceToPoint);
}

function storyTrailPoint(policeCar) {
  if (!storyMission || !storyMission.stepState.trail) return null;
  const { trail, trailFollowers } = storyMission.stepState;
  const oldestNumber = trail[0].number;
  const followedNumber = trailFollowers.get(policeCar) ?? storyNearestTrailNumber(trail, policeCar);
  let index = Math.max(0, followedNumber - oldestNumber);
  if (trail[index] && storyTrailPointPassed(policeCar, trail[index], trail[index + 1])) index++;
  trailFollowers.set(policeCar, oldestNumber + index);
  return trail[index] || null;
}
