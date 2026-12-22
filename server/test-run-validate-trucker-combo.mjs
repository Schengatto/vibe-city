import {
  shiftScoreExtras, clientCall, planDeliveries, deliveryPayload, startEntries, startFrameOf, validateRun, SHIFT_FRAMES, RUN, NOW,
} from './trucker-validate-kit.mjs';

let pass = 0, fail = 0;
const ok = (condition, message) => {
  if (condition) { pass++; console.log('  OK ', message); } else { fail++; console.log('  XX FAIL:', message); }
};

const INTEGRITIES = [100, 95, 100, 80];
const PX_PER_FRAME = 4;

function comboTruckerLog() {
  const log = [];
  let score = 0, baseScore = 0, combo = clientCall('comboInitial()'), previousPlan = null, endFrame = 0;
  const plans = planDeliveries(INTEGRITIES.length, Object.fromEntries(INTEGRITIES.map((integrity, index) => [index, { integrity, pxPerFrame: PX_PER_FRAME }])));
  plans.forEach(plan => {
    const frame = startFrameOf(plan, previousPlan, endFrame);
    const { travelFrames, ...payload } = deliveryPayload(plan);
    log.push(...startEntries(plan, frame, payload));
    endFrame = frame + travelFrames;
    const outcome = clientCall("comboApply(callInput.combo, 'job:complete', callInput.payload)", { combo, payload });
    combo = outcome.state;
    const basePoints = clientCall('jobScore(callInput)', payload);
    baseScore += basePoints;
    score += Math.round(basePoints * outcome.applied);
    log.push({ ...payload, type: 'job:complete', frame: endFrame });
    if (outcome.change) log.push({ type: 'combo:change', frame: endFrame, multiplier: outcome.change.multiplier, streak: outcome.change.streak });
    previousPlan = plan;
  });
  const encoded = clientCall(`encodeShiftLog(callInput, ${SHIFT_FRAMES})`, { job: 'trucker', startFrame: 0, score, log, logTruncated: false });
  return { encoded, baseScore };
}

console.log('# trucker shift with the combo active');
{
  const { encoded, baseScore } = comboTruckerLog();
  const verdict = validateRun({ run: RUN, log: encoded, name: 'FEDE', now: NOW });
  ok(shiftScoreExtras.length > 0, 'the combo bonus is registered as a shift score extra');
  ok(encoded.events.filter(tuple => tuple[0] === 'tc').length === 4, 'client encoder writes four tc tuples');
  ok(encoded.events.some(tuple => tuple[0] === 'cc' && tuple[2] >= 2), 'client encoder writes the x2 combo change');
  ok(encoded.score > baseScore, `the combo raises the client score (${encoded.score} > ${baseScore})`);
  ok(verdict.ok && verdict.value === encoded.score, `server accepts the run with the client total (${verdict.value ?? verdict.reason} vs ${encoded.score})`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
