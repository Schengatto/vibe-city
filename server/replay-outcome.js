'use strict';

const replayStats = require('./replay-stats');

const SKIPPED = 'replay-skipped';
const OUTCOME_BY_REASON = {
  replay_shape: 'replay-shape', header_mismatch: 'replay-shape', replay_missing: 'replay-missing', replay_toolong: 'replay-toolong',
  stale_build: 'replay-stale-build', replay_budget: 'replay-budget', replay_error: 'replay-error', replay_crash: 'replay-crash',
  replay_diverged: 'replay-diverged', replay_score: 'replay-score',
};
const ENGINE_PATTERNS = [
  ['webkit', /iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS/],
  ['firefox', /Firefox\//],
  ['chromium', /Chrome\/|Chromium\//],
  ['webkit', /AppleWebKit|Safari/],
];
const DETAIL_MAX_CHARS = 200;
const UNPRINTABLE_CHARS = /[\p{C}\p{Zl}\p{Zp}]/gu;

const log = (...parts) => console.log(new Date().toISOString(), '[replay]', ...parts);
const printable = text => String(text).slice(0, DETAIL_MAX_CHARS).replace(UNPRINTABLE_CHARS, ' ');

function engineFamily(userAgent) {
  const match = ENGINE_PATTERNS.find(([, pattern]) => pattern.test(String(userAgent || '')));
  return match ? match[0] : 'other';
}

function outcomeOf(judgement, claimedValue) {
  if (!judgement.ok) return OUTCOME_BY_REASON[judgement.reason] || SKIPPED;
  return judgement.value === claimedValue ? 'replay-ok' : 'replay-score';
}

function outcomeDetails(outcome, judgement, claimedValue) {
  if (outcome === 'replay-diverged') return [`frame=${judgement.frame}`];
  if (outcome === 'replay-score') return [`claimed=${claimedValue}`, `replayed=${judgement.value}`];
  if (judgement.ok) return [];
  return [`reason=${judgement.reason}`, ...(judgement.detail ? [`detail=${printable(judgement.detail)}`] : [])];
}

function recordOutcome({ run, verdict, engine, replayMode }, judgement, { ticks = 0, cpuMs = 0 } = {}) {
  try {
    const outcome = outcomeOf(judgement, verdict.value);
    const cpuMsPerTick = ticks > 0 ? (cpuMs / ticks).toFixed(3) : '0';
    log(outcome, `mode=${replayMode}`, `run=${run.mode}`, `job=${run.job}`, `ticks=${ticks}`, `cpuMsPerTick=${cpuMsPerTick}`, `engine=${engine}`,
      ...outcomeDetails(outcome, judgement, verdict.value));
    replayStats.record({ engine, runMode: run.mode, replayMode, outcome, ticks, cpuMs });
  } catch (error) {
    log('outcome-error', printable(error && error.message));
  }
}

module.exports = { engineFamily, outcomeOf, recordOutcome, SKIPPED };
