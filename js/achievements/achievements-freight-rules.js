const ACH_FREIGHT_CATALOGUE = [
  { id: 'truckerFirst', cat: 'freight', kind: 'flag', goal: 1 },
  { id: 'trucker25', cat: 'freight', kind: 'counter', goal: 25 },
  { id: 'freightPristine5', cat: 'freight', kind: 'counter', goal: 5 },
  { id: 'explosive10', cat: 'freight', kind: 'counter', goal: 10 },
  { id: 'longHaul', cat: 'freight', kind: 'flag', goal: 1 },
  { id: 'justInTime', cat: 'freight', kind: 'flag', goal: 1 },
  { id: 'truckerShift', cat: 'freight', kind: 'flag', goal: 1 },
  { id: 'truckerGold', cat: 'freight', kind: 'flag', goal: 1 },
  { id: 'intactLoad', cat: 'freight', kind: 'flag', goal: 1 },
  { id: 'powderKeg', cat: 'freight', kind: 'flag', goal: 1 },
];

const ACH_FREIGHT_LONG_HAUL_DISTANCE = 10000;
const ACH_FREIGHT_PRISTINE_INTEGRITY = 100;
const ACH_FREIGHT_JUST_IN_TIME_INTEGRITY = 90;

function achFreightDelivery(payload) {
  return payload.job === 'trucker';
}

function achFreightCounter(matches) {
  return (payload, ctx, session, current) => (achFreightDelivery(payload) && matches(payload) ? current + 1 : current);
}

function achFreightJustInTime(payload) {
  return payload.urgent === true && payload.cargo === 'explosive' && payload.timerLeft > 0 && payload.integrity >= ACH_FREIGHT_JUST_IN_TIME_INTEGRITY;
}

const ACH_FREIGHT_RULES = {
  truckerFirst: { 'job:complete': achFreightDelivery },
  trucker25: { 'job:complete': achFreightCounter(() => true) },
  freightPristine5: { 'job:complete': achFreightCounter(payload => payload.cargo === 'fragile' && payload.integrity === ACH_FREIGHT_PRISTINE_INTEGRITY) },
  explosive10: { 'job:complete': achFreightCounter(payload => payload.cargo === 'explosive') },
  longHaul: { 'job:complete': payload => achFreightDelivery(payload) && payload.distance > ACH_FREIGHT_LONG_HAUL_DISTANCE },
  justInTime: { 'job:complete': payload => achFreightDelivery(payload) && achFreightJustInTime(payload) },
};

if (typeof module !== 'undefined') module.exports = { ACH_FREIGHT_CATALOGUE, ACH_FREIGHT_RULES };
