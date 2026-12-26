function shake(mag, t) { if (mag > shakeMag) { shakeMag = mag; shakeT = t; } }

function updateCamera() {
  cameraActive = true;
  const tx = player.x, ty = player.y;
  simViewW = vw; simViewH = vh;
  camBaseX = clamp(tx - vw / 2, 0, Math.max(0, WORLD_W - vw));
  camBaseY = clamp(ty - vh / 2, 0, Math.max(0, WORLD_H - vh));
  if (WORLD_W < vw) camBaseX = (WORLD_W - vw) / 2;
  if (WORLD_H < vh) camBaseY = (WORLD_H - vh) / 2;
  if (shakeT > 0) { shakeT--; shakeOffX = fxRnd(-shakeMag, shakeMag); shakeOffY = fxRnd(-shakeMag, shakeMag); if (shakeT === 0) shakeMag = 0; }
  else { shakeOffX = 0; shakeOffY = 0; }
  camX = camBaseX + shakeOffX; camY = camBaseY + shakeOffY;
}

const SERVER_END_GRACE_FRAMES = 5 * 60;
function update() {
  if (!netActive()) captureSimInput();
  matchElapsedFrames++;
  if (typeof tickInMatchRun === 'function') tickInMatchRun();
  if (typeof tickPhoneFetch === 'function') tickPhoneFetch();
  if (typeof tickPhoneCall === 'function') tickPhoneCall();
  if (typeof tickStory === 'function') tickStory();
  if (gameMinutes > 0 && !(typeof isInMatchRun === 'function' && isInMatchRun())) {
    timeLeft--;
    if (timeLeft % 20 === 0) updateTimer();
    if (timeLeft <= (authClient() ? -SERVER_END_GRACE_FRAMES : 0)) { endGame('time'); return; }
  }
  if (authClient()) { updateNetClient(); return; }
  if (downT > 0) { updateDown(); netTick(); frame++; return; }
  if (netActive()) applyTouchInput();
  if (player.hurtCd > 0) player.hurtCd--;
  if (flashT > 0) flashT--;
  updateLights();
  updateTrainKinematics();
  updateOilSlicks();
  if (player.car) updateDrive(player.car); else updatePlayerFoot();
  for (const c of cars) updateCar(c);
  resolveCarCollisions();
  resolveRemoteCarCollisions();
  trainCollide();
  for (const p of peds) updatePed(p);
  updateBullets();
  updateRockets();
  updateParts();
  updatePops();
  updateCoins();
  updateTaxi();
  updatePizza();
  updateRescue();
  updatePatrol();
  updateFirejob();
  updateTrucker();
  if (inShiftRun()) endShiftOnVehicleLoss();
  if (typeof runConfig !== 'undefined' && runConfig && runConfig.mode === 'race') updateRace();
  if (typeof runConfig !== 'undefined' && runConfig && runConfig.mode === 'xmas') updateGiftRun();
  if (survivalRun) survivalTick();
  updateArmy();
  updateFires();
  updateBurningCars();
  updateWater();
  updateHealPads();
  managePopulation();
  if (!survivalRun) {
    if (crimeCd > 0) crimeCd--;
    else if (wantedHeat > 0) { wantedHeat = Math.max(0, wantedHeat - TUNING.heatDecay); const w = Math.floor(wantedHeat); if (w !== wanted) { const from = wanted; wanted = w; updateStars(); gameEvents.emit('wanted:change', { from, to: w }); } }
  }
  if (wanted > 0 && frame % 26 === 0) sfx.siren((frame / 26) % 2 < 1);
  if (playerSirenOn(player.car) && frame % 24 === 0)
    sfx.emergency(player.car.livery === 'ambulance', (frame / 24) % 2 < 1);
  if (frame % 5 === 0) updateTrafficEngine();
  for (const k in sfxCd) if (sfxCd[k] > 0) sfxCd[k]--;
  netTick();
  updateCamera();
  frame++;
}
