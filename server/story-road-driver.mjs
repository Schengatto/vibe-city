import { ROAD_PATH_SOURCE } from './story-road-path.mjs';
import { ROAD_STEERING_SOURCE } from './story-road-steering.mjs';

export const ROAD_DRIVE_MAX_TICKS = 12000;

const ROAD_DRIVER_SOURCE = `
  var roadWhatIsAhead = car => {
    const near = cars.filter(other => other !== car)
      .map(other => ({ other, gap: Math.round(dist(other.x, other.y, car.x, car.y)) }))
      .filter(({ other, gap }) => gap < 150 && Math.abs(angDiff(car.angle, Math.atan2(other.y - car.y, other.x - car.x))) < 1)
      .map(({ other, gap }) => (other.storyBlocker ? 'roadblock' : other.storyDrive ? 'hunter' : other.role) + ' ' + gap + 'px');
    return roadWallInWay(car, car.angle) ? [...near, 'wall'] : near;
  };
  var roadCopsNear = car => peds.filter(ped => ped.role === 'cop' && dist(ped.x, ped.y, car.x, car.y) < 120).length;
  var roadSnapshot = car => ({
    stars: wanted, speed: Math.round(car.speed * 10) / 10, copsNear: roadCopsNear(car), ahead: roadWhatIsAhead(car),
  });
  var roadStartStep = drive => {
    drive.stepIndex = storyMission.stepIndex;
    roadTakePath(drive);
  };
  var roadEndCause = (drive, maxTicks) => {
    if (downT > 0) return player.health <= 0 ? 'dead' : 'arrest';
    if (!storyMission) return storyEnds.at(-1).outcome === 'passed' ? 'arrived' : 'failed';
    if (player.car !== drive.car || drive.car.exploded) return 'carLost';
    if (storyMission.step.type !== 'reach') return 'arrived';
    return drive.tick >= maxTicks ? 'timeout' : null;
  };
  var roadReport = (drive, why) => {
    const { car } = drive;
    return {
      why, tick: drive.tick, stepIndex: drive.stepIndex, at: [Math.round(car.x), Math.round(car.y)],
      playerHealth: Math.round(player.health), carHealth: Math.round(car.health), ...drive.seen,
      failKey: storyMission ? storyFailureKey(storyMission) : storyEnds.at(-1).reasonKey, stillAtEnd: drive.stillTicks,
    };
  };
  var roadWatchMovement = drive => {
    const { car } = drive;
    const still = dist(car.x, car.y, drive.lastX, drive.lastY) < ROAD_STILL_PX;
    drive.lastX = car.x; drive.lastY = car.y;
    drive.stillTicks = still ? drive.stillTicks + 1 : 0;
  };
  var roadDriveReachSteps = maxTicks => {
    const car = player.car;
    const drive = { car, tick: 0, stepIndex: -1, path: [], index: 0, reverseTicks: 0,
      stillTicks: 0, lastX: car.x, lastY: car.y, seen: roadSnapshot(car) };
    let why = roadEndCause(drive, maxTicks);
    while (!why) {
      if (storyMission.stepIndex !== drive.stepIndex) roadStartStep(drive);
      roadSteer(drive);
      drive.seen = roadSnapshot(car);
      update();
      drive.tick++;
      roadWatchMovement(drive);
      why = roadEndCause(drive, maxTicks);
    }
    touchDrive.active = false;
    return JSON.stringify(roadReport(drive, why));
  };
`;

export function installRoadDriver(sim) {
  sim.run(ROAD_PATH_SOURCE + ROAD_STEERING_SOURCE + ROAD_DRIVER_SOURCE);
}

export function driveReachSteps(sim, maxTicks = ROAD_DRIVE_MAX_TICKS) {
  return JSON.parse(sim.run(`roadDriveReachSteps(${maxTicks})`));
}
