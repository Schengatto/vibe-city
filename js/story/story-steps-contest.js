const STORY_CONTEST_GUNMEN_DISTANCE = 1500;

function storyCrateDeadline(state, crate) {
  return state.startFrame + crate.ticks;
}

function nextStoryCrate({ cratesLeft }) {
  return cratesLeft.reduce((next, crate) => !next || crate.ticks < next.ticks ? crate : next, null);
}

function storyCrateInRange({ cratesLeft }, radius) {
  return cratesLeft.find(crate => {
    const place = storyPlace(crate.place);
    return dist(player.x, player.y, place.x, place.y) < radius;
  });
}

function takeStoryCrate(mission) {
  const state = mission.stepState;
  const radius = storyReachRadius(mission.step);
  const crate = storyCrateInRange(state, radius);
  state.needKey = null;
  if (!crate || !storyReachArrived(crate, mission, radius)) return;
  state.cratesLeft = state.cratesLeft.filter(other => other !== crate);
}

function postStoryContestGunmen(step, state) {
  const missing = (step.gunmen || 0) - state.gunmen.length;
  if (missing === 0) return;
  const guarded = storyPlace(step.crates.at(-1).place);
  if (dist(player.x, player.y, guarded.x, guarded.y) > STORY_CONTEST_GUNMEN_DISTANCE) return;
  state.gunmen.push(...spawnStoryGunmen(missing, guarded.x, guarded.y, state.gunmen));
}

function standDownStoryGunman(gunman) {
  delete gunman.storyHome;
  releaseStoryActorNow('people', gunman);
}

registerStoryStep('contest', {
  start(step, { stepState }) {
    Object.assign(stepState, { startFrame: matchElapsedFrames, cratesLeft: [...step.crates], gunmen: [] });
  },
  tick(step, mission) {
    const state = mission.stepState;
    postStoryContestGunmen(step, state);
    takeStoryCrate(mission);
    if (state.cratesLeft.length === 0) return { done: true };
    const limitPassed = matchElapsedFrames >= storyCrateDeadline(state, nextStoryCrate(state));
    return limitPassed ? { failKey: 'story.fail.rivals' } : null;
  },
  stop(step, { stepState }) {
    stepState.gunmen.splice(0).forEach(standDownStoryGunman);
  },
  target: (step, { stepState }) => storyPlace(nextStoryCrate(stepState).place),
  line: (step, { stepState }) => stepState.needKey ? t(stepState.needKey) : `${t(step.line)}. ${t('story.contest', {
    taken: step.crates.length - stepState.cratesLeft.length, total: step.crates.length,
    time: storyClockText(storyCrateDeadline(stepState, nextStoryCrate(stepState))),
  })}`,
});
