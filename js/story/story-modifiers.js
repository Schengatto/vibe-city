const STORY_MODIFIERS = {};

function registerStoryModifier(field, modifier) {
  STORY_MODIFIERS[field] = modifier;
}

function storyModifiersOf(step) {
  return Object.keys(STORY_MODIFIERS)
    .filter(field => step[field] !== undefined)
    .map(field => ({ value: step[field], modifier: STORY_MODIFIERS[field] }));
}

function storyStartModifiers(mission) {
  storyModifiersOf(mission.step).forEach(({ value, modifier }) => modifier.start?.(value, mission));
}

function storyTickModifiers(mission) {
  for (const { value, modifier } of storyModifiersOf(mission.step)) {
    const failKey = modifier.tick?.(value, mission);
    if (failKey) return failKey;
  }
  return null;
}

function storyLeaveModifiers(mission, nextStep) {
  storyModifiersOf(mission.step).forEach(({ value, modifier }) => modifier.leave?.(value, mission, nextStep));
}

function storyModifierLine(mission) {
  for (const { value, modifier } of storyModifiersOf(mission.step)) {
    const text = modifier.line?.(value, mission);
    if (text) return text;
  }
  return null;
}
