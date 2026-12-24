import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

const require = createRequire(import.meta.url);
const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { parseFeatureList, SP_EXTRA_MODES_FEATURE } = require('../js/core/feature-flags.js');
const { featureListFromEnv, withFeatureMeta } = require('../build-feature-flags.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const sameList = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

const html = readSource('../index.html');
const GATED_CARD_IDS = ['challengeBtn', 'shiftBtn', 'raceBtn', 'survBtn'];

function flagContext(metaContent) {
  const meta = metaContent === null ? null : { getAttribute: name => (name === 'content' ? metaContent : null) };
  const context = vm.createContext({ document: { querySelector: selector => (selector === 'meta[name="lc-features"]' ? meta : null) } });
  vm.runInContext(readSource('core/feature-flags.js'), context, { filename: 'core/feature-flags.js' });
  return context;
}

function hubContext(metaContent, { online = false } = {}) {
  const context = flagContext(metaContent);
  const hidden = {};
  const calls = [];
  const element = id => ({ classList: { toggle: (name, force) => { hidden[id] = force; } } });
  Object.assign(context, {
    $: selector => element(selector.slice(1)),
    netActive: () => online,
    syncFreePlayCards: () => calls.push('freePlay'),
    renderSpShiftTally: () => calls.push('tally'),
    renderChallengeButton: () => calls.push('challengeTime'),
    syncXmasCard: () => calls.push('xmas'),
    showPanel: id => calls.push('show:' + id),
  });
  const menuSource = readSource('ui/ui-menu.js');
  vm.runInContext(extractTopLevel(menuSource, 'SP_EXTRA_MODE_CARD_IDS') + '\n' + extractTopLevel(menuSource, 'openSpHub'), context);
  vm.runInContext('openSpHub()', context);
  return { hidden, calls };
}

function launchContext(metaContent) {
  const context = flagContext(metaContent);
  const writes = {};
  Object.assign(context, {
    playerName: 'Ada',
    store: { set: (key, value) => { writes[key] = value; } },
    location: { hash: '', reloads: 0, reload() { this.reloads++; } },
  });
  vm.runInContext(extractTopLevel(readSource('runs/run.js'), 'launchRun'), context);
  vm.runInContext("launchRun({ mode: 'shift', job: 'taxi', minutes: 5, roomCode: 'PSHIFT' })", context);
  return { writes, location: context.location };
}

console.log('1) parseFeatureList');
ok(sameList(parseFeatureList(''), []) && sameList(parseFeatureList(undefined), []) && sameList(parseFeatureList(null), []), 'empty, undefined and null give no features');
ok(sameList(parseFeatureList('spExtraModes'), ['spExtraModes']), 'a single name');
ok(sameList(parseFeatureList(' a, b  c,,\n d '), ['a', 'b', 'c', 'd']), 'comma and space separated, trimmed, empty entries ignored');
ok(sameList(parseFeatureList('ok,"><script>,x-y_1'), ['ok', 'x-y_1']), 'names with markup characters are dropped');
ok(SP_EXTRA_MODES_FEATURE === 'spExtraModes', 'the single player flag is named spExtraModes');

console.log('2) isFeatureOn reads the page meta');
{
  const on = flagContext('other, spExtraModes');
  ok(vm.runInContext("isFeatureOn('spExtraModes') && spExtraModesOn()", on) === true, 'listed flag is on');
  ok(vm.runInContext("isFeatureOn('missing')", on) === false, 'unlisted flag is off');
  ok(vm.runInContext('spExtraModesOn()', flagContext('')) === false, 'empty meta turns every flag off');
  ok(vm.runInContext('spExtraModesOn()', flagContext(null)) === false, 'missing meta turns every flag off');
}

console.log('3) index.html wiring');
ok(html.includes('<meta name="vc-server" content="">\n  <meta name="lc-features" content="spExtraModes">'), 'source index.html enables spExtraModes next to vc-server');
{
  const scriptAt = file => html.indexOf(`<script src="js/${file}"></script>`);
  const firstUiScript = html.search(/<script src="js\/ui\//);
  ok(scriptAt('core/feature-flags.js') > scriptAt('core/i18n.js') && scriptAt('core/feature-flags.js') < firstUiScript, 'feature-flags.js loads after i18n.js and before every ui script');
}

console.log('4) build injection');
ok(featureListFromEnv(undefined) === '' && featureListFromEnv('') === '', 'LC_FEATURES unset or empty gives an empty list');
ok(featureListFromEnv('spExtraModes, beta') === 'spExtraModes,beta', 'LC_FEATURES is normalised to a comma list');
{
  const injected = withFeatureMeta(html, '');
  ok(injected.includes('<meta name="lc-features" content="">') && !injected.includes('content="spExtraModes"'), 'empty list switches the source flag off');
  ok(injected.match(/<meta name="lc-features"/g).length === 1, 'the meta is replaced, not duplicated');
  const added = withFeatureMeta('<head>\n</head>', 'spExtraModes');
  ok(added === '<head>\n  <meta name="lc-features" content="spExtraModes">\n</head>', 'a missing meta is added before </head>');
}
{
  const distDir = path.join(ROOT_DIR, '.tmp', 'test-feature-flags-dist');
  const buildWith = features => {
    const env = { ...process.env, LC_DIST_DIR: distDir };
    delete env.LC_FEATURES;
    if (features !== null) env.LC_FEATURES = features;
    const result = spawnSync(process.execPath, ['build.js'], { cwd: ROOT_DIR, env, encoding: 'utf8' });
    return { status: result.status, html: result.status === 0 ? fs.readFileSync(path.join(distDir, 'index.html'), 'utf8') : result.stderr };
  };
  const production = buildWith(null);
  ok(production.status === 0 && production.html.includes('<meta name="lc-features" content="">'), 'build without LC_FEATURES ships every flag off');
  const preview = buildWith('spExtraModes');
  ok(preview.status === 0 && preview.html.includes('<meta name="lc-features" content="spExtraModes">'), 'build with LC_FEATURES=spExtraModes ships the flag on');
  fs.rmSync(distDir, { recursive: true, force: true });
}

{
  const deployWorkflow = fs.readFileSync(path.join(ROOT_DIR, '.github', 'workflows', 'deploy.yml'), 'utf8').replace(/\r\n/g, '\n');
  const workflowEnv = (deployWorkflow.match(/^env:\n((?: {2}.*\n)+)/m) || [])[1] || '';
  const releasedFeatures = (workflowEnv.match(/^ {2}LC_FEATURES: (.*)$/m) || [])[1];
  ok(parseFeatureList(releasedFeatures).includes(SP_EXTRA_MODES_FEATURE), 'the deploy workflow releases the extra modes in every build');
  ok(deployWorkflow.match(/LC_FEATURES/g).length === 1, 'no job or step overrides the released features');
}

console.log('5) single player hub gating');
{
  const off = hubContext('');
  ok(GATED_CARD_IDS.every(id => off.hidden[id] === true), 'flag off hides daily challenge, shifts, races and survival');
  ok(off.hidden.spResumeBtn === undefined && off.hidden.spNewGameBtn === undefined, 'the flag never touches resume or new game');
  ok(off.calls.at(-1) === 'show:spHubPanel', 'the hub still opens');
  const on = hubContext('spExtraModes');
  ok(GATED_CARD_IDS.every(id => on.hidden[id] === false), 'flag on shows every mode card');
  ok(hubContext('spExtraModes', { online: true }).hidden.raceBtn === true, 'flag on keeps hiding races while online');
  ok(sameList(on.calls, ['freePlay', 'tally', 'challengeTime', 'xmas', 'show:spHubPanel']), 'flag on keeps the existing refresh order');
}

console.log('6) gated launches');
{
  const off = launchContext('');
  ok(off.writes.spIntent === undefined && off.location.reloads === 0 && off.location.hash === '', 'flag off: launchRun stores no intent and does not reload');
  const on = launchContext('spExtraModes');
  ok(on.writes.spIntent.runConfig.job === 'taxi' && on.location.reloads === 1 && on.location.hash === 'room=PSHIFT', 'flag on: launchRun is unchanged');
  ok(readSource('ui/ui-startup.js').includes('pendingChallengeLink = spExtraModesOn() ? decodedChallengeLink.link : null;'), 'flag off drops a #ch= challenge link at startup');
  ok(/spExtraModesOn\(\) \|\| !isXmasOpen/.test(readSource('events/xmas-panel.js')), 'the xmas card is gated');
}

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
