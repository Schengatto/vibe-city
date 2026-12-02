import { loadCity, cityDigest } from './arena-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const GOLDEN = {
  PGLD01: '2d1a1f398311068aea3d3e17f3284d8a7c3a896a89e938cd6f6142265b6ae492',
  MGLD02: 'b356568106bb1988ceb7e3c45ff25595217e31a4ce895d4da522672d2d78dbcc',
  GGLD03: 'c927a02e5016aaa9128aa41adbb4e90bee07d0a77563b96bc0b974917958edcf',
  K7TQ2Z: '5a96985fa7d746fb35b765073ad7e152fcec08e60a1f089c7f999e3e279c8fb6',
  TEST01: '322ebc891485c703308ab0f60783286aa1babf5ec8b30b5f7ff86434c3ce1dfa',
};

for (const code of Object.keys(GOLDEN)) ok(cityDigest(loadCity(code).run) === GOLDEN[code], 'city ' + code + ' unchanged');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
