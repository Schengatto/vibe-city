import vm from 'node:vm';
import { readSource, readRenderSource, extractTopLevel, createRecordingContext } from './render-test-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const tankSource = readSource('render/render-tank.js');
const renderSource = readRenderSource();
const declarationPattern = /^(?:function|const)\s+([A-Za-z_$][\w$]*)/gm;
const tankDeclarations = [...tankSource.matchAll(declarationPattern)].map(match => match[1]);
const helperDeclarations = ['shade', 'roundRect', 'bodyPaint', 'tracePolygon', 'fillPolygon'];

function loadTankRenderer() {
  const recorder = createRecordingContext();
  const flames = [];
  const context = vm.createContext({
    ctx: recorder.context, camX: 0, camY: 0, Math,
    drawVehicleShadow: () => {}, drawCarFlames: car => flames.push(car),
  });
  const declarations = [extractTopLevel(readSource('core/core.js'), 'TAU'), ...helperDeclarations.map(name => extractTopLevel(renderSource, name)), tankSource];
  vm.runInContext(declarations.join('\n'), context);
  const draw = tank => {
    recorder.calls.length = 0;
    context.tank = tank;
    vm.runInContext('drawTank(tank)', context);
    return recorder.calls;
  };
  return { draw, flames, run: expression => vm.runInContext(expression, context) };
}

const renderer = loadTankRenderer();
const tankAt = extra => ({ x: 100, y: 100, angle: 0.3, turretA: 1.1, speed: 2, w: 56, h: 30, color: '#556b3d', ...extra });

let calls = [];
let drawError = null;
try { calls = renderer.draw(tankAt()); } catch (error) { drawError = error; }
ok(drawError === null, `drawTank draws a modern tank without errors${drawError ? ': ' + drawError.message : ''}`);

const rotations = calls.filter(([name]) => name === 'rotate').map(([, args]) => args[0]);
ok(rotations.length === 2 && rotations[0] === 0.3 && Math.abs(rotations[1] - 0.8) < 1e-9, `hull follows angle and turret follows turretA (${rotations.join(', ')})`);
ok(renderer.draw(tankAt({ turretA: null })).filter(([name]) => name === 'rotate')[1][1][0] === 0, 'turret faces the hull when turretA is unset');

const gunTip = renderer.run('TANK_GUN_TIP');
const barrelEnds = calls.filter(([name, args]) => name === 'fillRect' && Math.abs(args[1]) < 2.5).map(([, args]) => args[0] + args[2]);
ok(Math.max(...barrelEnds) === gunTip, `gun barrel ends at TANK_GUN_TIP (${Math.max(...barrelEnds)})`);
const armySource = readSource('world/army.js');
const rocketSpawn = Number(armySource.match(/rockets\.push\(\{ x: c\.x \+ dcos\(a\) \* (\d+)/)[1]);
const muzzleFlash = Number(armySource.match(/spawnMuzzle\(c\.x \+ dcos\(a\) \* (\d+)/)[1]);
ok(gunTip >= rocketSpawn && gunTip <= muzzleFlash, `gun tip ${gunTip} sits between rocket spawn ${rocketSpawn} and muzzle flash ${muzzleFlash}`);

const reversing = tankAt({ speed: -2.6, treadRoll: 0.4 });
renderer.draw(reversing);
const pitch = renderer.run('TANK_LINK_PITCH');
ok(reversing.treadRoll >= 0 && reversing.treadRoll < pitch, `track links roll backwards within one link pitch (${reversing.treadRoll})`);
const parked = tankAt({ speed: undefined });
renderer.draw(parked);
ok(parked.treadRoll === 0, 'a tank without speed keeps its tracks still');

const fills = calls.filter(([name]) => name === 'set:fillStyle').map(([, args]) => args[0]);
ok(fills.includes(renderer.run('TANK_SIGHT_GLASS')) && fills.includes('#5b4a30') && fills.includes('#23261d'), 'tank shows sight glass and NATO camouflage patches');
ok(!calls.some(([name]) => name === 'fillText'), 'tank carries no star glyph');
const gradientStops = calls.filter(([name]) => name === 'addColorStop').map(([, args]) => args[1]);
ok(gradientStops.length > 0 && gradientStops.every(stop => !/NaN|rgb\(0,0,0\)/.test(stop)), `hull and turret paint gradients keep the camouflage tone (${[...new Set(gradientStops)].join(' ')})`);

renderer.draw(tankAt({ burning: true }));
ok(renderer.flames.length === 1, 'burning tank draws flames');

const otherRenderSource = renderSource.replace(tankSource, '');
const clashes = tankDeclarations.filter(name => new RegExp(`^(?:function|const|let|var)\\s+${name}\\b`, 'm').test(otherRenderSource));
ok(clashes.length === 0, `render-tank.js top-level names are unique in the render scripts${clashes.length ? ': ' + clashes.join(', ') : ''}`);
ok(!/^function drawTank\(/m.test(readSource('render/render-vehicles.js')), 'drawTank lives only in render-tank.js');
ok(tankSource.split('\n').length <= 180 && !/\/\/|\/\*/.test(tankSource), 'render-tank.js stays within 180 lines without comments');

console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
