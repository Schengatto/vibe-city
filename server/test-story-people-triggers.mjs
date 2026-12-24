import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run, tick } = sim;
const atSal = offsetX => run(`putPlayerAtPlace('sal', ${offsetX})`);
const check = () => run('tickStoryTriggers()');
const salCount = () => run("peds.filter(ped => ped.who === 'sal' && ped.storyOwned).length");
const offerOpen = () => run('storyOffer !== null');
const startAfterMissionOne = () => { sim.reset(); run('storyProgress = markStoryDone(emptyStoryProgress(), 1)'); };
const addBlocker = () => run("globalThis.blocker = placeTestCar('sal'); blocker.runVehicle = true; blocker.angle = 0")

console.log('1) a person appears within 1400 px and leaves beyond 2000 px');
{
  sim.reset();
  atSal(0); check();
  ok(salCount() === 0 && run("storyTriggerSpots().every(spot => spot.type === 'phone')"), 'nothing is created at boot and a new game has no person trigger');
  startAfterMissionOne();
  atSal(-1401); check();
  ok(salCount() === 0, 'no Sal at 1401 px');
  atSal(-1399); check();
  ok(salCount() === 1, 'Sal appears at 1399 px');
  ok(run("peds.find(ped => ped.who === 'sal').role === 'story'"), 'Sal stands still as a story person');
  atSal(-1999); check();
  ok(salCount() === 1, 'Sal stays at 1999 px');
  atSal(-2001); check();
  ok(salCount() === 0 && run("peds.every(ped => !ped.storyOwned)"), 'Sal is removed past 2000 px');
  atSal(-1399); check();
  ok(salCount() === 1, 'Sal appears again when the player comes back');
}

console.log('2) a spawn draws no random number');
{
  startAfterMissionOne();
  const before = run('random.state()');
  atSal(-1000); check();
  ok(salCount() === 1 && run('random.state()') === before, 'the stream of the simulation is untouched by the spawn');
}

console.log('3) a blocked spot');
{
  startAfterMissionOne(); addBlocker();
  atSal(-300); check(); check();
  ok(salCount() === 0, 'no Sal while a car stands on his spot');
  run('blocker.x += 400');
  check();
  ok(salCount() === 1, 'Sal appears once the car is moved');
}

console.log('4) knocked out and population cleaning');
{
  startAfterMissionOne();
  atSal(-500); check();
  tick(600);
  ok(salCount() === 1, 'population cleaning for 600 ticks keeps Sal');
  run("peds.find(ped => ped.who === 'sal').ko = true");
  atSal(-500); check();
  ok(salCount() === 0 && !run('storyHasTriggerEntity(2)'), 'a knocked-out Sal is no longer a trigger');
  atSal(-800); check(); atSal(-899); check();
  ok(!run("peds.some(ped => ped.who === 'sal' && ped.storyOwned)"), 'he does not come back within 899 px');
  atSal(-901); check(); atSal(-800); check();
  ok(salCount() === 1, 'he is back after the player was more than 900 px away');
}

console.log('5) the offer');
{
  startAfterMissionOne();
  atSal(-100); check(); atSal(33); check();
  ok(!offerOpen(), 'no offer at 33 px');
  atSal(31); check();
  ok(offerOpen() && run('storyOffer.def.id === 2 && storyOffer.car === null'), 'the offer opens within 32 px on foot');
  ok(run("$('#phoneCallTitle').textContent") === 'Sal' && run("$('#phoneCallPrimary').textContent") === 'Accept', 'the panel shows Sal with accept and decline');
  atSal(121); check();
  ok(!offerOpen(), 'an offer is declined beyond 120 px');
  atSal(10); check();
  ok(offerOpen(), 'an offer again after the player was 121 px away');
  run('declineStoryOffer()');
  ok(run('storyBlockedSpot.id === 2') && !offerOpen(), 'a decline blocks the same spot');
  startAfterMissionOne();
  atSal(-100); check(); atSal(31); check();
  ok(offerOpen(), 'the offer is open again after a reset');
  run("peds.find(ped => ped.who === 'sal').ko = true"); check();
  ok(!offerOpen(), 'the offer closes when Sal is knocked out');
}

console.log('6) a vehicle declines the offer');
{
  startAfterMissionOne();
  atSal(-100); check(); atSal(0); check();
  ok(offerOpen(), 'the offer is open');
  run("seatTestPlayerIn(placeTestCar('sal'))"); check();
  ok(!offerOpen() && run("$('#phoneCall').classes.has('hidden')"), 'getting into a vehicle declines the open offer and closes the panel');
  run('player.car.driver = null; player.car = null');
  startAfterMissionOne();
  atSal(-100); check(); run("seatTestPlayerIn(placeTestCar('sal'))"); atSal(0); run('player.car.x = player.x; player.car.y = player.y');
  check();
  ok(!offerOpen(), 'no person offer is opened from a vehicle');
  run('player.car.driver = null; player.car = null');
}

console.log('7) stars, accept and clean exits');
{
  startAfterMissionOne();
  atSal(-100); check(); atSal(0); run('wanted = 1');
  const toasts = () => sim.calls('toast').filter(args => args[0] === run("t('story.wantedFirst')")).length;
  const before = toasts();
  check(); check();
  ok(!offerOpen() && toasts() === before + 1, 'with stars: one toast and no offer');
  run('wanted = 0'); atSal(-300); check(); atSal(0); check();
  ok(offerOpen(), 'with no stars the offer opens again after walking away');
  run('acceptStoryOffer()');
  ok(run('isStoryActive() && storyMission.def.id === 2'), 'accepting starts mission 2');
  ok(run('Object.keys(storyTriggerEntities).length === 0') && salCount() === 0, 'no trigger person or car stays during a mission');
  run('quitStory()');
  startAfterMissionOne();
  atSal(-100); check(); atSal(0); check(); run('missionsOn = false; quitStory()');
  ok(!offerOpen() && run('missionsOn === false') && run('Object.keys(storyTriggerEntities).length === 0') && salCount() === 0, 'quitStory closes the offer and removes the trigger people');
  run('missionsOn = true');
  startAfterMissionOne();
  atSal(-100); check();
  run('started = false'); check(); run('started = true');
  ok(salCount() === 0 && run('Object.keys(storyTriggerEntities).length === 0'), 'a match end removes the trigger people');
}

console.log('8) the daily ring and the booth ring');
{
  sim.reset();
  const starts = () => sim.calls('playPhoneRing').length;
  const stops = () => sim.calls('stopPhoneRing').length;
  run("putPlayerAtPlace('spawnPhone', 300)");
  run("phoneRing = { phase: 'ringing', dueAt: 0, ringEndsAt: 1e15 }");
  const before = starts();
  check();
  ok(run('storyRingSpotId === 1') && starts() === before && !run('storyRingStopper'), 'during the daily ring the booth shakes and makes no sound');
  run('phoneRing = PHONE_RING_IDLE'); check();
  ok(starts() === before + 1 && !!run('storyRingStopper'), 'the booth sound starts when the daily ring ends');
  const stopsBefore = stops();
  run("phoneRing = { phase: 'ringing', dueAt: 0, ringEndsAt: 1e15 }"); check();
  ok(stops() === stopsBefore + 1 && run('storyRingSpotId === 1') && !run('storyRingStopper'), 'a daily ring that starts over a ringing booth silences the booth sound only');
  run('phoneRing = PHONE_RING_IDLE; storyStopRing()');
  sim.reset();
}

finish();
