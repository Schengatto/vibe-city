const STORY_FIND_RADIUS = 60;
const STORY_SEARCH_HOT_DISTANCE = 250;
const STORY_SEARCH_COLD_DISTANCE = 600;

function storyDistanceToPlace(placeKey) {
  const place = storyPlace(placeKey);
  return dist(player.x, player.y, place.x, place.y);
}

function isStorySearchOutside(step) {
  return storyDistanceToPlace(step.place) >= step.radius;
}

function storySearchHintKey({ findsLeft }) {
  const nearest = Math.min(...findsLeft.map(find => storyDistanceToPlace(find.place)));
  if (nearest > STORY_SEARCH_COLD_DISTANCE) return 'story.search.cold';
  return nearest < STORY_SEARCH_HOT_DISTANCE ? 'story.search.hot' : 'story.search.warm';
}

function storySearchLine(step, { stepState }) {
  if (stepState.findsLeft.length === 0) return t('story.need.clearSpot');
  const total = step.finds.length;
  const count = t('story.search.count', { count: total - stepState.findsLeft.length, total });
  return isStorySearchOutside(step) ? `${t(step.line)}. ${count}` : `${count}. ${t(storySearchHintKey(stepState))}`;
}

registerStoryStep('search', {
  start(step, { stepState }) {
    stepState.findsLeft = [...step.finds];
    step.finds.filter(find => find.vehicle)
      .forEach(find => stepState.pendingProps.push(() => spawnStoryVehicle(find.vehicle, find.place)));
  },
  tick(step, { stepState }) {
    stepState.findsLeft = stepState.findsLeft.filter(find => storyDistanceToPlace(find.place) >= STORY_FIND_RADIUS);
    return stepState.findsLeft.length === 0 ? { done: true } : null;
  },
  target: step => isStorySearchOutside(step) ? storyPlace(step.place) : null,
  line: storySearchLine,
});
