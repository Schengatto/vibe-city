import { createRequire } from 'node:module';
import { drivePositions, ghostSamples, raceLog, drivenLog, SYNTHETIC_TRACK, syntheticView } from './race-test-kit.mjs';

const require = createRequire(import.meta.url);
const { validateRaceLog, expectedSampleCount } = require('./race-log-check.js');

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const track = SYNTHETIC_TRACK;
const view = syntheticView();
const { positions, splits } = drivePositions(track, 8);
const frames = positions.length - 1;
const samples = ghostSamples(positions);
const reasonOf = (log, checkTrack = track, checkView = view) => {
  const verdict = validateRaceLog(log, checkTrack, checkView);
  return verdict.ok ? 'ok' : verdict.reason;
};
const withSample = (index, change) => samples.map((sample, sampleIndex) => (sampleIndex === index ? { ...sample, ...change(sample) } : sample));

console.log('1) a ghost driven along the track');
{
  const verdict = validateRaceLog(raceLog(samples, frames, splits), track, view);
  ok(verdict.ok === true, 'driven ghost accepted');
  ok(verdict.frames === frames && JSON.stringify(verdict.splits) === JSON.stringify(splits), 'verdict carries frames and splits');
  ok(samples.length === expectedSampleCount(frames), 'sample count = ceil(frames / 6) + 1');
  ok(reasonOf(drivenLog(track, 10)) === 'ok', 'top speed 10 px per frame accepted');
  ok(reasonOf(drivenLog(track, 3)) === 'ok', 'slow drive accepted');
}

console.log('2) log shape');
{
  const log = raceLog(samples, frames, splits);
  ok(reasonOf(null) === 'shape', 'null log refused');
  ok(reasonOf([]) === 'shape', 'array log refused');
  ok(reasonOf({ ...log, v: 2 }) === 'shape', 'unknown version refused');
  ok(reasonOf({ ...log, frames: 599 }) === 'frames', 'under 600 frames refused');
  ok(reasonOf({ ...log, frames: 21601 }) === 'frames', 'over 21600 frames refused');
  ok(reasonOf({ ...log, frames: frames + 0.5 }) === 'frames', 'fractional frames refused');
  ok(reasonOf({ ...log, splits: 'x' }) === 'splits', 'non-array splits refused');
  ok(reasonOf({ ...log, splits: [...splits.slice(0, -1), frames + 1] }) === 'splits', 'split past the finish refused');
  ok(reasonOf({ ...log, ghost: 42 }) === 'ghost', 'non-string ghost refused');
  ok(reasonOf({ ...log, ghost: '!!!!' }) === 'ghost', 'undecodable ghost refused');
  ok(reasonOf({ ...log, ghost: 'A'.repeat(16388) }) === 'ghost', 'ghost over the char cap refused');
}

console.log('3) frames against samples');
{
  ok(reasonOf(raceLog(samples, frames + 12, splits)) === 'samples', 'frame count longer than the ghost refused');
  ok(reasonOf(raceLog(samples, frames - 12, splits.map(split => Math.min(split, frames - 12)))) === 'samples', 'frame count shorter than the ghost refused');
  ok(reasonOf(raceLog(samples.slice(0, -1), frames, splits)) === 'samples', 'missing finish sample refused');
}

console.log('4) path');
{
  ok(reasonOf(raceLog(withSample(0, () => ({ x: 300 })), frames, splits)) === 'start', 'first sample away from the start refused');
  ok(reasonOf(raceLog(withSample(40, sample => ({ x: sample.x + 70 })), frames, splits)) === 'teleport', 'teleport refused');
  ok(reasonOf(raceLog(samples, frames, splits), track, syntheticView({ worldW: 3000 })) === 'off_world', 'samples outside the world refused');
  const wall = Array.from({ length: 20 }, (_, offset) => [40 + offset, 6]);
  ok(reasonOf(raceLog(samples, frames, splits), track, syntheticView({ buildingTiles: wall })) === 'buildings', 'driving through buildings refused');
  ok(reasonOf(raceLog(samples, frames, splits), track, syntheticView({ buildingTiles: wall.slice(0, 1) })) === 'ok', 'up to 3 samples on buildings tolerated');
}

console.log('5) checkpoints');
{
  const log = raceLog(samples, frames, splits);
  const [first, second, ...rest] = track.checkpoints;
  ok(reasonOf(log, { ...track, checkpoints: [second, first, ...rest] }) === 'checkpoints', 'wrong order refused');
  const detour = { x: 2000, y: 3000 };
  ok(reasonOf(log, { ...track, checkpoints: [first, detour, second, ...rest] }) === 'checkpoints', 'skipped checkpoint refused');
  const beyond = drivePositions({ ...track, path: [...track.path, { x: 200, y: 3000 }] }, 8, 120);
  ok(reasonOf(raceLog(ghostSamples(beyond.positions), beyond.positions.length - 1, beyond.splits)) === 'finish', 'last checkpoint far from the end of the ghost refused');
}

console.log('6) splits');
{
  const shifted = splits.map((split, index) => (index === 2 ? split + 30 : split));
  ok(reasonOf(raceLog(samples, frames, shifted)) === 'splits', 'split far from the ghost refused');
  ok(reasonOf(raceLog(samples, frames, splits.slice(1))) === 'splits', 'missing split refused');
  ok(reasonOf(raceLog(samples, frames, splits.map((split, index) => (index === 1 ? splits[0] : split)))) === 'splits', 'non-increasing splits refused');
  ok(reasonOf(raceLog(samples, frames, splits.map(split => split - 10))) === 'ok', 'splits within 12 frames tolerated');
}

console.log(`\n${fail === 0 ? '✅' : '❌'}  ${pass} ok, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
