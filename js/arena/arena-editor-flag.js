const ARENA_EDITOR_ENABLED = false;
const ARENA_EDITOR_ENTRY_POINT_IDS = ['mpArenaEditBtn', 'hostArenaField'];

function arenaEditorApplyVisibility() {
  for (const id of ARENA_EDITOR_ENTRY_POINT_IDS) {
    const entryPoint = $('#' + id);
    if (entryPoint) entryPoint.classList.toggle('hidden', !ARENA_EDITOR_ENABLED);
  }
}

arenaEditorApplyVisibility();
