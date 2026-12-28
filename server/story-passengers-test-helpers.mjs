import { createRequire } from 'node:module';
import { createRuntimeSim, SAY_IRIS } from './story-runtime-test-helpers.mjs';

const { STORY_MISSIONS } = createRequire(import.meta.url)('../js/story/story-missions.js');
export const GUEST_STEP = STORY_MISSIONS.find(mission => mission.id === 27).steps[0];
export const [ONE, TWO, THREE] = GUEST_STEP.guests;

const PASSENGER_HELPERS = `
  var GUEST_IDS = ${JSON.stringify(GUEST_STEP.guests.map(guest => guest.id))};
  var guestStatuses = () => GUEST_IDS.map(id => storyMission.stepState.guests[id]).join();
  var guestPeople = id => peds.filter(person => person.who === id);
  var targetKey = () => Object.keys(STORY_PLACES).find(key => STORY_PLACES[key] === storyMissionTarget());
  var seatInStreetCar = (maker = car => car) => {
    const car = maker(makeParked(player.x, player.y, 0));
    cars.push(car);
    seatTestPlayerIn(car);
    return car;
  };
  var leaveTheCar = () => { player.car.driver = null; player.car.role = 'parked'; player.car = null; };
  var standAt = (placeKey, offsetX = 0) => {
    putPlayerAtPlace(placeKey, offsetX);
    if (!player.car) return;
    player.car.x = player.x; player.car.y = player.y; player.car.speed = 0;
  };
  var tickTimes = count => { for (let tick = 0; tick < count && storyMission; tick++) tickStory(); };
  var visit = placeKey => { standAt(placeKey); tickStory(); };
`;

export function createPassengerSim() {
  const sim = createRuntimeSim();
  sim.run(PASSENGER_HELPERS);
  sim.startGuests = ({ fields = {}, inCar = true, beforeStart = '' } = {}) => {
    sim.reset();
    sim.run(`putPlayerAtPlace('lambertiLobby'); ${beforeStart}`);
    sim.startMission([{ ...GUEST_STEP, ...fields }, SAY_IRIS]);
    if (inCar) sim.run('seatInStreetCar()');
  };
  sim.visit = (...places) => places.forEach(place => sim.run(`visit('${place}')`));
  sim.isActive = () => sim.run('isStoryActive()');
  sim.statuses = () => sim.run('guestStatuses()');
  sim.line = () => sim.run('storyMissionLine()');
  return sim;
}
