const ARENA_EDITOR_PREVIEW_DELAY_MS = 400;

let arenaEditorSession = null;

function arenaEditorOpen() {
  showPanel('arenaEditorPanel');
  arenaEditorFillSelects();
  arenaEditorStart(arenaEditorLoadDraft() || arenaEditorNewDraft('P', arenaEditorRandomSeed()));
}

function arenaEditorStart(def) {
  const previous = arenaEditorSession;
  if (previous) clearTimeout(previous.previewTimer);
  arenaEditorSession = arenaEditorNewSession(def, previous);
  arenaEditorSaveDraft(def);
  arenaEditorQueuePreview(arenaEditorSession, 0);
  arenaEditorRenderPanel();
}

function arenaEditorQueuePreview(session, delayMs) {
  session.previewTicket++;
  clearTimeout(session.previewTimer);
  session.previewTimer = null;
  if (!arenaEditorPreviewAllowed(arenaEditorCurrentDef(session))) {
    session.previewState = 'blocked';
    return;
  }
  session.previewState = 'pending';
  if (delayMs) session.previewTimer = setTimeout(() => arenaEditorSendPreview(session), delayMs);
  else arenaEditorSendPreview(session);
}

function arenaEditorSendPreview(session) {
  session.previewTimer = null;
  const ticket = session.previewTicket;
  arenaPreviewRequest(arenaEditorPreviewDef(arenaEditorCurrentDef(session))).then(
    payload => arenaEditorPreviewArrived(session, ticket, payload),
    reason => arenaEditorPreviewFailed(session, ticket, reason),
  );
}

function arenaEditorPreviewArrived(session, ticket, payload) {
  if (session !== arenaEditorSession) return;
  const previous = session.payload;
  if (!previous || previous.w !== payload.w || previous.h !== payload.h) session.view = null;
  session.payload = payload;
  if (ticket === session.previewTicket) session.previewState = 'ready';
  arenaEditorRenderPanel();
}

function arenaEditorPreviewFailed(session, ticket, reason) {
  if (session !== arenaEditorSession || reason === 'superseded' || ticket !== session.previewTicket) return;
  session.previewState = 'failed';
  session.status = t('arenaedit.previewFailed');
  arenaEditorRenderPanel();
}

function arenaEditorReplaceHistory(history) {
  const session = arenaEditorSession;
  session.history = history;
  session.serverErrors = [];
  session.status = '';
  arenaEditorSaveDraft(history.present);
  session.staticErrors = arenaStaticErrors(history.present);
  arenaEditorQueuePreview(session, ARENA_EDITOR_PREVIEW_DELAY_MS);
  arenaEditorRenderPanel();
}

function arenaEditorCommit(action) {
  if (!arenaEditorSession) return;
  const history = arenaEditorSession.history;
  arenaEditorReplaceHistory(arenaEditorPush(history, arenaEditorApply(history.present, action)));
}

function arenaEditorUndoEdit() {
  const session = arenaEditorSession;
  if (!session || !session.history.past.length) return;
  const undone = arenaEditorUndo(session.history);
  arenaEditorReplaceHistory({ ...undone, present: { ...undone.present, name: arenaEditorCurrentDef(session).name } });
}

function arenaEditorReseed() {
  arenaEditorCommit({ type: 'reseed', seed: arenaEditorRandomSeed() });
}

function arenaEditorRename(name) {
  const session = arenaEditorSession;
  if (!session) return;
  const renamed = arenaEditorApply(arenaEditorCurrentDef(session), { type: 'name', name });
  session.history = { ...session.history, present: renamed };
  session.serverErrors = [];
  session.status = '';
  session.staticErrors = arenaStaticErrors(renamed);
  arenaEditorSaveDraft(renamed);
  if (session.previewState === 'blocked') arenaEditorQueuePreview(session, ARENA_EDITOR_PREVIEW_DELAY_MS);
  arenaEditorRenderPanel();
}

function arenaEditorChangeSize(size) {
  const session = arenaEditorSession;
  if (!session || arenaEditorCurrentDef(session).size === size) return;
  if (!confirm(t('arenaedit.confirmSize'))) return;
  arenaEditorStart(arenaEditorNewDraft(size, arenaEditorRandomSeed()));
}

function arenaEditorPublishClick() {
  const session = arenaEditorSession;
  if (!session || arenaEditorPublishBlocked(session)) return;
  session.publishing = true;
  session.status = t('arenaedit.publishing');
  arenaEditorRenderPanel();
  const sentDef = arenaEditorCurrentDef(session);
  arenaPublishSend(sentDef).then(result => arenaEditorPublishDone(session, result, sentDef));
}

function arenaEditorPublishDone(session, result, sentDef) {
  session.publishing = false;
  if (arenaEditorCurrentDef(session) !== sentDef) session.status = '';
  else if (result.ok) session.status = t(result.existing ? 'arenaedit.alreadyPublished' : 'arenaedit.published', { id: result.id });
  else {
    session.serverErrors = result.errors || [];
    session.status = arenaEditorErrorText(result.error);
  }
  if (session === arenaEditorSession) arenaEditorRenderPanel();
}

function arenaEditorFocusTarget(target) {
  const session = arenaEditorSession;
  const centre = session && session.payload && session.view && arenaEditorTargetCenter(session.payload, target);
  if (!centre) return;
  const { view } = session;
  session.view = { ...view, ox: session.canvasWidth / 2 - centre.tx * view.scale, oy: session.canvasHeight / 2 - centre.ty * view.scale };
  arenaEditorDrawCanvas();
}

function arenaEditorSyncCanvas(canvas, session, ratio) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const resized = width !== session.canvasWidth || height !== session.canvasHeight;
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  session.canvasWidth = width;
  session.canvasHeight = height;
  if (session.payload && (resized || !session.view)) session.view = arenaEditorViewFit(session.payload.w, session.payload.h, width, height);
}

function arenaEditorDrawCanvas() {
  const session = arenaEditorSession, canvas = $('#arenaEditorCanvas');
  if (!session || !canvas || !canvas.clientWidth || !canvas.clientHeight) return;
  const ratio = globalThis.devicePixelRatio || 1;
  arenaEditorSyncCanvas(canvas, session, ratio);
  arenaEditorDrawScene(canvas.getContext('2d'), {
    payload: session.payload, def: arenaEditorCurrentDef(session), view: session.view, ratio,
    targets: arenaEditorErrorTargets(session), pixelWidth: canvas.width, pixelHeight: canvas.height,
  });
}

arenaEditorBindControls();
