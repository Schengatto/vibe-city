const SIM_HASH_OFFSET = 2166136261;
const SIM_HASH_PRIME = 16777619;
const SIM_HASH_JOBS = () => [taxi, pizza, rescue, patrol, firejob, trucker];
const SIM_HASH_PHASES = ['idle', 'pickup', 'ride', 'deliver', 'chase', 'extinguish', 'load', 'haul'];
const SIM_HASH_UNKNOWN_PHASE = 255;

const simHashFloat = value => Math.round(value * 8) | 0;
const simHashAngle = value => Math.round(value * 1000) | 0;
const simHashInt = value => Math.round(value) | 0;

function simHashMix(hash, word) {
  let mixed = hash;
  for (let shift = 0; shift < 32; shift += 8) mixed = Math.imul(mixed ^ ((word >>> shift) & 0xff), SIM_HASH_PRIME);
  return mixed;
}

function simHashPhaseCode(phase) {
  const index = SIM_HASH_PHASES.indexOf(phase);
  return index < 0 ? SIM_HASH_UNKNOWN_PHASE : index;
}

function simHashPositionFold() {
  let fold = 0;
  for (const body of cars) fold = (Math.imul(fold, 31) + simHashInt(body.x) + Math.imul(31, simHashInt(body.y))) | 0;
  for (const body of peds) fold = (Math.imul(fold, 31) + simHashInt(body.x) + Math.imul(31, simHashInt(body.y))) | 0;
  return fold;
}

function simHashCarWords(car) {
  if (!car) return [-1, 0, 0, 0, 0, 0];
  return [cars.indexOf(car), simHashFloat(car.x), simHashFloat(car.y), simHashAngle(car.angle), simHashAngle(car.speed), simHashFloat(car.health)];
}

function simStateWords() {
  const words = [frame, matchElapsedFrames, timeLeft, random.state(), jobRandom.state()];
  words.push(simHashFloat(player.x), simHashFloat(player.y), simHashFloat(player.health), simHashInt(cash), simHashInt(player.score), Math.round(wantedHeat * 1000));
  words.push(...simHashCarWords(player.car));
  for (const job of SIM_HASH_JOBS()) words.push(simHashPhaseCode(job.phase), simHashFloat(job.pay), simHashFloat(job.timer));
  words.push(simHashFloat(trucker.gross), simHashFloat(trucker.integrity));
  words.push(peds.length, cars.length, fires.length, coins.length, simHashPositionFold());
  return words;
}

function simStateHash() {
  let hash = SIM_HASH_OFFSET;
  for (const word of simStateWords()) hash = simHashMix(hash, word | 0);
  return hash >>> 0;
}
