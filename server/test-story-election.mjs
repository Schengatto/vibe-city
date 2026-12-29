import { createChecker } from './story-runtime-test-helpers.mjs';
import { ELECTION_SETTINGS, describeElectionRun, playElectionRun } from './story-election-kit.mjs';

const { ok, finish } = createChecker();
const runCount = Number(process.argv[2]) || ELECTION_SETTINGS.length;

const runs = [];

function play(settings, seed) {
  const run = playElectionRun(settings, seed);
  console.log('  ', describeElectionRun(run));
  runs.push(run);
}

const runsWithPolice = police => runs.filter(run => run.police === police);
const hasPassWithPolice = police => runsWithPolice(police).some(run => run.passed);

console.log(`mission 39 from its first step, ${runCount} driven runs`);
for (let index = 0; index < runCount; index++) {
  play(ELECTION_SETTINGS[index % ELECTION_SETTINGS.length], Math.floor(index / ELECTION_SETTINGS.length));
}
if (!hasPassWithPolice(true)) {
  const nextSeed = Math.ceil(runCount / ELECTION_SETTINGS.length);
  ELECTION_SETTINGS.filter(({ police }) => police).forEach(settings => play(settings, nextSeed));
}
for (const police of [true, false]) {
  const played = runsWithPolice(police);
  if (played.length === 0) continue;
  const passed = played.filter(run => run.passed).length;
  ok(hasPassWithPolice(police), `the scripted driver wins mission 39 with police ${police ? 'on' : 'off'}: ${passed} of ${played.length} runs passed`);
}

finish();
