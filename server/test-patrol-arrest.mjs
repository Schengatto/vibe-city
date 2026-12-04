import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';
import { readRenderSource } from './render-test-kit.mjs';
const { BUNDLE, JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = vm.createContext(stubs.makeSimStubs('PATROL2', 900, { setTimeout, clearTimeout, setInterval, clearInterval }));
vm.runInContext(BUNDLE, context, { timeout: 5000 });
const run = expr => vm.runInContext(expr, context);

run(`
  var toasts = [];
  toast = message => toasts.push(message);
  var policeCar = () => ({ x: player.x, y: player.y, speed: 0, wasPolice: true, driver: 'player' });
  var startLevel = completed => {
    cancelPatrol(); cars.length = 0; peds.length = 0; bullets.length = 0;
    toasts.length = 0; violenceOn = true;
    player.car = policeCar(); patrol.arrests = completed; resetJobRandom();
    spawnCrime();
    return patrol;
  };
  var tick = count => { for (let i = 0; i < count; i++) { frame++; updatePatrol(); } };
  var standNextTo = (target, gap) => { player.car = null; player.x = target.x + gap; player.y = target.y; };
`);

console.log('1) a fresh crook cannot be arrested before the grace period');
const byCar = run(`(() => {
  const thief = startLevel(0).crooks[0];
  Object.assign(player.car, { x: thief.x + 20, y: thief.y, speed: 0 });
  tick(2);
  const keptAtSpawn = patrolActive() && peds.includes(thief);
  tick(PATROL_ARREST_GRACE_FRAMES - 3);
  const keptJustBefore = patrolActive();
  tick(1);
  return { keptAtSpawn, keptJustBefore, arrested: !patrolActive() && !peds.includes(thief) };
})()`);
ok(byCar.keptAtSpawn, 'a parked patrol car next to a crook just spawned does not arrest him within 2 frames');
ok(byCar.keptJustBefore && byCar.arrested, `the car arrest starts exactly after ${run('PATROL_ARREST_GRACE_FRAMES')} frames`);
const onFoot = run(`(() => {
  const thief = startLevel(0).crooks[0];
  standNextTo(thief, 10);
  tick(2);
  const keptAtSpawn = patrolActive();
  tick(PATROL_ARREST_GRACE_FRAMES);
  return { keptAtSpawn, arrested: !patrolActive() && !peds.includes(thief) };
})()`);
ok(onFoot.keptAtSpawn && onFoot.arrested, 'the on-foot arrest waits for the same grace period');
const carBeside = run(`(() => {
  const mission = startLevel(2), getaway = mission.getaway;
  getaway.maxSpeed = 0; getaway.speed = 0;
  tick(PATROL_ARREST_GRACE_FRAMES + 5);
  Object.assign(player.car, { x: getaway.x + 20, y: getaway.y, speed: 0 });
  tick(30);
  return { open: patrolActive() && mission.getaway === getaway && getaway.role === 'getaway' && getaway.driver === 'crook', stopped: mission.stopped };
})()`);
ok(carBeside.open && carBeside.stopped === 0, 'a patrol car parked beside the getaway car does not arrest its driver');

console.log('2) the scene line matches the crew');
const sceneStops = JSON.parse(run(`(() => {
  const previous = LANG;
  const stops = ['en', 'it'].map(lang => {
    LANG = lang;
    return [0, 1, 2, 3, 4, 5].map(completed => {
      startLevel(completed);
      const lines = toasts.join('\\n');
      return ['patrol.stopThief', 'patrol.stopGang', 'patrol.stopGetaway'].filter(key => lines.includes(t(key)));
    });
  });
  LANG = previous;
  return JSON.stringify(stops);
})()`));
const expectedStops = ['patrol.stopThief', 'patrol.stopGang', 'patrol.stopGetaway', 'patrol.stopGang', 'patrol.stopGetaway', 'patrol.stopGang'];
['en', 'it'].forEach((lang, index) => {
  const matches = sceneStops[index].every((keys, level) => keys.length === 1 && keys[0] === expectedStops[level]);
  ok(matches, `${lang}: one thief says "stop the thief", crews say "stop the robbers", a lone getaway car says "stop the getaway car"`);
});
const italianLines = run(`(() => { const previous = LANG; LANG = 'it'; const lines = ['patrol.stopThief', 'patrol.stopGang', 'patrol.stopGetaway', 'ped.thief'].map(key => t(key)); LANG = previous; return lines.join('|'); })()`);
ok(!/turn[oi]/i.test(italianLines), 'the Italian scene lines never say turno/turni');

console.log('3) the robber bubble is translated');
const bubbles = run(`(() => { const previous = LANG; const read = lang => { LANG = lang; return t('ped.thief'); }; const labels = { en: read('en'), it: read('it') }; LANG = previous; return labels; })()`);
ok(bubbles.en === 'THIEF!' && bubbles.it === 'LADRO!', 'the robber bubble reads THIEF! in English and LADRO! in Italian');
const renderSource = readRenderSource();
ok(renderSource.includes("pedBubble(x, y, t('ped.thief'), '#ff5a5a')") && !renderSource.includes("'LADRO!'"), 'the render files draw the robber bubble through t()');

console.log('4) free play keeps calls for the patrol car only');
const freePlay = run(`(() => {
  cancelPatrol(); player.car = null; patrol.waitCd = 40;
  tick(400);
  const onFootIdle = !patrolActive() && patrol.waitCd === 40;
  player.car = policeCar(); tick(40);
  return { onFootIdle, carCall: patrolActive() };
})()`);
ok(freePlay.onFootIdle, 'on foot in free play no patrol call starts');
ok(freePlay.carCall, 'back in the patrol car the pending call starts');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
