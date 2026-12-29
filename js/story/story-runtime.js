let storyProgress = emptyStoryProgress();
let storyMission = null;
const STORY_STEPS = {};
const STORY_END_JOB_DELAY = 360;

function isStoryAvailable() {
  return !!(started && !netActive() && !runConfig && !survivalRun && IS_ISLAND && !ACTIVE_ARENA_ID);
}

function isStoryActive() {
  return storyMission !== null;
}

function isStoryBusy() {
  return isStoryActive() || (typeof storyOffer !== 'undefined' && storyOffer !== null);
}

function registerStoryStep(type, handler) {
  STORY_STEPS[type] = handler;
}

function storyStepHandler(mission) {
  return STORY_STEPS[mission.step.type];
}

function storyMissionLine() {
  if (!storyMission) return '';
  const modifierLine = storyModifierLine(storyMission);
  if (modifierLine) return modifierLine;
  const handler = storyStepHandler(storyMission);
  return handler.line ? handler.line(storyMission.step, storyMission) : t(storyMission.step.line);
}

function storyMissionTarget() {
  if (!storyMission) return null;
  const handler = storyStepHandler(storyMission);
  return handler.target ? handler.target(storyMission.step, storyMission) : null;
}

function storyDeadlineFor(step) {
  if (step.seconds) return matchElapsedFrames + step.seconds * STORY_TICKS_PER_SECOND;
  if (!step.slack || !step.place) return null;
  const goal = storyPlace(step.place);
  const roadPixels = storyRoadDistance(storyRouteTo(goal.x, goal.y), player.x, player.y);
  return matchElapsedFrames + storyTimeLimitTicks(roadPixels, step.slack);
}

function storyStepFor(mission, index) {
  const step = mission.def.steps[index];
  if (!step.byChoice) return step;
  const names = Object.keys(step.byChoice);
  const chosen = [mission.choice?.id, storyChoice('ally')].find(id => names.includes(id)) || names[0];
  return { ...step, ...step.byChoice[chosen] };
}

function storyEnterStep(mission, index, keptPeople = []) {
  const step = storyStepFor(mission, index);
  mission.stepIndex = index;
  mission.step = step;
  mission.stepState = { pendingProps: storyPropSpawners(step), propPeople: [...keptPeople] };
  mission.deadlineFrame = null;
  const handler = STORY_STEPS[step.type];
  if (!handler) { endStoryMission('abandoned'); return; }
  mission.deadlineFrame = storyDeadlineFor(step);
  spawnStoryProps(mission);
  const stepCar = step.vehicle ? mission.vehicles[step.vehicle] : null;
  mission.damageBase = stepCar ? stepCar.health : null;
  if (handler.start) handler.start(step, mission);
  if (storyMission === mission) storyStartModifiers(mission);
}

function storyStopStep(mission) {
  const handler = mission.step && STORY_STEPS[mission.step.type];
  if (handler && handler.stop) handler.stop(mission.step, mission);
}

function storyHandOnPeople(mission) {
  if (mission.step.keepProps) return mission.stepState.propPeople;
  removeStoryPropPeople(mission);
  return [];
}

function storyAdvance(mission) {
  const next = mission.stepIndex + 1;
  if (next >= mission.def.steps.length) { endStoryMission('passed'); return; }
  storyStopStep(mission);
  storyLeaveModifiers(mission, storyStepFor(mission, next));
  storyEnterStep(mission, next, storyHandOnPeople(mission));
}

function startStoryMission(def, triggerCar = null) {
  if (!isStoryAvailable() || isStoryActive()) return false;
  if (typeof hideStoryCard === 'function') hideStoryCard();
  storyResetTriggers();
  saveGame();
  cancelFreePlayJobs();
  storyMission = {
    def, stepIndex: -1, step: null, stepState: null, deadlineFrame: null, vehicles: {},
    actors: { cars: [], people: [], fires: [] }, damageBase: null, savedMissionsOn: missionsOn, giftedStars: 0, ownStars: 0,
    hitCount: 0, lastHitFrame: null, choice: null, coverBlown: false,
  };
  missionsOn = false;
  if (triggerCar) storyAdoptTriggerCar(def, triggerCar);
  storyEnterStep(storyMission, 0);
  return true;
}

function storyAdoptTriggerCar(def, car) {
  car.storyOwned = true;
  if (def.trigger && def.trigger.vehicle) car.storyVehicleKey = def.trigger.vehicle;
  if (!storyMission.actors.cars.includes(car)) storyMission.actors.cars.push(car);
  if (def.trigger && def.trigger.vehicle) storyMission.vehicles[def.trigger.vehicle] = car;
}

function storyPayReward(def) {
  cash += def.reward;
  if (def.reward > 0) { updateCash(); sfx.coin(); }
  return def.reward;
}

function endStoryMission(outcome, reasonKey = null) {
  const mission = storyMission;
  if (!mission) return;
  storyStopStep(mission);
  if (typeof closeStoryPanel === 'function') closeStoryPanel();
  releaseStoryActors(mission);
  missionsOn = mission.savedMissionsOn;
  storyMission = null;
  const passed = outcome === 'passed';
  const firstTime = passed && !storyProgress.done.includes(mission.def.id);
  const reward = firstTime ? storyPayReward(mission.def) : 0;
  if (passed) storyProgress = markStoryDone(storyProgress, mission.def.id, mission.choice);
  if (outcome === 'quit') return;
  storyArmPlayerJob(STORY_END_JOB_DELAY);
  if (downT <= 0) saveGame();
  const actComplete = firstTime && !mission.def.optional && isStoryActComplete(storyProgress, mission.def.act);
  gameEvents.emit('story:end', { def: mission.def, outcome, reasonKey, reward, done: storyProgress.done.length, actComplete });
}

function quitStory() {
  storyResetTriggers();
  storyForgetLostSpots();
  if (typeof hideStoryCard === 'function') hideStoryCard();
  const wasActive = isStoryActive();
  endStoryMission('quit');
  return wasActive;
}

function tickStory() {
  const mission = storyMission;
  storyRecoverLostSpots();
  if (!mission) { tickStoryTriggers(); return; }
  storyForgetLostGift(mission);
  const failKey = storyFailureKey(mission) || storyTickModifiers(mission);
  if (failKey) { endStoryMission('failed', failKey); return; }
  if (mission.stepState.pendingProps.length > 0) spawnStoryProps(mission);
  const result = storyStepHandler(mission).tick(mission.step, mission);
  if (!result || storyMission !== mission) return;
  if (result.failKey) { endStoryMission('failed', result.failKey); return; }
  if (result.done && mission.stepState.pendingProps.length === 0) storyAdvance(mission);
}
