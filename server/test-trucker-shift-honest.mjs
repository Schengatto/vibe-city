import { createHonestGame, validateHonestLog } from './trucker-honest-kit.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const LONG_RUN_DELIVERIES = 8;
const LONG_RUN_FRAME_BUDGET = 15000;
const FIRST_DELIVERY_WITH_WIDE_WINDOW = 4;
const WIDE_WINDOW_MIN_PX = 3500;
const MIN_LOGGED_DAMAGE = 4;
const DROP_OFFSET_PX = 400;

const game = createHonestGame();
const coverage = { runs: 0, bays: new Set(), deliveries: 0, lowestIntegrity: 100 };

const eventsOf = (journal, type) => journal.filter(event => event.type === type);
const orderOf = start => `${start.cargo}:${start.urgent}`;

function finishAndValidate(label) {
  const journal = game.journal();
  const finished = game.finishRun();
  const { verdict, scoreMatches } = validateHonestLog(finished);
  ok(verdict.ok === true, `${label}: accepted by validateRun (${verdict.ok ? 'ok' : verdict.reason})`);
  ok(scoreMatches, `${label}: validated score ${verdict.value} equals the game score ${finished.score}`);
  coverage.runs++;
  for (const start of eventsOf(journal, 'job:start')) coverage.bays.add(`${start.bayX},${start.bayY}`);
  for (const complete of eventsOf(journal, 'job:complete')) coverage.lowestIntegrity = Math.min(coverage.lowestIntegrity, complete.integrity);
  return { journal, log: finished.log };
}

function playLongRun(sandbox, damagePlan) {
  sandbox.begin();
  for (let delivery = 0; delivery < LONG_RUN_DELIVERIES; delivery++) {
    if (sandbox.evaluate('matchElapsedFrames') > LONG_RUN_FRAME_BUDGET) break;
    sandbox.haul(damagePlan(delivery));
  }
}

const damagePlan = delivery => ({
  openingDamages: delivery % 3 === 1 ? [6, 5] : [],
  closingDamages: delivery % 3 === 2 ? [5, 4, 3] : [],
});

console.log('1) sandbox is the real game');
ok(game.isPeaceful() === false, 'normal sandbox is not a peaceful city');
const doors = game.warehouseDoors();
ok(doors.length > 1, `the game city has ${doors.length} distinct warehouse doors`);

console.log('2) clean run from every distinct warehouse door');
for (const [index, door] of doors.entries()) {
  game.begin();
  game.placeLorryAt(door);
  game.haul();
  const { journal } = finishAndValidate(`door ${index}`);
  const start = eventsOf(journal, 'job:start')[0];
  ok(!!start && Math.round(start.bayX) === Math.round(door.x) && Math.round(start.bayY) === Math.round(door.y), `door ${index}: the loading bay is the door`);
  ok(eventsOf(journal, 'job:complete').length === 1, `door ${index}: the haul is delivered`);
}

console.log('3) long run with damaged hauls, past delivery 5');
playLongRun(game, damagePlan);
const longRun = finishAndValidate('long run');
const longCompletes = eventsOf(longRun.journal, 'job:complete');
const longStarts = eventsOf(longRun.journal, 'job:start');
coverage.deliveries = Math.max(coverage.deliveries, longCompletes.length);
ok(longCompletes.length > FIRST_DELIVERY_WITH_WIDE_WINDOW + 1, `the run delivers ${longCompletes.length} hauls, past delivery 5`);
ok(longCompletes.slice(FIRST_DELIVERY_WITH_WIDE_WINDOW).some(complete => complete.distance >= WIDE_WINDOW_MIN_PX), `a haul after delivery 5 covers at least ${WIDE_WINDOW_MIN_PX} px`);
ok(longCompletes.some(complete => complete.integrity < 100), `a damaged haul is delivered with integrity ${Math.min(...longCompletes.map(complete => complete.integrity))}`);
ok(longRun.log.events.some(tuple => tuple[0] === 'vd' && tuple[2] >= MIN_LOGGED_DAMAGE), 'the log carries the damage events from 4 up');
ok(!longRun.log.events.some(tuple => tuple[0] === 'vd' && tuple[2] < MIN_LOGGED_DAMAGE), 'damage under 4 is not logged');
ok(longRun.log.events.some(tuple => tuple[0] === 'tc' && tuple[10] < 100), 'a completion tuple carries integrity below 100');
const framesOf = code => longRun.log.events.filter(tuple => tuple[0] === code).map(tuple => tuple[1]);
ok(framesOf('vd').some(frame => framesOf('ts').includes(frame)), 'a damage lands on the frame the haul is loaded');
ok(framesOf('vd').some(frame => framesOf('tc').includes(frame)), 'a damage lands on the frame the haul is delivered');
const forgedLog = structuredClone(longRun.log);
forgedLog.events.find(tuple => tuple[0] === 'ts')[8] += 1;
ok(validateHonestLog({ log: forgedLog, score: 0 }).verdict.reason === 'bay', 'control: a bay that is not a warehouse door is rejected, so the server city is active');

console.log('4) lost order');
game.begin();
game.haul();
game.haul({ loseCargo: true });
game.haul({ openingDamages: [5] });
const lostRun = finishAndValidate('lost order');
const lostFails = eventsOf(lostRun.journal, 'job:fail');
const lostStarts = eventsOf(lostRun.journal, 'job:start');
ok(lostFails.length === 1 && lostFails[0].reason === 'lost', 'the cargo is lost once');
ok(lostStarts.length === 3 && orderOf(lostStarts[1]) === orderOf(lostStarts[2]), 'the lost order is offered again with the same cargo and urgency');

console.log('5) dropped order');
game.begin();
game.placeLorryAt({ x: doors[0].x + DROP_OFFSET_PX, y: doors[0].y });
game.dropOrderAndBoardAgain();
ok(eventsOf(game.journal(), 'job:start').length === 0, 'the dropped order logs no start');
game.haul();
game.haul({ closingDamages: [6] });
const droppedRun = finishAndValidate('dropped order');
ok(eventsOf(droppedRun.journal, 'job:complete').length === 2, 'two hauls are delivered after the dropped order');

console.log('6) late delivery');
game.begin();
game.haul({ arriveLate: true });
const lateRun = finishAndValidate('late delivery');
const lateComplete = eventsOf(lateRun.journal, 'job:complete')[0];
ok(lateComplete.timerLeft === 0 && lateComplete.tip === 0, 'the late haul has no time left and no bonus');

console.log('7) violence off');
const peaceful = createHonestGame({ peaceful: true });
ok(peaceful.isPeaceful() === true, 'the violence-off sandbox has PEACE_CITY true');
playLongRun(peaceful, () => ({}));
const peacefulJournal = peaceful.journal();
const peacefulStarts = eventsOf(peacefulJournal, 'job:start');
const peacefulCompletes = eventsOf(peacefulJournal, 'job:complete');
ok(peacefulCompletes.length === LONG_RUN_DELIVERIES, `the peaceful city completes ${peacefulCompletes.length} hauls`);
const sharedOrders = Math.min(peacefulStarts.length, longStarts.length);
const sameSequence = peacefulStarts.slice(0, sharedOrders).every((start, index) => orderOf(start) === orderOf(longStarts[index]));
ok(sharedOrders >= LONG_RUN_DELIVERIES && sameSequence, 'cargo and urgent sequence are the same as in the normal city');

console.log(`\ncoverage: ${coverage.runs} runs, ${coverage.bays.size} distinct bays, highest delivery ${coverage.deliveries}, lowest integrity ${coverage.lowestIntegrity}`);
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
