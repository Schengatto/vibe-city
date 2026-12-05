import vm from 'node:vm';
import { readSource } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

function createElement(initialClasses, initialAttributes) {
  const classes = new Set(initialClasses);
  const attributes = { ...initialAttributes };
  return {
    onclick: null,
    classList: { toggle: (name, force) => { force ? classes.add(name) : classes.delete(name); }, contains: name => classes.has(name) },
    setAttribute: (name, value) => { attributes[name] = value; },
    getAttribute: name => attributes[name],
  };
}

function createMenuSandbox() {
  const elements = {
    '#moreBtn': createElement([], { 'aria-expanded': 'false' }),
    '#menuMore': createElement(['hidden'], {}),
  };
  const context = vm.createContext({
    $: selector => elements[selector] || null,
    onClick: (id, handler) => { const element = elements['#' + id]; if (element) element.onclick = handler; },
  });
  vm.runInContext(readSource('ui/menu-more.js'), context);
  return { context, elements };
}

console.log('1) setMenuMoreOpen');
{
  const { context, elements } = createMenuSandbox();
  context.setMenuMoreOpen(true);
  ok(!elements['#menuMore'].classList.contains('hidden') && elements['#moreBtn'].getAttribute('aria-expanded') === 'true', 'open shows the group and sets aria-expanded true');
  context.setMenuMoreOpen(false);
  ok(elements['#menuMore'].classList.contains('hidden') && elements['#moreBtn'].getAttribute('aria-expanded') === 'false', 'close hides the group and sets aria-expanded false');
}

console.log('2) click binding');
{
  const { elements } = createMenuSandbox();
  ok(typeof elements['#moreBtn'].onclick === 'function', 'moreBtn click is bound');
  elements['#moreBtn'].onclick();
  ok(!elements['#menuMore'].classList.contains('hidden') && elements['#moreBtn'].getAttribute('aria-expanded') === 'true', 'first click opens');
  elements['#moreBtn'].onclick();
  ok(elements['#menuMore'].classList.contains('hidden') && elements['#moreBtn'].getAttribute('aria-expanded') === 'false', 'second click closes');
}

console.log('3) missing elements');
{
  const context = vm.createContext({ $: () => null, onClick: () => {} });
  vm.runInContext(readSource('ui/menu-more.js'), context);
  let threw = false;
  try { context.setMenuMoreOpen(true); } catch { threw = true; }
  ok(!threw, 'no throw when the menu markup is absent');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
