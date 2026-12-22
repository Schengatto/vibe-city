const ACH_FREIGHT_RULESET = typeof module !== 'undefined'
  ? require('./achievements-freight-rules.js')
  : { ACH_FREIGHT_CATALOGUE, ACH_FREIGHT_RULES };

const ACH_CATALOGUE = [
  { id: 'firstShift', cat: 'jobs', kind: 'flag', goal: 1 },
  { id: 'taxi25', cat: 'jobs', kind: 'counter', goal: 25 },
  { id: 'pizza25', cat: 'jobs', kind: 'counter', goal: 25 },
  { id: 'ambulance25', cat: 'jobs', kind: 'counter', goal: 25 },
  { id: 'patrol25', cat: 'jobs', kind: 'counter', goal: 25 },
  { id: 'fire25', cat: 'jobs', kind: 'counter', goal: 25 },
  { id: 'jobs200', cat: 'jobs', kind: 'counter', goal: 200 },
  { id: 'allRounder', cat: 'jobs', kind: 'set', goal: 5 },
  { id: 'cleanTaxi10', cat: 'skill', kind: 'counter', goal: 10 },
  { id: 'photoFinish', cat: 'skill', kind: 'flag', goal: 1 },
  { id: 'speedDemon', cat: 'skill', kind: 'flag', goal: 1 },
  { id: 'onTheRun', cat: 'skill', kind: 'flag', goal: 1 },
  { id: 'bulletproof', cat: 'skill', kind: 'flag', goal: 1 },
  { id: 'backToWork', cat: 'skill', kind: 'flag', goal: 1 },
  { id: 'bronzeAny', cat: 'medals', kind: 'flag', goal: 1 },
  { id: 'silverAny', cat: 'medals', kind: 'flag', goal: 1 },
  { id: 'goldAny', cat: 'medals', kind: 'flag', goal: 1 },
  { id: 'goldAll', cat: 'medals', kind: 'set', goal: 6 },
  { id: 'personalBest5', cat: 'medals', kind: 'counter', goal: 5 },
  { id: 'tankDriver', cat: 'chaos', kind: 'flag', goal: 1 },
  { id: 'garage', cat: 'chaos', kind: 'set', goal: 8 },
  { id: 'slippery', cat: 'chaos', kind: 'flag', goal: 1 },
  { id: 'fiveStars', cat: 'chaos', kind: 'flag', goal: 1 },
  { id: 'pacifist', cat: 'chaos', kind: 'flag', goal: 1 },
  { id: 'heavyMetal', cat: 'chaos', kind: 'flag', goal: 1 },
  { id: 'comboX3', cat: 'combo', kind: 'flag', goal: 1 },
  { id: 'comboX5', cat: 'combo', kind: 'flag', goal: 1 },
  { id: 'comboShift', cat: 'combo', kind: 'flag', goal: 1 },
  ...ACH_FREIGHT_RULESET.ACH_FREIGHT_CATALOGUE,
];

const ACH_MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 };
const ACH_PHOTO_FINISH_FRAMES = 60;
const ACH_BACK_TO_WORK_FRAMES = 3600;
const ACH_SLIPPERY_ARM_WANTED = 4;
const ACH_COMBO_TRIPLE = 3;
const ACH_COMBO_TOP = 5;
const ACH_COMBO_SHIFT_JOBS = 8;
const ACH_FREIGHT_INTACT_INTEGRITY = 90;
const ACH_INTACT_LOAD_JOBS = 5;
const ACH_POWDER_KEG_LOADS = 3;

function achMedalRank(medal) {
  return Object.prototype.hasOwnProperty.call(ACH_MEDAL_RANK, medal) ? ACH_MEDAL_RANK[medal] : 0;
}

function achShiftComplete(payload) {
  return payload.mode === 'shift' && payload.complete === true;
}

function achJobCounter(job) {
  return (payload, ctx, session, current) => (payload.job === job ? current + 1 : current);
}

function achShiftMedalAtLeast(rank) {
  return payload => achShiftComplete(payload) && achMedalRank(payload.medal) >= rank;
}

function achBackInTime(payload, session) {
  const elapsed = payload.frame - session.lastDownFrame;
  return Number.isFinite(payload.frame) && session.lastDownFrame >= 0 && elapsed >= 0 && elapsed <= ACH_BACK_TO_WORK_FRAMES;
}

function achUnbrokenComboShift(payload, session) {
  return achShiftComplete(payload) && payload.jobsDone >= ACH_COMBO_SHIFT_JOBS && session.runComboBreaks === 0;
}

function achTruckerShiftComplete(payload) {
  return achShiftComplete(payload) && payload.job === 'trucker';
}

function achTruckerDeliveryTally(payload, ctx, session) {
  if (payload.job !== 'trucker') return null;
  return {
    runFreightDamaged: session.runFreightDamaged + (payload.integrity < ACH_FREIGHT_INTACT_INTEGRITY ? 1 : 0),
    runExplosiveDelivered: session.runExplosiveDelivered + (payload.cargo === 'explosive' ? 1 : 0),
  };
}

const ACH_RULES = {
  firstShift: { 'run:end': achShiftComplete },
  taxi25: { 'job:complete': achJobCounter('taxi') },
  pizza25: { 'job:complete': achJobCounter('pizza') },
  ambulance25: { 'job:complete': achJobCounter('ambulance') },
  patrol25: { 'job:complete': achJobCounter('patrol') },
  fire25: { 'job:complete': achJobCounter('fire') },
  jobs200: { 'job:complete': (payload, ctx, session, current) => current + 1 },
  allRounder: { 'job:complete': payload => payload.job !== 'gifts' && payload.job !== 'trucker' && payload.job },
  cleanTaxi10: {
    'job:complete': (payload, ctx, session, current) => {
      if (payload.job !== 'taxi') return current;
      return session.rideDamaged ? 0 : current + 1;
    },
    'job:fail': (payload, ctx, session, current) => (payload.job === 'taxi' ? 0 : current),
  },
  photoFinish: { 'job:complete': payload => payload.timerLeft > 0 && payload.timerLeft <= ACH_PHOTO_FINISH_FRAMES },
  speedDemon: { 'job:complete': payload => payload.timerTotal > 0 && payload.timerLeft >= payload.timerTotal / 2 },
  onTheRun: { 'job:complete': (payload, ctx) => ctx.wanted >= 3 },
  bulletproof: { 'run:end': payload => achShiftComplete(payload) && payload.jobsFailed === 0 && payload.jobsDone >= 5 },
  backToWork: { 'job:complete': (payload, ctx, session) => achBackInTime(payload, session) },
  bronzeAny: { 'run:end': achShiftMedalAtLeast(1) },
  silverAny: { 'run:end': achShiftMedalAtLeast(2) },
  goldAny: { 'run:end': achShiftMedalAtLeast(3) },
  goldAll: { 'run:end': payload => (achShiftComplete(payload) && payload.medal === 'gold' ? payload.job : null) },
  personalBest5: { 'run:end': (payload, ctx, session, current) => (payload.newBest === true && payload.mode !== 'xmas' ? current + 1 : current) },
  tankDriver: { 'vehicle:enter': payload => payload.vehicleKind === 'tank' },
  garage: { 'vehicle:enter': payload => payload.vehicleKind !== 'sleigh' && payload.vehicleKind },
  slippery: {
    'wanted:change': (payload, ctx, session) => payload.to === 0 && payload.from === 1 && session.slipperyArmed && !!ctx.vehicleKind,
  },
  fiveStars: { 'wanted:change': payload => payload.to === 5 },
  pacifist: { 'run:end': (payload, ctx, session) => achShiftComplete(payload) && session.runKills === 0 },
  heavyMetal: { kill: (payload, ctx) => payload.victimKind === 'soldier' && ctx.vehicleKind === 'tank' },
  comboX3: { 'combo:change': payload => payload.multiplier >= ACH_COMBO_TRIPLE },
  comboX5: { 'combo:change': payload => payload.multiplier === ACH_COMBO_TOP },
  comboShift: { 'run:end': (payload, ctx, session) => achUnbrokenComboShift(payload, session) },
  ...ACH_FREIGHT_RULESET.ACH_FREIGHT_RULES,
  truckerShift: { 'run:end': achTruckerShiftComplete },
  truckerGold: { 'run:end': payload => achTruckerShiftComplete(payload) && payload.medal === 'gold' },
  intactLoad: { 'run:end': (payload, ctx, session) => achTruckerShiftComplete(payload) && payload.jobsDone >= ACH_INTACT_LOAD_JOBS && session.runFreightDamaged === 0 },
  powderKeg: { 'run:end': (payload, ctx, session) => achTruckerShiftComplete(payload) && session.runExplosiveDelivered >= ACH_POWDER_KEG_LOADS },
};

const ACH_SESSION_TRANSITIONS = {
  'run:start': () => ({ runKills: 0, runComboBreaks: 0, runFreightDamaged: 0, runExplosiveDelivered: 0 }),
  'job:complete': achTruckerDeliveryTally,
  'job:start': payload => (payload.job === 'taxi' ? { rideDamaged: false } : null),
  'vehicle:damage': () => ({ rideDamaged: true }),
  kill: (payload, ctx, session) => ({ runKills: session.runKills + 1 }),
  'combo:break': (payload, ctx, session) => ({ runComboBreaks: session.runComboBreaks + 1 }),
  'player:down': payload => (Number.isFinite(payload.frame) ? { lastDownFrame: payload.frame, slipperyArmed: false } : { slipperyArmed: false }),
  'vehicle:enter': () => ({ slipperyArmed: false }),
  'wanted:change': (payload, ctx) => {
    if (payload.to >= ACH_SLIPPERY_ARM_WANTED && ctx.vehicleKind) return { slipperyArmed: true };
    return payload.to === 0 ? { slipperyArmed: false } : null;
  },
};

const ACH_SEED_RULES = {
  bronzeAny: best => achMedalRank(best.medal) >= 1,
  silverAny: best => achMedalRank(best.medal) >= 2,
  goldAny: best => achMedalRank(best.medal) >= 3,
  goldAll: (best, job) => (best.medal === 'gold' ? job : null),
};

if (typeof module !== 'undefined') module.exports = { ACH_CATALOGUE, ACH_RULES, ACH_SESSION_TRANSITIONS, ACH_SEED_RULES };
