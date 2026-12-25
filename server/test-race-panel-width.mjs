import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const ruleBody = selector => {
  const match = html.match(new RegExp('^\\s*' + selector.replace(/[.#]/g, '\\$&') + ' \\{([^}]*)\\}', 'm'));
  return match ? match[1] : '';
};

console.log('race panel fits narrow screens');
{
  const panel = ruleBody('.panel');
  ok(/max-width:92vw/.test(panel), '.panel is capped at 92vw');
  ok(/padding:24px clamp\(12px,4vw,28px\) 26px/.test(panel), '.panel side padding shrinks on narrow screens');

  const row = ruleBody('.raceRow');
  ok(/width:460px/.test(row) && /max-width:100%/.test(row), '.raceRow keeps 460px but never exceeds its list');
  ok(!/vw/.test(row), '.raceRow width does not depend on the viewport, so the panel chrome cannot push it off screen');

  ok(/min-width:0/.test(ruleBody('.raceRow .shiftBest')), 'the record label of a race row may shrink, so a long track name cannot push it out of the row');

  ok(/align-self:stretch/.test(ruleBody('#raceList')), '#raceList stretches to the panel width instead of its 460px rows');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
