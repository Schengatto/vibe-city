import { loadCity, cityDigest } from './arena-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const GOLDEN = {
  PGLD01: '192a8b2704eecacae0fa48b85dbc37255de5f1da3ce6f4d9b0f0a3a8935bda38',
  MGLD02: 'f788deaeb070b3f440d30c039d269c6739e4ecd2743a99653661fc0a3b589fa5',
  GGLD03: 'caed2f588cb018040a97f7e958c9a07ec6ba87d3ec1c3cbed2d45588588a2e92',
  K7TQ2Z: 'f507cb56dd81da333a65dd4170927fd27d7f0bce50884405c05eccb829f9d744',
  TEST01: '442c847683e92c21fd98578dc0f3eeb6c34972983cc5475e12848ff5d5ed92a6',
};

for (const code of Object.keys(GOLDEN)) ok(cityDigest(loadCity(code).run) === GOLDEN[code], 'city ' + code + ' unchanged');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
