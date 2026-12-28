const REWIND_SPOT = { x: 0, y: 0 };
function updateBullets() {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx; b.y += b.vy; b.life--;
    let hit = false;
    if (solidTile(Math.floor(b.x / T), Math.floor(b.y / T))) { spawnSparks(b.x, b.y, 3); sfx.ricochet(hear(b.x, b.y, 620)); hit = true; }
    if (!hit && b.fromPlayer) {
      for (const p of peds) {
        if (p.ko) continue;
        if (dist(b.x, b.y, p.x, p.y) < p.r + 3) {
          knockPed(p, datan2(b.vy, b.vx), b.knock || 4);
          asPlayer(b.owner || player, () => addScore(pedScore(p), p.x, p.y));
          gameEvents.emit('kill', { victimKind: victimKindOf(p) });
          if (p.role === 'cop') asPlayer(b.owner || player, () => commitCrime(1.2, 'crime.shootCop'));
          else if (p.role === 'soldier') markArmyHostile(b.owner || player);
          else if (p.role !== 'robber') asPlayer(b.owner || player, () => { cash += 3; commitCrime(0.6, 'crime.shootPed'); });
          hit = true; break;
        }
      }
      const lagTicks = b.lagTicks || 0;
      if (!hit && MP) for (const v of MP) {
        if (v === b.owner || v.downT > 0) continue;
        const rewound = lagTicks > 0 && bodyHistoryLookup(v.hist, frame - lagTicks, REWIND_SPOT);
        const spotX = rewound ? REWIND_SPOT.x : (v.car || v).x, spotY = rewound ? REWIND_SPOT.y : (v.car || v).y;
        if (v.car) {
          const c = v.car;
          if (Math.abs(b.x - spotX) < c.w / 2 && Math.abs(b.y - spotY) < c.h / 2 + 4) {
            const wasDown = v.downT > 0, vb = v.bounty | 0;
            asPlayer(v, () => { damageCar(c, b.dmg || 10, datan2(b.vy, b.vx)); hurtPlayer(3); });
            if (!wasDown && v.downT > 0 && b.owner) creditKill(b.owner, v, vb);
            spawnSparks(b.x, b.y, 2); hit = true; break;
          }
        } else if (dist(b.x, b.y, spotX, spotY) < v.r + 3) {
          const wasDown = v.downT > 0, vb = v.bounty | 0;
          asPlayer(v, () => hurtPlayer(b.pvp || 8, datan2(b.vy, b.vx)));
          if (!wasDown && v.downT > 0 && b.owner) creditKill(b.owner, v, vb);
          hit = true; break;
        }
      }
      if (!hit) for (const c of cars) {
        if (c.driver === 'player') continue;
        if (Math.abs(b.x - c.x) < c.w / 2 && Math.abs(b.y - c.y) < c.h / 2 + 4) {
          damageCar(c, c.storyArmored ? 1 : b.dmg || 10, datan2(b.vy, b.vx)); spawnSparks(b.x, b.y, 3); sfx.clank(hear(b.x, b.y, 700));
          c.playerHitFrame = frame;
          if (b.flame && !c.storyArmored && !c.burning && random() < 0.25) igniteCar(c);
          hit = true; break;
        }
      }
    } else if (!hit && !b.fromPlayer) {
      eachActivePlayer(v => {
        if (hit || v.downT > 0) return;
        if (v.car) {
          const c = v.car;
          if (Math.abs(b.x - c.x) < c.w / 2 + 2 && Math.abs(b.y - c.y) < c.h / 2 + 4) {
            if (b.fromNet) netRegisterHit(b.fromNet);
            if (c.isTank) { damageCar(c, 1, datan2(b.vy, b.vx)); sfx.ricochet(hear(b.x, b.y, 620)); }
            else asPlayer(v, () => { damageCar(c, b.fromNet ? (b.dmg || 4) : 4, datan2(b.vy, b.vx)); hurtPlayer(3); });
            spawnSparks(b.x, b.y, 2); hit = true;
          }
        } else if (dist(b.x, b.y, v.x, v.y) < v.r + 3) {
          if (b.fromNet) netRegisterHit(b.fromNet);
          asPlayer(v, () => hurtPlayer(b.fromNet ? (b.pdmg || 8) : 8, datan2(b.vy, b.vx))); hit = true;
        }
      });
    }
    if (hit || b.life <= 0 || b.x < 0 || b.y < 0 || b.x > WORLD_W || b.y > WORLD_H) bullets.splice(i, 1);
  }
}
