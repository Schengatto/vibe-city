function drawSantaHat(bob) {
  ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(0, -2 + bob, 5.5, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.fillStyle = '#c8202a'; ctx.beginPath();
  ctx.moveTo(-5, -3 + bob); ctx.lineTo(5, -3 + bob); ctx.lineTo(0, 6 + bob); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.arc(0, 6 + bob, 1.8, 0, TAU); ctx.fill();
}
function drawPerson(x, y, facing, walk, opt) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(facing + Math.PI / 2);
  const bob = Math.sin(walk) * 1.5;
  ctx.fillStyle = '#2f3440';
  const step = Math.sin(walk) * 3;
  ctx.fillRect(-5, 2, 4, 6 + step); ctx.fillRect(1, 2, 4, 6 - step);
  ctx.fillStyle = opt.shirt; roundRect(-6, -6 + bob, 12, 12, 3); ctx.fill();
  ctx.fillStyle = opt.skin; ctx.fillRect(-8, -4 + bob, 3, 8);
  if (opt.punch) {
    const ext = Math.sin(opt.punch * Math.PI) * 9;
    ctx.fillRect(5, -4 + bob - ext, 3, 8);
    ctx.beginPath(); ctx.arc(6.5, -5 + bob - ext, 3, 0, TAU); ctx.fill();
  } else ctx.fillRect(5, -4 + bob, 3, 8);
  ctx.fillStyle = opt.skin; ctx.beginPath(); ctx.arc(0, -2 + bob, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = opt.hair; ctx.beginPath(); ctx.arc(0, -3 + bob, 5, Math.PI * 0.15, Math.PI * 0.85); ctx.fill();
  if (opt.cop) { ctx.fillStyle = '#1a2a5a'; ctx.fillRect(-5, -6 + bob, 10, 3); ctx.fillStyle = '#ffd23a'; ctx.fillRect(-1, -7 + bob, 2, 2); }
  if (opt.santa) drawSantaHat(bob);
  if (opt.cap) { ctx.fillStyle = opt.cap; ctx.beginPath(); ctx.arc(0, -1 + bob, 4.6, 0, TAU); ctx.fill(); ctx.fillRect(-4, -7 + bob, 8, 3); }
  if (opt.helmet) { ctx.fillStyle = opt.helmet; ctx.beginPath(); ctx.arc(0, -2 + bob, 5.6, 0, TAU); ctx.fill(); ctx.fillRect(-6, -8 + bob, 12, 2); }
  if (opt.soldier) { ctx.fillStyle = '#4a5d33'; ctx.beginPath(); ctx.arc(0, -2 + bob, 5.5, 0, TAU); ctx.fill();
                     ctx.fillStyle = '#38452a'; ctx.fillRect(-5.5, -1 + bob, 11, 2); }
  if (opt.gun) { ctx.fillStyle = '#222'; ctx.fillRect(4, -1 + bob, 8, 3); }
  ctx.restore();
}
function drawFallenPerson(x, y, angle, opt) {
  drawShadow(x, y + 2, 12, 5);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.fillStyle = '#2f3440'; ctx.fillRect(-14, -5, 9, 4); ctx.fillRect(-14, 1, 9, 4);
  ctx.fillStyle = opt.shirt; roundRect(-7, -6, 12, 12, 3); ctx.fill();
  ctx.fillStyle = opt.skin; ctx.fillRect(-3, -10, 8, 3); ctx.fillRect(-3, 7, 8, 3);
  ctx.beginPath(); ctx.arc(9, 0, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = opt.hair; ctx.beginPath(); ctx.arc(10, 0, 5, -Math.PI * 0.35, Math.PI * 0.35); ctx.fill();
  ctx.restore();
}
function drawPed(p) {
  const x = p.x - camX, y = p.y - camY;
  if (p.ko) {
    drawShadow(x, y + 2, 10, 5);
    ctx.save(); ctx.translate(x, y); ctx.rotate((p.spin || 0) + 1.2);
    ctx.fillStyle = p.shirt; roundRect(-8, -5, 16, 10, 3); ctx.fill();
    ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(-9, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
    return;
  }
  if (p.role === 'injured') {
    drawShadow(x, y + 2, 10, 5);
    ctx.save(); ctx.translate(x, y); ctx.rotate(1.2);
    ctx.fillStyle = p.shirt; roundRect(-8, -5, 16, 10, 3); ctx.fill();
    ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(-9, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
    if (p.sayT > 0) sayBubble(x, y, p.say, p.sayCol, p.sayT);
    else pedBubble(x, y, tList('say.injured')[0], '#ff5a5a');
    return;
  }
  drawShadow(x, y + 6, 8, 3);
  drawPerson(x, y, p.facing, p.walk, { shirt: p.shirt, skin: p.skin, hair: p.hair, cop: p.role === 'cop' || p.copDress,
                                       soldier: p.role === 'soldier' || p.soldierDress, gun: p.role === 'cop' || p.role === 'soldier' || !!p.armed });
  if (p.sayT > 0) sayBubble(x, y, p.say, p.sayCol, p.sayT);
  else if (p.angryT > 0) pedBubble(x, y, '💢', '#ff5a5a');
  else if (p.role === 'fare') pedBubble(x, y, 'TAXI!', '#ffd23a');
  else if (p.role === 'hungry') pedBubble(x, y, 'PIZZA!', '#ff8a3a');
  else if (p.role === 'robber' && !p.storyHome && !p.storyAssault) pedBubble(x, y, t('ped.thief'), '#ff5a5a');
}
function sayBubble(x, y, txt, col, sayT) {
  ctx.globalAlpha = clamp(sayT / 15, 0, 1);
  ctx.font = 'bold 10px Trebuchet MS';
  const w = ctx.measureText(txt).width;
  const by = y - 30 + Math.sin(frame * 0.1) * 2;
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.beginPath(); ctx.moveTo(x, y - 13); ctx.lineTo(x - 5, by + 7); ctx.lineTo(x + 5, by + 7); ctx.closePath(); ctx.fill();
  roundRect(x - w / 2 - 7, by - 8, w + 14, 17, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
  roundRect(x - w / 2 - 7, by - 8, w + 14, 17, 8); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = col; ctx.fillText(txt, x, by + 4);
  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
}
function pedBubble(x, y, txt, col) {
  const by = y - 26 + Math.sin(frame * 0.12) * 3;
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(x, by + 9); ctx.lineTo(x - 6, by + 2); ctx.lineTo(x + 6, by + 2); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 10px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(txt, x + 1, by - 1);
  ctx.fillStyle = col; ctx.fillText(txt, x, by - 2);
  ctx.textAlign = 'left';
}
function drawPlayer() {
  const x = player.x - camX, y = player.y - camY;
  const outfit = { ...playerOutfit(player), skin: player.skin };
  if (playerIsFallen(player)) drawFallenPerson(x, y, player.fallAngle, outfit);
  else {
    drawShadow(x, y + 6, 8, 3);
    const w = WEAPONS[player.weaponIdx];
    drawPerson(x, y, player.aim, player.walk, { ...outfit, gun: !w.melee, punch: player.punchT > 0 ? player.punchT / 10 : 0 });
  }
  if (player.spawnProtT > 0) drawSpawnShield(x, y);
  ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(playerName, x + 1, y - 15);
  ctx.fillStyle = '#ffd23a'; ctx.fillText(playerName, x, y - 16);
  ctx.textAlign = 'left';
}
