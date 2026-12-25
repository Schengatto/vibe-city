import { loadCity, cityDigest } from './arena-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const GOLDEN = {
  PGLD01: '811ec5cf79a4280c275569715bfcaba8f7f924c5a9129f1c13b050513fcebca5',
  MGLD02: 'd0066e382946ebe84b53a5b441ff4e6fbc24b9e7fddba98900a1549fb7ad7c0d',
  GGLD03: '3d1ebff907735288842f7c46c592f3b95566f392972b51014c99dad5204219f3',
  K7TQ2Z: 'c7cacb8b4055361da8cd551f14865f427116ac4f45e3e650ee7ca2b420ab236f',
  TEST01: 'db4d774c023fef1806f296ac17795e05f27e157bb1fbb162d0633436b0fcbfbc',
};

for (const code of Object.keys(GOLDEN)) ok(cityDigest(loadCity(code).run) === GOLDEN[code], 'city ' + code + ' unchanged');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
