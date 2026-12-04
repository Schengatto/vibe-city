const ARENA_EDITOR_STATIC_ERROR_CODES = [
  'bad-shape', 'bad-name', 'bad-version', 'bad-size', 'bad-seed',
  'road-not-adjacent', 'road-ring-locked', 'road-duplicate',
  'block-out-of-bounds', 'block-bad-kind', 'block-duplicate',
  'landmark-bad-type', 'landmark-out-of-bounds', 'landmark-too-many', 'too-large',
];

const ARENA_EDITOR_CITY_ERROR_CODES = [
  'road-on-army', 'roads-disconnected', 'block-on-rail', 'landmark-no-door', 'landmark-no-room', 'block-unreachable',
];

const ARENA_EDITOR_SERVER_ERROR_CODES = [
  'invalid_arena', 'too_large', 'rate_limited', 'owner_full', 'busy', 'check_failed', 'store_full', 'network', 'bad_request', 'server_error',
];

const ARENA_EDITOR_ERROR_CODES = [
  ...ARENA_EDITOR_STATIC_ERROR_CODES,
  ...ARENA_EDITOR_CITY_ERROR_CODES,
  ...ARENA_EDITOR_SERVER_ERROR_CODES,
];

const arenaEditorErrorIsWhole = value => Number.isInteger(value);

function arenaEditorRoadTarget(entry) {
  if (!Array.isArray(entry) || !arenaEditorErrorIsWhole(entry[0]) || !arenaEditorErrorIsWhole(entry[1])) return null;
  return { kind: 'road', a: entry[0], b: entry[1] };
}

function arenaEditorBlockTarget(entry) {
  if (!Array.isArray(entry) || !arenaEditorErrorIsWhole(entry[0]) || !arenaEditorErrorIsWhole(entry[1])) return null;
  return { kind: 'block', bx: entry[0], by: entry[1] };
}

function arenaEditorLandmarkTarget(entry) {
  if (!Array.isArray(entry) || !arenaEditorErrorIsWhole(entry[1]) || !arenaEditorErrorIsWhole(entry[2])) return null;
  return { kind: 'landmark', bx: entry[1], by: entry[2] };
}

const ARENA_EDITOR_SECTION_TARGETS = {
  roads: arenaEditorRoadTarget,
  blocks: arenaEditorBlockTarget,
  landmarks: arenaEditorLandmarkTarget,
};

function arenaEditorStaticTarget(path, def) {
  if (path[0] !== 'edits' || path.length !== 3) return null;
  const buildTarget = ARENA_EDITOR_SECTION_TARGETS[path[1]];
  const entries = def && def.edits && def.edits[path[1]];
  if (!buildTarget || !Array.isArray(entries)) return null;
  return buildTarget(entries[path[2]]);
}

const ARENA_EDITOR_CITY_TARGETS = {
  'road-on-army': arenaEditorRoadTarget,
  'block-on-rail': arenaEditorBlockTarget,
  'block-unreachable': arenaEditorBlockTarget,
  'landmark-no-door': arenaEditorLandmarkTarget,
  'landmark-no-room': arenaEditorLandmarkTarget,
};

function arenaEditorErrorTarget(error, def) {
  if (!error) return null;
  const at = error.at;
  if (error.code === 'roads-disconnected') return arenaEditorErrorIsWhole(at) ? { kind: 'node', id: at } : null;
  if (!Array.isArray(at)) return null;
  const cityTarget = ARENA_EDITOR_CITY_TARGETS[error.code];
  return cityTarget ? cityTarget(at) : arenaEditorStaticTarget(at, def);
}

function arenaEditorErrorText(code) {
  return t('arenaerr.' + String(code).replace(/-/g, '_'));
}
