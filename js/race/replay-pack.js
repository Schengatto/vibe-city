const REPLAY_FORMAT_VERSION = 1;
const REPLAY_INPUTS_MAX_CHARS = 262144;
const REPLAY_INFLATED_MAX_BYTES = 524288;
const REPLAY_HASH_EVERY = 600;
const REPLAY_FRAMES_MAX = 3 * 60 * 60 * 60;
const REPLAY_BUILD_MAX_CHARS = 64;
const REPLAY_BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function replayBytesToBase64Url(bytes) {
  let text = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const chunk = (bytes[index] << 16) | ((bytes[index + 1] || 0) << 8) | (bytes[index + 2] || 0);
    const length = Math.min(4, Math.ceil((bytes.length - index) * 4 / 3));
    for (let slot = 0; slot < length; slot++) text += REPLAY_BASE64URL_ALPHABET[(chunk >> (18 - 6 * slot)) & 63];
  }
  return text;
}

function replayBase64UrlToBytes(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor(text.length * 3 / 4));
  let bits = 0, bitCount = 0, pos = 0;
  for (const char of text) {
    bits = ((bits << 6) | REPLAY_BASE64URL_ALPHABET.indexOf(char)) & 0xffffff;
    bitCount += 6;
    if (bitCount >= 8) { bitCount -= 8; bytes[pos++] = (bits >> bitCount) & 0xff; }
  }
  return bytes;
}

async function replayDeflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function packReplay({ build, frames, boot, records, hashes }, { deflateRaw = replayDeflateRaw } = {}) {
  const bytes = encodeInputs(records);
  if (bytes.length > REPLAY_INFLATED_MAX_BYTES) return null;
  const inputs = replayBytesToBase64Url(await deflateRaw(bytes));
  if (inputs.length > REPLAY_INPUTS_MAX_CHARS) return null;
  return { v: REPLAY_FORMAT_VERSION, build, frames, boot, inputs, hashes: hashes.slice() };
}
const replayIsPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const replayIsUint32 = value => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

function replayHeaderError(replay) {
  if (!replayIsPlainObject(replay)) return 'not_object';
  if (replay.v !== REPLAY_FORMAT_VERSION) return 'version';
  if (typeof replay.build !== 'string' || replay.build.length > REPLAY_BUILD_MAX_CHARS) return 'build';
  if (!Number.isInteger(replay.frames) || replay.frames < 1 || replay.frames > REPLAY_FRAMES_MAX) return 'frames';
  if (!replayIsPlainObject(replay.boot)) return 'boot';
  if (typeof replay.inputs !== 'string' || replay.inputs.length > REPLAY_INPUTS_MAX_CHARS) return 'inputs';
  const hashes = replay.hashes;
  if (!Array.isArray(hashes) || hashes.length !== Math.ceil(replay.frames / REPLAY_HASH_EVERY) || !hashes.every(replayIsUint32)) return 'hashes';
  return null;
}

function replayInflate(inflateRaw, compressed) {
  try {
    const bytes = inflateRaw(compressed, REPLAY_INFLATED_MAX_BYTES);
    return bytes && bytes.length <= REPLAY_INFLATED_MAX_BYTES ? bytes : null;
  } catch (error) { return null; }
}

function replayReadStream(replay, inflateRaw) {
  const compressed = replayBase64UrlToBytes(replay.inputs);
  if (!compressed) return { detail: 'inputs_encoding' };
  const bytes = replayInflate(inflateRaw, compressed);
  if (!bytes) return { detail: 'inputs_inflate' };
  const decoded = decodeInputs(bytes);
  if (!decoded.ok) return { detail: 'inputs_stream' };
  const last = decoded.records[decoded.records.length - 1];
  if (last && last.t >= replay.frames) return { detail: 'inputs_past_frames' };
  return { records: decoded.records };
}

function unpackReplay(replay, { inflateRaw } = {}) {
  const headerError = replayHeaderError(replay);
  if (headerError) return { ok: false, reason: 'replay_shape', detail: headerError };
  const stream = replayReadStream(replay, inflateRaw);
  if (stream.detail) return { ok: false, reason: 'replay_shape', detail: stream.detail };
  const header = { v: replay.v, build: replay.build, frames: replay.frames, boot: replay.boot };
  return { ok: true, header, records: stream.records, hashes: replay.hashes.slice() };
}
