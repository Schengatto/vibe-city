'use strict';

const { loadPureScript } = require('../pure-scripts');
const { shiftScoreExtras } = require('./shift');

const { jobScore } = loadPureScript('missions/job-score.js', ['jobScore']);
const { COMBO_MAX, comboInitial, comboApply } = loadPureScript('runs/combo.js', ['COMBO_MAX', 'comboInitial', 'comboApply']);

const LOGGED_WANTED_BREAK = 'wanted';
const COMBO_SOURCES = {
  jc: event => ['job:complete', { timerLeft: event.timerLeft, frame: event.frame }],
  jf: event => ['job:fail', { frame: event.frame }],
  vd: event => ['vehicle:damage', { amount: event.amount, frame: event.frame }],
  pd: event => ['player:down', { frame: event.frame }],
};
const LOGGED_COMBO_TUPLES = {
  cc: event => ['cc', event.frame, event.multiplier, event.streak],
  cb: event => ['cb', event.frame, event.breakReason, event.multiplier],
};

function comboSourceOf(event) {
  if (Object.hasOwn(COMBO_SOURCES, event.type)) return COMBO_SOURCES[event.type](event);
  if (event.type === 'cb' && event.breakReason === LOGGED_WANTED_BREAK) {
    return ['wanted:change', { from: 0, to: 1, frame: event.frame }];
  }
  return null;
}

function replayedComboTuple(outcome, frame) {
  if (outcome.change) return ['cc', frame, outcome.change.multiplier, outcome.change.streak];
  if (outcome.broke) return ['cb', frame, outcome.broke.reason, outcome.broke.multiplier];
  return null;
}

function comboBonus(completion, job, multiplier) {
  const { pay, tip, timerLeft, timerTotal } = completion;
  const basePoints = jobScore({ job, pay, tip, timerLeft, timerTotal });
  return Math.round(basePoints * multiplier) - basePoints;
}

function replayCombo(events, job) {
  let state = comboInitial();
  let bonus = 0;
  const replayedTuples = [];
  for (const event of events) {
    const source = comboSourceOf(event);
    if (!source) continue;
    const outcome = comboApply(state, ...source);
    state = outcome.state;
    const tuple = replayedComboTuple(outcome, event.frame);
    if (tuple) replayedTuples.push(tuple);
    if (outcome.applied !== null) bonus += comboBonus(event, job, outcome.applied);
  }
  return { bonus, replayedTuples };
}

const sameTuple = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);
const sameTuples = (left, right) => left.length === right.length && left.every((tuple, index) => sameTuple(tuple, right[index]));

function shiftComboBonus(events, job) {
  const loggedComboEvents = events.filter(event => Object.hasOwn(LOGGED_COMBO_TUPLES, event.type));
  if (loggedComboEvents.some(event => event.multiplier > COMBO_MAX)) return NaN;
  const loggedTuples = loggedComboEvents.map(event => LOGGED_COMBO_TUPLES[event.type](event));
  const { bonus, replayedTuples } = replayCombo(events, job);
  return sameTuples(replayedTuples, loggedTuples) ? bonus : NaN;
}

shiftScoreExtras.push(shiftComboBonus);

module.exports = { shiftComboBonus, replayCombo };
