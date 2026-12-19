function resetJobLadder() {
  taxi.rides = 0; pizza.jobs = 0; rescue.jobs = 0; firejob.jobs = 0; trucker.deliveries = 0;
}

function ladderTimerScale(completed) {
  return TUNING.jobTimerScale * jobTimerFactor(jobLevel(completed));
}

function jobLevelKey(job, level) {
  if (job === 'ambulance' && patientFragility(level) > 0) return 'rescue.levelFragile';
  if (job === 'fire') return 'fire.levelBig';
  return 'jobs.level';
}

function jobLevelLineAt(job, level) {
  return level < 2 ? '' : ' · ' + t(jobLevelKey(job, level), { level });
}

function jobLevelLine(job, completed) {
  return jobLevelLineAt(job, jobLevel(completed));
}

function admitPatient(car) {
  rescue.fragility = patientFragility(jobLevel(rescue.jobs));
  rescue.condition = 100;
  rescue.carHealth = car.health;
}

function patientLost(car) {
  rescue.condition -= Math.max(0, rescue.carHealth - car.health) * rescue.fragility;
  rescue.carHealth = car.health;
  return rescue.condition <= 0;
}

if (typeof module !== 'undefined') module.exports = { resetJobLadder, ladderTimerScale, jobLevelLine, jobLevelLineAt, admitPatient, patientLost };
