const ARENA_EDITOR_ERASE_ORDER = ['landmark', 'block', 'road'];

function arenaEditorNewSession(def, previous) {
  return {
    history: arenaEditorHistory(def),
    payload: null,
    view: null,
    canvasWidth: 0,
    canvasHeight: 0,
    previewState: 'pending',
    previewTicket: 0,
    previewTimer: null,
    staticErrors: arenaStaticErrors(def),
    serverErrors: [],
    publishing: false,
    status: '',
    tool: previous ? previous.tool : 'road',
    blockKind: previous ? previous.blockKind : ARENA_DISTRICT_KINDS[0],
    landmarkType: previous ? previous.landmarkType : LM_DEFS[0].type,
  };
}

function arenaEditorCurrentDef(session) {
  return session.history.present;
}

const ARENA_EDITOR_PREVIEW_NAME = 'Arena';

function arenaEditorPreviewDef(def) {
  return arenaNameErrors(def.name).length ? { ...def, name: ARENA_EDITOR_PREVIEW_NAME } : def;
}

function arenaEditorPreviewAllowed(def) {
  return arenaStaticErrors(arenaEditorPreviewDef(def)).length === 0;
}

function arenaEditorPayloadFits(session) {
  const payload = session.payload;
  if (!payload) return false;
  const [width, height] = MAP_DIMS[arenaEditorCurrentDef(session).size];
  return payload.w === width && payload.h === height;
}

const arenaEditorEdgeKey =(a, b) => Math.min(a, b) + ':' + Math.max(a, b);

function arenaEditorRoadIsOn(def, payload, a, b) {
  const key = arenaEditorEdgeKey(a, b);
  const override = def.edits.roads.find(([from, to]) => arenaEditorEdgeKey(from, to) === key);
  if (override) return override[2] === 1;
  return Boolean(payload) && payload.edges.some(([from, to]) => arenaEditorEdgeKey(from, to) === key);
}

const ARENA_EDITOR_DRAFT_MATCHERS = {
  landmark: (edits, target) => edits.landmarks.some(([, bx, by]) => bx === target.bx && by === target.by),
  block: (edits, target) => edits.blocks.some(([bx, by]) => bx === target.bx && by === target.by),
  road: (edits, target) => edits.roads.some(([a, b]) => arenaEditorEdgeKey(a, b) === arenaEditorEdgeKey(target.a, target.b)),
};

function arenaEditorEraseTarget(def, payload, tx, ty) {
  const { nx } = arenaLattice(def.size);
  for (const tool of ARENA_EDITOR_ERASE_ORDER) {
    const target = arenaEditorHit(payload, nx, tx, ty, tool);
    if (target && ARENA_EDITOR_DRAFT_MATCHERS[tool](def.edits, target)) return target;
  }
  return null;
}

const ARENA_EDITOR_TAP_ACTIONS = {
  road: (session, def, hitAt) => {
    const hit = hitAt('road');
    return hit && { type: 'road', a: hit.a, b: hit.b, on: !arenaEditorRoadIsOn(def, session.payload, hit.a, hit.b) };
  },
  block: (session, def, hitAt) => {
    const hit = hitAt('block');
    return hit && { type: 'block', bx: hit.bx, by: hit.by, kind: session.blockKind };
  },
  landmark: (session, def, hitAt) => {
    const hit = hitAt('landmark');
    return hit && { type: 'landmark', lmType: session.landmarkType, bx: hit.bx, by: hit.by };
  },
};

function arenaEditorTapAction(session, tx, ty) {
  const def = arenaEditorCurrentDef(session);
  if (!arenaEditorPayloadFits(session)) return null;
  if (session.tool === 'erase') {
    const target = arenaEditorEraseTarget(def, session.payload, tx, ty);
    return target && { type: 'erase', target };
  }
  const makeAction = ARENA_EDITOR_TAP_ACTIONS[session.tool];
  if (!makeAction) return null;
  const { nx } = arenaLattice(def.size);
  return makeAction(session, def, tool => arenaEditorHit(session.payload, nx, tx, ty, tool));
}

function arenaEditorVisibleErrors(session) {
  const def = arenaEditorCurrentDef(session);
  const nameEmpty = !def.name.trim();
  const staticErrors = session.staticErrors.filter(error => !(nameEmpty && error.code === 'bad-name'));
  const cityErrors = session.payload ? session.payload.errors : [];
  const seen = new Set();
  return [...staticErrors, ...cityErrors, ...session.serverErrors].filter(error => {
    const key = error.code + JSON.stringify(error.at);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function arenaEditorPublishBlocked(session) {
  const def = arenaEditorCurrentDef(session);
  if (session.publishing || session.previewState !== 'ready' || !session.payload) return true;
  if (!def.name.trim()) return true;
  return session.staticErrors.length > 0 || session.payload.errors.length > 0 || session.serverErrors.length > 0;
}

function arenaEditorTargetCenter(payload, target) {
  if (target.kind === 'node') {
    const node = payload.nodes[target.id];
    return node ? { tx: node[0], ty: node[1] } : null;
  }
  if (target.kind === 'road') {
    const from = payload.nodes[target.a], to = payload.nodes[target.b];
    return from && to ? { tx: (from[0] + to[0]) / 2, ty: (from[1] + to[1]) / 2 } : null;
  }
  return { tx: (target.bx + 0.5) * ARENA_EDITOR_BLOCK_SIZE, ty: (target.by + 0.5) * ARENA_EDITOR_BLOCK_SIZE };
}

function arenaEditorErrorTargets(session) {
  const def = arenaEditorCurrentDef(session);
  return arenaEditorVisibleErrors(session).map(error => arenaEditorErrorTarget(error, def)).filter(Boolean);
}
