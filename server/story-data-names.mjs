const listOf = value => (Array.isArray(value) ? value : []);
export const present = values => values.filter(value => value !== undefined && value !== null);

const variantsOf = step => [step, ...Object.values(step.byChoice || {})];
export const stepVariants = mission => mission.steps.flatMap(variantsOf);
const peopleOf = ({ props = {} }) => [...present([props.person]), ...listOf(props.people)];

function placeKeysOfStep(step) {
  const { props = {} } = step;
  const spots = [...listOf(step.crates), ...listOf(step.finds), ...listOf(step.options), ...peopleOf(step), ...present([props.vehicle])];
  const guestSpots = listOf(step.guests).flatMap(guest => [guest.pickup, guest.stop]);
  return present([
    step.place, step.from, ...spots.map(spot => spot.place), ...guestSpots, ...listOf(step.places),
    ...listOf(props.fires), ...listOf(props.vehicle?.otherPlaces), ...listOf(step.vehicles),
  ]);
}

function vehicleKeysOfStep(step) {
  const { props = {} } = step;
  return present([step.vehicle, step.target, step.car, props.vehicle?.vehicle, ...listOf(step.vehicles), ...listOf(step.finds).map(find => find.vehicle)]);
}

function textKeysOfStep(step) {
  const speakers = present([step.who, ...peopleOf(step).map(person => person.who)]);
  return present([step.line, step.text, step.hitLine, ...speakers.map(who => `story.who.${who}`)]);
}

export const placeKeysOf = mission => [mission.trigger.place, ...stepVariants(mission).flatMap(placeKeysOfStep)];
export const vehicleKeysOf = mission => [...present([mission.trigger.vehicle]), ...stepVariants(mission).flatMap(vehicleKeysOfStep)];
export const textKeysOf = mission => [
  `story.${mission.key}.title`, `story.${mission.key}.offer`,
  ...present([mission.trigger.who]).map(who => `story.who.${who}`), ...stepVariants(mission).flatMap(textKeysOfStep),
];
export const missingFrom = (keys, table) => [...new Set(keys)].filter(key => !(key in table));
