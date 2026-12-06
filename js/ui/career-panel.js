const CAREER_PANEL_TICK_MS = 60000;
let careerPanelTimer = null;
let careerPanelResetNode = null;
let careerPanelRenderedDay = null;

function careerPanelSnapshot(nowMs) {
  const { goals, state } = currentGoals();
  return careerPanelModel({
    nowMs,
    xp: careerXp(),
    streak: loadCareerStreak(),
    goals,
    goalsState: state,
    record: loadCareerRecord(),
    badges: achPanelModel(achProgress),
    look: currentLook(),
    unlockedIds: lookUnlockedSet(),
  });
}

function careerPanelStopTimer() {
  if (careerPanelTimer !== null) clearInterval(careerPanelTimer);
  careerPanelTimer = null;
}

function careerPanelViewAll() {
  careerPanelStopTimer();
  showPanel('achPanel');
  achRenderPanel();
}

function careerPanelClose() {
  careerPanelStopTimer();
  openProfileHub();
}

function careerPanelRender() {
  const content = $('#careerContent');
  if (!content) return;
  const model = careerPanelSnapshot(Date.now());
  const goalsView = careerPanelGoalsSection(model.goals, model.nowMs);
  careerPanelResetNode = goalsView.reset;
  careerPanelRenderedDay = model.todayId;
  content.replaceChildren(
    careerPanelHeader(model.rank),
    careerPanelStreakLine(model.streak),
    goalsView.section,
    careerPanelRecordSection(model.stats),
    careerPanelBadgesSection(model.badges, careerPanelViewAll),
    careerPanelWardrobeSection(model.wardrobe, model.look),
  );
}

function careerPanelTick() {
  const panel = $('#careerPanel');
  if (!panel || panel.classList.contains('hidden')) return careerPanelStopTimer();
  const nowMs = Date.now();
  if (careerDayId(nowMs) !== careerPanelRenderedDay) return careerPanelRender();
  careerPanelResetNode.textContent = careerPanelResetText(nowMs);
}

function openCareerPanel() {
  careerPanelRender();
  showPanel('careerPanel');
  careerPanelMarkSeen();
  renderCareerDot();
  careerPanelStopTimer();
  careerPanelTimer = setInterval(careerPanelTick, CAREER_PANEL_TICK_MS);
}

function careerPanelOnKey(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  openCareerPanel();
}

const careerRankCard = $('#menuRank');
if (careerRankCard) {
  careerRankCard.onclick = openCareerPanel;
  careerRankCard.onkeydown = careerPanelOnKey;
}
onClick('careerBack', careerPanelClose);
