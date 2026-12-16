const REPLAY_ANGLE_MAX = 805;
const REPLAY_VIEW_MAX = 16384;
const REPLAY_VARINT_MAX = 0xffffffff;
const REPLAY_VARINT_MAX_BYTES = 5;
const REPLAY_KIND = { dirs: 1, fire: 2, aim: 3, drive: 4, action: 5, view: 6, touch: 7 };
const SIM_ACTION = { car: 1, horn: 2, jobs: 3, oil: 4, weapon0: 10 };
const SIM_ACTION_WEAPON_MAX = 63;

const isSimActionCode = code => (code >= SIM_ACTION.car && code <= SIM_ACTION.oil) || (code >= SIM_ACTION.weapon0 && code <= SIM_ACTION_WEAPON_MAX);
const REPLAY_BYTE_RULES = {
  [REPLAY_KIND.dirs]: value => value <= 15,
  [REPLAY_KIND.fire]: value => value <= 3,
  [REPLAY_KIND.action]: isSimActionCode,
  [REPLAY_KIND.touch]: value => value <= 1,
};
const replayIsAngle = value => Math.abs(value) <= REPLAY_ANGLE_MAX;
const replayIsViewSide = value => value >= 1 && value <= REPLAY_VIEW_MAX;
const replayZigzag = value => (value < 0 ? -2 * value - 1 : 2 * value);
const replayUnzigzag = value => (value % 2 ? -(value + 1) / 2 : value / 2);

function replayWriteVarint(bytes, value) {
  let rest = value;
  while (rest >= 0x80) { bytes.push((rest % 0x80) | 0x80); rest = Math.floor(rest / 0x80); }
  bytes.push(rest);
}
const replayReadByte = reader => (reader.pos < reader.bytes.length ? reader.bytes[reader.pos++] : -1);

function replayReadVarint(reader) {
  let value = 0, scale = 1;
  for (let index = 0; index < REPLAY_VARINT_MAX_BYTES; index++) {
    const byte = replayReadByte(reader);
    if (byte < 0) return -1;
    value += (byte & 0x7f) * scale;
    if (byte < 0x80) return value <= REPLAY_VARINT_MAX ? value : -1;
    scale *= 0x80;
  }
  return -1;
}

function replayWritePayload(bytes, record, cursor) {
  const value = record.value;
  if (record.kind === REPLAY_KIND.aim) { replayWriteVarint(bytes, replayZigzag(value - cursor.aim)); cursor.aim = value; return; }
  if (record.kind === REPLAY_KIND.drive) { bytes.push(value[0]); replayWriteVarint(bytes, replayZigzag(value[1])); return; }
  if (record.kind === REPLAY_KIND.view) { replayWriteVarint(bytes, value[0]); replayWriteVarint(bytes, value[1]); return; }
  bytes.push(value);
}

function encodeInputs(records) {
  const bytes = [];
  const cursor = { tick: 0, aim: 0 };
  for (const record of records) {
    replayWriteVarint(bytes, record.t - cursor.tick);
    cursor.tick = record.t;
    bytes.push(record.kind);
    replayWritePayload(bytes, record, cursor);
  }
  return Uint8Array.from(bytes);
}

function replayReadAim(reader, cursor) {
  const delta = replayReadVarint(reader);
  if (delta < 0) return null;
  const aim = cursor.aim + replayUnzigzag(delta);
  if (!replayIsAngle(aim)) return null;
  cursor.aim = aim;
  return aim;
}

function replayReadDrive(reader) {
  const active = replayReadByte(reader);
  const angle = replayReadVarint(reader);
  if (active < 0 || active > 1 || angle < 0) return null;
  const angleQ = replayUnzigzag(angle);
  return replayIsAngle(angleQ) ? [active, angleQ] : null;
}

function replayReadView(reader) {
  const width = replayReadVarint(reader), height = replayReadVarint(reader);
  return replayIsViewSide(width) && replayIsViewSide(height) ? [width, height] : null;
}

function replayReadPayload(reader, kind, cursor) {
  if (kind === REPLAY_KIND.aim) return replayReadAim(reader, cursor);
  if (kind === REPLAY_KIND.drive) return replayReadDrive(reader);
  if (kind === REPLAY_KIND.view) return replayReadView(reader);
  const rule = REPLAY_BYTE_RULES[kind];
  if (!rule) return null;
  const value = replayReadByte(reader);
  return value >= 0 && rule(value) ? value : null;
}

function replayReadRecord(reader, cursor) {
  const dt = replayReadVarint(reader);
  const kind = replayReadByte(reader);
  if (dt < 0 || kind < 0) return null;
  const value = replayReadPayload(reader, kind, cursor);
  if (value === null) return null;
  cursor.tick += dt;
  return { t: cursor.tick, kind, value };
}

function decodeInputs(bytes) {
  const reader = { bytes, pos: 0 };
  const cursor = { tick: 0, aim: 0 };
  const records = [];
  while (reader.pos < bytes.length) {
    const record = replayReadRecord(reader, cursor);
    if (!record) return { ok: false, reason: 'replay_shape' };
    records.push(record);
  }
  return { ok: true, records };
}

if (typeof module !== 'undefined') module.exports = { REPLAY_KIND, SIM_ACTION, isSimActionCode, encodeInputs, decodeInputs };
