const ACH_PANEL_CATEGORIES = ['jobs', 'skill', 'medals', 'chaos', 'combo', 'freight'];

function achPanelPlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function achPanelSafeProgress(progress) {
  const source = achPanelPlainObject(progress);
  const sets = {};
  for (const [id, members] of Object.entries(achPanelPlainObject(source.sets)))
    sets[id] = Array.isArray(members) ? members : [];
  const counters = {};
  for (const [id, count] of Object.entries(achPanelPlainObject(source.counters)))
    counters[id] = Number.isFinite(count) ? count : 0;
  return { v: 1, unlocked: achPanelPlainObject(source.unlocked), counters, sets };
}

function achPanelBar(row, value) {
  if (row.kind === 'flag') return null;
  return Math.min(1, Math.max(0, value / row.goal));
}

function achPanelRow(progress, row) {
  const state = achProgressOf(progress, row.id);
  const value = Math.min(row.goal, Math.max(0, state.value));
  return { id: row.id, done: state.done, date: state.date, value, goal: state.goal, bar: achPanelBar(row, value) };
}

function achPanelSection(progress, cat) {
  const rows = ACH_CATALOGUE.filter(row => row.cat === cat).map(row => achPanelRow(progress, row));
  return { cat, rows };
}

function achPanelModel(progress) {
  const safe = achPanelSafeProgress(progress);
  const sections = ACH_PANEL_CATEGORIES.map(cat => achPanelSection(safe, cat)).filter(section => section.rows.length > 0);
  const unlockedCount = ACH_CATALOGUE.filter(row => achIsUnlocked(safe, row.id)).length;
  return { unlockedCount, total: ACH_CATALOGUE.length, sections };
}

if (typeof module !== 'undefined') module.exports = { ACH_PANEL_CATEGORIES, achPanelModel };
