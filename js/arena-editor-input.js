const ARENA_EDITOR_WHEEL_ZOOM = 1.2;

let arenaEditorPointer = null;

function arenaEditorCanvasPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return { x: clientX - rect.left, y: clientY - rect.top };
}

function arenaEditorPointerDown(point) {
  arenaEditorPointer = { startX: point.x, startY: point.y, lastX: point.x, lastY: point.y, panning: false };
}

function arenaEditorPointerMove(point) {
  const pointer = arenaEditorPointer;
  if (!pointer || !arenaEditorSession || !arenaEditorSession.view) return;
  if (!pointer.panning && arenaEditorIsTap(pointer.startX, pointer.startY, point.x, point.y)) return;
  pointer.panning = true;
  arenaEditorSession.view = arenaEditorViewPan(arenaEditorSession.view, point.x - pointer.lastX, point.y - pointer.lastY);
  pointer.lastX = point.x;
  pointer.lastY = point.y;
  arenaEditorDrawCanvas();
}

function arenaEditorPointerUp(point) {
  const pointer = arenaEditorPointer;
  arenaEditorPointer = null;
  if (!pointer || pointer.panning || !arenaEditorIsTap(pointer.startX, pointer.startY, point.x, point.y)) return;
  arenaEditorTapAt(point.x, point.y);
}

function arenaEditorTapAt(sx, sy) {
  const session = arenaEditorSession;
  if (!session || !session.view) return;
  const { tx, ty } = arenaEditorScreenToTile(session.view, sx, sy);
  const action = arenaEditorTapAction(session, tx, ty);
  if (action) arenaEditorCommit(action);
}

function arenaEditorZoomAt(factor, sx, sy) {
  const session = arenaEditorSession;
  if (!session || !session.view) return;
  session.view = arenaEditorViewZoom(session.view, factor, sx, sy);
  arenaEditorDrawCanvas();
}

function arenaEditorZoomCentre(factor) {
  if (!arenaEditorSession) return;
  arenaEditorZoomAt(factor, arenaEditorSession.canvasWidth / 2, arenaEditorSession.canvasHeight / 2);
}

function arenaEditorBindMouse(canvas) {
  const pointAt = event => arenaEditorCanvasPoint(canvas, event.clientX, event.clientY);
  canvas.addEventListener('mousedown', event => { if (event.button === 0) arenaEditorPointerDown(pointAt(event)); });
  addEventListener('mousemove', event => { if (arenaEditorPointer) arenaEditorPointerMove(pointAt(event)); });
  addEventListener('mouseup', event => { if (arenaEditorPointer) arenaEditorPointerUp(pointAt(event)); });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const point = pointAt(event);
    arenaEditorZoomAt(event.deltaY < 0 ? ARENA_EDITOR_WHEEL_ZOOM : 1 / ARENA_EDITOR_WHEEL_ZOOM, point.x, point.y);
  }, { passive: false });
}

function arenaEditorBindTouch(canvas) {
  const pointAt = touch => arenaEditorCanvasPoint(canvas, touch.clientX, touch.clientY);
  canvas.addEventListener('touchstart', event => {
    event.preventDefault();
    if (event.touches.length === 1) arenaEditorPointerDown(pointAt(event.touches[0]));
    else arenaEditorPointer = null;
  }, { passive: false });
  canvas.addEventListener('touchmove', event => {
    event.preventDefault();
    if (event.touches.length === 1) arenaEditorPointerMove(pointAt(event.touches[0]));
  }, { passive: false });
  canvas.addEventListener('touchend', event => {
    event.preventDefault();
    if (event.changedTouches.length) arenaEditorPointerUp(pointAt(event.changedTouches[0]));
  }, { passive: false });
  canvas.addEventListener('touchcancel', () => { arenaEditorPointer = null; });
}

function arenaEditorBindCanvas(canvas) {
  if (!canvas) return;
  arenaEditorBindMouse(canvas);
  arenaEditorBindTouch(canvas);
}
