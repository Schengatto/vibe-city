import { createChecker } from './story-runtime-test-helpers.mjs';
import { ELECTION_SETTINGS, describeElectionRun, playElectionRun } from './story-election-kit.mjs';

const { ok, finish } = createChecker();
const runCount = Number(process.argv[2]) || ELECTION_SETTINGS.length;

console.log(`mission 39 from its first step, ${runCount} driven runs`);
let passed = 0;
for (let index = 0; index < runCount; index++) {
  const seed = Math.floor(index / ELECTION_SETTINGS.length);
  const run = playElectionRun(ELECTION_SETTINGS[index % ELECTION_SETTINGS.length], seed);
  console.log('  ', describeElectionRun(run));
  if (run.passed) passed++;
}
ok(passed > 0, `the scripted driver wins mission 39: ${passed} of ${runCount} runs passed`);

finish();
