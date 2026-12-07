import { loadCity } from './arena-test-kit.mjs';

export { loadCity };
export const MIXED = 0, RESIDENTIAL = 1, INDUSTRIAL = 2, CHINATOWN = 3, PORT = 4, DOWNTOWN = 5, PERIOD = 14;
export const MAP_SIZES = { P: [184, 184], M: [184, 368], G: [368, 368] };
export const THEME_NAMES = ['midtown', 'residential', 'industrial', 'chinatown', 'port', 'downtown'];
export const CODES = {
  P: ['PHRBR2', 'PDST00', 'PDST01', 'PDST02', 'PDST03', 'PDST04', 'PDST05', 'PDST06'],
  M: ['MTWN42', 'MBRDG9', 'MDST00', 'MDST01', 'MDST02', 'MDST03', 'MDST04', 'MDST05'],
  G: ['GRNG72', 'GDST00', 'GDST01', 'GDST02', 'GDST03', 'GDST04', 'GDST05', 'GDST06'],
};

export const readDistricts = run => run(`({ cols: DISTRICT_COLS, rows: DISTRICT_ROWS, grid: Array.from(districtGrid), seeds: districtSeeds.map(s => ({ ...s })), portSide, island: armyZone && { ...armyZone.island } })`);
export const listWrong = codes => codes.length ? ': ' + codes.slice(0, 6).join(', ') : '';
export const describe = shares => shares.length ? `${Math.min(...shares).toFixed(3)}-${Math.max(...shares).toFixed(3)}` : 'none';

export function loadAllCities() {
  const loaded = {};
  for (const [size, codes] of Object.entries(CODES)) for (const code of codes) {
    const { run } = loadCity(code);
    loaded[code] = { size, run, districts: readDistricts(run) };
  }
  return loaded;
}

export function createChecker() {
  let pass = 0, fail = 0;
  const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
  const finish = () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
  return { ok, finish };
}
