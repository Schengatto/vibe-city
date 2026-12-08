const MAP_DIMS = { P: [184, 184], M: [184, 368], G: [368, 368], I: [1536, 1536] };
const LM_DEFS = [
  { type: 'police',   w: 7, h: 5, count: 2 },
  { type: 'hospital', w: 8, h: 6, count: 2 },
  { type: 'fire',     w: 6, h: 5, count: 2 },
  { type: 'bank',     w: 6, h: 5, count: 2 },
  { type: 'market',   w: 9, h: 6, count: 2 },
  { type: 'pizzeria', w: 6, h: 5, count: 2 },
  { type: 'gunshop',  w: 6, h: 5, count: 2 },
];

const ARENA_FORMAT_VERSION = 1;
const ARENA_MAX_BYTES = 16384;
const ARENA_NAME_MAX = 32;
const ARENA_SEED_PATTERN = /^[A-Z0-9]{4,12}$/;
const ARENA_DISTRICT_KINDS = ['mixed', 'residential', 'industrial', 'chinatown', 'port', 'downtown'];
const ARENA_CATEGORY_KINDS = ['park', 'plaza'];
const ARENA_LATTICE_MARGIN = 8;
const ARENA_LATTICE_PITCH = 24;
const ARENA_BLOCK_PERIOD = 14;
const ARENA_ID_LENGTH = 6;
const ARENA_ID_MODULUS = 36 ** ARENA_ID_LENGTH;
const ARENA_FNV_PRIME = 16777619;
const ARENA_FNV_OFFSETS = [0x811c9dc5, 0x2f1b6d4b];

function arenaLattice(size) {
  const [width, height] = MAP_DIMS[size];
  const count = span => Math.round((span - 2 * ARENA_LATTICE_MARGIN) / ARENA_LATTICE_PITCH) + 1;
  return { nx: count(width), ny: count(height), cols: Math.ceil(width / ARENA_BLOCK_PERIOD), rows: Math.ceil(height / ARENA_BLOCK_PERIOD) };
}

function arenaUtf8Length(text) {
  let bytes = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0);
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function arenaFnv1a(text, offset) {
  let hash = offset;
  for (let k = 0; k < text.length; k++) hash = Math.imul(hash ^ text.charCodeAt(k), ARENA_FNV_PRIME);
  return hash >>> 0;
}

function arenaId(canonicalJson) {
  return ARENA_FNV_OFFSETS
    .map(offset => (arenaFnv1a(canonicalJson, offset) % ARENA_ID_MODULUS).toString(36).padStart(ARENA_ID_LENGTH, '0'))
    .join('');
}

function arenaLandmarkOrder(type) {
  const index = LM_DEFS.findIndex(def => def.type === type);
  return index < 0 ? LM_DEFS.length : index;
}

function canonicalArenaJson(def) {
  const roads = def.edits.roads.map(road => [road[0], road[1], road[2]]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const blocks = def.edits.blocks.map(block => [block[0], block[1], block[2]]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const landmarks = def.edits.landmarks.map(landmark => [landmark[0], landmark[1], landmark[2]])
    .sort((p, q) => arenaLandmarkOrder(p[0]) - arenaLandmarkOrder(q[0]) || p[2] - q[2] || p[1] - q[1]);
  return JSON.stringify({ v: def.v, name: def.name.trim(), size: def.size, seed: def.seed, edits: { roads, blocks, landmarks } });
}

function parseArenaJson(text, staticErrors = arenaStaticErrors) {
  if (typeof text !== 'string') return { ok: false, errors: [{ code: 'bad-json', at: [] }] };
  if (text.length > ARENA_MAX_BYTES * 8) return { ok: false, errors: [{ code: 'too-large', at: [] }] };
  let parsed;
  try { parsed = JSON.parse(text); } catch { return { ok: false, errors: [{ code: 'bad-json', at: [] }] }; }
  const errors = staticErrors(parsed);
  if (errors.length) return { ok: false, errors };
  const json = canonicalArenaJson(parsed);
  return { ok: true, def: JSON.parse(json), json, id: arenaId(json) };
}

function decodeArenaGlobal(value) {
  if (typeof value !== 'string') return null;
  const result = parseArenaJson(value, arenaGenerationErrors);
  return result.ok ? result.def : null;
}

function arenaDeclaredName(text) {
  try {
    const name = JSON.parse(text).name;
    return typeof name === 'string' ? JSON.stringify(name) : 'without a name';
  } catch {
    return 'without a name';
  }
}

function arenaDecodeError(text) {
  const result = parseArenaJson(text, arenaGenerationErrors);
  const codes = result.ok ? 'none' : result.errors.map(error => error.code).join(', ');
  return new Error(`Arena ${arenaDeclaredName(text)} in ARENA_JSON does not decode (${codes})`);
}
