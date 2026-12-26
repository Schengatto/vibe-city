import { ACT_2_MISSIONS, simReadyFor } from './story-act2-play-kit.mjs';
import { acceptAct2Mission } from './story-act2-driver.mjs';

export const OIL_MISSION = ACT_2_MISSIONS.find(mission => mission.id === 18);

const OIL_HELPERS = `
  function driveOilTruck(points, stride = 5) {
    const lorry = storyVehicle('oilTruck');
    points.slice(1).forEach((end, index) => {
      const start = points[index], strides = Math.ceil(dist(start.x, start.y, end.x, end.y) / stride);
      for (let done = 0; done <= strides; done++) {
        lorry.x = start.x + (end.x - start.x) * done / strides;
        lorry.y = start.y + (end.y - start.y) * done / strides;
        storyTrailTick(lorry);
      }
    });
    player.x = lorry.x; player.y = lorry.y;
  }
  function freshOilTrail(points) {
    delete storyMission.stepState.trail;
    driveOilTruck(points);
  }
  function parkOilTruckAt(placeKey, speed = 0) {
    const lorry = storyVehicle('oilTruck'), place = STORY_PLACES[placeKey];
    lorry.x = place.x; lorry.y = place.y; lorry.speed = speed;
    player.x = lorry.x; player.y = lorry.y;
  }
  function addPoliceCar(x, y, angle) {
    const car = makeCar(x, y, 'police');
    car.wasPolice = true; car.angle = angle;
    cars.push(car);
    return car;
  }
`;

export function startOilMission(settings = {}) {
  const sim = simReadyFor(OIL_MISSION, settings);
  acceptAct2Mission(sim, OIL_MISSION);
  sim.run(OIL_HELPERS);
  return sim;
}
