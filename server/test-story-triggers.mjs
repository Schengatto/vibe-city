import { createChecker } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
import { createStorySim } from './story-test-kit.mjs';
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run, tick } = sim;
const at = offsetX => run(`putPlayerAtPlace('spawnPhone', ${offsetX})`);
const check = () => run('tickStoryTriggers()');
const offerOpen = () => run('storyOffer !== null');
const panelHidden = () => sim.panel().has('hidden');
const ringStarts = () => sim.calls('playPhoneRing').length;
const ringStops = () => sim.calls('stopPhoneRing').length;
const wantedToasts = () => sim.calls('toast').filter(args => args[0] === run("t('story.wantedFirst')")).length;
const noOfferWhen = (setup, undo, message) => {
  sim.reset(); setup(); at(0); check(); check();
  ok(!offerOpen(), message);
  undo();
};
const none = () => {};

console.log('1) a new game shows one trigger');
{
  sim.reset();
  const spots = run('storyTriggerSpots().map(spot => `${spot.id}:${spot.type}:${spot.x}:${spot.y}`)');
  ok(spots.length === 1 && spots[0] === run('`1:phone:${STORY_PLACES.spawnPhone.x}:${STORY_PLACES.spawnPhone.y}`'), 'exactly one trigger, the phone at spawnPhone');
  ok(run('isStoryBusy() === false && isStoryActive() === false'), 'idle: not busy, no mission');
}

console.log('2) the offer opens on foot and the phone key does nothing');
{
  sim.reset(); at(0); check();
  ok(offerOpen() && run('storyOffer.def.id === 1 && storyOffer.car === null && storyOffer.acceptFrame === 0 && storyOffer.savedMissionsOn === null'), 'within 24 px on foot the offer opens with its fields');
  ok(run('isStoryBusy() && !isStoryActive()'), 'an open offer is busy but not a running mission');
  ok(!panelHidden() && run("$('#phoneCallTitle').textContent") === 'Iris', 'the panel shows the offer from Iris');
  run('togglePhoneCall()');
  ok(offerOpen() && !panelHidden() && run("$('#phoneCallPrimary').textContent") === 'Accept', 'togglePhoneCall with an offer open does nothing');
  sim.reset(); at(25); check();
  ok(!offerOpen(), 'at 25 px there is no offer');
}

console.log('3) no offer when the player is not ready');
{
  noOfferWhen(() => run("seatTestPlayerIn(placeTestCar('spawnPhone'))"), () => run('player.car = null'), 'no offer in a car');
  noOfferWhen(() => run('downT = 5'), () => run('downT = 0'), 'no offer when down');
  noOfferWhen(() => run('player.fallT = 30'), () => run('player.fallT = 0'), 'no offer when fallen');
  noOfferWhen(() => run("phoneRing = { phase: 'call', dueAt: 0, ringEndsAt: 1e12 }"), none, 'no offer during a daily call');
  noOfferWhen(() => run("phoneRing = { phase: 'busy', dueAt: 0, ringEndsAt: 1e12 }"), none, 'no offer while the daily phone is busy');
  noOfferWhen(() => run("phoneRing = PHONE_RING_IDLE; phoneFetch = { car: { x: 0, y: 0 } }"), () => run('phoneFetch = null'), 'no offer during a daily fetch');
  noOfferWhen(() => run('runConfig = {}'), () => run('runConfig = null'), 'no offer with a run config');
  noOfferWhen(() => run('survivalRun = {}'), () => run('survivalRun = null'), 'no offer in a survival run');
  run("phoneRing = PHONE_RING_IDLE");
}

console.log('4) wanted: one toast per approach');
{
  sim.reset(); run('wanted = 2'); at(0);
  const before = wantedToasts();
  check(); check(); check();
  ok(wantedToasts() === before + 1 && !offerOpen(), 'wanted: one toast and no offer');
  run('wanted = 0'); check();
  ok(!offerOpen(), 'the trigger stays closed until the player walks away');
  at(121); check(); at(0); run('wanted = 2'); check();
  ok(wantedToasts() === before + 2 && !offerOpen(), 'a new approach gives a new toast');
  run('wanted = 0'); at(121); check(); at(0); check();
  ok(offerOpen(), 'with no stars the offer opens');
}

console.log('5) decline and offer again');
{
  sim.reset(); at(0); check();
  run('declineStoryOffer()');
  ok(!offerOpen() && panelHidden() && !run('isStoryBusy()'), 'decline closes the offer and the panel');
  check();
  ok(!offerOpen(), 'no offer right after a decline');
  at(100); check(); at(10); check();
  ok(!offerOpen(), 'no offer after walking only 100 px');
  at(121); check(); at(10); check();
  ok(offerOpen(), 'an offer after 121 px');
  at(121); check();
  ok(!offerOpen() && panelHidden(), 'an offer is declined when the player is more than 120 px away');
  at(0); check(); run('downT = 3'); check(); run('downT = 0');
  ok(!offerOpen() && panelHidden(), 'an offer is declined when the player goes down');
}

console.log('6) the ring');
{
  sim.reset(); at(499); const starts = ringStarts(), stops = ringStops();
  check(); check();
  ok(ringStarts() === starts + 1 && run('storyRingSpotId === 1'), 'the booth rings at 499 px, once');
  at(501); check();
  ok(ringStops() === stops + 1 && run('storyRingSpotId === 0'), 'the ring stops at 501 px');
  at(300); check(); at(0); check();
  ok(offerOpen() && ringStops() === stops + 2, 'an open offer stops the ring');
  run('declineStoryOffer()'); at(300); check(); const rung = ringStarts();
  run('started = false; tickStoryTriggers()');
  ok(ringStops() === stops + 3 && !run('storyRingStopper') && ringStarts() === rung, 'the match ending stops the ring');
  run('started = true'); at(300); check(); run('quitStory()');
  ok(!run('storyRingStopper'), 'quitStory stops the ring');
  at(300); check(); sim.startMission([{ type: 'say', who: 'iris', text: 'story.firstRing.say3', line: 'story.firstRing.line3' }]);
  ok(!run('storyRingStopper'), 'a running mission stops the ring');
  sim.reset();
}

console.log('7) quit, accept and jobs');
{
  sim.reset(); at(0); check(); run('quitStory()');
  ok(!offerOpen() && panelHidden() && run('storyProgress.done.length === 0'), 'quitStory closes an open offer without side effects');
  at(0); check(); run("taxi.phase = 'pickup'");
  run('declineStoryOffer()');
  ok(run("taxi.phase") === 'pickup', 'a declined offer leaves the taxi job running');
  at(121); check(); at(0); check();
  run('acceptStoryOffer()');
  ok(run('isStoryActive() && missionsOn === false && storyOffer === null') && run('taxi.phase') === 'idle' && panelHidden(), 'accepting starts the mission, stops the jobs and closes the offer');
  run('quitStory()');
  ok(run('missionsOn === true'), 'the job switch comes back after the mission');
}

console.log('8) a daily ring is stopped by a story call');
{
  sim.reset(); at(0);
  run("phoneRingStopper = () => recordStubCall('stopDailyRing', []); phoneRing = { phase: 'ringing', dueAt: 0, ringEndsAt: 1e12 }");
  tick(3);
  ok(offerOpen() && run('phoneRing.phase') === 'waiting' && sim.calls('stopDailyRing').length === 1, 'the offer stops the daily ring');
  run('declineStoryOffer()');
}

console.log('9) no random draw caused by the story');
{
  const drawState = story => {
    const plain = story ? createUiSim() : createStorySim({ loadStory: false });
    plain.run('random.reset(4242); fxRandom.reset(99); started = true;');
    plain.putPlayer(5988, 3408);
    plain.tick(600);
    return plain.run('random.state() + ":" + fxRandom.state()');
  };
  ok(drawState(true) === drawState(false), 'the same random state after 600 ticks with and without the story files');
}

console.log('10) the booth');
{
  sim.reset();
  run('camX = 5900; camY = 3200; vw = 800; vh = 600; var boothDraws = 0, sinCalls = 0, realBooth = drawStoryBooth, realSin = Math.sin;');
  run('drawStoryBooth = spot => { boothDraws++; realBooth(spot); }; Math.sin = value => { sinCalls++; return realSin(value); };');
  at(600); check(); run('drawStoryWorld()');
  ok(run('boothDraws') === 1 && run('sinCalls') === 0, 'the phone is drawn as a booth, still when no ring is near');
  at(300); check(); run('drawStoryWorld()');
  ok(run('sinCalls') > 0, 'a ringing booth shakes');
  run('sinCalls = 0; camX = 0; camY = 0; vw = 400; vh = 300; drawStoryWorld()');
  ok(run('sinCalls') === 0, 'a booth out of view is not drawn');
  run('camX = 5900; camY = 3200; vw = 800; vh = 600; boothDraws = 0');
  sim.startMission([{ type: 'say', who: 'iris', text: 'story.firstRing.say3', line: 'story.firstRing.line3' }]);
  run('drawStoryWorld()');
  ok(run('boothDraws') === 0, 'no booth during a mission');
  run('Math.sin = realSin; drawStoryBooth = realBooth; camX = 0; camY = 0; vw = 800; vh = 600');
  sim.reset();
}

finish();
