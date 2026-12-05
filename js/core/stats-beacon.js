const STATS_EVENTS = ['visit', 'name_set', 'match_start', 'car_entered', 'run_end', 'installed'];

function statsSendingOn() {
  return store.get('statsOff', false) !== true && navigator.doNotTrack !== '1';
}

function statsInstall(nowMs) {
  const saved = store.get('statsInstall', null);
  if (saved && saved.id && saved.day0) return saved;
  if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') return null;
  const created = { id: crypto.randomUUID(), day0: careerDayId(nowMs) };
  store.set('statsInstall', created);
  return store.get('statsInstall', null) ? created : null;
}

function statsPost(url, json) {
  if (new URL(url).origin === location.origin) {
    navigator.sendBeacon(url, new Blob([json], { type: 'application/json' }));
    return;
  }
  fetch(url, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: json }).catch(() => {});
}

function statsSentToday(day) {
  const sent = store.get('statsSent', null);
  return sent && sent.day === day ? sent : { day, events: [] };
}

function statsTrack(event, nowMs = Date.now()) {
  if (!STATS_EVENTS.includes(event) || !statsSendingOn()) return false;
  const base = runApiBase();
  const install = base && statsInstall(nowMs);
  if (!install) return false;
  const sent = statsSentToday(careerDayId(nowMs));
  if (sent.events.includes(event)) return false;
  sent.events.push(event);
  store.set('statsSent', sent);
  const persisted = store.get('statsSent', null);
  if (!persisted || !persisted.events.includes(event)) return false;
  const payload = { id: install.id, day0: install.day0, event, lang: LANG, touch: isTouchDevice };
  try {
    statsPost(base + '/stats/event', JSON.stringify(payload));
  } catch {
    return false;
  }
  return true;
}
