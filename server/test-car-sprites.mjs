import vm from 'node:vm';
import { readSource, readRenderSource, extractTopLevel } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const renderSource = readRenderSource();
const spriteSource = readSource('render/render-car-sprites.js');
const carFieldsRead = source => new Set([...source.matchAll(/\bc\.(\w+)/g)].map(match => match[1]));

console.log('# the sprite key covers every car field the static body reads');
const STATIC_BODY_PARTS = ['drawCarBody', 'drawSaloonCabin', 'drawVanCabin', 'drawBusCabin', 'drawLorryCabin', 'drawSpiderCockpit', 'drawHeadlamps', 'drawCarDents'];
const bodyFields = carFieldsRead(STATIC_BODY_PARTS.map(name => extractTopLevel(renderSource, name)).join('\n'));
const keyFields = carFieldsRead(['carSpriteKey', 'carSpriteDriverLook'].map(name => extractTopLevel(spriteSource, name)).join('\n'));
const missing = [...bodyFields].filter(field => !keyFields.has(field));
ok(bodyFields.size > 8 && missing.length === 0, `body fields all keyed (missing: ${missing.join(', ') || 'none'})`);
ok(!['angle', 'x', 'y', 'speed', 'lastDrawnSpeed', 'lightPhase', 'burning'].some(field => bodyFields.has(field)), 'the static body reads no pose or per-frame state');

console.log('# drawCar keeps per-frame details live');
const drawCarSource = extractTopLevel(renderSource, 'drawCar');
ok(drawCarSource.includes('drawCarSprite(c, x, y)') && !drawCarSource.includes('drawCarBody('), 'drawCar blits the cached body instead of redrawing it');
ok(['drawBrakeLights(', 'drawCarSiren(', 'drawCarFlames('].every(call => drawCarSource.includes(call)), 'brake lights, siren and flames are drawn every frame');

console.log('# sprite cache');
function loadSpriteCache() {
  const blits = [];
  const screen = { save() {}, restore() {}, translate() {}, rotate(angle) { blits.push({ rotation: angle }); }, drawImage(image) { blits.at(-1).image = image; } };
  const context = vm.createContext({
    Math, ctx: screen, player: { shirt: '#123456' }, playerOutfit: person => ({ shirt: person.shirt }), t: key => key, bakes: [],
    document: { createElement: () => ({ getContext: () => ({ translate() {} }) }) }, registerCanvasCacheReset() {},
  });
  vm.runInContext(spriteSource + '\nfunction drawCarBody(c, angle) { bakes.push({ color: c.color, angle }); }', context);
  return { context, blits, run: code => vm.runInContext(code, context) };
}
const cache = loadSpriteCache();
const STEP = cache.run('CAR_SPRITE_ANGLE_STEP');
ok(cache.run('carSpriteAngleIndex(-0.01)') === 0 && cache.run('carSpriteAngleIndex(-Math.PI / 2)') === 48 && cache.run('carSpriteAngleIndex(Math.PI * 2)') === 0, 'angle index wraps negative and full-turn angles');
cache.context.car = { x: 0, y: 0, angle: 0.3, color: '#2f7bd6', livery: null, w: 46, h: 24, role: 'traffic', driver: 'ai', dents: 0, id: 7 };
cache.run('drawCarSprite(car, 10, 20)');
cache.run('car.angle += CAR_SPRITE_ANGLE_STEP * 0.1');
cache.run('drawCarSprite(car, 10, 20)');
ok(cache.run('bakes.length') === 1, 'a small turn inside one angle step reuses the sprite');
ok(cache.blits.every(blit => Math.abs(blit.rotation) <= STEP / 2 + 1e-9) && cache.blits[0].image === cache.blits[1].image, 'the blit rotates only by the residual angle');
cache.run("car.color = '#d23434'; drawCarSprite(car, 10, 20)");
cache.run('car.dents = 4; drawCarSprite(car, 10, 20)');
ok(cache.run('bakes.length') === 3, 'a new colour or new dents bake a new sprite');
cache.run('car.angle = Math.PI; drawCarSprite(car, 10, 20)');
ok(Math.abs(cache.run('bakes.at(-1).angle') - Math.PI) < 1e-9, 'the sprite bakes at the quantised angle');
cache.run('for (let i = 0; i < CAR_SPRITE_CACHE_LIMIT + 10; i++) { car.color = "#" + i; drawCarSprite(car, 0, 0); }');
ok(cache.run('carSprites.size') === cache.run('CAR_SPRITE_CACHE_LIMIT'), 'the cache never grows past its limit');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
