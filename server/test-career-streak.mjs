import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import runtime from './sim-runtime.js';
const { JS_DIR } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };
const source = file => fs.readFileSync(path.join(JS_DIR, file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const context = vm.createContext({ Object, Array, Math, Number, JSON, Date });
for (const file of ['missions/career-record.js', 'missions/career-streak.js']) vm.runInContext(source(file), context, { filename: file });
const call = (name, ...args) => { context.__args = args; return plain(vm.runInContext(`${name}(...__args)`, context)); };

const streakOf = (current, lastDay, shields = 0, best = current) => ({ v: 1, current, best, shields, lastDay });
const advance = (streak, dayId) => call('advanceStreak', streak, dayId);

const first = advance(call('emptyStreak'), '2026-12-05');
ok(first.streak.current === 1 && first.streak.best === 1 && first.streak.lastDay === '2026-12-05' && !first.shieldUsed && !first.shieldEarned, 'streak_first_day starts at 1 with best 1');

const same = advance(streakOf(4, '2026-12-05', 1), '2026-12-05');
ok(JSON.stringify(same.streak) === JSON.stringify(streakOf(4, '2026-12-05', 1)) && !same.shieldUsed && !same.shieldEarned, 'streak_same_day_unchanged');

const next = advance(streakOf(4, '2026-12-04'), '2026-12-05');
ok(next.streak.current === 5 && next.streak.best === 5 && next.streak.lastDay === '2026-12-05' && next.streak.shields === 0, 'streak_next_day_increments');
ok(advance(streakOf(4, '2026-11-30'), '2026-12-01').streak.current === 5, 'streak_next_day_increments across a month boundary');
ok(advance(streakOf(4, '2026-12-31'), '2027-01-01').streak.current === 5, 'streak_next_day_increments across a year boundary');

const shielded = advance(streakOf(4, '2026-12-03', 1), '2026-12-05');
ok(shielded.streak.current === 5 && shielded.streak.shields === 0 && shielded.shieldUsed && !shielded.shieldEarned, 'streak_gap_two_with_shield consumes the shield and increments');

const unshielded = advance(streakOf(9, '2026-12-03', 0, 12), '2026-12-05');
ok(unshielded.streak.current === 1 && unshielded.streak.best === 12 && !unshielded.shieldUsed, 'streak_gap_two_no_shield_resets keeps best');

const gapThree = advance(streakOf(9, '2026-12-02', 1, 12), '2026-12-05');
ok(gapThree.streak.current === 1 && gapThree.streak.best === 12 && gapThree.streak.shields === 1 && !gapThree.shieldUsed, 'streak_gap_three_resets_even_with_shield keeps the unused shield');

const daySeven = advance(streakOf(6, '2026-12-04'), '2026-12-05');
ok(daySeven.streak.current === 7 && daySeven.streak.shields === 1 && daySeven.shieldEarned, 'streak_shield_every_7 day 7 grants a shield');
const dayFourteen = advance(streakOf(13, '2026-12-04', 1), '2026-12-05');
ok(dayFourteen.streak.current === 14 && dayFourteen.streak.shields === 1 && !dayFourteen.shieldEarned, 'streak_shield_every_7 day 14 with one held stays at one');
const dayFourteenEmpty = advance(streakOf(13, '2026-12-04', 0), '2026-12-05');
ok(dayFourteenEmpty.streak.shields === 1 && dayFourteenEmpty.shieldEarned, 'streak_shield_every_7 day 14 with none held grants one');
const shieldedSeven = advance(streakOf(6, '2026-12-03', 1), '2026-12-05');
ok(shieldedSeven.streak.current === 7 && shieldedSeven.streak.shields === 1 && shieldedSeven.shieldUsed && shieldedSeven.shieldEarned, 'streak_shield_every_7 shield used and earned on the same day');

const future = advance(streakOf(5, '2026-12-08', 1, 9), '2026-12-05');
ok(JSON.stringify(future.streak) === JSON.stringify(streakOf(5, '2026-12-08', 1, 9)) && !future.shieldUsed && !future.shieldEarned, 'streak_future_lastDay_unchanged');
ok(advance(streakOf(5, '2026-12-04'), 'not-a-day').streak.current === 5, 'streak invalid day id leaves the streak unchanged');

ok(call('dayGap', '2026-12-04', '2026-12-05') === 1 && call('dayGap', '2026-12-05', '2026-12-05') === 0 && call('dayGap', '2026-12-05', '2026-12-03') === -2, 'dayGap is an integer day difference, negative backwards');
ok(call('dayGap', '2026-02-28', '2026-03-01') === 1 && call('dayGap', '2028-02-28', '2028-03-01') === 2, 'dayGap handles month ends and leap years');

const valid = streakOf(8, '2026-12-05', 1, 12);
ok(JSON.stringify(call('sanitizeStreak', { ...valid, extra: 'x' })) === JSON.stringify(valid), 'streak_rejects_corrupt valid state kept and unknown fields dropped');
const empty = call('emptyStreak');
ok(call('sanitizeStreak', empty) !== null && empty.current === 0 && empty.lastDay === null, 'streak_rejects_corrupt the empty streak is valid');
const corrupt = [
  null, undefined, [], 'x', 3, {}, { v: 2 },
  { ...valid, current: -1 }, { ...valid, current: 1.5 }, { ...valid, current: '3' }, { ...valid, best: 2 },
  { ...valid, shields: 2 }, { ...valid, shields: -1 }, { ...valid, shields: 0.5 },
  { ...valid, lastDay: 'yesterday' }, { ...valid, lastDay: 5 }, { ...valid, lastDay: '2026-13-45' }, { ...valid, lastDay: '2026-02-31' },
  { ...valid, lastDay: null }, { ...valid, current: 1e12, best: 1e12 },
];
ok(corrupt.every(value => call('sanitizeStreak', value) === null), 'streak_rejects_corrupt every malformed state returns null without throwing');

const streakSource = source('missions/career-streak.js');
ok(streakSource.split('\n').length <= 181 && !/\/\/|\/\*/.test(streakSource), 'career-streak.js stays within 180 lines without comments');
const { REPLAY_FILES } = (await import('node:module')).createRequire(import.meta.url)('./replay-runtime.js');
ok(!REPLAY_FILES.some(file => /career/i.test(file)), 'headless replay bundle does not include career files');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
