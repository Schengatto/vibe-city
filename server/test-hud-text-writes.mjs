import vm from 'node:vm';
import { readSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const createCountingElement = () => {
  const classes = new Set();
  let text = '';
  return {
    writes: 0, classes,
    classList: { toggle(name, force) { if (force) classes.add(name); else classes.delete(name); } },
    get textContent() { return text; },
    set textContent(value) { text = String(value); this.writes++; },
  };
};

const createHud = () => {
  const elements = { '#cash': createCountingElement(), '#score': createCountingElement() };
  const context = {
    $: selector => elements[selector] ?? null,
    cash: 0, player: { score: 0 }, net: { score: 0 }, online: false, shiftRun: false,
    netActive: () => context.online,
    isShiftRun: () => context.shiftRun,
  };
  vm.createContext(context);
  const hudSource = readSource('ui/ui-hud.js');
  for (const name of ['setTextIfChanged', 'updateCash', 'updateScore']) vm.runInContext(extractTopLevel(hudSource, name), context);
  return { context, elements, cashElement: elements['#cash'], scoreElement: elements['#score'] };
};

{
  const { context, cashElement } = createHud();
  context.updateCash();
  ok(cashElement.textContent === '$0' && cashElement.writes === 1, 'first cash update writes the value');
  for (let i = 0; i < 20; i++) context.updateCash();
  ok(cashElement.writes === 1, 'unchanged cash is not written again');
  context.cash = 250;
  context.updateCash(); context.updateCash();
  ok(cashElement.textContent === '$250' && cashElement.writes === 2, 'a gain is written once');
  context.cash = 125;
  context.updateCash();
  ok(cashElement.textContent === '$125' && cashElement.writes === 3, 'a loss is written once');
}

{
  const { context, scoreElement } = createHud();
  context.player.score = 7; context.net.score = 42;
  context.updateScore(); context.updateScore();
  ok(scoreElement.textContent === '🏆 7' && scoreElement.writes === 1, 'single player shows the player score, written once');
  context.online = true;
  context.updateScore(); context.updateScore();
  ok(scoreElement.textContent === '🏆 42' && scoreElement.writes === 2, 'multiplayer shows the net score, written once');
}

{
  const { context, scoreElement } = createHud();
  context.updateScore();
  ok(!scoreElement.classes.has('hidden'), 'score is visible outside a shift');
  context.shiftRun = true;
  context.updateScore();
  ok(scoreElement.classes.has('hidden') && scoreElement.writes === 1, 'a shift hides the score even when its text is unchanged');
  context.shiftRun = false;
  context.updateScore();
  ok(!scoreElement.classes.has('hidden'), 'score is visible again after the shift');
}

{
  const { context, elements } = createHud();
  delete elements['#cash']; delete elements['#score'];
  let threw = false;
  try { context.updateCash(); context.updateScore(); } catch { threw = true; }
  ok(!threw, 'missing HUD elements are ignored');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
