function emptyPhoneProgress(day) {
  return { day, done: [], declined: [], bests: {} };
}

function phoneProgressForDay(stored, day) {
  if (!stored || typeof stored !== 'object' || stored.day !== day) return emptyPhoneProgress(day);
  if (!Array.isArray(stored.done) || !Array.isArray(stored.declined)) return emptyPhoneProgress(day);
  const bests = stored.bests && typeof stored.bests === 'object' ? stored.bests : {};
  return { day, done: stored.done.slice(), declined: stored.declined.slice(), bests: { ...bests } };
}

function nextOfferedMission(missions, progress) {
  const pending = missions.filter(mission => !progress.done.includes(mission.index));
  const fresh = pending.find(mission => !progress.declined.includes(mission.index));
  return fresh || pending[0] || null;
}

function phoneMissionsLeft(missions, progress) {
  return missions.filter(mission => !progress.done.includes(mission.index)).length;
}

function markPhoneDeclined(progress, index) {
  if (progress.declined.includes(index)) return progress;
  return { ...progress, declined: [...progress.declined, index] };
}

function markPhoneDone(progress, index, score) {
  const bestBefore = progress.bests[index] ?? null;
  const newBest = score > 0 && (bestBefore === null || score > bestBefore);
  const done = progress.done.includes(index) ? progress.done : [...progress.done, index];
  const bests = newBest ? { ...progress.bests, [index]: score } : progress.bests;
  return { progress: { ...progress, done, bests }, bestBefore, newBest };
}

if (typeof module !== 'undefined') {
  module.exports = {
    emptyPhoneProgress, phoneProgressForDay, nextOfferedMission, phoneMissionsLeft,
    markPhoneDeclined, markPhoneDone,
  };
}
