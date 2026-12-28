const STORY_CHOICE_TICKS = 60;
const STORY_CHOICE_NEAR_TICKS = 300;
const STORY_CHOICE_GUNMEN = 3;

function storyChoiceStepOf(mission, key) {
  return mission.steps.find(step => step.type === 'choose' && step.key === key);
}

function storyChoice(key) {
  if (storyProgress.choices[key]) return storyProgress.choices[key];
  const holder = STORY_MISSIONS.find(mission => storyChoiceStepOf(mission, key));
  if (!holder || !storyProgress.done.includes(holder.id)) return null;
  return storyChoiceStepOf(holder, key).options[0].id;
}

function storyChoiceOptionHere(step) {
  return step.options.find(option => storyDistanceToPlace(option.place) < STORY_FOOT_RADIUS);
}

function storyChoiceTicksNeeded({ slowOption }) {
  return slowOption ? STORY_CHOICE_NEAR_TICKS : STORY_CHOICE_TICKS;
}

function countStoryChoice(step, state) {
  const option = storyChoiceOptionHere(step);
  if (option !== state.slowOption) state.slowOption = null;
  state.needKey = option && player.car ? 'story.need.foot' : null;
  const standing = !player.car && option ? option : null;
  state.ticks = standing && standing === state.standing ? state.ticks + 1 : Number(!!standing);
  state.standing = standing;
  return standing && state.ticks >= storyChoiceTicksNeeded(state) ? standing : null;
}

function postStoryChoiceGunmen(step, { gunmen }) {
  const missing = STORY_CHOICE_GUNMEN - gunmen.length;
  if (missing === 0) return;
  const table = storyPlace(step.place);
  gunmen.push(...spawnStoryGunmen(missing, table.x, table.y, gunmen));
}

function dismissStoryPerson(person) {
  if (storyAttackerIsDown(person)) releaseStoryActorNow('people', person);
  else storyScareAttacker(person);
}

function takeStoryChoice(step, mission, chosenId) {
  mission.choice = { key: step.key, id: chosenId };
  const { stepState } = mission;
  const isOptionPerson = person => step.options.some(option => option.id === person.who);
  const optionPeople = stepState.propPeople.filter(isOptionPerson);
  stepState.propPeople = stepState.propPeople.filter(person => !isOptionPerson(person));
  removeStoryPropPeople(mission, optionPeople.filter(person => person.who === chosenId));
  optionPeople.filter(person => person.who !== chosenId).forEach(dismissStoryPerson);
}

registerStoryStep('choose', {
  start(step, { stepState }) {
    Object.assign(stepState, { gunmen: [], ticks: 0, standing: null, slowOption: storyChoiceOptionHere(step) });
    postStoryChoiceGunmen(step, stepState);
  },
  tick(step, mission) {
    postStoryChoiceGunmen(step, mission.stepState);
    const option = countStoryChoice(step, mission.stepState);
    if (!option) return null;
    takeStoryChoice(step, mission, option.id);
    return { done: true };
  },
  target: step => storyPlace(step.place),
  line: storyNeedLine,
});
