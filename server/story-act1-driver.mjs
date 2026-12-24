const MISSION_RESULT = '({ outcome: storyEnds.at(-1).outcome, reward: storyEnds.at(-1).reward, reasonKey: storyEnds.at(-1).reasonKey, done: storyEnds.at(-1).done })';

export function openPhoneOffer(sim, missionId, maxTicks = 5) {
  const place = sim.run(`STORY_MISSIONS.find(mission => mission.id === ${missionId}).trigger.place`);
  sim.run(`putPlayerAtPlace('${place}')`);
  for (let spent = 0; spent < maxTicks && !sim.run('storyOffer !== null'); spent++) sim.tick(1);
  return sim.run('storyOffer !== null');
}

export function acceptOpenOffer(sim) {
  sim.run('acceptStoryOffer()');
  return sim.run('isStoryActive()');
}

export function playStoryToEnd(sim, maxTicks = 3000) {
  for (let spent = 0; spent < maxTicks && sim.run('isStoryActive()'); spent++) {
    const target = sim.run('storyMissionTarget()');
    if (target) sim.putPlayer(target.x, target.y);
    sim.tick(1);
  }
  if (sim.run('isStoryActive()') || sim.run('storyEnds.length') === 0) return null;
  return sim.run(MISSION_RESULT);
}

export function playPhoneMission(sim, missionId) {
  if (!openPhoneOffer(sim, missionId) || !acceptOpenOffer(sim)) return null;
  return playStoryToEnd(sim);
}
