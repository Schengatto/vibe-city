function createShiftMedalIcon(medal, earned, goalScore) {
  const icon = makeIcon(earned ? 'medal-fill' : 'medal', 'medal ' + medal + (earned ? '' : ' missing'));
  const tooltip = document.createElementNS(SVG_NAMESPACE, 'title');
  tooltip.textContent = earned ? t('shift.medalTaken.' + medal) : t('shift.medalAt.' + medal, { score: formatRunScore(goalScore) });
  icon.appendChild(tooltip);
  return icon;
}

function createShiftJobButton(job) {
  const best = shiftBestEntry(job);
  const earnedMedals = shiftEarnedMedals(job);
  const nextMedal = nextShiftMedal(job, best && best.current ? best.score : 0);

  const bestLabel = document.createElement('span'); bestLabel.className = 'job-best';
  bestLabel.textContent = best ? t('shift.best', { score: formatRunScore(best.score) }) : t('shift.noBest');
  if (best && !best.current) { bestLabel.classList.add('old'); bestLabel.title = t('shift.oldRules'); }
  const goalLabel = document.createElement('span'); goalLabel.className = 'job-next';
  goalLabel.textContent = nextMedal ? t('shift.goal.' + nextMedal.medal, { score: formatRunScore(nextMedal.threshold) }) : t('shift.goal.all');
  const sub = document.createElement('span'); sub.className = 'job-sub';
  sub.append(bestLabel, goalLabel);
  const name = document.createElement('span'); name.className = 'job-t'; name.textContent = t('shift.job.' + job);
  const text = document.createElement('span'); text.className = 'job-text';
  text.append(name, sub);

  const medals = document.createElement('span'); medals.className = 'job-medals';
  medals.setAttribute('aria-label', t('shift.medalCount', { n: earnedMedals.length }));
  for (const medal of SHIFT_MEDAL_ORDER) medals.appendChild(createShiftMedalIcon(medal, earnedMedals.includes(medal), MEDAL_THRESHOLDS[job][medal]));
  const go = document.createElement('span'); go.className = 'job-go'; go.textContent = t('shift.start');

  const row = document.createElement('button'); row.className = 'job';
  row.setAttribute('type', 'button');
  row.append(makeIcon(SHIFT_JOB_ICONS[job], 'job-ico'), text, medals, go);
  row.onclick = () => launchRun({ mode: 'shift', job, minutes: SHIFT_MINUTES, roomCode: SHIFT_ROOM_CODE, mutators: [] });
  return row;
}

function renderShiftPanel() {
  const list = $('#shiftList'); if (!list) return;
  list.textContent = '';
  for (const job of SHIFT_JOBS) list.appendChild(createShiftJobButton(job));
}
