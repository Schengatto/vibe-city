function storePlayerName(name) { playerName = name; store.set('name', playerName); }
function confirmName() {
  const input = $('#nameInput');
  const validation = validatePlayerName(input ? input.value : '');
  if (!validation.ok) { showNameError('nameInput', 'nameError', validation.errorKey); if (input) input.focus(); return; }
  const isFirstRun = !playerName;
  statsTrack('name_set');
  storePlayerName(validation.name);
  if (routeToChallengeLink()) return;
  if (isFirstRun) startFirstRunMatch(); else showMenu();
}
onClick('nameOk', confirmName);
const nameInput = $('#nameInput');
if (nameInput) nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') confirmName(); });
bindNameField('nameInput', 'nameCount', 'nameError');
bindSegmentedControls();

function syncNameLangMenu() {
  const browserLang = _browserLang();
  for (const item of document.querySelectorAll('#nameLangMenu button[data-lang]')) {
    item.setAttribute('aria-checked', item.dataset.lang === LANG ? 'true' : 'false');
    item.querySelector('small').hidden = item.dataset.lang !== browserLang;
  }
}
function toggleNameLangMenu(open) {
  const menu = $('#nameLangMenu'), button = $('#nameLangBtn');
  if (!menu || !button) return;
  menu.hidden = !open;
  button.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (!open) return;
  syncNameLangMenu();
  menu.querySelector('[aria-checked="true"]').focus();
}
function chooseLang(lang) {
  setLang(lang);
  toggleNameLangMenu(false);
  $('#nameLangBtn').focus();
}
onClick('nameLangBtn', () => toggleNameLangMenu($('#nameLangMenu').hidden));
for (const item of document.querySelectorAll('#nameLangMenu button[data-lang]')) item.addEventListener('click', () => chooseLang(item.dataset.lang));
{
  const nameLangMenu = $('#nameLangMenu');
  if (nameLangMenu) nameLangMenu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { toggleNameLangMenu(false); $('#nameLangBtn').focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...nameLangMenu.querySelectorAll('button[data-lang]')];
    const step = e.key === 'ArrowDown' ? 1 : items.length - 1;
    items[(items.indexOf(document.activeElement) + step) % items.length].focus();
  });
  document.addEventListener('click', e => {
    if (nameLangMenu && !nameLangMenu.hidden && !e.target.closest('.lang-wrap')) toggleNameLangMenu(false);
  });
}

function openRenameSheet() {
  const input = $('#renameInput');
  input.value = playerName;
  refreshNameField('renameInput', 'renameCount', 'renameError');
  $('#renameSheet').classList.remove('hidden');
  input.focus();
  input.select();
}
function closeRenameSheet() {
  $('#renameSheet').classList.add('hidden');
  $('#renameBtn').focus();
}
function saveRename() {
  const input = $('#renameInput');
  const validation = validatePlayerName(input.value);
  if (!validation.ok) { showNameError('renameInput', 'renameError', validation.errorKey); input.focus(); return; }
  storePlayerName(validation.name);
  $('#menuName').textContent = playerName;
  closeRenameSheet();
}
onClick('renameBtn', openRenameSheet);
onClick('renameCancel', closeRenameSheet);
onClick('renameSave', saveRename);
bindNameField('renameInput', 'renameCount', 'renameError');
{
  const renameSheet = $('#renameSheet'), renameInput = $('#renameInput');
  if (renameInput) renameInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveRename(); });
  const keepFocusInRenameSheet = e => {
    const first = renameInput, last = $('#renameSave');
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  if (renameSheet) renameSheet.addEventListener('keydown', e => { if (e.key === 'Escape') closeRenameSheet(); else if (e.key === 'Tab') keepFocusInRenameSheet(e); });
  if (renameSheet) renameSheet.addEventListener('click', e => { if (e.target === renameSheet) closeRenameSheet(); });
}
