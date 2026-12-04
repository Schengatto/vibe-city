const ARENA_EDITOR_SIZES = ['P', 'M', 'G'];
const ARENA_EDITOR_TOOL_BUTTONS = { road: 'arenaEditorToolRoad', block: 'arenaEditorToolBlock', landmark: 'arenaEditorToolLandmark', erase: 'arenaEditorToolErase' };
const ARENA_EDITOR_ZOOM_STEP = 1.5;

function arenaEditorFillSelect(select, values, labelOf) {
  select.replaceChildren(...values.map(value => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = labelOf(value);
    return option;
  }));
}

function arenaEditorFillSelects() {
  arenaEditorFillSelect($('#arenaEditorBlockKind'), [...ARENA_DISTRICT_KINDS, ...ARENA_CATEGORY_KINDS], kind => t(`arenaedit.kind_${kind}`));
  arenaEditorFillSelect($('#arenaEditorLandmarkType'), LM_DEFS.map(definition => definition.type), type => t(`arenaedit.lm_${type}`));
}

function arenaEditorRenderControls(session) {
  const def = arenaEditorCurrentDef(session);
  for (const size of ARENA_EDITOR_SIZES) $('#arenaEditorSize' + size).setAttribute('aria-pressed', String(size === def.size));
  for (const [tool, id] of Object.entries(ARENA_EDITOR_TOOL_BUTTONS)) $('#' + id).setAttribute('aria-pressed', String(tool === session.tool));
  $('#arenaEditorUndo').disabled = !session.history.past.length;
  $('#arenaEditorBlockKind').value = session.blockKind;
  $('#arenaEditorLandmarkType').value = session.landmarkType;
  const nameInput = $('#arenaEditorName');
  if (nameInput.value !== def.name) nameInput.value = def.name;
}

function arenaEditorErrorItem(error, def) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = arenaEditorErrorText(error.code);
  const target = arenaEditorErrorTarget(error, def);
  if (target) button.onclick = () => arenaEditorFocusTarget(target);
  else button.disabled = true;
  item.appendChild(button);
  return item;
}

function arenaEditorStatusText(session) {
  if (session.status) return session.status;
  if (session.previewState === 'pending') return t('arenaedit.previewPending');
  return arenaEditorVisibleErrors(session).length ? '' : t('arenaedit.ready');
}

function arenaEditorRenderPanel() {
  const session = arenaEditorSession;
  if (!session) return;
  const def = arenaEditorCurrentDef(session);
  arenaEditorRenderControls(session);
  $('#arenaEditorErrors').replaceChildren(...arenaEditorVisibleErrors(session).map(error => arenaEditorErrorItem(error, def)));
  $('#arenaEditorStatus').textContent = arenaEditorStatusText(session);
  $('#arenaEditorPublish').disabled = arenaEditorPublishBlocked(session);
  arenaEditorDrawCanvas();
}

function arenaEditorSelectTool(tool) {
  if (!arenaEditorSession) return;
  arenaEditorSession.tool = tool;
  arenaEditorRenderPanel();
}

function arenaEditorChooseOption(field, tool, select) {
  if (!arenaEditorSession) return;
  arenaEditorSession[field] = select.value;
  arenaEditorSelectTool(tool);
}

function arenaEditorBindSelects() {
  const blockKind = $('#arenaEditorBlockKind'), landmarkType = $('#arenaEditorLandmarkType');
  blockKind.onchange = () => arenaEditorChooseOption('blockKind', 'block', blockKind);
  landmarkType.onchange = () => arenaEditorChooseOption('landmarkType', 'landmark', landmarkType);
}

function arenaEditorBindControls() {
  onClick('mpArenaEditBtn', arenaEditorOpen);
  onClick('arenaEditorBack', () => showPanel('mpPanel'));
  for (const size of ARENA_EDITOR_SIZES) onClick('arenaEditorSize' + size, () => arenaEditorChangeSize(size));
  for (const [tool, id] of Object.entries(ARENA_EDITOR_TOOL_BUTTONS)) onClick(id, () => arenaEditorSelectTool(tool));
  onClick('arenaEditorReseed', arenaEditorReseed);
  onClick('arenaEditorUndo', arenaEditorUndoEdit);
  onClick('arenaEditorZoomIn', () => arenaEditorZoomCentre(ARENA_EDITOR_ZOOM_STEP));
  onClick('arenaEditorZoomOut', () => arenaEditorZoomCentre(1 / ARENA_EDITOR_ZOOM_STEP));
  onClick('arenaEditorPublish', arenaEditorPublishClick);
  const nameInput = $('#arenaEditorName');
  nameInput.oninput = () => arenaEditorRename(nameInput.value);
  arenaEditorBindSelects();
  arenaEditorBindCanvas($('#arenaEditorCanvas'));
  addEventListener('resize', () => arenaEditorDrawCanvas());
}
