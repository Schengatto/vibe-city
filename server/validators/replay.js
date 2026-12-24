'use strict';

const { sameSet } = require('../run-validate');
const { loadPureScript } = require('../pure-scripts');
const { replayBootError, replayTickCap } = require('../replay-boot');
const { serverBuild } = require('../server-build');

const { replayHeaderError, REPLAY_HASH_EVERY } = loadPureScript('race/replay-pack.js', ['replayHeaderError', 'REPLAY_HASH_EVERY']);

const TOKEN_FIELDS = ['mode', 'roomCode', 'job', 'challengeId'];

const refusal = (reason, detail) => ({ ok: false, reason, detail });

function isStaleBuild(build) {
  const expectedBuild = serverBuild();
  return expectedBuild !== '' && build !== expectedBuild;
}

function mismatchedField({ run, log, replay }) {
  const { boot, frames } = replay;
  const tokenField = TOKEN_FIELDS.find(field => boot[field] !== run[field]);
  if (tokenField) return tokenField;
  if (!sameSet(boot.mutators, run.mutators) || !sameSet(boot.mutators, log.mutators)) return 'mutators';
  if (boot.peace !== false) return 'peace';
  if (boot.police !== true) return 'police';
  return frames === log.frames ? null : 'frames';
}

const validatedFieldsOf = ({ v, build, frames, boot, inputs, hashes }) => ({ v, build, frames, boot, inputs, hashes });

function prepare(ctx) {
  const { replay } = ctx;
  if (replay === undefined) return refusal('replay_missing');
  if (replay === null) return refusal('replay_toolong');
  const shapeError = replayHeaderError(replay) || replayBootError(replay.boot);
  if (shapeError) return refusal('replay_shape', shapeError);
  const mismatch = mismatchedField(ctx);
  if (mismatch) return refusal('header_mismatch', mismatch);
  if (isStaleBuild(replay.build)) return refusal('stale_build');
  if (replay.frames > replayTickCap(replay.boot)) return refusal('replay_budget', 'tick_cap');
  return { ok: true, replay: validatedFieldsOf(replay) };
}

function divergedFrame({ hashes, frames }, result) {
  const comparedCount = Math.max(hashes.length, result.hashes.length);
  for (let index = 0; index < comparedCount; index++) {
    if (hashes[index] !== result.hashes[index]) return Math.min((index + 1) * REPLAY_HASH_EVERY, frames);
  }
  return result.runEnd ? null : frames;
}

function judge({ replay }, result) {
  if (!result.ok) return refusal(result.reason, result.detail);
  const frame = divergedFrame(replay, result);
  if (frame !== null) return { ok: false, reason: 'replay_diverged', frame };
  const value = result.score;
  return Number.isInteger(value) && value > 0 ? { ok: true, value } : { ok: false, reason: 'replay_score', value };
}

function withReplay(readMode, inner) {
  function checkStart(body, now) {
    if (readMode() === 'enforce' && isStaleBuild(body.build)) return { ok: false, error: 'stale_build' };
    return inner.checkStart ? inner.checkStart(body, now) : { ok: true };
  }
  return { ...inner, checkStart, replay: { prepare, judge } };
}

module.exports = { withReplay };
