const ACH_RULESET = typeof module !== 'undefined'
  ? require('./achievements-rules.js')
  : { ACH_CATALOGUE, ACH_RULES, ACH_SESSION_TRANSITIONS, ACH_SEED_RULES };

function achBuildIndex() {
  const index = {};
  for (const row of ACH_RULESET.ACH_CATALOGUE) {
    for (const type of Object.keys(ACH_RULESET.ACH_RULES[row.id])) (index[type] = index[type] || []).push(row);
  }
  return index;
}

const ACH_EVENT_INDEX = achBuildIndex();
const ACH_SEED_ROWS = ACH_RULESET.ACH_CATALOGUE.filter(row => ACH_RULESET.ACH_SEED_RULES[row.id]);

function achInitial() {
  return { v: 1, unlocked: {}, counters: {}, sets: {} };
}

function achSessionInitial() {
  return { rideDamaged: false, lastDownFrame: -1, slipperyArmed: false, runKills: 0, runComboBreaks: 0, runFreightDamaged: 0, runExplosiveDelivered: 0 };
}

function achIsUnlocked(progress, id) {
  return Object.prototype.hasOwnProperty.call(progress.unlocked, id);
}

function achCurrentValue(progress, row) {
  if (row.kind === 'counter') return progress.counters[row.id] || 0;
  if (row.kind === 'set') return progress.sets[row.id] || [];
  return false;
}

function achNextValue(row, result, current) {
  if (row.kind === 'flag') return result ? true : current;
  if (row.kind === 'counter') return Number.isFinite(result) ? Math.min(Math.max(0, Math.floor(result)), row.goal) : current;
  return typeof result === 'string' && result && !current.includes(result) ? current.concat(result) : current;
}

function achIsComplete(row, value) {
  if (row.kind === 'flag') return value === true;
  if (row.kind === 'counter') return value >= row.goal;
  return value.length >= row.goal;
}

function achCopyProgress(progress) {
  return { ...progress, unlocked: { ...progress.unlocked }, counters: { ...progress.counters }, sets: { ...progress.sets } };
}

function achApplyResult(draft, row, result, now) {
  const current = achCurrentValue(draft.progress, row);
  const value = achNextValue(row, result, current);
  if (value === current) return;
  if (draft.progress === draft.base) draft.progress = achCopyProgress(draft.base);
  if (row.kind === 'counter') draft.progress.counters[row.id] = value;
  if (row.kind === 'set') draft.progress.sets[row.id] = value;
  if (!achIsComplete(row, value)) return;
  draft.progress.unlocked[row.id] = now;
  draft.unlocked.push(row.id);
}

function achNextSession(session, type, payload, ctx) {
  const transition = ACH_RULESET.ACH_SESSION_TRANSITIONS[type];
  const patch = transition ? transition(payload, ctx, session) : null;
  if (!patch || Object.keys(patch).every(key => session[key] === patch[key])) return session;
  return { ...session, ...patch };
}

function achEvaluate(progress, session, type, payload, ctx, now) {
  const eventPayload = payload || {};
  const eventCtx = ctx || {};
  const draft = { base: progress, progress, unlocked: [] };
  for (const row of ACH_EVENT_INDEX[type] || []) {
    if (achIsUnlocked(progress, row.id)) continue;
    const result = ACH_RULESET.ACH_RULES[row.id][type](eventPayload, eventCtx, session, achCurrentValue(progress, row));
    achApplyResult(draft, row, result, now);
  }
  return { progress: draft.progress, session: achNextSession(session, type, eventPayload, eventCtx), unlocked: draft.unlocked };
}

function achProgressOf(progress, id) {
  const row = ACH_RULESET.ACH_CATALOGUE.find(entry => entry.id === id);
  if (!row) return null;
  const done = achIsUnlocked(progress, id);
  const current = achCurrentValue(progress, row);
  const value = row.kind === 'flag' ? (done ? 1 : 0) : row.kind === 'counter' ? current : current.length;
  return { value, goal: row.goal, done, date: done ? progress.unlocked[id] : null };
}

function achValidBests(shiftBests) {
  if (!shiftBests || typeof shiftBests !== 'object' || Array.isArray(shiftBests)) return [];
  return Object.entries(shiftBests).filter(([, best]) => best && typeof best === 'object' && !Array.isArray(best));
}

function achSeedFromBests(progress, shiftBests, now) {
  const draft = { base: progress, progress, unlocked: [] };
  const bests = achValidBests(shiftBests);
  for (const row of ACH_SEED_ROWS) {
    for (const [job, best] of bests) {
      if (achIsUnlocked(draft.progress, row.id)) break;
      achApplyResult(draft, row, ACH_RULESET.ACH_SEED_RULES[row.id](best, job), now);
    }
  }
  return { progress: draft.progress, unlocked: draft.unlocked };
}

if (typeof module !== 'undefined') module.exports = { ACH_CATALOGUE: ACH_RULESET.ACH_CATALOGUE, achInitial, achSessionInitial, achEvaluate, achProgressOf, achSeedFromBests };
