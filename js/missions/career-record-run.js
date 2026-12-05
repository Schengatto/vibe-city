const careerRecordListeners = [];
let careerPlayStartedAt = null;

function loadCareerRecord() {
  return sanitizeCareerRecord(store.get('careerStats', null)) || emptyCareerRecord();
}

function recordCareerEvent(type, payload) {
  const before = loadCareerRecord();
  const record = applyRecordEvent(before, type, payload, careerDayId(Date.now()));
  if (record === before) return record;
  store.set('careerStats', record);
  for (const listener of careerRecordListeners.slice()) {
    try { listener(record, before); } catch (error) { console.error('career record listener failed', error); }
  }
  return record;
}

function recordMatchEnd({ reason, place, players, kills }) {
  return recordCareerEvent('match:end', { reason, place, players, kills });
}

function careerPlayBegin() {
  careerPlayStartedAt = Date.now();
}

function careerPlayFlush(keepRunning = false) {
  if (careerPlayStartedAt === null) return;
  const now = Date.now();
  const seconds = (now - careerPlayStartedAt) / 1000;
  careerPlayStartedAt = keepRunning ? now : null;
  recordCareerEvent('play:seconds', { seconds });
}

const CAREER_BUS_EVENTS = ['job:complete', 'job:fail', 'run:end', 'combo:change'];

if (typeof gameEvents !== 'undefined') {
  for (const type of CAREER_BUS_EVENTS) gameEvents.on(type, payload => recordCareerEvent(type, payload));
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', () => careerPlayFlush(true));
