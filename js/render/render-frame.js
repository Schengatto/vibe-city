const renderEnts = [];
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#26282e'; ctx.fillRect(0, 0, vw, vh);
  drawWorld();
  drawDecals();
  drawHealPads();
  drawGunPads();
  drawPickups();
  drawCoins();
  drawCrates();
  drawFires();
  drawTurrets();
  const ents = renderEnts; ents.length = 0;
  for (const c of cars) ents.push(c);
  for (const p of peds) ents.push(p);
  if (!player.car) ents.push(player);
  pushTrainSegments(ents);
  if (netActive()) netPushEnts(ents);
  ents.sort((a, b) => a.y - b.y);
  drawTrainShadows();
  for (const e of ents) {
    if (e === player) drawPlayer();
    else if (e.isTrainSegment) drawTrainSegment(e);
    else if (e.netG) drawNetPlayer(e.netG);
    else if (e.role === 'traffic' || e.role === 'police' || e.role === 'armycar' || e.role === 'parked' || e.role === 'getaway' || e.role === 'player') drawCar(e);
    else drawPed(e);
  }
  if (chinaGate) drawChinaGateBeam(chinaGate);
  drawTrafficLights();
  drawBullets();
  drawRockets();
  drawWater();
  drawParts();
  drawDayNight();
  drawSnowfall();
  drawEmoteBubbles();
  drawDockCarRing();
  drawPops();
  drawTaxiGuide();
  drawPizzaGuide();
  drawRescueGuide();
  drawPatrolGuide();
  drawFireGuide();
  if (typeof drawGiftGuide === 'function') drawGiftGuide();
  setMissionLine(missionLineFrameText);
  missionLineFrameText = '';
  if (typeof drawRace === 'function') drawRace();
  drawPlayerArrows();
  drawGunshopMenu();
  if (flashT > 0) { ctx.fillStyle = `rgba(200,20,20,${flashT / 30})`; ctx.fillRect(0, 0, vw, vh); }
  drawMinimap();
  drawAim();
}
