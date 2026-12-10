function savedSettings() {
  return { name: playerName, lang: LANG, audio: audioOn ? 'on' : 'off', music: musicOn ? 'on' : 'off', stats: statsSendingOn() ? 'on' : 'off', graphics: graphicsSetting };
}
function settingsFieldValue(id) {
  const input = $('#' + id);
  return input ? input.value : '';
}
function refreshStatsField() {
  const statsField = $('#setStatsField');
  if (!statsField) return;
  const trackingBlocked = navigator.doNotTrack === '1';
  statsField.classList.toggle('dim', trackingBlocked);
  statsField.querySelector('.seg').setAttribute('aria-disabled', String(trackingBlocked));
  const statsHint = $('#setStatsHint');
  statsHint.setAttribute('data-i18n', trackingBlocked ? 'set.statsDnt' : 'set.statsHint');
  statsHint.textContent = t(statsHint.getAttribute('data-i18n'));
}
function refreshSettingsForm() {
  const preview = $('#setNamePreview');
  if (preview) preview.textContent = validatePlayerName(settingsFieldValue('setName')).name;
  const audioOff = settingsFieldValue('setAudio') === 'off';
  const musicField = $('#setMusicField');
  if (musicField) {
    musicField.classList.toggle('dim', audioOff);
    musicField.querySelector('.seg').setAttribute('aria-disabled', String(audioOff));
  }
  const musicHint = $('#setMusicHint');
  if (musicHint) {
    musicHint.setAttribute('data-i18n', audioOff ? 'set.musicMuted' : 'set.musicHint');
    musicHint.textContent = t(musicHint.getAttribute('data-i18n'));
  }
  refreshStatsField();
}
const SETTINGS_APPLIERS = {
  setLang: value => { if (value !== LANG) setLang(value); },
  setAudio: value => { audioOn = value === 'on'; store.set('audio', audioOn); applyAudioSetting(); },
  setMusic: value => { if ((value === 'on') !== musicOn) toggleMenuMusic(); },
  setStats: value => { if (navigator.doNotTrack !== '1') store.set('statsOff', value === 'off'); },
  setGraphics: value => applyGraphicsSetting(value),
};
function applySettingsName() {
  const validation = validatePlayerName(settingsFieldValue('setName'));
  if (!validation.ok) { showNameError('setName', 'setNameError', validation.errorKey); return; }
  storePlayerName(validation.name);
}
for (const [id, applySetting] of Object.entries(SETTINGS_APPLIERS)) {
  const input = $('#' + id);
  if (input) input.addEventListener('change', () => { applySetting(input.value); refreshSettingsForm(); });
}
bindNameField('setName', 'setNameCount', 'setNameError');
{ const settingsNameInput = $('#setName'); if (settingsNameInput) settingsNameInput.addEventListener('input', () => { applySettingsName(); refreshSettingsForm(); }); }
onClick('settingsBtn', () => {
  const settings = savedSettings();
  const settingsNameInput = $('#setName');
  if (settingsNameInput) settingsNameInput.value = settings.name;
  refreshNameField('setName', 'setNameCount', 'setNameError');
  setSegmentValue('setLang', settings.lang);
  setSegmentValue('setAudio', settings.audio);
  setSegmentValue('setMusic', settings.music);
  setSegmentValue('setStats', settings.stats);
  setSegmentValue('setGraphics', settings.graphics);
  refreshSettingsForm();
  showPanel('settingsPanel');
});
onClick('settingsBack', showMenu);
onClick('boardBtn', () => { showPanel('boardPanel'); renderBoardPanel(); });
onClick('boardBack', showMenu);
function howtoTabButtons() { return [...document.querySelectorAll('#howtoTabs [role="tab"]')]; }
function selectHowtoTab(tabId) {
  for (const tab of howtoTabButtons()) {
    const selected = tab.dataset.tab === tabId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    if (panel) panel.hidden = !selected;
  }
}
for (const tab of howtoTabButtons()) {
  tab.addEventListener('click', () => selectHowtoTab(tab.dataset.tab));
  tab.addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const tabs = howtoTabButtons();
    const nextTab = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    selectHowtoTab(nextTab.dataset.tab);
    nextTab.focus();
  });
}
onClick('howtoBtn', () => { selectHowtoTab('jobs'); showPanel('howtoPanel'); });
onClick('howtoBack', () => showPanel('settingsPanel'));
onClick('resumeBtn', togglePause);
onClick('pauseMissions', () => { togglePause(); queueSimAction(SIM_ACTION.jobs); });
onClick('pauseLadder', () => { togglePause(); toggleLadder(); });
for (const pageButton of document.querySelectorAll('[data-pause-page]')) pageButton.onclick = () => showPausePage(pageButton.dataset.pausePage);
for (const backButton of document.querySelectorAll('.pause-page-back')) backButton.onclick = () => showPausePage('');
onClick('pauseSave', () => {
  const ok = saveGame();
  const ps = $('#pauseSave');
  if (ps) { ps.textContent = t(ok ? 'pause.saved' : 'pause.saveFail'); ps.disabled = ok; }
  if (ok) toast(t('game.saved'));
});
onClick('loadBtn', () => {
  const s = store.get('save', null);
  if (!hasSave() || !s) { toast(t('game.noSave')); return; }
  if (s.code === ROOM_CODE) {
    if (applySave(s)) startMatch(true);
    return;
  }
  store.set('loadIntent', true);
  location.hash = 'room=' + s.code;
  location.reload();
});
onClick('quitBtn', () => { paused = false; endGame('quit'); });
onClick('backToMenu', () => location.reload());
bindBtn('btnPause', togglePause);

onClick('mpBtn', () => {
  if (!netServerUrl()) { toast(t('mp.noServer')); return; }
  showPanel('mpPanel');
});
onClick('mpBack', showMenu);
onClick('profileBtn', openProfileHub);
onClick('profileHubBack', showMenu);
onClick('mpPublicBtn', () => {
  if (!netServerUrl()) { toast(t('mp.noServer')); return; }
  showPanel('publicPanel');
});
