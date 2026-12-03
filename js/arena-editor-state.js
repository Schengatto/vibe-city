const ARENA_EDITOR_HISTORY_LIMIT = 200;
const ARENA_EDITOR_SEED_LENGTH = 8;
const ARENA_EDITOR_SEED_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const ARENA_EDITOR_DRAFT_KEY = 'arenaDraft';
const ARENA_EDITOR_TOLERATED_ERRORS = ['bad-name', 'bad-seed', 'landmark-too-many', 'too-large'];

function arenaEditorNewDraft(size, seed) {
  return { v: 1, name: '', size, seed, edits: { roads: [], blocks: [], landmarks: [] } };
}

function arenaEditorRandomSeed(randomFn = Math.random) {
  let seed = '';
  for (let index = 0; index < ARENA_EDITOR_SEED_LENGTH; index++) {
    const position = Math.min(Math.floor(randomFn() * ARENA_EDITOR_SEED_ALPHABET.length), ARENA_EDITOR_SEED_ALPHABET.length - 1);
    seed += ARENA_EDITOR_SEED_ALPHABET[position];
  }
  return seed;
}

function arenaEditorCopyEdits(def) {
  return {
    roads: def.edits.roads.map(entry => entry.slice()),
    blocks: def.edits.blocks.map(entry => entry.slice()),
    landmarks: def.edits.landmarks.map(entry => entry.slice()),
  };
}

function arenaEditorWithEdits(def, changes) {
  const copied = arenaEditorCopyEdits(def);
  return { ...def, edits: { ...copied, ...changes(copied) } };
}

const arenaEditorIsOtherRoad = (a, b) => entry => entry[0] !== Math.min(a, b) || entry[1] !== Math.max(a, b);
const arenaEditorIsOtherCell = (bx, by, xIndex, yIndex) => entry => entry[xIndex] !== bx || entry[yIndex] !== by;

function arenaEditorSetRoad(def, { a, b, on }) {
  return arenaEditorWithEdits(def, edits => ({
    roads: [...edits.roads.filter(arenaEditorIsOtherRoad(a, b)), [Math.min(a, b), Math.max(a, b), on ? 1 : 0]],
  }));
}

function arenaEditorSetBlock(def, { bx, by, kind }) {
  return arenaEditorWithEdits(def, edits => ({
    blocks: [...edits.blocks.filter(arenaEditorIsOtherCell(bx, by, 0, 1)), [bx, by, kind]],
  }));
}

function arenaEditorSetLandmark(def, { lmType, bx, by }) {
  return arenaEditorWithEdits(def, edits => ({
    landmarks: [...edits.landmarks.filter(arenaEditorIsOtherCell(bx, by, 1, 2)), [lmType, bx, by]],
  }));
}

const ARENA_EDITOR_ERASERS = {
  road: (edits, target) => ({ roads: edits.roads.filter(arenaEditorIsOtherRoad(target.a, target.b)) }),
  block: (edits, target) => ({ blocks: edits.blocks.filter(arenaEditorIsOtherCell(target.bx, target.by, 0, 1)) }),
  landmark: (edits, target) => ({ landmarks: edits.landmarks.filter(arenaEditorIsOtherCell(target.bx, target.by, 1, 2)) }),
};

function arenaEditorErase(def, { target }) {
  const eraser = ARENA_EDITOR_ERASERS[target && target.kind];
  return arenaEditorWithEdits(def, edits => eraser ? eraser(edits, target) : {});
}

const arenaEditorWithField = (field, valueOf) => (def, action) => ({ ...arenaEditorWithEdits(def, () => ({})), [field]: valueOf(action) });

const ARENA_EDITOR_ACTIONS = {
  road: arenaEditorSetRoad,
  block: arenaEditorSetBlock,
  landmark: arenaEditorSetLandmark,
  erase: arenaEditorErase,
  name: arenaEditorWithField('name', action => action.name),
  reseed: arenaEditorWithField('seed', action => action.seed),
};

function arenaEditorApply(def, action) {
  const handler = ARENA_EDITOR_ACTIONS[action && action.type];
  return handler ? handler(def, action) : arenaEditorWithEdits(def, () => ({}));
}

function arenaEditorHistory(def) {
  return { past: [], present: def };
}

function arenaEditorPush(history, def) {
  return { past: [...history.past, history.present].slice(-ARENA_EDITOR_HISTORY_LIMIT), present: def };
}

function arenaEditorUndo(history) {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), present: history.past[history.past.length - 1] };
}

function arenaEditorSaveDraft(def) {
  store.set(ARENA_EDITOR_DRAFT_KEY, canonicalArenaJson(def));
}

function arenaEditorParseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function arenaEditorIsLoadableDraft(parsed) {
  const errors = arenaStaticErrors(parsed);
  if (!errors.every(error => ARENA_EDITOR_TOLERATED_ERRORS.includes(error.code))) return false;
  return typeof parsed.name === 'string' && typeof parsed.seed === 'string';
}

function arenaEditorParseDraft(text) {
  const parsed = arenaEditorParseJson(text);
  return parsed && arenaEditorIsLoadableDraft(parsed) ? JSON.parse(canonicalArenaJson(parsed)) : null;
}

function arenaEditorLoadDraft() {
  const stored = store.get(ARENA_EDITOR_DRAFT_KEY, null);
  return typeof stored === 'string' ? arenaEditorParseDraft(stored) : null;
}
