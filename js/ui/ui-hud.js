const $ = s => document.querySelector(s);
function updateStars() {
  const el = $('#stars'); if (!el) return;
  let s = '';
  for (let i = 0; i < 5; i++) s += `<span class="star ${i < wanted ? 'on' : ''}">★</span>`;
  el.innerHTML = s;
  $('#wantedLabel').classList.toggle('hidden', wanted === 0);
  document.body.classList.toggle('wanted', wanted > 0);
}
const LOW_HEALTH_BLINK_BELOW = 25;
function updateHealth() {
  const b = $('#healthBar'); if (b) b.style.width = clamp(player.health, 0, 100) + '%';
  const healthBox = $('#health');
  if (healthBox) healthBox.classList.toggle('low', player.health < LOW_HEALTH_BLINK_BELOW);
  const armorBox = $('#armor'), armorBar = $('#armorBar');
  if (!armorBox || !armorBar) return;
  const armor = player.armor || 0;
  armorBox.classList.toggle('hidden', armor <= 0);
  armorBar.style.width = clamp(armor, 0, ARMOR_MAX) + '%';
}
function setTextIfChanged(element, text) {
  if (element.textContent !== text) element.textContent = text;
}
function updateCash() { const c = $('#cash'); if (c) setTextIfChanged(c, '$' + cash); }
function updateScore() {
  const el = $('#score'); if (!el) return;
  el.classList.toggle('hidden', isShiftRun());
  setTextIfChanged(el, '🏆 ' + (netActive() ? (net.score | 0) : (player.score | 0)));
}
function updateTimer() {
  const el = $('#timer'); if (!el) return;
  el.classList.toggle('hidden', gameMinutes <= 0);
  if (gameMinutes <= 0) return;
  const s = Math.max(0, Math.ceil(timeLeft / 60));
  el.textContent = `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  el.classList.toggle('low', s <= 60);
}
function updatePauseClock() {
  const clock = $('#pauseClock'); if (!clock) return;
  const shown = paused && netActive() && gameMinutes > 0;
  clock.classList.toggle('hidden', !shown);
  if (shown) clock.textContent = t('pause.timeLeft', { time: formatTimeLeft(Math.max(0, Math.ceil(timeLeft / 60))) });
}
function renderPauseHeading() {
  const title = $('#pauseTitle');
  if (title) title.textContent = t(netActive() ? 'pause.mpTitle' : 'pause.title');
  updatePauseClock();
}
function updateWeapon() {
  updateWeaponButton();
  const el = $('#weapon'); if (!el) return;
  const w = WEAPONS[player.weaponIdx];
  el.textContent = w.melee ? `${w.icon} ${wName(w)}` : `${w.icon} ${wName(w)} · ${player.ammo[player.weaponIdx] | 0}`;
}
function updateGear() {
  const el = $('#gear'); if (!el) return;
  const c = player.car;
  el.classList.toggle('hidden', !c);
  if (!c) return;
  const txt = c.speed < -0.3 ? t('hud.gearR') : t('hud.gear', { g: c.gear || 1 });
  if (el.textContent !== txt) el.textContent = txt;
}
let toastT = 0;
function toast(msg) { const el = $('#toast'); if (!el) return; el.textContent = msg; el.classList.add('show'); toastT = 150; }
function updateToast() { if (toastT > 0 && --toastT === 0) $('#toast').classList.remove('show'); }

const LOGIC_STEP = 1000 / 60;
const LOGIC_MAX = 5;
let _loopLast = 0, _loopAcc = 0;
function loop(nowT) {
  if (!started) return;
  requestAnimationFrame(loop);
  const t = nowT || performance.now();
  if (paused && !netActive()) { _loopLast = t; resetFrameMonitor(); return; }
  if (!_loopLast) { _loopLast = t; resetFrameMonitor(); }
  recordFrameInterval(t - _loopLast);
  _loopAcc += Math.min(t - _loopLast, LOGIC_STEP * LOGIC_MAX);
  _loopLast = t;
  let n = 0;
  while (_loopAcc >= LOGIC_STEP && n < LOGIC_MAX) { logicStepTime = t - _loopAcc + LOGIC_STEP; captureMotion(); update(); _loopAcc -= LOGIC_STEP; n++; }
  if (shouldRenderFrame(t)) renderBetweenSteps(_loopAcc / LOGIC_STEP);
  if ((frame & 7) === 0) { updateCash(); updateScore(); updatePauseClock(); }
  if ((frame & 3) === 0) { updateGear(); updateCarEquipment(); updateActionDock(t); }
  updateToast();
}
