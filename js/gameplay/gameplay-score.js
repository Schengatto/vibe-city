const SCORE = {
  civ: 10, cop: 50, soldier: 75,
  car: 25, carSpecial: 40,
  chainMax: 3,
  mission: { taxi: 150, pizza: 150, ambulance: 200, patrol: 200, fire: 250, trucker: 250 },
};
function pedScore(p) {
  if (p.role === 'robber') return 0;
  if (p.role === 'cop') return SCORE.cop;
  if (p.role === 'soldier') return SCORE.soldier;
  return SCORE.civ;
}
function carScore(c) {
  const special = c.role === 'police' || c.wasPolice || c.role === 'armycar' ||
                  c.isTank || c.livery === 'army' || c.serviceType === 'army' || c.serviceType === 'armyjeep';
  return special ? SCORE.carSpecial : SCORE.car;
}
function awardScore(pl, n, x, y) {
  if (!pl || !n) return;
  pl.score = (pl.score | 0) + n;
  if (pl === player && typeof isShiftRun === 'function' && isShiftRun()) return;
  scorePop(n, x, y);
}
function addScore(n, x, y) { awardScore(player, n, x, y); }
function scorePop(n, x, y, multiplier = 1) {
  if (MP || !n) return;
  pops.push({ x, y: y - 6, vy: -0.45, life: 55, text: '+' + n + (multiplier > 1 ? ' x' + multiplier : '') });
  if (pops.length > 40) pops.shift();
}
function updatePops() {
  for (let i = pops.length - 1; i >= 0; i--) {
    const q = pops[i]; q.y += q.vy; q.life--;
    if (q.life <= 0) pops.splice(i, 1);
  }
}

const KILL_POINTS = 500;
const STREAK_KEY = { 2: 'streak.2', 3: 'streak.3', 4: 'streak.4',
                     5: 'streak.5', 7: 'streak.7', 10: 'streak.10' };
function bountyForStreak(s) {
  if (s >= 10) return 1000;
  if (s >= 7)  return 500;
  if (s >= 5)  return 300;
  if (s >= 3)  return 150;
  return 0;
}
function pushEvent(pl, k, p, sk) {
  const ev = { k }; if (p) ev.p = p; if (sk) ev.s = sk;
  if (!MP) { toast(evText(ev)); return; }
  (pl.events || (pl.events = [])).push(ev);
}
function creditKill(killer, victim, vb) {
  killer.kills  = (killer.kills  | 0) + 1;
  killer.streak = (killer.streak | 0) + 1;
  killer.score  = (killer.score  | 0) + KILL_POINTS;
  victim.deaths = (victim.deaths | 0) + 1;
  vb = vb | 0;
  pushEvent(killer, vb > 0 ? 'pvp.killedBounty' : 'pvp.killed',
            { name: victim.name, bounty: vb }, STREAK_KEY[killer.streak]);
  pushEvent(victim, 'pvp.down', { name: killer.name });
  if (vb > 0) { asPlayer(killer, () => { cash += vb; }); killer.score += vb; }
  const nb = bountyForStreak(killer.streak);
  if (nb > (killer.bounty | 0)) pushEvent(killer, 'pvp.onYou', { n: nb });
  killer.bounty = nb;
}

function hurtPlayer(dmg, angle) {
  if (downT > 0) return;
  if (player.spawnProtT > 0) return;
  if (player.hurtCd > 0 && dmg < 12) return;
  player.hurtCd = 6;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, dmg);
    player.armor -= absorbed; dmg -= absorbed;
  }
  player.health -= dmg;
  flashT = 8; shake(3, 4);
  if (angle != null && !player.car) moveBox(player, dcos(angle) * 4, dsin(angle) * 4, player.r, player.r);
  sfx.ouch();
  updateHealth();
  if (player.health <= 0) die();
}
