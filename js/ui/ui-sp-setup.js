function islandMakeSeedNonce() { return Math.random().toString(36).slice(2, 10); }
function startFreePlay() {
  if (savedFreePlay()) store.set('loadIntent', true);
  else store.set('spIntent', { ...FREE_PLAY_NEW_GAME, name: playerName, code: ISLAND_CODE, seedNonce: islandMakeSeedNonce() });
  location.hash = 'room=' + ISLAND_CODE;
  location.reload();
}
onClick('playBtn', openSpHub);
onClick('challengeBtn', openChallengePanel);
onClick('challengeBack', openSpHub);
onClick('challengeReload', () => location.reload());
onClick('challengeLinkAccept', acceptChallengeLink);
onClick('challengeLinkNotNow', dismissChallengeLink);
onClick('challengeLinkBack', dismissChallengeLink);
onClick('spHubBack', showMenu);
onClick('spFreeBtn', startFreePlay);
onClick('shiftBtn', () => { renderShiftPanel(); showPanel('shiftPanel'); });
onClick('shiftBack', openSpHub);
onClick('raceBtn', () => { renderRacePanel(); showPanel('racePanel'); });
onClick('raceStart', launchSelectedRace);
onClick('raceBack', openSpHub);
onClick('survBtn', () => { renderSurvivalPanel(); showPanel('survPanel'); });
onClick('survStart', launchSurvivalRun);
onClick('survBoard', openSurvivalBoard);
onClick('survBack', openSpHub);
onClick('xmasBtn', () => { renderXmasPanel(); showPanel('xmasPanel'); });
onClick('xmasStart', launchXmasRun);
onClick('xmasBoard', openXmasBoard);
onClick('xmasBack', openSpHub);

function onClick(id, fn) { const el = $('#' + id); if (el) el.onclick = fn; }
