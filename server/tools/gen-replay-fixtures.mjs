import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { createClientSim, bootWith, TAXI_BOOT } from '../replay-test-kit.mjs';
import { createTaxiBot } from './replay-taxi-bot.mjs';

const require = createRequire(import.meta.url);
const { loadPureScript } = require('../pure-scripts.js');
const { packReplay } = loadPureScript('race/replay-pack.js', ['packReplay']);
const { challengeFor } = loadPureScript('challenges/challenge-def.js', ['challengeFor']);

const tap = code => client => { client.press(code); client.release(code); };
const SCRIPT = new Map([
  [5, [tap('Digit2')]], [10, [tap('Space')]], [20, [tap('KeyE')]], [25, [tap('KeyE')]],
  [30, [client => client.aim(0.5), client => client.mouseDown()]], [32, [client => client.mouseUp()]],
  [300, [client => client.aim(1.1), client => client.mouseDown()]], [302, [client => client.mouseUp()]],
  [900, [tap('Space')]], [1200, [client => client.resize(1024, 600)]], [1800, [tap('Digit1')]],
  [3000, [tap('KeyM')]], [3030, [tap('KeyM')]], [3300, [tap('KeyE')]],
]);
const BOT_FROM = 40, FRAMES = 3600;

function playFixture(boot) {
  const client = createClientSim(boot);
  const bot = createTaxiBot(client);
  let maxMultiplier = 1;
  for (let tick = 0; tick < FRAMES; tick++) {
    for (const step of SCRIPT.get(tick) || []) step(client);
    if (tick >= BOT_FROM) bot.step();
    client.tick();
    maxMultiplier = Math.max(maxMultiplier, client.read('comboRun ? comboRun.multiplier : 1'));
  }
  const score = client.read('runState.score'), jobsDone = client.read('runState.jobsDone');
  return { recording: client.read('stopInputRecording()'), score, jobsDone, maxMultiplier };
}

async function writeFixture(name, boot) {
  const { recording, score, jobsDone, maxMultiplier } = playFixture(boot);
  const replay = await packReplay({ build: 'fixture-libre116', frames: recording.ticks, boot, records: recording.records, hashes: recording.hashes }, { deflateRaw: bytes => zlib.deflateRawSync(bytes) });
  const expect = { score, jobsDone, maxMultiplier };
  fs.writeFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), JSON.stringify({ replay, expect }, null, 2) + '\n');
  console.log(name, JSON.stringify(expect), 'records', recording.records.length, 'hashes', recording.hashes.length, 'inputs chars', replay.inputs.length);
}

function dailyTaxiBoot() {
  for (let day = 0; day < 60; day++) {
    const challenge = challengeFor('daily', Date.UTC(2026, 11, 1 + day));
    if (challenge.job === 'taxi') return bootWith({ mode: 'daily', roomCode: challenge.roomCode, mutators: challenge.mutators.slice(), challengeId: challenge.id });
  }
  throw new Error('no taxi daily in 60 days');
}

fs.mkdirSync(new URL('../fixtures/', import.meta.url), { recursive: true });
await writeFixture('replay-taxi', TAXI_BOOT);
await writeFixture('replay-daily', dailyTaxiBoot());
