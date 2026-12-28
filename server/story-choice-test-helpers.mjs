import { createRuntimeSim } from './story-runtime-test-helpers.mjs';

const BEFORE_DINNER = [...Array.from({ length: 13 }, (_, index) => index + 1), 14, 15, 16, 17, 18, 19, 20, 21, 22];

const CHOICE_HELPERS = `
  function holdStory(count) {
    const { x, y } = player;
    for (let step = 0; step < count && isStoryActive(); step++) {
      if (!player.car) { player.x = x; player.y = y; }
      player.health = 100;
      update();
    }
  }
  function readyForDinner() {
    storyProgress = cleanStoryProgress({ done: ${JSON.stringify([...new Set(BEFORE_DINNER)])} });
    storyEnds.length = 0;
    putPlayerAtPlace('restaurantQiu', -20);
  }
  function startDinner() {
    readyForDinner();
    startStoryMission(STORY_MISSIONS.find(mission => mission.id === 25));
  }
  function holdUntilStep(index) {
    for (let step = 0; step < 2000 && isStoryActive() && storyMission.stepIndex < index; step++) holdStory(1);
  }
  function standBy(placeKey, offsetX = 20) { putPlayerAtPlace(placeKey, offsetX); }
  function personNamed(who) { return peds.find(person => person.who === who); }
  function tableGunmen() { return peds.filter(person => person.storyHome); }
  function chooseAlly(placeKey) { standBy('restaurantTable', 0); holdStory(1); standBy(placeKey); holdStory(60); }
`;

export function createChoiceSim(options) {
  const sim = createRuntimeSim(options);
  sim.run(CHOICE_HELPERS);
  sim.atChoice = () => {
    sim.reset();
    sim.run('startDinner(); holdUntilStep(1)');
  };
  return sim;
}
