import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';
import { createCounter } from './xmas-run-kit.mjs';

const counter = createCounter();
const { ok } = counter;
const source = name => readSource(name);

console.log('10) hooks');
const loopSource = source('gameplay/gameplay-loop.js');
const raceLine = loopSource.indexOf("runConfig.mode === 'race') updateRace();");
const xmasLine = loopSource.indexOf("runConfig.mode === 'xmas') updateGiftRun();");
ok(raceLine > 0 && xmasLine > raceLine, 'gameplay loop updates the gift run after the race line');
ok(/typeof runConfig !== 'undefined' && runConfig && runConfig\.mode === 'xmas'\) updateGiftRun/.test(loopSource), 'gift hook is guarded for the server sim');

const downEnds = [];
let downRespawns = 0;
const downContext = vm.createContext({
  downT: 1, downKind: 'dead', survivalRun: null, $: () => null,
  endGame: reason => downEnds.push(reason), respawnPlayer: () => { downRespawns++; },
  isXmasRun: () => true,
});
vm.runInContext(source('gameplay/gameplay-down.js'), downContext);
downContext.respawnPlayer = () => { downRespawns++; };
vm.runInContext('respawnPlayer = globalThis.respawnPlayer', downContext);
vm.runInContext('updateDown()', downContext);
ok(downEnds.join() === 'dead' && downRespawns === 0 && vm.runInContext('downT', downContext) === 1, 'a downed Santa ends the run instead of respawning');
const plainContext = vm.createContext({ downT: 1, downKind: 'dead', survivalRun: null, $: () => null, endGame: reason => downEnds.push(reason), respawnPlayer: () => { downRespawns++; } });
vm.runInContext(source('gameplay/gameplay-down.js'), plainContext);
plainContext.respawnPlayer = () => { downRespawns++; };
vm.runInContext('respawnPlayer = globalThis.respawnPlayer', plainContext);
vm.runInContext('updateDown()', plainContext);
ok(downRespawns === 1 && downEnds.length === 1, 'free play still respawns');

const rulesSource = source('achievements/achievements-rules.js');
const roundMatch = rulesSource.match(/allRounder: \{ 'job:complete': (payload => [^}]+?) \},/);
const roundExtractor = roundMatch ? vm.runInNewContext(`(${roundMatch[1]})`) : null;
ok(!!roundExtractor && !roundExtractor({ job: 'gifts' }) && roundExtractor({ job: 'taxi' }) === 'taxi', 'allRounder ignores gift deliveries');

const runSource = source('runs/run.js');
ok(/SHIFT_SCORED_MODES = \['shift', 'daily', 'weekly', 'call'\]/.test(runSource), 'xmas is not a shift scored mode');
const frameSource = source('render/render-frame.js');
ok(frameSource.indexOf('drawFireGuide();') < frameSource.indexOf("if (typeof drawGiftGuide === 'function') drawGiftGuide();"), 'render draws the gift guide after the fire guide');
ok(/gifts\.door\) dot\(gifts\.door\.x, gifts\.door\.y, '#ffd23a'/.test(source('render/render-minimap.js')), 'minimap marks the gift door in gold');
const indexHtml = source('../index.html');
const tagAt = file => indexHtml.indexOf(`js/${file}`);
ok(tagAt('runs/survival-run.js') < tagAt('events/xmas-gifts.js') && tagAt('events/xmas-gifts.js') < tagAt('events/xmas-run.js'), 'index loads the xmas scripts after survival-run');
ok(indexHtml.includes('id="xmasHud"') && indexHtml.includes('id="xmasHudText"') && indexHtml.includes('<symbol id="ph-gift"'), 'index has the gift HUD and icon');

counter.finish();
