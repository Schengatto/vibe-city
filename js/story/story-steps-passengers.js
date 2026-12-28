const STORY_APART_FAIL_TICKS = 300;

function storyGuestsIn(step, { guests }, status) {
  return step.guests.filter(guest => guests[guest.id] === status);
}

function isStoryEnemyAboard(step, { guests }, guestId) {
  return step.apart.includes(guestId) && step.apart.some(other => guests[other] === 'riding');
}

function storySpotsOfGuest(step, state, guest) {
  const status = state.guests[guest.id];
  if (status === 'delivered') return [];
  if (status === 'riding') return [{ guest, place: guest.stop, nextStatus: 'delivered' }];
  if (isStoryEnemyAboard(step, state, guest.id)) return [{ guest, place: guest.pickup, nextStatus: null }];
  const isSeatFree = storyGuestsIn(step, state, 'riding').length < step.seats;
  return isSeatFree ? [{ guest, place: guest.pickup, nextStatus: 'riding' }] : [];
}

const storyPassengerSpots = (step, state) => step.guests.flatMap(guest => storySpotsOfGuest(step, state, guest));

function storyPassengerSpotInRange(step, state, radius) {
  return storyPassengerSpots(step, state).find(spot => {
    const place = storyPlace(spot.place);
    return dist(player.x, player.y, place.x, place.y) < radius;
  });
}

function aimStoryPassengers(step, state) {
  const route = storyRouteTo(player.x, player.y);
  const legalPlaces = storyPassengerSpots(step, state).filter(spot => spot.nextStatus).map(spot => storyPlace(spot.place));
  const roads = legalPlaces.map(place => storyRoadDistance(route, place.x, place.y));
  state.targetPlace = legalPlaces[roads.indexOf(Math.min(...roads))] || null;
}

function placeStoryGuests(step, state) {
  storyGuestsIn(step, state, 'waiting').filter(guest => !state.people[guest.id]).forEach(guest => {
    const person = spawnStoryPerson(guest.id, guest.pickup);
    if (person) state.people[guest.id] = person;
  });
}

function hideStoryGuest(person) {
  if (!person) return;
  person.storyHome = { x: person.x, y: person.y };
  releaseStoryActorNow('people', person);
}

function moveStoryGuest(step, state, { guest, nextStatus }) {
  state.guests[guest.id] = nextStatus;
  if (nextStatus === 'riding') hideStoryGuest(state.people[guest.id]);
  aimStoryPassengers(step, state);
}

function holdStoryEnemy(state, isStanding) {
  state.needKey = 'story.line.apart';
  state.apartTicks = isStanding ? state.apartTicks + 1 : 0;
  return state.apartTicks >= STORY_APART_FAIL_TICKS ? { failKey: 'story.fail.met' } : null;
}

registerStoryStep('passengers', {
  start(step, { stepState }) {
    const guests = Object.fromEntries(step.guests.map(guest => [guest.id, 'waiting']));
    Object.assign(stepState, { guests, people: {}, apartTicks: 0 });
    placeStoryGuests(step, stepState);
    aimStoryPassengers(step, stepState);
  },
  tick(step, mission) {
    const state = mission.stepState;
    placeStoryGuests(step, state);
    state.needKey = null;
    const radius = storyReachRadius(step);
    const spot = storyPassengerSpotInRange(step, state, radius);
    const isStanding = !!spot && storyReachArrived({ place: spot.place, anyCar: step.anyCar }, mission, radius);
    if (spot && !spot.nextStatus) return holdStoryEnemy(state, isStanding);
    state.apartTicks = 0;
    if (!isStanding) return null;
    moveStoryGuest(step, state, spot);
    return storyGuestsIn(step, state, 'delivered').length === step.guests.length ? { done: true } : null;
  },
  target: (step, { stepState }) => stepState.targetPlace,
  line(step, { stepState }) {
    if (stepState.needKey) return t(stepState.needKey);
    const done = storyGuestsIn(step, stepState, 'delivered').length;
    return `${t(step.line)}. ${t('story.line.passengers', { done, total: step.guests.length })}`;
  },
});
