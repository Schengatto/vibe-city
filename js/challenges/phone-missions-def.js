const PHONE_MISSIONS_PER_DAY = 3;
const PHONE_MISSION_MINUTES = 5;
const PHONE_SEED_PREFIX = 'libre-call:v1:';
const PHONE_EXCLUDED_MUTATOR = 'night';

function phoneDayId(msOrDate) {
  return new Date(msOrDate).toISOString().slice(0, 10);
}

function phonePickJobs(rng, count) {
  const jobs = CHALLENGE_JOB_IDS.slice();
  for (let i = 0; i < count; i++) {
    const swapWith = i + Math.floor(rng() * (jobs.length - i));
    [jobs[i], jobs[swapWith]] = [jobs[swapWith], jobs[i]];
  }
  return jobs.slice(0, count);
}

function phoneMissionsFor(msOrDate) {
  const day = phoneDayId(msOrDate);
  const rng = challengeRandom(challengeHash(PHONE_SEED_PREFIX + day));
  const mutatorPool = CHALLENGE_MUTATOR_POOL.filter(id => id !== PHONE_EXCLUDED_MUTATOR);
  return phonePickJobs(rng, PHONE_MISSIONS_PER_DAY).map((job, index) => ({
    id: 'call:' + day + ':' + index,
    index,
    day,
    job,
    minutes: PHONE_MISSION_MINUTES,
    mutators: [mutatorPool[Math.floor(rng() * mutatorPool.length)]],
  }));
}

if (typeof module !== 'undefined') {
  module.exports = { PHONE_MISSIONS_PER_DAY, PHONE_MISSION_MINUTES, phoneDayId, phoneMissionsFor };
}
