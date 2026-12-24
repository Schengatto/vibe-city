registerStoryStep('escape', {
  start(step) {
    spawnStoryGunmen(step.gunmen || 0, player.x, player.y);
  },
  tick(step) {
    const place = storyPlace(step.place);
    return dist(player.x, player.y, place.x, place.y) < storyReachRadius(step) ? { done: true } : null;
  },
  target: step => storyPlace(step.place),
});
