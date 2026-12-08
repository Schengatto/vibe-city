const ARENA_TOP_KEYS = ['v', 'name', 'size', 'seed', 'edits'];
const ARENA_EDIT_KEYS = ['roads', 'blocks', 'landmarks'];
const ARENA_FORBIDDEN_NAME_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u;
const ARENA_VISIBLE_NAME_CHARACTER = /[^\p{Z}\p{M}\u115F\u1160\u3164\uFFA0\u2800]/u;
const ARENA_STACKED_MARKS = /\p{M}{4,}/u;

const arenaIsPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const arenaHasExactKeys = (value, keys) => Object.keys(value).length === keys.length && keys.every(key => key in value);
const arenaIsTriple = (entry, kinds) => Array.isArray(entry) && entry.length === 3 && kinds.every((kind, index) => kind(entry[index]));
const arenaIsInteger = value => Number.isInteger(value);
const arenaIsText = value => typeof value === 'string';
const arenaIsSwitch = value => value === 0 || value === 1;
const ARENA_ALLOWED_SIZES = ['P', 'M', 'G'];
const arenaHasSize = def => arenaIsText(def.size) && ARENA_ALLOWED_SIZES.includes(def.size);

const ARENA_ENTRY_KINDS = {
  roads: [arenaIsInteger, arenaIsInteger, arenaIsSwitch],
  blocks: [arenaIsInteger, arenaIsInteger, arenaIsText],
  landmarks: [arenaIsText, arenaIsInteger, arenaIsInteger],
};

function arenaShapeErrors(def) {
  if (!arenaIsPlainObject(def) || !arenaHasExactKeys(def, ARENA_TOP_KEYS)) return [{ code: 'bad-shape', at: [] }];
  if (!arenaIsPlainObject(def.edits) || !arenaHasExactKeys(def.edits, ARENA_EDIT_KEYS)) return [{ code: 'bad-shape', at: ['edits'] }];
  const errors = [];
  for (const section of ARENA_EDIT_KEYS) {
    if (!Array.isArray(def.edits[section])) { errors.push({ code: 'bad-shape', at: ['edits', section] }); continue; }
    def.edits[section].forEach((entry, index) => {
      if (!arenaIsTriple(entry, ARENA_ENTRY_KINDS[section])) errors.push({ code: 'bad-shape', at: ['edits', section, index] });
    });
  }
  return errors;
}

function arenaNameErrors(name) {
  if (!arenaIsText(name)) return [{ code: 'bad-name', at: ['name'] }];
  const trimmed = name.trim();
  const length = Array.from(trimmed).length;
  const valid = length >= 1 && length <= ARENA_NAME_MAX
    && !ARENA_FORBIDDEN_NAME_CHARACTERS.test(trimmed)
    && ARENA_VISIBLE_NAME_CHARACTER.test(trimmed)
    && !ARENA_STACKED_MARKS.test(trimmed);
  return valid ? [] : [{ code: 'bad-name', at: ['name'] }];
}

function arenaNameTypeErrors(name) {
  return arenaIsText(name) ? [] : [{ code: 'bad-name', at: ['name'] }];
}

function arenaFieldErrors(def, nameErrors) {
  const errors = [];
  if (def.v !== ARENA_FORMAT_VERSION) errors.push({ code: 'bad-version', at: ['v'] });
  errors.push(...nameErrors(def.name));
  if (!arenaHasSize(def)) errors.push({ code: 'bad-size', at: ['size'] });
  if (!arenaIsText(def.seed) || !ARENA_SEED_PATTERN.test(def.seed)) errors.push({ code: 'bad-seed', at: ['seed'] });
  return errors;
}

function arenaRoadKind(road, lattice) {
  const [a, b] = road;
  const nodeCount = lattice.nx * lattice.ny;
  if (a < 0 || b >= nodeCount || a >= b) return null;
  const column = a % lattice.nx, row = (a - column) / lattice.nx;
  if (b - a === 1 && column < lattice.nx - 1) return { ring: row === 0 || row === lattice.ny - 1 };
  if (b - a === lattice.nx) return { ring: column === 0 || column === lattice.nx - 1 };
  return null;
}

function arenaRoadErrors(roads, lattice) {
  const errors = [], seen = new Set();
  roads.forEach((road, index) => {
    const at = ['edits', 'roads', index];
    const kind = arenaRoadKind(road, lattice);
    if (!kind) { errors.push({ code: 'road-not-adjacent', at }); return; }
    if (kind.ring) errors.push({ code: 'road-ring-locked', at });
    const key = road[0] + ':' + road[1];
    if (seen.has(key)) errors.push({ code: 'road-duplicate', at });
    seen.add(key);
  });
  return errors;
}

function arenaBlockErrors(blocks, lattice) {
  const errors = [], seen = new Set();
  blocks.forEach(([bx, by, kind], index) => {
    const at = ['edits', 'blocks', index];
    if (bx < 0 || by < 0 || bx >= lattice.cols || by >= lattice.rows) { errors.push({ code: 'block-out-of-bounds', at }); return; }
    if (!ARENA_DISTRICT_KINDS.includes(kind) && !ARENA_CATEGORY_KINDS.includes(kind)) errors.push({ code: 'block-bad-kind', at });
    const key = bx + ':' + by;
    if (seen.has(key)) errors.push({ code: 'block-duplicate', at });
    seen.add(key);
  });
  return errors;
}

function arenaLandmarkErrors(landmarks, lattice) {
  const errors = [], placed = {};
  landmarks.forEach(([type, bx, by], index) => {
    const at = ['edits', 'landmarks', index];
    const lmDef = LM_DEFS.find(def => def.type === type);
    if (!lmDef) { errors.push({ code: 'landmark-bad-type', at }); return; }
    if (bx < 0 || by < 0 || bx >= lattice.cols || by >= lattice.rows) { errors.push({ code: 'landmark-out-of-bounds', at }); return; }
    placed[type] = (placed[type] || 0) + 1;
    if (placed[type] > lmDef.count) errors.push({ code: 'landmark-too-many', at });
  });
  return errors;
}

function arenaGenerationErrors(def) {
  return arenaStaticErrors(def, arenaNameTypeErrors);
}

function arenaStaticErrors(def, nameErrors = arenaNameErrors) {
  const shapeErrors = arenaShapeErrors(def);
  if (shapeErrors.length) return shapeErrors;
  const errors = arenaFieldErrors(def, nameErrors);
  if (arenaHasSize(def)) {
    const lattice = arenaLattice(def.size);
    errors.push(...arenaRoadErrors(def.edits.roads, lattice), ...arenaBlockErrors(def.edits.blocks, lattice), ...arenaLandmarkErrors(def.edits.landmarks, lattice));
  }
  if (arenaIsText(def.name) && arenaUtf8Length(canonicalArenaJson(def)) > ARENA_MAX_BYTES) errors.push({ code: 'too-large', at: [] });
  return errors;
}
