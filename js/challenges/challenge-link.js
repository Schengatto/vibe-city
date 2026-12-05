const CHALLENGE_LINK_VERSION = 1;
const CHALLENGE_LINK_MAX_SCORE = 10000000;
const CHALLENGE_LINK_NAME_MAX = IMPORT_NAME_MAX_LENGTH;
const CHALLENGE_LINK_COMMON_KEYS = ['v', 'm', 's', 'p'];
const CHALLENGE_LINK_ROOM_PATTERN = /^[A-Z0-9]{4,12}$/;
const CHALLENGE_LINK_HIDDEN_CHARS = /[\p{Cc}\p{Cf}\p{Cs}]/u;
const CHALLENGE_LINK_RUN_FIELDS = {
  j: run => run.job,
  r: run => run.roomCode,
  k: run => (run.violence ? 1 : 0),
  c: run => run.challengeId,
};
const challengeLinkModes = new Map();

function registerChallengeLinkMode(mode, { keys, validate, toRunConfig, describe }) {
  if (challengeLinkModes.has(mode)) throw new Error('challenge link mode already registered: ' + mode);
  const unknownKey = keys.find(key => !Object.prototype.hasOwnProperty.call(CHALLENGE_LINK_RUN_FIELDS, key));
  if (unknownKey !== undefined) throw new Error('challenge link key without a run field: ' + unknownKey);
  challengeLinkModes.set(mode, { keys: keys.slice(), validate, toRunConfig, describe });
}

function encodeChallengeLink(run) {
  const mode = challengeLinkModes.get(run.mode);
  if (!mode) return null;
  const payload = { v: CHALLENGE_LINK_VERSION, m: run.mode };
  for (const key of mode.keys) payload[key] = CHALLENGE_LINK_RUN_FIELDS[key](run);
  payload.s = run.score;
  payload.p = String(run.from).trim();
  return textToBase64Url(JSON.stringify(payload));
}

function challengeLinkUrl(encoded) {
  return CANONICAL_ORIGIN + '/#ch=' + encoded;
}

function compareWithTarget(score, target) {
  if (score > target.score) return 'beaten';
  return score === target.score ? 'tie' : 'notBeaten';
}

function rejectChallengeLink(reason) {
  return { ok: false, reason };
}

function isChallengeLinkName(name) {
  return typeof name === 'string' && name.length >= 1 && name.length <= CHALLENGE_LINK_NAME_MAX
    && name.trim() === name && !CHALLENGE_LINK_HIDDEN_CHARS.test(name);
}

function hasExactChallengeLinkKeys(payload, modeKeys) {
  const expectedKeys = CHALLENGE_LINK_COMMON_KEYS.concat(modeKeys);
  const actualKeys = Object.keys(payload);
  return actualKeys.length === expectedKeys.length
    && expectedKeys.every(key => Object.prototype.hasOwnProperty.call(payload, key));
}

function parseChallengeLinkPayload(encoded) {
  try {
    const payload = JSON.parse(base64UrlToText(encoded));
    return payload !== null && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  } catch {
    return null;
  }
}

function readChallengeLink(encoded, nowMs) {
  if (typeof encoded !== 'string' || !CHALLENGE_LINK_PATTERN.test(encoded)) return rejectChallengeLink('format');
  const payload = parseChallengeLinkPayload(encoded);
  if (!payload) return rejectChallengeLink('payload');
  const modeName = Object.prototype.hasOwnProperty.call(payload, 'm') ? payload.m : undefined;
  const mode = typeof modeName === 'string' ? challengeLinkModes.get(modeName) : undefined;
  if (!mode) return rejectChallengeLink('mode');
  if (!hasExactChallengeLinkKeys(payload, mode.keys)) return rejectChallengeLink('keys');
  if (payload.v !== CHALLENGE_LINK_VERSION) return rejectChallengeLink('version');
  if (!Number.isInteger(payload.s) || payload.s < 0 || payload.s > CHALLENGE_LINK_MAX_SCORE) return rejectChallengeLink('score');
  if (!isChallengeLinkName(payload.p)) return rejectChallengeLink('name');
  const verdict = mode.validate(payload, nowMs);
  if (verdict !== true) return rejectChallengeLink(typeof verdict === 'string' ? verdict : 'rules');
  const setup = mode.toRunConfig(payload, nowMs);
  const runConfig = Object.assign({}, setup.runConfig, { target: { score: payload.s, from: payload.p } });
  return { ok: true, link: { mode: modeName, payload, runConfig, practice: setup.practice, describe: mode.describe(payload) } };
}

function decodeChallengeLink(encoded, nowMs) {
  try {
    return readChallengeLink(encoded, nowMs);
  } catch {
    return rejectChallengeLink('payload');
  }
}

function validateShiftChallengeLink(payload) {
  if (!SHIFT_JOBS.includes(payload.j)) return 'job';
  if (typeof payload.r !== 'string' || !CHALLENGE_LINK_ROOM_PATTERN.test(payload.r)) return 'room';
  return payload.k === 0 || payload.k === 1 ? true : 'violence';
}

registerChallengeLinkMode('shift', {
  keys: ['j', 'r', 'k'],
  validate: validateShiftChallengeLink,
  toRunConfig: payload => ({
    runConfig: { mode: 'shift', job: payload.j, minutes: SHIFT_MINUTES, roomCode: payload.r, mutators: [] },
    practice: false,
  }),
  describe: payload => ({
    titleKey: 'ch.what.shift',
    params: { job: payload.j, minutes: SHIFT_MINUTES, roomCode: payload.r, violence: payload.k === 1 },
  }),
});

registerChallengeLinkMode('survival', {
  keys: [],
  validate: () => true,
  toRunConfig: () => ({ runConfig: survivalRunConfig(), practice: false }),
  describe: () => ({ titleKey: 'ch.what.survival', params: {} }),
});

function isLinkableChallengeId(kind, challengeId, nowMs) {
  if (typeof challengeId !== 'string') return false;
  const parsed = parseChallengeId(challengeId);
  return !!parsed && parsed.kind === kind && challengeById(challengeId) !== null
    && parsed.startMs <= nowMs + CHALLENGE_DAY_MS;
}

function registerChallengeDefLinkMode(kind) {
  registerChallengeLinkMode(kind, {
    keys: ['c'],
    validate: (payload, nowMs) => isLinkableChallengeId(kind, payload.c, nowMs) || 'challenge',
    toRunConfig: (payload, nowMs) => {
      const definition = challengeById(payload.c);
      return {
        runConfig: {
          mode: kind, challengeId: definition.id, job: definition.job, minutes: definition.minutes,
          roomCode: definition.roomCode, mutators: definition.mutators.slice(),
        },
        practice: currentChallengeIds(nowMs)[kind] !== definition.id,
      };
    },
    describe: payload => ({ titleKey: 'ch.what.' + kind, params: { challengeId: payload.c } }),
  });
}

if (typeof challengeById === 'function') {
  registerChallengeDefLinkMode('daily');
  registerChallengeDefLinkMode('weekly');
}
