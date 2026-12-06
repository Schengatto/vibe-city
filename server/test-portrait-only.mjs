import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('index.html');
const i18n = read('js/core/i18n.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('mobile view is portrait only');
{
  for (const manifest of ['manifest.webmanifest', 'manifest.en.webmanifest']) {
    ok(JSON.parse(read(manifest)).orientation === 'portrait', `${manifest} locks the installed app to portrait`);
  }

  ok(/<div id="rotateNotice">[\s\S]*?data-i18n="rotate\.notice"/.test(html), '#rotateNotice carries the translated rotate text');
  ok(/^\s*#rotateNotice \{ display:none;/m.test(html), '#rotateNotice is hidden by default (portrait, desktop)');

  const landscapeBlock = html.match(/@media \(orientation:landscape\) and \(max-height:500px\) \{([^}]*)\}/);
  ok(!!landscapeBlock, 'a landscape media query limited to phone-height screens exists');
  ok(!!landscapeBlock && /body\.touch #rotateNotice \{ display:flex;/.test(landscapeBlock[1]), 'the notice shows only on touch devices in landscape');

  const rotateKeyCount = (i18n.match(/'rotate\.notice':/g) || []).length;
  ok(rotateKeyCount === 2, 'rotate.notice is translated in Italian and English');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
