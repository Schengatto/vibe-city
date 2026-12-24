// VIBE CITY · js/ui/input.js — keyboard, mouse and touch controls; enter/exit vehicles,
// carjacking, missions ON/OFF, horn/siren and weapon cycling.

// ---------- Input ----------
const keys = {};
let mouseX = 0, mouseY = 0, mDownL = false, mClicked = false;   // mClicked: click edge (semi-auto)
addEventListener('keydown', e => {
  // In menu fields (name, settings) the keyboard types instead of playing.
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (e.code === 'Escape' && (isPickerOpen('emote') || isPickerOpen('weapon'))) { closeAllPickers(); return; }
  if (e.code === 'Escape') { if (mapFullOpen) { closeMapFull(); return; } togglePause(); return; }
  if (e.code === 'KeyM' && e.shiftKey && !e.repeat && started) { openMapFull(); return; }
  if (paused) return;
  if (e.code === 'Tab' && started) {                 // match scoreboard (multiplayer)
    e.preventDefault();
    toggleLadder();
    return;
  }
  if (e.code === 'KeyP' && !e.repeat && started) { initAudio(); togglePhoneCall(); return; }
  if (e.code === 'KeyQ' && !e.repeat && started) { cycleWeapon(e.shiftKey ? -1 : 1); return; }
  if (e.code === 'KeyT' && !e.repeat && net.mode && started) { toggleEmoteBar(); return; }
  if (emoteState.barOpen && /^Digit[1-8]$/.test(e.code)) { sendEmote(+e.code.slice(5) - 1); return; }
  keys[e.code] = true;
  if (e.code === 'KeyE') { initAudio(); queueSimAction(SIM_ACTION.car); }
  if (e.code === 'Space' && !e.repeat) { initAudio(); queueSimAction(SIM_ACTION.horn); }
  if (e.code === 'KeyM' && !e.repeat) { initAudio(); queueSimAction(SIM_ACTION.jobs); }
  if (e.code === 'KeyF' && !e.repeat) { initAudio(); queueSimAction(SIM_ACTION.oil); }

  if (e.code.startsWith('Digit')) {
    const i = +e.code.slice(5) - 1;
    if (i >= 0 && i < WEAPONS.length) { initAudio(); queueWeaponKey(i); }
    else if (e.code === 'Digit8' && netActive()) { initAudio(); vestKey(); }
  }
  if (e.code === 'Space' && !started) return;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { releaseHeldInput(true); releaseTouchSticks(); });
canvas.addEventListener('mousemove', e => { mouseX = e.clientX; mouseY = e.clientY; });
canvas.addEventListener('mousedown', e => {
  if (e.button === 0) { initAudio(); writeFireInput(true, true); }
  if (e.button === 2 && started && !paused) { initAudio(); queueSimAction(SIM_ACTION.oil); }
});
addEventListener('mouseup', e => { if (e.button === 0) writeFireInput(false, false); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { if (started && !paused) cycleWeaponByWheel(e.deltaY, performance.now()); }, { passive: true });
const touchHeld = {};                              // "keys" held by the virtual stick

// ---------- Touch controls (mobile) ----------
// Left half of the screen: virtual stick to move; while driving the stick points at the
// ON-SCREEN direction to head for (the vehicle lines itself up with it).
// Right half: aiming stick — push it past half travel to fire (or to work the fire
// engine's hydrant); a quick tap fires a single shot.
const isTouchDevice = matchMedia('(pointer: coarse)').matches;
let usingTouch = false;
function enterTouchMode() {
  if (usingTouch) return;
  usingTouch = true;
  document.body.classList.add('touch');
}
if (isTouchDevice) enterTouchMode();

const PAD_R = 55, FIRE_ON = 0.5, MOVE_ON = 0.32;
const lStick = { id: null, cx: 0, cy: 0, dx: 0, dy: 0 };
const rStick = { id: null, cx: 0, cy: 0, dx: 0, dy: 0, t0: 0, fired: false };
let touchAim = 0, touchTap = false;
const touchDrive = { active: false, angle: 0 };    // left stick while driving: on-screen heading
const padL = document.getElementById('padL'), padR = document.getElementById('padR');
function padShow(el, x, y) { if (el) { el.style.display = 'block'; el.style.left = x + 'px'; el.style.top = y + 'px'; } }
function padKnob(el, dx, dy) { const k = el && el.firstElementChild; if (k) k.style.transform = `translate(${dx * PAD_R}px, ${dy * PAD_R}px)`; }
function padHide(el) { if (el) { el.style.display = 'none'; padKnob(el, 0, 0); } }
function stickVec(st, x, y) {
  let dx = (x - st.cx) / PAD_R, dy = (y - st.cy) / PAD_R;
  const m = Math.hypot(dx, dy);
  if (m > 1) { dx /= m; dy /= m; }
  st.dx = dx; st.dy = dy;
}
canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  enterTouchMode(); initAudio();
  if (!started) return;
  for (const t of e.changedTouches) {
    if (t.clientX < vw / 2 && lStick.id === null) {
      lStick.id = t.identifier; lStick.cx = t.clientX; lStick.cy = t.clientY; lStick.dx = lStick.dy = 0;
      padShow(padL, t.clientX, t.clientY); padKnob(padL, 0, 0);
    } else if (t.clientX >= vw / 2 && rStick.id === null) {
      rStick.id = t.identifier; rStick.cx = t.clientX; rStick.cy = t.clientY;
      rStick.dx = rStick.dy = 0; rStick.t0 = frame; rStick.fired = false;
      padShow(padR, t.clientX, t.clientY); padKnob(padR, 0, 0);
    }
  }
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === lStick.id) { stickVec(lStick, t.clientX, t.clientY); padKnob(padL, lStick.dx, lStick.dy); }
    else if (t.identifier === rStick.id) {
      stickVec(rStick, t.clientX, t.clientY); padKnob(padR, rStick.dx, rStick.dy);
      if (Math.hypot(rStick.dx, rStick.dy) > 0.18) touchAim = Math.atan2(rStick.dy, rStick.dx);
    }
  }
}, { passive: false });
function onTouchEnd(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === lStick.id) releaseTouchStick(lStick, padL);
    else if (t.identifier === rStick.id) {
      // Quick tap without dragging = one single shot in the last aimed direction.
      if (!rStick.fired && frame - rStick.t0 < 18) touchTap = true;
      releaseTouchStick(rStick, padR);
    }
  }
}
canvas.addEventListener('touchend', onTouchEnd, { passive: false });
canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
// Pours the stick state into the existing controls (keys + virtual mouse).
function applyTouchInput() {
  if (!usingTouch) return;
  // While driving the stick is not a WASD d-pad: it gives the on-screen angle to drive at.
  const driving = !!player.car;
  touchDrive.active = driving && lStick.id !== null && Math.hypot(lStick.dx, lStick.dy) > MOVE_ON;
  if (touchDrive.active) touchDrive.angle = Math.atan2(lStick.dy, lStick.dx);
  touchHeld.KeyW = !driving && lStick.id !== null && lStick.dy < -MOVE_ON;
  touchHeld.KeyS = !driving && lStick.id !== null && lStick.dy >  MOVE_ON;
  touchHeld.KeyA = !driving && lStick.id !== null && lStick.dx < -MOVE_ON;
  touchHeld.KeyD = !driving && lStick.id !== null && lStick.dx >  MOVE_ON;
  const firing = rStick.id !== null && Math.hypot(rStick.dx, rStick.dy) > FIRE_ON;
  if (firing) rStick.fired = true;
  // The virtual mouse sits in the aiming direction, just beyond the character.
  const ax = (player.car ? player.car.x : player.x) - camX;
  const ay = (player.car ? player.car.y : player.y) - camY;
  mouseX = ax + Math.cos(touchAim) * 130; mouseY = ay + Math.sin(touchAim) * 130;
  writeFireInput(firing, firing || touchTap);
  touchTap = false;
}
// On-screen action buttons.
function bindBtn(id, fn) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); enterTouchMode(); initAudio(); fn(); }, { passive: false });
  el.addEventListener('mousedown', e => { e.preventDefault(); initAudio(); fn(); });
}
bindBtn('btnCar', () => queueSimAction(SIM_ACTION.car));
bindBtn('btnHorn', () => queueSimAction(SIM_ACTION.horn));
bindBtn('btnOil', () => queueSimAction(SIM_ACTION.oil));
bindBtn('btnWeapon', toggleWeaponPicker);
bindBtn('btnEmote', toggleEmoteBar);

// ---------- Enter / exit a vehicle ----------
function toggleCar() {
  if (!started || downT > 0 || playerIsFallen(player)) return;
  if (player.car && isVehicleLockedRun()) { toast(t('run.lockedIn')); return; }
  if (net.authoritative) { net.enterEdge = true; return; }   // the server decides enter/exit
  if (player.car) {
    const c = player.car;
    // Step out beside the vehicle, onto a free spot.
    const nx = Math.cos(c.angle + Math.PI / 2), ny = Math.sin(c.angle + Math.PI / 2);
    let ex = c.x + nx * 34, ey = c.y + ny * 34;
    if (boxHits(ex, ey, player.r, player.r)) { ex = c.x - nx * 34; ey = c.y - ny * 34; }
    if (boxHits(ex, ey, player.r, player.r)) { ex = c.x; ey = c.y; }
    player.x = ex; player.y = ey;
    mClicked = false;                              // a click made while driving must not fire on exit
    c.driver = null; c.speed = 0;
    c.role = 'parked'; c.edge = null;              // stays where you left it (off the rail)
    netAbandonCar(c);                              // multiplayer: stays visible to everyone else too
    player.car = null;
    engineGain(0);
    if (taxiActive()) cancelTaxi('taxi.abandon', 'abandon');
    else if (pizzaActive()) cancelPizza('pizza.abandon', 'abandon');
    else if (rescueActive()) cancelRescue('rescue.abandon', 'abandon');
    else if (patrolActive()) toast(t('patrol.onFoot'));
    else if (firejobActive()) cancelFirejob('fire.abandon', 'abandon');
    else if (truckerActive()) leaveTrucker();
    else { taxi.waitCd = 0; pizza.waitCd = 0; rescue.waitCd = 0; patrol.waitCd = 0; firejob.waitCd = 0; trucker.waitCd = 0; toast(t('veh.out')); }
    return;
  }
  if (dragOutGetawayDriver()) return;
  const best = nearestEnterableCar(runEnterableCars(), player.x, player.y, CAR_ENTER_RADIUS);
  if (best) {
    // The vehicle had a driver: they get thrown out and do not take it well.
    if (best.role === 'traffic' || best.role === 'police' || best.role === 'armycar') tossDriver(best);
    player.car = best; best.driver = 'player';
    gameEvents.emit('vehicle:enter', { vehicleKind: vehicleKindOf(best) });
    if (best.role === 'traffic' || best.role === 'parked') best.role = 'player';
    netAssignCarId(best);                          // multiplayer: stable network id for the vehicle
    // In multiplayer the mission vehicles (taxi/pizza/ambulance/patrol) hand out no jobs:
    // they fall back to the generic "you got in the car/on the bike" notice.
    const offersJob = !netActive() && !isOffJobVehicle(best);
    if (best.isTaxi && offersJob) toast(t('taxi.enter'));
    else if (best.isDelivery && offersJob) toast(t('pizza.enter'));
    else if (best.livery === 'ambulance' && offersJob) toast(t('rescue.enter'));
    else if (best.livery === 'fire') toast(t(usingTouch ? 'fire.enterTouch' : 'fire.enterKb'));
    else if (best.wasPolice && offersJob) toast(t('patrol.enter'));
    else if (best.isFreight && offersJob) toast(t('trucker.enter'));
    else if (best.isTank) { toast(t(usingTouch ? 'veh.tankTouch' : 'veh.tankKb'));
                            triggerArmyAlert(nearestArmyBase()); }   // stealing a tank does not go unnoticed
    else if (best.livery === 'army') { toast(t('veh.jeep')); triggerArmyAlert(nearestArmyBase()); }
    else if (usingTouch) toast(t(best.isBike ? 'veh.bikeTouch' : 'veh.carTouch'));
    else toast(t(best.isBike ? 'veh.bikeKb' : 'veh.carKb'));
    armMissionForCar();                            // the first job arrives right away (if missions are on)
    if (!missionsOn && !(typeof isStoryBusy === 'function' && isStoryBusy()) && (best.isTaxi || best.isDelivery || best.wasPolice || best.livery === 'ambulance' || best.livery === 'fire' || best.isFreight))
      toast(t(usingTouch ? 'miss.offTouch' : 'miss.offKb'));
    sfx.door(); sfx.ignition();
  } else sfx.err();
}

// ---------- Carjacking: the driver goes flying ----------
// When the player steals an occupied vehicle the driver is flung out on the far side:
// they lie stunned for a moment, then get up and flee, try to take the vehicle back or,
// rarely, pull a pistol (see startCarjackReaction).
function tossDriver(c) {
  const nx = Math.cos(c.angle + Math.PI / 2), ny = Math.sin(c.angle + Math.PI / 2);
  // Land on the opposite side from the one the player gets in from (if it is free).
  const side = (player.x - c.x) * nx + (player.y - c.y) * ny > 0 ? -1 : 1;
  let ex = c.x + nx * side * (c.h / 2 + 20), ey = c.y + ny * side * (c.h / 2 + 20);
  if (boxHits(ex, ey, 7, 7)) { ex = c.x - nx * side * (c.h / 2 + 20); ey = c.y - ny * side * (c.h / 2 + 20); }
  if (boxHits(ex, ey, 7, 7)) { ex = c.x + Math.cos(c.angle) * (c.w / 2 + 18); ey = c.y + Math.sin(c.angle) * (c.w / 2 + 18); }
  const p = makePed(ex, ey, 'civ');
  if (c.riderShirt) p.shirt = c.riderShirt;                        // same shirt as the rider in the saddle
  if (c.role === 'police' || c.wasPolice) { p.shirt = '#20407a'; p.hair = '#1a1a2a'; p.copDress = true; }
  if (c.role === 'armycar' || c.livery === 'army') { p.shirt = '#3d5226'; p.hair = '#2a2a1e'; p.soldierDress = true; }
  p.stolenCar = c;                                                 // the owner may come back for it
  const a = Math.atan2(ey - c.y, ex - c.x);                        // flung away from the vehicle
  p.ko = true; p.getsUp = true; p.koT = rndi(55, 85);              // stunned, but they will get up
  p.kx = Math.cos(a) * 3.4; p.ky = Math.sin(a) * 3.4;
  p.spin = fxRnd(-0.5, 0.5);
  peds.push(p);
  sfx.thud(); sfx.yell(hear(ex, ey, 700));
}

// ---------- Missions ON/OFF (M) ----------
// Sometimes you just want to cruise around in the ambulance or the patrol car without
// jobs: M turns the special-vehicle missions off (and back on).
let missionsOn = true;
// If you are in a special vehicle and missions are on, arm the next call.
// (No jobs in multiplayer: there the game is hunting each other down.)
function armMissionForCar(callDelay = 40) {
  const c = player.car;
  if (!c || !missionsOn || netActive() || isOffJobVehicle(c)) return;
  if (c.isTaxi && !taxiActive()) taxi.waitCd = callDelay;
  else if (c.isDelivery && !pizzaActive()) pizza.waitCd = callDelay;
  else if (c.livery === 'ambulance' && !rescueActive()) rescue.waitCd = callDelay;
  else if (c.livery === 'fire' && !firejobActive()) firejob.waitCd = callDelay;
  else if (c.wasPolice && !patrolActive()) patrol.waitCd = callDelay;
  else if (c.isFreight && !truckerActive()) trucker.waitCd = callDelay;
}
function toggleMissions() {
  if (!started) return;
  if (isShiftRun()) { toast(t('shift.missionsLocked')); return; }
  if (netActive()) { toast(t('mp.noMissions')); return; }
  if (typeof isStoryBusy === 'function' && isStoryBusy()) { toast(t('story.busy')); return; }
  missionsOn = !missionsOn;
  if (!missionsOn) {
    cancelTaxi(null, 'toggle'); cancelPizza(null, 'toggle'); cancelRescue(null, 'toggle');
    cancelPatrol(null, 'toggle'); cancelFirejob(null, 'toggle'); cancelTrucker(null, 'toggle');
    taxi.waitCd = pizza.waitCd = rescue.waitCd = patrol.waitCd = firejob.waitCd = trucker.waitCd = 0;
    toast(t(usingTouch ? 'miss.offTouch' : 'miss.offKb'));
  } else {
    armMissionForCar();
    toast(t('miss.on'));
  }
}

// ---------- Horn & siren (Space) ----------
// In any vehicle Space sounds the horn; in a patrol car or ambulance it toggles the
// siren. With a mission running the siren starts by itself.
function hornOrSiren() {
  if (!started || !player.car || inRaceRun()) return;
  if (net.authoritative) { net.hornEdge = true; return; }    // horn/siren: over to the server
  const c = player.car;
  if (isEmergencyVehicle(c)) {
    c.sirenOn = !c.sirenOn;
    toast(t(c.sirenOn ? 'veh.sirenOn' : 'veh.sirenOff'));
  } else sfx.horn({ v: 1, pan: 0 }, c);
}
// The siren on the player's vehicle sounds (and flashes) either when switched on with
// Space or automatically while its mission is running.
function playerSirenOn(c) {
  if (!c || c.driver !== 'player') return false;
  if (c.wasPolice) return c.sirenOn || patrolActive();
  if (c.livery === 'ambulance') return c.sirenOn || rescueActive();
  if (c.livery === 'fire') return c.sirenOn || firejobActive();
  return false;
}
