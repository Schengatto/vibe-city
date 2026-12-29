function blowStoryCover(mission, stars) {
  if (mission.coverBlown) return;
  mission.coverBlown = true;
  raiseStoryWanted(stars);
}

function storyCheckCoverImpact(mission, impact) {
  const { disguise } = mission.step;
  if (disguise && impact >= disguise.impact) blowStoryCover(mission, disguise.stars);
}

registerStoryModifier('disguise', {
  tick({ stars }, mission) {
    if (player.car !== storyVehicle(mission.step.vehicle) || wanted > 0) blowStoryCover(mission, stars);
    return null;
  },
  line: (disguise, { coverBlown }) => (coverBlown && wanted > 0 ? t('story.line.coverBlown') : null),
});
