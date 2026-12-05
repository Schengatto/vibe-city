let racePickTrack = 0;

function createRaceTrackRow(index, best) {
  const { code, time } = RACE_CATALOGUE[index];
  const row = document.createElement('button'); row.className = 'raceRow' + (index === racePickTrack ? ' active' : '');
  const name = document.createElement('span'); name.className = 'shiftJob'; name.textContent = (index + 1) + '  ' + t('race.track.' + index);
  const detail = document.createElement('span'); detail.className = 'raceDetail';
  detail.textContent = code + ' · ' + t('race.size.' + code[0]) + ' · ' + t('race.time.' + time);
  const bestLabel = document.createElement('span'); bestLabel.className = 'shiftBest';
  bestLabel.textContent = best ? t('race.best', { time: formatRaceTime(best.ms) }) + (RUN_MEDAL_GLYPHS[best.medal] ? ' ' + RUN_MEDAL_GLYPHS[best.medal] : '') : t('race.none');
  row.append(name, detail, bestLabel);
  row.onclick = () => { racePickTrack = index; renderRacePanel(); };
  return row;
}

function renderRacePanel() {
  const list = $('#raceList'); if (!list) return;
  list.textContent = '';
  RACE_CATALOGUE.forEach(({ code }, index) => list.appendChild(createRaceTrackRow(index, raceBestEntry(raceId(code, index)))));
}

function launchRaceTrack(trackIndex, ghost) {
  launchRun({ mode: 'race', roomCode: RACE_CATALOGUE[trackIndex].code, race: trackIndex, ghost, mutators: [] });
}

function launchSelectedRace() {
  const ghost = document.querySelector('input[name="raceGhost"]:checked');
  launchRaceTrack(racePickTrack, ghost ? ghost.value : 'none');
}
