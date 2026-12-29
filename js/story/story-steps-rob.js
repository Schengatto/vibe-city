function storyGaragesLeft(step, { emptied }) {
  return step.places.filter(placeKey => !emptied.includes(placeKey));
}

function aimStoryRob(step, state) {
  state.targetPlace = storyNearestPlaceFromPlayer(storyGaragesLeft(step, state));
}

function emptyStoryGarage(step, mission) {
  const state = mission.stepState;
  state.needKey = null;
  const radius = storyReachRadius(step);
  const place = storyGaragesLeft(step, state).find(placeKey => isStoryPlayerNear(placeKey, radius));
  if (!place || !storyReachArrived({ ...step, place }, mission, radius)) return;
  state.emptied.push(place);
  if (state.alarmFrame === null) state.alarmFrame = matchElapsedFrames + step.clock * STORY_TICKS_PER_SECOND;
  aimStoryRob(step, state);
}

registerStoryStep('rob', {
  start(step, { stepState }) {
    Object.assign(stepState, { emptied: [], alarmFrame: null });
    aimStoryRob(step, stepState);
  },
  tick(step, mission) {
    emptyStoryGarage(step, mission);
    const { alarmFrame } = mission.stepState;
    if (storyGaragesLeft(step, mission.stepState).length === 0) return { done: true };
    const isAlarmDue = alarmFrame !== null && matchElapsedFrames >= alarmFrame;
    return isAlarmDue ? { failKey: 'story.fail.alarm' } : null;
  },
  target: (step, { stepState }) => stepState.targetPlace,
  line(step, { stepState }) {
    if (stepState.needKey) return t(stepState.needKey);
    if (stepState.alarmFrame === null) return t(step.line);
    const seconds = storyWholeSeconds(stepState.alarmFrame - matchElapsedFrames);
    return t('story.line.rob', { done: stepState.emptied.length, total: step.places.length, seconds });
  },
});
