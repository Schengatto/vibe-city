import { createShareHarness, createTestReporter, NOW_MS, ORIGIN } from './challenge-share-test-kit.mjs';

const { ok, finish } = createTestReporter();
const { evaluate, run, decodePayload, buildShare, shiftResult, shiftConfig } = createShareHarness();
const encodePayload = payload => Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
const dailyId = evaluate(`currentChallengeIds(${NOW_MS}).daily`);
const weeklyId = evaluate(`currentChallengeIds(${NOW_MS}).weekly`);
const dailyConfig = { mode: 'daily', challengeId: dailyId, job: 'taxi', roomCode: 'PDAILY', mutators: [] };

console.log('1) buildResultChallengeShare');
const shiftShare = buildShare(shiftResult, shiftConfig, {});
const shiftPayload = decodePayload(shiftShare.url);
ok(shiftShare.url.startsWith(ORIGIN + '/#ch='), 'url starts with the canonical origin and #ch=');
ok(shiftPayload.m === 'shift' && shiftPayload.j === 'taxi' && shiftPayload.r === 'GABCDE' && shiftPayload.k === 1, 'payload keeps mode, job, room and armed flag');
ok(shiftPayload.s === 4210 && shiftPayload.p === 'Ada', 'payload carries the rounded score and the sender name');
ok(decodePayload(buildShare(shiftResult, shiftConfig, { violence: false }).url).k === 0, 'unarmed shift sets k to 0');
const dailyShare = buildShare({ mode: 'daily', complete: true, score: 900 }, dailyConfig, {});
ok(dailyShare !== null && decodePayload(dailyShare.url).c === dailyId, 'daily keeps the challenge id');
const weeklyShare = buildShare({ mode: 'weekly', complete: true, score: 900 }, { ...dailyConfig, mode: 'weekly', challengeId: weeklyId }, {});
ok(weeklyShare !== null && decodePayload(weeklyShare.url).c === weeklyId, 'weekly keeps the challenge id');
ok(buildShare({ mode: 'race', complete: true, score: 90 }, shiftConfig, {}) === null, 'race is not shareable');
const survivalShare = buildShare({ mode: 'survival', complete: true, score: 252000 }, { mode: 'survival', roomCode: 'PK3X9Q', mutators: [] }, {});
ok(survivalShare !== null && JSON.stringify(decodePayload(survivalShare.url)) === JSON.stringify({ v: 1, m: 'survival', s: 252000, p: 'Ada' }), 'survival shares only the time survived');
ok(survivalShare.text === 'Ada challenges you: beat 4:12 in Survival', `survival share text formats the time (${survivalShare.text})`);
ok(buildShare({ mode: 'survival', complete: false, score: 252000 }, { mode: 'survival', roomCode: 'PK3X9Q', mutators: [] }, {}) === null, 'a quit survival is not shareable');
ok(buildShare({ ...shiftResult, complete: false }, shiftConfig, {}) === null, 'an incomplete run is not shareable');
ok(buildShare(shiftResult, { ...shiftConfig, mutators: ['rain'] }, {}) === null, 'a shift with mutators is not shareable');
ok(buildShare(shiftResult, shiftConfig, { name: '' }) === null, 'empty name is rejected');
ok(buildShare(shiftResult, shiftConfig, { name: 'x'.repeat(200) }) === null, 'too long name is rejected');
ok(buildShare(shiftResult, shiftConfig, { name: 'Ada‮evil' }) === null, 'bidi control char in the name is rejected');
ok(buildShare({ ...shiftResult, score: 10000001 }, shiftConfig, {}) === null, 'score above the maximum is rejected');
ok(buildShare({ ...shiftResult, score: -5 }, shiftConfig, {}) === null, 'negative score is rejected');
ok(buildShare({ ...shiftResult, score: 0 }, shiftConfig, {}) !== null, 'a zero score is shareable');
ok(shiftShare.title === 'Challenge on Vibe City', 'title comes from ch.shareTitle');
ok(shiftShare.text.startsWith('Ada challenges you: beat 4,210 in a ') && shiftShare.text.endsWith('shift'), `text names sender, formatted score and the mode (${shiftShare.text})`);

console.log('2) send it back');
const incoming = { v: 1, m: 'shift', j: 'pizza', r: 'K7XR2D', k: 0, s: 4320, p: 'Enrico' };
run(`var incomingLink = decodeChallengeLink(${JSON.stringify(encodePayload(incoming))}, ${NOW_MS}).link; var sendBackConfig = challengeLinkRunConfig(incomingLink);`);
const sendBackConfig = evaluate('sendBackConfig');
const sendBack = buildShare({ mode: 'shift', complete: true, score: 5000 }, sendBackConfig, { name: 'Bea', violence: sendBackConfig.violence });
const sendBackPayload = decodePayload(sendBack.url);
ok(sendBackPayload.j === 'pizza' && sendBackPayload.r === 'K7XR2D' && sendBackPayload.k === 0, 'send back keeps the same rules');
ok(sendBackPayload.s === 5000 && sendBackPayload.p === 'Bea', 'send back carries the new score and name');

finish();
