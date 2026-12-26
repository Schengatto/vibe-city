import { createChecker, REACH_MILO } from './story-runtime-test-helpers.mjs';
import { createUiSim, readJsSource } from './story-ui-test-helpers.mjs';
const { ok, finish } = createChecker();
const sim = createUiSim();
const { run } = sim;
const text = selector => run(`$('${selector}').textContent`);
const hidden = () => run("$('#storyCard').classList.contains('hidden')");
const failed = () => run("$('#storyCard').classList.contains('failed')");
const show = result => run(`showStoryCard(${JSON.stringify(result)})`);
const endWith = (outcome, options) => { sim.reset(); sim.startMission([REACH_MILO], options); run(`endStoryMission('${outcome}', 'story.fail.abandoned')`); };
const html = readJsSource('../index.html');
const frame = readJsSource('render/render-frame.js');
const textOf = key => run(`t('${key}')`);

console.log('1) the card content');
{
  show({ passed: true, titleKey: 'story.firstRing.title', reward: 500, done: 3, actComplete: false, act: 1 });
  ok(!hidden() && !failed(), 'a passed mission shows the card');
  ok(text('#storyCardResult') === textOf('story.card.passed') && text('#storyCardTitle') === textOf('story.firstRing.title'), 'the card names the mission and the result');
  ok(text('#storyCardDetail') === run("t('story.card.reward', { reward: 500 })") && text('#storyCardProgress') === run("t('story.card.progress', { done: 3, total: STORY_TOTAL })"), 'the card shows the reward and the story progress');
  ok(text('#storyCardAct') === '', 'no act line when the act is not complete');
  show({ passed: true, titleKey: 'story.firstRing.title', reward: 0, done: 4, actComplete: true, act: 1 });
  ok(text('#storyCardDetail') === '', 'a zero reward leaves the reward line out');
  ok(text('#storyCardAct') === run("t('story.card.act', { act: 1 })"), 'an act complete adds the act line');
  show({ passed: false, titleKey: 'story.firstRing.title', reasonKey: 'story.fail.abandoned', reward: 500, done: 4, actComplete: true, act: 1 });
  ok(failed() && text('#storyCardResult') === textOf('story.card.failed'), 'a failed mission says failed');
  ok(text('#storyCardDetail') === textOf('story.fail.abandoned') && text('#storyCardProgress') === '' && text('#storyCardAct') === '', 'a failed card shows the reason and no progress');
}

console.log('2) hide timer and tap');
{
  show({ passed: true, titleKey: 'story.firstRing.title', reward: 0, done: 1, actComplete: false, act: 1 });
  const timer = run('storyTimers.at(-1)');
  ok(timer.delay === 6000, 'the card hides itself after 6 seconds');
  run('storyTimers.at(-1).callback()');
  ok(hidden(), 'the timer hides the card');
  show({ passed: true, titleKey: 'story.firstRing.title', reward: 0, done: 1, actComplete: false, act: 1 });
  run("$('#storyCard').onclick()");
  ok(hidden(), 'a tap hides the card');
}

console.log('3) the card follows the end of a mission');
{
  endWith('passed');
  ok(!hidden() && !failed() && text('#storyCardResult') === textOf('story.card.passed'), 'a passed mission shows the passed card');
  run("hideStoryCard()");
  endWith('failed');
  ok(!hidden() && failed(), 'a failed mission shows the failed card');
  run("hideStoryCard()");
  sim.reset(); sim.startMission([REACH_MILO]);
  run("quitStory()");
  ok(hidden(), 'a quit shows no card');
  sim.reset(); sim.startMission([REACH_MILO]);
  run("toggleStoryPhone()");
  run("confirmStoryAbandon()");
  ok(!hidden() && failed() && text('#storyCardDetail') === textOf('story.fail.abandoned'), 'an abandon shows the failed card with its reason');
}

console.log('4) markup, order and text');
{
  const card = /<div id="storyCard"[^>]*>/.exec(html)[0];
  ok(card.includes('role="status"') && !card.includes('dialog') && !card.includes('tabindex'), 'the card is a status, not a dialog, and takes no focus');
  const at = name => html.indexOf(`src="js/${name}"`);
  ok(at('story/story-steps.js') < at('ui/story-panel.js') && at('ui/story-panel.js') < at('ui/story-card.js') && at('ui/story-card.js') < at('render/render-story.js'), 'the story ui scripts load after the story steps');
  const blocks = [...html.matchAll(/@media \(max-width:760px\)/g)].map(match => match.index);
  ok(blocks.length >= 2 && html.indexOf('#storyCard { padding') > blocks.at(-1), 'the card phone style sits in the last 760px block, after the shared one');
  ok(frame.indexOf('drawStoryWorld') < frame.indexOf('const ents') && frame.indexOf('drawPhoneFetchGuide') < frame.indexOf('drawStoryGuide') && frame.indexOf('drawStoryGuide') < frame.indexOf('setMissionLine'), 'the world pass and the guide sit in the frame order');
  ok(readJsSource('render/render-minimap.js').includes('storyMapDots'), 'the minimap draws the story dots');
  const i18n = readJsSource('core/i18n.js');
  ok(!i18n.split('\n').some(row => row.includes("'story.") && /\bturn[oi]\b/i.test(row)), 'no story text says turno or turni');
}

console.log('5) a new mission or a quit hides the old card');
{
  endWith('passed');
  ok(!hidden(), 'the passed card is up');
  sim.startMission([REACH_MILO]);
  ok(hidden(), 'the next mission hides the old card');
  endWith('passed');
  run('quitStory()');
  ok(hidden(), 'a quit with no active mission hides the card');
  endWith('failed');
  ok(!hidden(), 'the card of the mission that just ended stays up');
}

console.log('6) the failure reasons name only the reason');
{
  const i18n = readJsSource('core/i18n.js');
  const rowsOf = key => [...i18n.matchAll(new RegExp(`'${key}': '([^']*)'`, 'g'))].map(match => match[1]);
  const failedTexts = rowsOf('story.card.failed');
  ok(failedTexts.length === 2, 'the failed title exists in both languages');
  for (const key of ['down', 'vehicle', 'damage', 'time']) {
    const reasons = rowsOf(`story.fail.${key}`);
    ok(reasons.length === 2 && reasons.every(reason => failedTexts.every(title => !reason.toLowerCase().includes(title.toLowerCase()))), `story.fail.${key} repeats no part of the failed title`);
  }
}

finish();
