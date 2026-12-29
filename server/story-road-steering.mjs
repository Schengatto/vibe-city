export const ROAD_STEERING_SOURCE = `
  var ROAD_LOOK_AHEAD_PX = 90, ROAD_LOOK_AHEAD_TICKS = 8, ROAD_PATH_WINDOW = 12, ROAD_REROUTE_PX = 400;
  var ROAD_BEND_SAMPLES = 5, ROAD_BRAKE_SPEED = 5, ROAD_BRAKE_TURN = 0.6;
  var ROAD_SHARPEST_FORWARD_TURN = 2.4;
  var ROAD_REVERSE_SWING = 0.4;
  var ROAD_BRAKE_PULL = 0.9;
  var ROAD_STUCK_TICKS = 18, ROAD_REVERSE_TICKS = 38, ROAD_STILL_PX = 0.25;
  var ROAD_DODGE_ANGLES = [0.2, -0.2, 0.4, -0.4, 0.65, -0.65, 0.9, -0.9];
  var roadPointAhead = (car, angle, reach) => ({ x: car.x + Math.cos(angle) * reach, y: car.y + Math.sin(angle) * reach });
  var roadCarInWay = (car, angle) => {
    const corridor = { ...car, ...roadPointAhead(car, angle, 80), angle, w: 170, h: car.h + 8 };
    return cars.some(other => other !== car && dist(other.x, other.y, car.x, car.y) < 420 && carHit(corridor, other));
  };
  var roadWallInWay = (car, angle) => [60, 110].some(reach => {
    const point = roadPointAhead(car, angle, reach);
    return boxHits(point.x, point.y, 14, 14);
  });
  var roadClearAngle = (car, aim) => {
    const isClear = angle => !roadCarInWay(car, angle) && !roadWallInWay(car, angle);
    if (isClear(aim)) return aim;
    const dodge = ROAD_DODGE_ANGLES.find(offset => isClear(aim + offset));
    return dodge === undefined ? aim : aim + dodge;
  };
  var roadForwardAngle = (car, angle) => {
    const turn = angDiff(car.angle, angle);
    return Math.abs(turn) > ROAD_SHARPEST_FORWARD_TURN ? car.angle + Math.sign(turn) * ROAD_SHARPEST_FORWARD_TURN : angle;
  };
  var roadDistanceToPoint = (car, [x, y]) => Math.hypot(x - car.x, y - car.y);
  var roadNearestPathIndex = ({ car, path, index }) => {
    let nearest = index;
    const last = Math.min(path.length - 1, index + ROAD_PATH_WINDOW);
    for (let candidate = Math.max(0, index - ROAD_PATH_WINDOW); candidate <= last; candidate++) {
      if (roadDistanceToPoint(car, path[candidate]) < roadDistanceToPoint(car, path[nearest])) nearest = candidate;
    }
    return nearest;
  };
  var roadFollowPath = drive => {
    const { car } = drive;
    drive.index = roadNearestPathIndex(drive);
    if (roadDistanceToPoint(car, drive.path[drive.index]) > ROAD_REROUTE_PX) roadTakePath(drive);
    const reach = ROAD_LOOK_AHEAD_PX + Math.abs(car.speed) * ROAD_LOOK_AHEAD_TICKS;
    let ahead = drive.index;
    while (ahead < drive.path.length - 1 && roadDistanceToPoint(car, drive.path[ahead]) < reach) ahead++;
    const [x, y] = drive.path[ahead];
    const [farX, farY] = drive.path[Math.min(drive.path.length - 1, ahead + ROAD_BEND_SAMPLES)];
    const aim = Math.atan2(y - car.y, x - car.x);
    const bend = farX === x && farY === y ? 0 : Math.abs(angDiff(aim, Math.atan2(farY - y, farX - x)));
    return { aim, bend, ahead };
  };
  var roadTakePath = drive => {
    drive.path = roadPathTo(drive.car.x, drive.car.y, storyPlace(storyMission.step.place));
    drive.index = 0;
  };
  var roadStartReversing = drive => {
    if (drive.stillTicks <= ROAD_STUCK_TICKS || drive.reverseTicks > 0) return;
    drive.reverseTicks = ROAD_REVERSE_TICKS;
    drive.stillTicks = 0;
    drive.reversals++;
  };
  var roadReverse = (drive, aim) => {
    const turn = angDiff(drive.car.angle, aim);
    const swing = Math.abs(turn) > ROAD_REVERSE_SWING ? Math.sign(turn) * ROAD_REVERSE_SWING : 0;
    drive.reverseTicks--;
    if (drive.reverseTicks === 0) drive.stillTicks = 0;
    touchDrive.active = true;
    touchDrive.angle = drive.car.angle + Math.PI + swing;
  };
  var roadStoppingDistance = car => car.speed * car.speed / (2 * car.accel * ROAD_BRAKE_PULL);
  var roadMustStop = ({ car, path }, ahead) => {
    const { step } = storyMission;
    if (step.rolling) return false;
    if (isStoryPlayerNear(step.place, storyReachRadius(step))) return true;
    return ahead === path.length - 1 && roadDistanceToPoint(car, path[ahead]) < roadStoppingDistance(car);
  };
  var roadBrake = car => {
    touchDrive.active = car.speed >= STORY_STOP_SPEED;
    touchDrive.angle = car.angle + Math.PI;
  };
  var roadSteer = drive => {
    const { car } = drive;
    const { aim, bend, ahead } = roadFollowPath(drive);
    if (roadMustStop(drive, ahead)) { roadBrake(car); return; }
    roadStartReversing(drive);
    if (drive.reverseTicks > 0) { roadReverse(drive, aim); return; }
    const angle = roadForwardAngle(car, roadClearAngle(car, aim));
    const turn = Math.abs(angDiff(car.angle, angle));
    touchDrive.active = !(car.speed > ROAD_BRAKE_SPEED && (bend > ROAD_BRAKE_TURN || turn > ROAD_BRAKE_TURN));
    touchDrive.angle = angle;
  };
`;
