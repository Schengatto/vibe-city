import { readRenderSource } from './render-test-kit.mjs';
import { createRenderer, fillStyles } from './terrain-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

console.log('9b) palette per district');
{
  const DISTRICT_IDS = [0, 1, 2, 3, 4, 5];
  const { DISTRICT_PALETTE } = createRenderer(() => 0).renderer;
  const firstFill = (district, tile, draw) => {
    const { recorder, renderer } = createRenderer((x, y, probe) => probe[tile], 1, district, 1);
    draw(renderer);
    return fillStyles(recorder.calls)[0];
  };
  ok(DISTRICT_IDS.every(id => firstFill(id, 'SIDEWALK', renderer => renderer.drawTile(renderer.SIDEWALK, 0, 0, 2, 2)) === DISTRICT_PALETTE[id].sidewalk),
    'drawTile(SIDEWALK) fills with the district sidewalk');
  ok(DISTRICT_PALETTE[0].sidewalk === '#9aa0a8', 'Midtown keeps today\'s sidewalk');
  const rgbOf = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
  const sidewalkDistance = (a, b) => rgbOf(DISTRICT_PALETTE[a].sidewalk).reduce((sum, channel, i) => sum + Math.abs(channel - rgbOf(DISTRICT_PALETTE[b].sidewalk)[i]), 0);
  const closePairs = DISTRICT_IDS.flatMap(a => DISTRICT_IDS.filter(b => b > a && sidewalkDistance(a, b) < 40).map(b => `${a}-${b}`));
  ok(closePairs.length === 0, `sidewalks pairwise at least 40 apart in summed RGB${closePairs.length ? ': ' + closePairs.join(', ') : ''}`);
  const residentialGrass = firstFill(1, 'GRASS', renderer => renderer.drawTile(renderer.GRASS, 0, 0, 2, 2)).match(/\d+/g).map(Number);
  const [grassDark, grassLight] = DISTRICT_PALETTE[1].grass;
  ok(residentialGrass.every((value, i) => value >= grassDark[i] && value <= grassLight[i]), 'grass tint follows the district');
  ok(firstFill(5, 'COURT', renderer => renderer.drawTile(renderer.COURT, 0, 0, 2, 2)) === DISTRICT_PALETTE[5].court, 'paved court follows the district');
  ok(firstFill(0, 'COURT', renderer => renderer.drawTile(renderer.COURT, 0, 0, 2, 2)) === '#7e838c', 'Midtown court keeps the block-kind colour');
  const minimapSource = readRenderSource();
  ok(minimapSource.includes('minimapDistrictRgb[districtOfTile(x, y)]') && minimapSource.includes('Object.entries(DISTRICT_PALETTE)')
    && minimapSource.includes('hexToRgb(entry.minimap)'), 'minimap building colour follows the district');
  const planterFill = (cat, district) => {
    const { recorder, renderer } = createRenderer(() => 0, cat, district, 0);
    renderer.drawPlanter(0, 0, 2, 2);
    return fillStyles(recorder.calls)[0];
  };
  const { PLAZA_CAT, BUILD_CAT } = createRenderer(() => 0).renderer;
  ok(planterFill(PLAZA_CAT, 5) === DISTRICT_PALETTE[5].sidewalk && planterFill(PLAZA_CAT, 1) === DISTRICT_PALETTE[1].sidewalk, 'plaza planter sits on the district sidewalk');
  ok(planterFill(BUILD_CAT, 5) === DISTRICT_PALETTE[5].court && planterFill(BUILD_CAT, 0) === '#7e838c', 'court planter sits on the district court');
}

console.log('9c) palette complete');
{
  const { DISTRICT_PALETTE } = createRenderer(() => 0).renderer;
  const KEYS = ['road', 'roadWear', 'sidewalk', 'alley', 'grass', 'court', 'minimap', 'lamp'];
  ok([0, 1, 2, 3, 4, 5].every(id => DISTRICT_PALETTE[id] && KEYS.every(key => DISTRICT_PALETTE[id][key] !== undefined)), 'every theme has all 8 palette keys');
}

console.log(`\n${pass} ok, ${fail} falliti`);
process.exit(fail ? 1 : 0);
