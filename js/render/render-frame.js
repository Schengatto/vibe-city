const renderEnts = [];
const ENTITY_CULL_PADDING = 40;
function entityNearViewport(entity) {
  const reach = Math.max(entity.w || 0, entity.h || 0) + ENTITY_CULL_PADDING;
  const screenX = entity.x - camX, screenY = entity.y - camY;
  return screenX > -reach && screenY > -reach && screenX < vw + reach && screenY < vh + reach;
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#26282e'; ctx.fillRect(0, 0, vw, vh);
  drawWorld();
  drawDecals();
  drawOilSlicks();
  drawHealPads();
  drawGunPads();
  drawMechanicPads();
  drawPickups();
  drawCoins();
  drawCrates();
  drawFires();
  drawTurrets();
  if (typeof drawStoryWorld === 'function') drawStoryWorld();
  const ents = renderEnts; ents.length = 0;
  for (const c of cars) if (entityNearViewport(c)) ents.push(c);
  for (const p of peds) if (entityNearViewport(p)) ents.push(p);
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
  drawTruckerGuide();
  drawRescueGuide();
  drawPatrolGuide();
  drawFireGuide();
  if (typeof drawGiftGuide === 'function') drawGiftGuide();
  if (typeof drawPhoneFetchGuide === 'function') drawPhoneFetchGuide();
  if (typeof drawStoryGuide === 'function') drawStoryGuide();
  setMissionLine(missionLineFrameText);
  missionLineFrameText = '';
  if (typeof drawRace === 'function') drawRace();
  drawPlayerArrows();
  drawGunshopMenu();
  drawGaragePanel();
  if (flashT > 0) { ctx.fillStyle = `rgba(200,20,20,${flashT / 30})`; ctx.fillRect(0, 0, vw, vh); }
  drawMinimap();
  drawAim();
}
