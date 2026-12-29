import { openPhoneOffer, openPersonOffer, openCarOffer, acceptOpenOffer, playStoryToEnd } from './story-act1-driver.mjs';

const CAR_OFFER_COUNTDOWN_TICKS = 300;

const SEAT_PLAYER_IN_STREET_CAR = `(function () {
  if (player.car && !player.car.isBike) return;
  const car = makeParked(player.x + 200, player.y, 0);
  cars.push(car);
  seatTestPlayerIn(car);
})()`;

const STAND_NEAR_THE_TARGET = `(function () {
  const target = storyMissionTarget();
  player.x = target.x + 30; player.y = target.y; player.health = 100;
})()`;

const WALK_AWAY_FROM_THE_BURNING_CAR = `(function () {
  const car = storyVehicle(storyMission.step.car);
  if (player.car) { player.car.driver = null; player.car.role = 'parked'; player.car = null; }
  player.x = car.x + storyMission.step.distance; player.y = car.y; player.health = 100;
})()`;

const STEP_DRIVERS = {
  burnCar: sim => sim.run(WALK_AWAY_FROM_THE_BURNING_CAR),
  contest: sim => sim.run(STAND_NEAR_THE_TARGET),
  defend: sim => sim.run(STAND_NEAR_THE_TARGET),
};

export function driveAct2Step(sim) {
  const stepDriver = STEP_DRIVERS[sim.run('storyMission.step.type')];
  if (stepDriver) { stepDriver(sim); return true; }
  if (sim.run('!!storyMission.step.anyCar && storyMission.stepState.pendingProps.length === 0')) sim.run(SEAT_PLAYER_IN_STREET_CAR);
  return false;
}

function acceptOnFoot(openOffer) {
  return (sim, missionId) => openOffer(sim, missionId) && acceptOpenOffer(sim);
}

function acceptInTheCar(sim, missionId) {
  if (!openCarOffer(sim, missionId)) return false;
  sim.tick(CAR_OFFER_COUNTDOWN_TICKS);
  return sim.run('isStoryActive()');
}

const TRIGGER_ACCEPTORS = {
  phone: acceptOnFoot(openPhoneOffer),
  person: acceptOnFoot(openPersonOffer),
  car: acceptInTheCar,
};

export function acceptAct2Mission(sim, { id, trigger }) {
  return TRIGGER_ACCEPTORS[trigger.type](sim, id);
}

export function playAct2Mission(sim, mission) {
  if (!acceptAct2Mission(sim, mission)) return null;
  return playStoryToEnd(sim, { driveStep: driveAct2Step });
}
