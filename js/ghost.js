const GHOST_SAMPLE_FRAMES = 6;
const GHOST_MAX_CHARS = 16384;
const GHOST_MAX_STEP = 127;
const GHOST_ANGLE_STEPS = 256;
const GHOST_FIRST_BYTES = 5;
const GHOST_STEP_BYTES = 3;
const GHOST_COORDINATE_MAX = 0xFFFF;
const GHOST_TURN = Math.PI * 2;
const GHOST_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const GHOST_TEXT_PATTERN = /^[A-Za-z0-9_-]+$/;

const ghostSignedByte = byte => (byte << 24) >> 24;
const ghostEncodedLength = byteCount => Math.ceil(byteCount * 4 / 3);

function ghostQuantize(sample) {
  if (!sample || ![sample.x, sample.y, sample.a].every(Number.isFinite)) return null;
  const step = ((Math.round(sample.a * GHOST_ANGLE_STEPS / GHOST_TURN) % GHOST_ANGLE_STEPS) + GHOST_ANGLE_STEPS) % GHOST_ANGLE_STEPS;
  return { x: Math.round(sample.x), y: Math.round(sample.y), step };
}

function ghostBytesToText(bytes) {
  let text = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const chunk = (bytes[index] << 16) | ((bytes[index + 1] || 0) << 8) | (bytes[index + 2] || 0);
    const charCount = Math.min(4, ghostEncodedLength(bytes.length - index));
    for (let charIndex = 0; charIndex < charCount; charIndex++) text += GHOST_ALPHABET[(chunk >> (18 - 6 * charIndex)) & 63];
  }
  return text;
}

function ghostTextToBytes(text) {
  if (text.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor(text.length * 3 / 4));
  let byteIndex = 0, buffer = 0, bufferedBits = 0;
  for (const char of text) {
    buffer = ((buffer << 6) | GHOST_ALPHABET.indexOf(char)) & 0xFFFF;
    bufferedBits += 6;
    if (bufferedBits < 8) continue;
    bufferedBits -= 8;
    bytes[byteIndex++] = (buffer >> bufferedBits) & 255;
  }
  return buffer & ((1 << bufferedBits) - 1) ? null : bytes;
}

function ghostEncode(samples) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const byteCount = GHOST_FIRST_BYTES + (samples.length - 1) * GHOST_STEP_BYTES;
  if (ghostEncodedLength(byteCount) > GHOST_MAX_CHARS) return null;
  const first = ghostQuantize(samples[0]);
  if (!first || first.x < 0 || first.y < 0 || first.x > GHOST_COORDINATE_MAX || first.y > GHOST_COORDINATE_MAX) return null;
  const bytes = new Uint8Array(byteCount);
  bytes.set([first.x & 255, first.x >> 8, first.y & 255, first.y >> 8, first.step]);
  let previous = first;
  for (let index = 1; index < samples.length; index++) {
    const current = ghostQuantize(samples[index]);
    if (!current) return null;
    const deltaX = current.x - previous.x, deltaY = current.y - previous.y;
    if (Math.abs(deltaX) > GHOST_MAX_STEP || Math.abs(deltaY) > GHOST_MAX_STEP) return null;
    bytes.set([deltaX & 255, deltaY & 255, (current.step - previous.step) & 255], GHOST_FIRST_BYTES + (index - 1) * GHOST_STEP_BYTES);
    previous = current;
  }
  return ghostBytesToText(bytes);
}

function ghostDecode(text) {
  if (typeof text !== 'string' || text.length > GHOST_MAX_CHARS || !GHOST_TEXT_PATTERN.test(text)) return null;
  const bytes = ghostTextToBytes(text);
  if (!bytes || bytes.length < GHOST_FIRST_BYTES || (bytes.length - GHOST_FIRST_BYTES) % GHOST_STEP_BYTES !== 0) return null;
  let x = bytes[0] | (bytes[1] << 8), y = bytes[2] | (bytes[3] << 8), step = bytes[4];
  const samples = [{ x, y, a: step * GHOST_TURN / GHOST_ANGLE_STEPS }];
  for (let index = GHOST_FIRST_BYTES; index < bytes.length; index += GHOST_STEP_BYTES) {
    x += ghostSignedByte(bytes[index]);
    y += ghostSignedByte(bytes[index + 1]);
    step = (step + bytes[index + 2]) % GHOST_ANGLE_STEPS;
    samples.push({ x, y, a: step * GHOST_TURN / GHOST_ANGLE_STEPS });
  }
  return samples;
}

function ghostAngleDelta(from, to) {
  return (((to - from + Math.PI) % GHOST_TURN) + GHOST_TURN) % GHOST_TURN - Math.PI;
}

function ghostSampleAt(samples, frame) {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const position = frame / GHOST_SAMPLE_FRAMES;
  if (!(position > 0)) return { ...samples[0] };
  const index = Math.floor(position);
  if (index >= samples.length - 1) return { ...samples[samples.length - 1] };
  const from = samples[index], to = samples[index + 1], blend = position - index;
  return { x: from.x + (to.x - from.x) * blend, y: from.y + (to.y - from.y) * blend, a: from.a + ghostAngleDelta(from.a, to.a) * blend };
}

if (typeof module !== 'undefined') module.exports = { GHOST_SAMPLE_FRAMES, GHOST_MAX_CHARS, ghostEncode, ghostDecode, ghostSampleAt };
