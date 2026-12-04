import { createRequire } from 'node:module';
import { readSource } from './render-test-kit.mjs';
import runtime from './sim-runtime.js';

const require = createRequire(import.meta.url);
const { patrolLevel, patrolCriminalCount, PATROL_MAX_ACCOMPLICES } = require('../js/missions/patrol-ladder.js');

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const crewOf = rules => ({ onFoot: rules.onFoot, armedOnFoot: rules.armedOnFoot, vehicle: rules.vehicle });
const same = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);

console.log('1) opening levels 1-5');
const OPENING = [
  { onFoot: 1, armedOnFoot: 0, vehicle: null },
  { onFoot: 2, armedOnFoot: 1, vehicle: null },
  { onFoot: 0, armedOnFoot: 0, vehicle: 'taxi' },
  { onFoot: 3, armedOnFoot: 3, vehicle: null },
  { onFoot: 0, armedOnFoot: 0, vehicle: 'armed' },
];
OPENING.forEach((expected, completed) => {
  const rules = patrolLevel(completed);
  ok(rules.level === completed + 1, `${completed} completed -> level ${completed + 1}`);
  ok(same(crewOf(rules), expected), `level ${completed + 1} crew ${JSON.stringify(expected)}`);
  ok(rules.fireCdMin === 42 && rules.fireCdMax === 66, `level ${completed + 1} fires at the cop cooldown 42-66`);
});
ok([1, 2, 1, 3, 1].every((count, completed) => patrolCriminalCount(patrolLevel(completed)) === count), 'criminal counts 1, 2, 1, 3, 1 for levels 1-5');

console.log('2) endless levels 6+');
const accompliceCounts = [5, 6, 7, 8, 9, 10, 11, 12, 20].map(completed => patrolLevel(completed).onFoot);
ok(same(accompliceCounts, [1, 1, 2, 2, 3, 3, 4, 4, 4]), `accomplices grow by 1 every 2 levels and cap at ${PATROL_MAX_ACCOMPLICES} (${accompliceCounts})`);
ok([5, 8, 30].every(completed => {
  const rules = patrolLevel(completed);
  return rules.vehicle === 'armed' && rules.armedOnFoot === rules.onFoot;
}), 'level 6+ keeps the armed getaway car and arms every accomplice');
const cooldowns = [5, 6, 7, 8, 9, 10, 40].map(completed => patrolLevel(completed));
ok(cooldowns.every((rules, index) => index === 0 || rules.fireCdMin <= cooldowns[index - 1].fireCdMin), 'fire cooldown never grows with the level');
ok(cooldowns[0].fireCdMin < 42 && cooldowns[0].fireCdMax < 66, `level 6 fires faster than the cops (${cooldowns[0].fireCdMin}-${cooldowns[0].fireCdMax})`);
ok(cooldowns.at(-1).fireCdMin === 25 && cooldowns.at(-1).fireCdMax === 40, 'fire cooldown floors at 60% of the cop cooldown (25-40)');
ok(cooldowns.every(rules => rules.fireCdMin < rules.fireCdMax), 'fireCdMin stays below fireCdMax');

console.log('3) peace mode');
const peaceful = Array.from({ length: 12 }, (_, completed) => patrolLevel(completed, true));
ok(peaceful.every(rules => rules.armedOnFoot === 0), 'peace mode arms nobody on foot');
ok(peaceful.every(rules => rules.vehicle !== 'armed'), 'peace mode never fields an armed car');
ok(peaceful[2].vehicle === 'taxi' && peaceful[4].vehicle === 'taxi' && peaceful[8].vehicle === 'taxi', 'peace mode keeps vehicle levels as an unarmed taxi');
ok(peaceful.every((rules, completed) => rules.onFoot === patrolLevel(completed).onFoot), 'peace mode keeps the number of crooks on foot');
ok(peaceful[1].vehicle === null, 'peace mode adds no vehicle to on-foot levels');

console.log('4) robust input');
ok(patrolLevel(undefined).level === 1 && patrolLevel(-3).level === 1 && patrolLevel(NaN).level === 1, 'missing or negative counts start at level 1');
ok(patrolLevel(2.7).level === 3, 'fractional counts round down');
ok(patrolLevel(1) !== patrolLevel(1) && (() => { patrolLevel(0).onFoot = 9; return patrolLevel(0).onFoot === 1; })(), 'returns a fresh object the caller cannot corrupt');

console.log('5) script wiring');
const indexHtml = readSource('../index.html');
const PATROL_FILES = ['missions/patrol-ladder.js', 'missions/patrol-crooks.js', 'missions/patrol-getaway.js', 'missions/patrol-mission.js'];
ok(indexHtml.includes(['missions/missions.js', ...PATROL_FILES].map(file => `<script src="js/${file}"></script>`).join('\n  ')), 'index.html loads the patrol files right after missions.js');
const missionsIndex = runtime.SIM_FILES.indexOf('missions/missions.js');
ok(PATROL_FILES.every((file, offset) => runtime.SIM_FILES[missionsIndex + 1 + offset] === file), 'SIM_FILES lists the patrol files right after missions.js');
ok(readSource('sim-worker.js').includes(`'missions/missions.js', ${PATROL_FILES.map(file => `'${file}'`).join(', ')}`), 'the sim worker lists the patrol files right after missions.js');
ok(!/function (spawnCrime|updatePatrol|completeArrest|cancelPatrol)\b/.test(readSource('missions/missions.js')), 'missions.js no longer holds the patrol mission');
ok(['spawnCrime', 'updatePatrol', 'completeArrest', 'cancelPatrol'].every(name => readSource('missions/patrol-mission.js').includes(`function ${name}(`)), 'patrol-mission.js holds the patrol mission');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
