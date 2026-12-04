'use strict';

const {
  MAX_RELAY_BUFFERED_BYTES, MAX_HOST_INPUT_BUFFERED_BYTES, HOST_PING_MIN_INTERVAL_MS, RTC_SIGNAL_KINDS,
  MAX_RTC_SDP_CHARS, MAX_RTC_ICE_CHARS, RTC_MIN_OFFER_INTERVAL_MS, RTC_MAX_ICE_PER_OFFER,
  FORWARDED_INPUT_NUMBER_FIELDS, FRAME_SEPARATOR_BYTE, SNAPSHOT_CODEC_HEADER, SNAPSHOT_PAYLOAD_PREFIX,
} = require('./server-config');
const { now, sendRaw } = require('./server-util');
const { hostModeActive } = require('./host-election');

function startsWithSnapshotPayload(data, payloadStart) {
  const payloadEnd = payloadStart + SNAPSHOT_PAYLOAD_PREFIX.length;
  return data.length >= payloadEnd
    && data.compare(SNAPSHOT_PAYLOAD_PREFIX, 0, SNAPSHOT_PAYLOAD_PREFIX.length, payloadStart, payloadEnd) === 0;
}
function sendSnapshotToGuest(room, guestId, payload, binary) {
  const target = room.players.get(guestId);
  if (!target || target.gone || !target.ws || target.ws.readyState !== 1) return;
  if (target.ws.bufferedAmount > MAX_RELAY_BUFFERED_BYTES) return;
  try { target.ws.send(payload, { binary }); } catch {}
}
function relaySnapshot(room, data) {
  const separatorAt = data.indexOf(FRAME_SEPARATOR_BYTE, 2);
  if (separatorAt < 0 || !startsWithSnapshotPayload(data, separatorAt + 1)) return;
  sendSnapshotToGuest(room, data.toString('utf8', 2, separatorAt), data.subarray(separatorAt + 1), false);
}
function relayBinarySnapshot(room, data) {
  const idLength = data[1];
  const payloadStart = 2 + idLength;
  if (!idLength || data.length <= payloadStart + SNAPSHOT_CODEC_HEADER.length) return;
  if (data[payloadStart] !== SNAPSHOT_CODEC_HEADER[0] || data[payloadStart + 1] !== SNAPSHOT_CODEC_HEADER[1]) return;
  sendSnapshotToGuest(room, data.toString('utf8', 2, payloadStart), data.subarray(payloadStart), true);
}
function forwardedInput(m, id) {
  const input = { t: 'i' };
  for (const field of FORWARDED_INPUT_NUMBER_FIELDS) if (Number.isFinite(m[field])) input[field] = m[field];
  if (m.drive && typeof m.drive === 'object') {
    input.drive = { active: !!m.drive.active, angle: Number.isFinite(m.drive.angle) ? m.drive.angle : 0 };
  }
  input.id = id;
  return input;
}
function forwardInputToHost(room, m, id) {
  const link = room.hostLink;
  if (!link || link.bufferedAmount > MAX_HOST_INPUT_BUFFERED_BYTES) return;
  sendRaw(link, forwardedInput(m, id));
}
function forwardHostPing(room, p, m) {
  const link = room.hostLink;
  if (!hostModeActive(room) || p.id === room.hostId || !Number.isFinite(m.c)) return;
  if (!link || link.readyState !== 1 || link.bufferedAmount > MAX_HOST_INPUT_BUFFERED_BYTES) return;
  const at = now();
  if (at - p.lastHostPingAt < HOST_PING_MIN_INTERVAL_MS) return;
  p.lastHostPingAt = at;
  p.hostPingC = m.c;
  sendRaw(link, { t: 'hping', c: m.c, from: p.id });
}
function relayHostPong(room, m) {
  const target = typeof m.to === 'string' && room.players.get(m.to);
  if (!target || target.gone || target.id === room.hostId) return;
  if (!Number.isFinite(m.c) || m.c !== target.hostPingC) return;
  target.hostPingC = null;
  sendRaw(target.ws, { t: 'hpong', c: m.c });
}
function rtcSignalWithinBudget(sender, targetId, kind) {
  if (!sender.rtcSignalBudget) sender.rtcSignalBudget = new Map();
  let budget = sender.rtcSignalBudget.get(targetId);
  if (!budget) { budget = { offerAt: -Infinity, iceCount: 0 }; sender.rtcSignalBudget.set(targetId, budget); }
  if (kind === 'offer') {
    const at = now();
    if (at - budget.offerAt < RTC_MIN_OFFER_INTERVAL_MS) return false;
    budget.offerAt = at;
    budget.iceCount = 0;
  } else if (kind === 'answer') budget.iceCount = 0;
  else if (budget.iceCount >= RTC_MAX_ICE_PER_OFFER) return false;
  else budget.iceCount++;
  return true;
}
function relayRtcSignal(room, sender, m) {
  if (!hostModeActive(room) || !room.hostId || !RTC_SIGNAL_KINDS.has(m.k)) return;
  if ((sender.id === room.hostId) === (m.to === room.hostId)) return;
  const target = room.players.get(m.to);
  if (!target || target.gone || !target.ws || target.ws.readyState !== 1) return;
  const payload = m.d;
  const payloadFits = m.k === 'ice'
    ? payload !== null && typeof payload === 'object' && !Array.isArray(payload) && JSON.stringify(payload).length <= MAX_RTC_ICE_CHARS
    : typeof payload === 'string' && payload.length <= MAX_RTC_SDP_CHARS;
  if (!payloadFits || !rtcSignalWithinBudget(sender, m.to, m.k)) return;
  sendRaw(target.ws, { t: 'rtc', from: sender.id, k: m.k, d: payload });
}

module.exports = {
  relaySnapshot, relayBinarySnapshot, forwardInputToHost, forwardHostPing, relayHostPong, relayRtcSignal,
};
