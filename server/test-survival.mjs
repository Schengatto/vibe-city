import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readUiSource, readSource, readGameplaySource } from './render-test-kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const {
  SURVIVAL_WAVE_FRAMES, SURVIVAL_MEDALS, SURVIVAL_NEUTRAL_KNOBS, SURVIVAL_MIN_SHOOT_CD,
  survivalWave, survivalKnobs, survivalScore, survivalMedal, survivalScaleCooldown,
} = require(path.resolve(here, '..', 'js', 'runs/survival.js'));
const { BUNDLE, JS_DIR, SIM_FILES } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const percent = value => Math.round(value * 100);

console.log('constants');
ok(SURVIVAL_WAVE_FRAMES === 3600, 'a wave lasts 3600 frames');
ok(SURVIVAL_MEDALS.bronze === 120000 && SURVIVAL_MEDALS.silver === 240000 && SURVIVAL_MEDALS.gold === 420000, 'medal thresholds in ms');
ok(JSON.stringify(SURVIVAL_NEUTRAL_KNOBS) === JSON.stringify({ copMul: 1, copSpawnEvery: 30, copCarSpawnEvery: 50, shootCdScale: 1, armyAlert: 'none' }), 'neutral knobs match free play');
ok(SURVIVAL_MIN_SHOOT_CD === 8, 'minimum shoot cooldown is 8');
ok(JSON.stringify(survivalKnobs(1)) === JSON.stringify(SURVIVAL_NEUTRAL_KNOBS), 'wave 1 knobs equal the neutral knobs');

console.log('waves');
for (const [frames, wave] of [[0, 1], [3599, 1], [3600, 2], [7199, 2], [7200, 3], [-50, 1]]) {
  ok(survivalWave(frames) === wave, `frame ${frames} is wave ${wave}`);
}

console.log('knobs');
const expectedAlerts = ['none', 'none', 'onWaveStart', 'none', 'onWaveStart', 'none', 'continuous', 'continuous', 'continuous', 'continuous', 'continuous', 'continuous'];
for (let wave = 1; wave <= 12; wave++) {
  const knobs = survivalKnobs(wave);
  ok(knobs.copMul === Math.min(3, 1 + 0.25 * (wave - 1)), `wave ${wave} copMul ${knobs.copMul}`);
  ok(knobs.copSpawnEvery === Math.max(10, 30 - 4 * (wave - 1)), `wave ${wave} copSpawnEvery ${knobs.copSpawnEvery}`);
  ok(knobs.copCarSpawnEvery === Math.max(20, 50 - 6 * (wave - 1)), `wave ${wave} copCarSpawnEvery ${knobs.copCarSpawnEvery}`);
  ok(percent(knobs.shootCdScale) === Math.max(50, 100 - 8 * (wave - 1)), `wave ${wave} shootCdScale ${percent(knobs.shootCdScale)}%`);
  ok(knobs.armyAlert === expectedAlerts[wave - 1], `wave ${wave} armyAlert ${knobs.armyAlert}`);
}
ok(survivalKnobs(8).copMul === 2.75 && survivalKnobs(9).copMul === 3 && survivalKnobs(12).copMul === 3, 'copMul caps at 3 from wave 9');
ok(survivalKnobs(5).copSpawnEvery === 14 && survivalKnobs(6).copSpawnEvery === 10 && survivalKnobs(12).copSpawnEvery === 10, 'copSpawnEvery floors at 10 from wave 6');
ok(survivalKnobs(5).copCarSpawnEvery === 26 && survivalKnobs(6).copCarSpawnEvery === 20 && survivalKnobs(12).copCarSpawnEvery === 20, 'copCarSpawnEvery floors at 20 from wave 6');
ok(percent(survivalKnobs(7).shootCdScale) === 52 && survivalKnobs(8).shootCdScale === 0.5 && survivalKnobs(12).shootCdScale === 0.5, 'shootCdScale floors at 0.5 from wave 8');

console.log('wave table');
const waveTable = [
  [1, 5, 4, 30, 50, 100, 'none'], [2, 6, 5, 26, 44, 92, 'none'], [3, 7, 6, 22, 38, 84, 'onWaveStart'],
  [4, 8, 7, 18, 32, 76, 'none'], [5, 10, 8, 14, 26, 68, 'onWaveStart'], [7, 12, 10, 10, 20, 52, 'continuous'],
  [9, 15, 12, 10, 20, 50, 'continuous'], [12, 15, 12, 10, 20, 50, 'continuous'],
];
for (const [wave, cops, cars, copEvery, carEvery, cdPercent, alert] of waveTable) {
  const knobs = survivalKnobs(wave);
  const row = [Math.floor(5 * knobs.copMul), Math.floor(4 * knobs.copMul), knobs.copSpawnEvery, knobs.copCarSpawnEvery, percent(knobs.shootCdScale), knobs.armyAlert];
  ok(JSON.stringify(row) === JSON.stringify([cops, cars, copEvery, carEvery, cdPercent, alert]), `wave ${wave}: ${cops}/${cars}, every ${copEvery}/${carEvery}, ${cdPercent}%, ${alert}`);
}

console.log('score');
ok(survivalScore(0, {}) === 0, 'empty run scores 0');
ok(survivalScore(3659, { cop: 2, soldier: 1 }) === 60 * 10 + 100 + 75, 'seconds, cops and soldiers add up');
ok(survivalScore(600) === 100, 'missing kills count as zero');
ok(survivalScore(600, { cop: 1 }) === 150, 'missing soldier count is zero');

console.log('medals');
ok(survivalMedal(119999) === null, '119999 ms has no medal');
ok(survivalMedal(120000) === 'bronze', '120000 ms is bronze');
ok(survivalMedal(240000) === 'silver', '240000 ms is silver');
ok(survivalMedal(420000) === 'gold', '420000 ms is gold');

console.log('cooldown scaling');
ok(survivalScaleCooldown(37, 1) === 37, 'scale 1 is identity');
ok(survivalScaleCooldown(45, 0.5) === 23, 'scale 0.5 rounds 22.5 to 23');
ok(survivalScaleCooldown(10, 0.5) === SURVIVAL_MIN_SHOOT_CD, 'scaled cooldown floors at 8');

console.log('sim bundle hooks');
const context = vm.createContext(stubs.makeSimStubs('SURV12', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'core/save.js'), 'utf8'), context, { filename: 'core/save.js' });
vm.runInContext('var runConfig = null;', context);
const run = source => vm.runInContext(source, context);
const evaluate = expression => JSON.parse(run(`JSON.stringify(${expression})`));

ok(run('survivalRun') === null, 'no survival run by default');
ok(evaluate("['copMul','copSpawnEvery','copCarSpawnEvery','shootCdScale','armyAlert'].map(survivalFactor)").join() === '1,30,50,1,none', 'factors are neutral without a run');
ok([1, 8, 42, 66].every(n => run(`survivalCooldown(${n})`) === n), 'cooldowns pass through without a run');
ok(run('canSave()') === true, 'free play can save');

run('gameEvents.enabled = true; player.owned[1] = false; player.weaponIdx = 0; player.health = 20; wantedHeat = 0; wanted = 0; matchElapsedFrames = 1000;');
run("var survivalWantedChanges = []; gameEvents.on('wanted:change', event => survivalWantedChanges.push(event));");
run('startSurvivalRun()');
ok(evaluate('survivalRun').startFrame === 1000 && run('survivalRun.wave') === 1, 'run starts at the current frame in wave 1');
ok(run('player.owned[1] && player.weaponIdx === 1 && player.health === 100'), 'run starts with the pistol in hand and full health');
ok(run('wantedHeat === 5.99 && wanted === 5'), 'run locks five stars');
ok(evaluate('survivalWantedChanges').length === 1 && run('survivalWantedChanges[0].from === 0 && survivalWantedChanges[0].to === 5'), 'wanted change 0 to 5 is emitted once');
ok(run('canSave()') === false, 'canSave is false during a survival run');

run("gameEvents.emit('kill', { victimKind: 'cop' }); gameEvents.emit('kill', { victimKind: 'cop' }); gameEvents.emit('kill', { victimKind: 'soldier' }); gameEvents.emit('kill', { victimKind: 'civ' });");
ok(JSON.stringify(evaluate('survivalRun.kills')) === JSON.stringify({ cop: 2, soldier: 1 }), 'kills count cops and soldiers and ignore civilians');

run('matchElapsedFrames = 1000 + 3600; wantedHeat = 1; wanted = 1; survivalTick();');
ok(run('survivalRun.wave') === 2, 'tick moves to wave 2 after 3600 frames');
ok(run('wantedHeat === 5.99 && wanted === 5'), 'tick restores the five-star heat lock');
ok(evaluate('survivalWantedChanges').length === 2, 'tick emits the wanted change when it restores the lock');
run('survivalTick();');
ok(evaluate('survivalWantedChanges').length === 2, 'tick emits nothing while the lock holds');
ok(evaluate("['copMul','copSpawnEvery','copCarSpawnEvery','shootCdScale','armyAlert'].map(survivalFactor)").join() === '1.25,26,44,0.92,none', 'factors follow wave 2 knobs');
ok(run('survivalCooldown(50)') === 46, 'cooldowns scale with the wave');

run('armyAlertT = 0; matchElapsedFrames = 1000 + 7200; survivalTick();');
ok(run('survivalRun.wave') === 3, 'tick moves to wave 3');
ok(run('armyAlertT > 0') === (run('nearestArmyBase()') !== null), 'wave 3 start raises the army alert when a base exists');
run('armyAlertT = 0; matchElapsedFrames = 1000 + 3600 * 6; survivalTick(); armyAlertT = 0; survivalTick();');
ok(run('survivalRun.wave') === 7 && run('armyAlertT > 0') === (run('nearestArmyBase()') !== null), 'continuous alert is re-raised in wave 7');

run('matchElapsedFrames = 30000; startDown(\'busted\');');
ok(run('survivalRun.endFrame') === 30000 && run('survivalRun.endKind') === 'busted' && run('survivalRun.ended') === false, 'startDown fixes the end frame and kind');
run('matchElapsedFrames = 30500; for (let i = 0; i < 200; i++) updateDown();');
ok(run('survivalRun.ended') === true, 'countdown expiry ends the run');
ok(run('survivalRun.endFrame') === 30000 && run('survivalRun.endKind') === 'busted', 'end keeps the frame and kind fixed by startDown');
ok(run('downT') > 0, 'player stays down after the run ends');
run("gameEvents.emit('kill', { victimKind: 'cop' });");
ok(run('survivalRun.kills.cop') === 2, 'kills after the end are ignored');
ok(run("(gameEvents.handlers.kill || []).length") === 0, 'kill handler is unsubscribed');
run('resetSurvivalRun();');
ok(run('survivalRun') === null && run('canSave()') === true, 'reset clears the run');

console.log('source guards');
const gameplay = readGameplaySource();
const army = readSource('world/army.js') + readSource('world/army-soldiers.js');
const survivalSource = readSource('runs/survival.js');
const ui = readUiSource();
const indexHtml = readSource('../index.html');
ok(/if \(!survivalRun\) \{\n\s+if \(crimeCd > 0\) crimeCd--;\n\s+else if \(wantedHeat > 0\) \{ wantedHeat = Math\.max\(0, wantedHeat - TUNING\.heatDecay\)/.test(gameplay), 'heat decay is skipped during a survival run');
ok(gameplay.includes("Math.ceil(wanted * nP * TUNING.copsPerStar) * survivalFactor('copMul'))"), 'foot cop count scales with copMul');
ok(gameplay.includes("Math.ceil(Math.max(0, wanted - 1) * nP * TUNING.copsPerStar) * survivalFactor('copMul'))"), 'patrol car count scales with copMul');
ok(gameplay.includes("frame % survivalFactor('copSpawnEvery') === 0"), 'cop spawn cadence uses copSpawnEvery');
ok(gameplay.includes("frame % survivalFactor('copCarSpawnEvery') === 0"), 'patrol car cadence uses copCarSpawnEvery');
ok(gameplay.includes('p.shootCd = survivalCooldown(rndi(TUNING.copFireCdMin, TUNING.copFireCdMax));'), 'cop fire cooldown is scaled');
ok(army.includes('p.shootCd = survivalCooldown(rndi(30, 50));'), 'soldier fire cooldown is scaled');
ok(army.includes('c.shootCd = survivalCooldown(rndi(34, 58));'), 'jeep fire cooldown is scaled');
ok(/function updateDown\(\) \{[\s\S]*?endSurvivalRun\(downKind\)[\s\S]*?respawnPlayer\(\);[\s\S]*?\n\}/.test(gameplay), 'updateDown routes to endSurvivalRun during a run');
ok(/function startDown\(kind\) \{\n.*\n\s+if \(survivalRun && !survivalRun\.ended && survivalRun\.endFrame === null\) \{ survivalRun\.endFrame = matchElapsedFrames;/.test(gameplay), 'startDown fixes the end frame');
ok(gameplay.includes('if (survivalRun) survivalTick();\n  updateArmy();'), 'survival tick runs before the army update');
ok(!/document|window|\$\(/.test(survivalSource), 'survival.js touches no DOM');
ok(SIM_FILES.indexOf('runs/survival.js') >= 0 && SIM_FILES.indexOf('runs/survival.js') < SIM_FILES.indexOf('gameplay/gameplay-player.js'), 'survival.js is in SIM_FILES before gameplay-player.js');
ok(indexHtml.includes('<script src="js/runs/survival.js"></script>\n  <script src="js/gameplay/gameplay-player.js"></script>'), 'index.html loads survival.js right before gameplay-player.js');
ok(/resetSurvivalRun\(\);\n\s+if \(runConfig\) startRun\(\);/.test(ui), 'startMatch resets the survival run');
ok(/function resetSurvivalRun\(\) \{[\s\S]*?survivalRun = null;/.test(gameplay), 'resetSurvivalRun sets survivalRun = null');

console.log('survival run wiring');
const survivalRunSource = readSource('runs/survival-run.js');
ok(survivalRunSource.includes('runModes.survival = {') && !survivalSource.includes('runModes'), 'survival-run.js registers the mode and survival.js stays free of the run layer');
ok(!/document|\$\(/.test(survivalSource), 'survival.js stays free of the DOM');
ok(/start\(\) \{\s+startSurvivalRun\(\);\s+startSurvivalHud\(\);/.test(survivalRunSource), 'the start hook begins the survival run and its HUD');
const endSurvivalRunBody = gameplay.slice(gameplay.indexOf('function endSurvivalRun(kind)'), gameplay.indexOf('\n}', gameplay.indexOf('function endSurvivalRun(kind)')));
ok(endSurvivalRunBody.includes("endGame('down');") && !endSurvivalRunBody.includes('finishRun('), 'endSurvivalRun stops the match through endGame, which then finishes the run');
const scriptIndex = name => indexHtml.indexOf('<script src="js/' + name + '"></script>');
ok(['runs/run.js', 'ui/result-screen.js', 'race/race.js'].every(name => scriptIndex(name) > 0 && scriptIndex(name) < scriptIndex('runs/survival-run.js')) && scriptIndex('runs/survival-run.js') < scriptIndex('ui/ui-hud.js'), 'index.html loads survival-run.js after the run layer and before ui-*.js');
ok(survivalRunSource.split('\n').length <= 181 && !/^\s*\/\//m.test(survivalRunSource), 'survival-run.js stays within 180 lines with no comments');
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
