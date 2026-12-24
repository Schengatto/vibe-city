import { createChecker, REACH_MILO, SAY_IRIS } from './story-runtime-test-helpers.mjs';
import { createUiSim } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run, tick } = sim;
const panelHidden = () => sim.panel().has('hidden');
const dailyPanel = () => run("showPhoneCallPanel('daily text', { primaryKey: 'phone.accept', secondaryKey: 'phone.decline', primary() {}, secondary() {} }, 0)");
const setRing = phase => run(`phoneRing = { phase: '${phase}', dueAt: 0, ringEndsAt: 1e12 }`);
const typed = () => sim.calls('typePhoneText').at(-1)[1];
const text = selector => run(`$('${selector}').textContent`);

console.log('1) a phase change closes a daily panel and keeps a story panel');
{
  sim.reset();
  setRing('call'); dailyPanel();
  ok(!panelHidden() && text('#phoneCallTitle') === run("t('phone.caller')"), 'the daily panel opens with the dispatcher title');
  run("stepPhoneRing('decline')");
  ok(panelHidden(), 'a phase change of the daily phone closes a daily panel');
  setRing('call');
  const typeMs = run("showStorySpeech('iris', 'Hello Milo')");
  ok(typeMs === 1000, 'showStorySpeech returns the typing time');
  run("stepPhoneRing('decline')");
  ok(!panelHidden(), 'a phase change leaves a story panel open');
  ok(text('#phoneCallTitle') === 'Iris' && run("$('#phoneCallActions').classList.contains('hidden')"), 'the speech panel shows the speaker and hides the buttons');
  ok(sim.calls('typePhoneText').some(args => args[1] === 'Hello Milo' && args[2] === 1000), 'the speech types its text over the typing time');
  run('hidePhoneCallPanel()');
  ok(!panelHidden(), 'a daily hide request does not close the story panel');
  run('hideStoryPanel()');
  ok(panelHidden(), 'hideStoryPanel closes it');
}

console.log('2) the offer panel');
{
  sim.reset();
  run("globalThis.offerClicks = []; showStoryOffer(STORY_MISSIONS[0], () => offerClicks.push('accept'), () => offerClicks.push('decline'))");
  ok(typed() === run("t('story.firstRing.offer')") && text('#phoneCallTitle') === 'Iris', 'the offer shows the mission text from the trigger person');
  ok(!run("$('#phoneCallActions').classList.contains('hidden')") && text('#phoneCallPrimary') === 'Accept' && text('#phoneCallSecondary') === 'Decline', 'accept and decline are shown');
  run('phonePanelActions.primary(); phonePanelActions.secondary()');
  ok(run('offerClicks.join()') === 'accept,decline', 'the buttons call the given handlers');
  run('toggleStoryPhone()');
  ok(text('#phoneCallPrimary') === 'Accept', 'with no mission running the phone key does nothing while an offer is open');
  run('closeStoryPanel()');
  dailyPanel();
  ok(!run("$('#phoneCallActions').classList.contains('hidden')"), 'a daily panel shows its buttons again');
}

console.log('3) the daily phone and the story');
{
  sim.reset();
  run("phoneRingStopper = () => recordStubCall('stopPhoneRing', [])");
  setRing('ringing');
  ok(run('phoneOffer() !== null'), 'a daily mission is offered');
  ok(sim.startMission([REACH_MILO]), 'a mission starts while the daily phone rings');
  tick(1);
  ok(run('phoneRing.phase') === 'waiting' && sim.calls('stopPhoneRing').length === 1, 'the ring stops');
  ok(run('phoneOffer() !== null'), 'the daily mission is still offered, not used up');
  run("phoneRing = { phase: 'waiting', dueAt: 0, ringEndsAt: 0 }");
  const ringsBefore = sim.calls('playPhoneRing').length;
  tick(130);
  ok(run('phoneRing.phase') === 'waiting' && sim.calls('playPhoneRing').length === ringsBefore, 'no daily ring during a mission');
  run("putPlayerAtPlace('spawnPhone', 600)");
  run("endStoryMission('failed', 'story.fail.time')");
  tick(1);
  ok(run('phoneRing.dueAt > phoneNowMs()'), 'the end of the mission schedules the next daily ring');
  run('matchElapsedFrames += 9000');
  tick(70);
  ok(run('phoneRing.phase') === 'ringing' && sim.calls('playPhoneRing').length === ringsBefore + 1, 'the daily phone rings again after the mission');
}

console.log('4) the phone key opens the abandon panel');
{
  sim.reset();
  run("phoneRing = { phase: 'waiting', dueAt: 1e12, ringEndsAt: 0 }");
  sim.startMission([REACH_MILO, SAY_IRIS]);
  run('togglePhoneCall()');
  ok(!panelHidden() && typed() === 'Abandon the mission?', 'the first press opens "Abandon the mission?"');
  ok(text('#phoneCallPrimary') === 'Abandon' && text('#phoneCallSecondary') === 'Back', 'with abandon and back');
  run('togglePhoneCall()');
  ok(panelHidden() && run('storyMission') !== null, 'the second press closes it and the mission goes on');
  run('togglePhoneCall()');
  run('hideStoryPanel()');
  ok(!panelHidden(), 'a speech ending does not close the abandon panel');
  run('phonePanelActions.secondary()');
  ok(panelHidden() && run('storyMission') !== null, 'back closes it');
  run('togglePhoneCall(); phonePanelActions.primary()');
  ok(run('storyMission') === null && run('storyEnds.length') === 1 && run('storyEnds[0].outcome') === 'abandoned', 'abandon ends the mission as abandoned');
  ok(run('storyEnds[0].reasonKey') === 'story.fail.abandoned' && panelHidden(), 'with the abandoned reason and no panel left open');
  run('togglePhoneCall()');
  ok(run('storyMission') === null && sim.calls('toast').length > 0, 'with no mission the key works as before');
}

console.log('5) a mission ending closes its panel');
{
  sim.reset();
  sim.startMission([REACH_MILO]);
  run('togglePhoneCall()');
  run('quitStory()');
  ok(panelHidden(), 'a quit closes the abandon panel');
  sim.startMission([SAY_IRIS]);
  ok(!panelHidden() && text('#phoneCallTitle') === 'Iris', 'a say step opens the speech panel');
  tick(200);
  ok(run('storyMission') === null && panelHidden(), 'the panel closes when the say ends');
}

finish();
