function spawnBlood(x, y) { for (let i = 0; i < 10; i++) { const a = fxRnd(0, TAU), s = fxRnd(1, 4); parts.push({ x, y, vx: dcos(a) * s, vy: dsin(a) * s, life: fxRndi(16, 30), color: '#b0202a', size: fxRnd(3, 6), kind: 'blood' }); } }
function spawnSparks(x, y, n) { for (let i = 0; i < n; i++) { const a = fxRnd(0, TAU), s = fxRnd(1, 4); parts.push({ x, y, vx: dcos(a) * s, vy: dsin(a) * s, life: fxRndi(8, 18), color: fxRandom() < .5 ? '#ffd23a' : '#ff8a2a', size: fxRnd(2, 4), kind: 'spark' }); } }
function spawnMuzzle(x, y, a) { for (let i = 0; i < 4; i++) parts.push({ x, y, vx: dcos(a) * fxRnd(1, 4) + fxRnd(-1, 1), vy: dsin(a) * fxRnd(1, 4) + fxRnd(-1, 1), life: fxRndi(4, 9), color: '#ffe89a', size: fxRnd(2, 5), kind: 'spark' }); }
function spawnExplosion(x, y) { for (let i = 0; i < 30; i++) { const a = fxRnd(0, TAU), s = fxRnd(1.5, 7); const c = fxRandom() < .4 ? '#ffe14a' : (fxRandom() < .6 ? '#ff5a2a' : '#555'); parts.push({ x, y, vx: dcos(a) * s, vy: dsin(a) * s, life: fxRndi(16, 42), color: c, size: fxRnd(4, 12), kind: 'smoke' }); } }
function updateParts() {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.x += p.vx; p.y += p.vy; p.life--;
    if (p.kind === 'smoke') { p.vx *= 0.94; p.vy *= 0.94; p.vy -= 0.05; }
    else { p.vx *= 0.9; p.vy *= 0.9; }
    if (p.life <= 0) parts.splice(i, 1);
  }
  for (let i = decals.length - 1; i >= 0; i--) if (--decals[i].life <= 0) decals.splice(i, 1);
  for (let i = pickups.length - 1; i >= 0; i--) {
    const k = pickups[i]; k.t += 0.12; k.life--;
    const got = playerTouching(k.x, k.y, 22);
    if (got) { asPlayer(got, () => { cash += k.v; updateCash(); }); sfx.coin(); pickups.splice(i, 1); }
    else if (k.life <= 0) pickups.splice(i, 1);
  }
}
