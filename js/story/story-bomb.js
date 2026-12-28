const STORY_BOMB_AHEAD = 60;

function storyBombAheadBox({ x, y, angle, w, h }) {
  const shift = STORY_BOMB_AHEAD / 2;
  return { x: x + dcos(angle) * shift, y: y + dsin(angle) * shift, angle, w: w + STORY_BOMB_AHEAD, h };
}

function isStoryBombBlocked(vehicle) {
  const box = storyBombAheadBox(vehicle), reach = CAR_REACH + STORY_BOMB_AHEAD;
  const isNear = ({ x, y }) => (x - vehicle.x) * (x - vehicle.x) + (y - vehicle.y) * (y - vehicle.y) <= reach * reach;
  return cars.some(other => other !== vehicle && isNear(other) && carHit(box, other));
}

function armStoryBomb({ arm, armAfter }, bomb, vehicle) {
  if (bomb.armed) return;
  bomb.armed = Math.abs(vehicle.speed) >= arm || matchElapsedFrames - bomb.startFrame >= armAfter;
}

function storyBombSlowTicks({ floor }, slowTicks, vehicle) {
  const isInside = player.car === vehicle;
  if (isInside && Math.abs(vehicle.speed) >= floor) return 0;
  if (isInside && isStoryBombBlocked(vehicle)) return slowTicks;
  return slowTicks + 1;
}

registerStoryModifier('speedBomb', {
  start(value, { stepState }) {
    stepState.bomb = { armed: false, slowTicks: 0, startFrame: matchElapsedFrames };
  },
  tick(value, { step, stepState: { bomb } }) {
    const vehicle = storyVehicle(step.vehicle);
    if (!vehicle) return null;
    armStoryBomb(value, bomb, vehicle);
    if (!bomb.armed) return null;
    bomb.slowTicks = storyBombSlowTicks(value, bomb.slowTicks, vehicle);
    if (bomb.slowTicks < value.grace) return null;
    explodeCar(vehicle);
    return 'story.fail.bomb';
  },
  line({ grace }, { stepState: { bomb } }) {
    if (!bomb.armed) return null;
    if (bomb.slowTicks === 0) return t('story.line.bombArmed');
    return t('story.line.bombSlow', { seconds: storyWholeSeconds(grace - bomb.slowTicks) });
  },
});
