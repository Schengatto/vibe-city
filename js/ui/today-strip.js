const TODAY_STRIP_DONE_MARK = '✓';

function todayStripChip(goal) {
  const chip = document.createElement('span');
  chip.className = goal.done ? 'ts-chip done' : 'ts-chip';
  chip.title = t('goal.' + goal.id);
  chip.textContent = (goal.done ? TODAY_STRIP_DONE_MARK + ' ' : '') + goal.progress + '/' + goal.target;
  return chip;
}

function todayStripStreakText(streak) {
  if (streak.current <= 0) return t('today.streakNone');
  return t(streak.playedToday ? 'today.streak' : 'today.streakKeep', { n: streak.current });
}

function todayStripDailyText(daily) {
  if (daily.played) return t('today.dailyDone');
  return t('today.dailyLeft', { hours: daily.countdown.hours, minutes: daily.countdown.minutes });
}

function renderTodayStrip() {
  const goals = $('#todayGoals');
  const streak = $('#todayStreak');
  const daily = $('#todayDaily');
  if (!goals || !streak || !daily) return;
  const model = todayStripModel(Date.now());
  goals.replaceChildren(...model.goals.map(todayStripChip));
  streak.textContent = todayStripStreakText(model.streak);
  daily.textContent = todayStripDailyText(model.daily);
  daily.classList.toggle('hidden', !spExtraModesOn());
}

function showWelcomeBack(lastPlayDay) {
  const nowMs = Date.now();
  const todayId = careerDayId(nowMs);
  const streakCurrent = careerPanelStreak(loadCareerStreak(), todayId).current;
  const welcome = welcomeBackText(lastPlayDay, todayId, streakCurrent, store.get('welcomeBackDay', null));
  if (welcome === null) return;
  store.set('welcomeBackDay', todayId);
  careerToastQueue.push(t(welcome.key, welcome.params));
}

function todayStripOnKey(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  openCareerPanel();
}

const todayStripCard = $('#todayStrip');
if (todayStripCard) {
  todayStripCard.onclick = () => openCareerPanel();
  todayStripCard.onkeydown = todayStripOnKey;
}

function renderTodayStripWhenShown() {
  const hub = $('#profileHubPanel');
  if (hub && !hub.classList.contains('hidden')) renderTodayStrip();
}

careerRecordListeners.push(renderTodayStripWhenShown);
careerGoalListeners.push(renderTodayStripWhenShown);
