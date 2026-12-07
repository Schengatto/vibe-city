function netPushEnts(ents) {
  for (const g of net.players.values()) if (!g.down && (!net.authoritative || g.seen)) ents.push({ netG: g, y: g.y });
  for (const c of net.looseCars.values()) ents.push(c);
  for (const c of net.remoteCops.values()) ents.push(c);
}
function drawNetPlayer(g) {
  if (g.car) { drawCar(g.car); netTag(g, g.car.x - camX, g.car.y - camY - g.car.h / 2 - 6); return; }
  const x = g.x - camX, y = g.y - camY;
  if (x < -60 || y < -60 || x > vw + 60 || y > vh + 60) return;
  const outfit = { shirt: g.shirt, skin: g.skin, hair: g.hair };
  if (g.fallAngle != null) drawFallenPerson(x, y, g.fallAngle, outfit);
  else {
    drawShadow(x, y + 6, 8, 3);
    drawPerson(x, y, g.aim, g.walk, { ...outfit, gun: g.gun, punch: g.punchT > 0 ? g.punchT / 10 : 0 });
  }
  if (g.spawnProt) drawSpawnShield(x, y);
  netTag(g, x, y);
}
function netTag(g, x, y) {
  ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(g.name, x + 1, y - 17);
  ctx.fillStyle = '#8fd6ff'; ctx.fillText(g.name, x, y - 18);
  const b = (g.stats && g.stats.b) | 0;
  if (b > 0) { ctx.fillStyle = '#ffd23a'; ctx.fillText('🎯 $' + b, x, y - 30); }
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - 14, y - 15, 28, 3);
  ctx.fillStyle = '#5ee06a'; ctx.fillRect(x - 14, y - 15, 28 * clamp(g.hp, 0, 100) / 100, 3);
}

const ladderEl = document.getElementById('ladder');
function toggleLadder() {
  if (!netActive() || !started || !ladderEl) return;
  ladderEl.classList.toggle('hidden');
  if (!ladderEl.classList.contains('hidden')) renderLadder();
}
function ladderRows() {
  const rows = [{ name: playerName, s: net.score, k: net.kills, d: net.deaths, b: net.bounty, me: true, lvl: currentRankLevel(), title: ladderOwnTitle() }];
  for (const g of net.players.values())
    rows.push({ name: g.name, s: g.stats.s | 0, k: g.stats.k, d: g.stats.d, b: g.stats.b | 0, me: false, lvl: g.rank, title: g.title });
  rows.sort((a, b) => b.s - a.s || b.k - a.k || a.d - b.d);
  return rows;
}
function ladderOwnTitle() {
  return typeof currentLook === 'function' ? currentLook().title : null;
}
function ladderTitleNode(row) {
  const label = typeof lookTitleLabel === 'function' ? lookTitleLabel(row.title) : '';
  if (!label) return null;
  const node = document.createElement('div');
  node.className = 'ladder-title';
  node.textContent = label;
  return node;
}
function ladderRankBadge(row) {
  const badge = rankBadgeEl(netRankLevel(row.lvl), { compact: true });
  if (!row.me) badge.removeAttribute('title');
  return badge;
}
function renderLadder() {
  const rows = ladderRows();
  for (const sel of ['#ladderTable tbody', '#goLadderTable tbody']) {
    const body = document.querySelector(sel);
    if (!body) continue;
    body.innerHTML = '';
    rows.forEach((r, i) => {
      const tr = document.createElement('tr');
      if (r.me) tr.className = 'me';
      const placeMedal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1;
      const name = (r.b > 0 ? '🎯 ' : '') + r.name;
      for (const txt of [placeMedal, name, r.s, r.k, r.d, r.b > 0 ? '$' + r.b : '—']) {
        const td = document.createElement('td');
        td.textContent = txt;
        tr.appendChild(td);
      }
      tr.children[1].appendChild(ladderRankBadge(r));
      const titleNode = ladderTitleNode(r);
      if (titleNode) tr.children[1].appendChild(titleNode);
      body.appendChild(tr);
    });
  }
}

function updateBountyHud(b) {
  const el = document.getElementById('bountyBadge');
  if (!el) return;
  if (b > 0) { el.textContent = t('net.bounty', { n: b }); el.classList.remove('hidden'); }
  else el.classList.add('hidden');
}

function netRefreshBadge() {
  const el = document.getElementById('mpBadge');
  const textEl = document.getElementById('mpBadgeText');
  if (el) {
    el.classList.toggle('hidden', !netActive());
    if (netActive() && textEl) {
      const n = net.players.size + 1;
      textEl.innerHTML = t(n === 1 ? 'net.badge' : 'net.badgeN', { code: ROOM_CODE, n });
    }
  }
  netRefreshPingBadge();
  const lc = document.getElementById('lobbyCount');
  if (lc && netActive()) {
    lc.textContent = `${net.players.size + 1} / ${net.maxPlayers}`;
    renderInviteSeats();
  }
}
function inviteLink() { return location.href.split('#')[0] + '#' + arenaRoomHash(ROOM_CODE, ACTIVE_ARENA_ID); }
function shareInvite(btn) {
  const url = inviteLink();
  if (navigator.share) {
    navigator.share({
      title: t('invite.shareTitle'),
      text: t('invite.shareText', { code: ROOM_CODE }),
      url,
    }).catch(() => {});
    return;
  }
  copyInvite(btn);
}
function copyInvite(btn) {
  const link = inviteLink();
  const orig = btn ? btn.textContent : '';
  const ok = () => { if (btn) { btn.textContent = t('invite.copied'); setTimeout(() => { btn.textContent = orig; }, 1500); } };
  const fallback = () => {
    const inp = document.getElementById('inviteLink');
    if (inp) { inp.focus(); inp.select(); try { document.execCommand('copy'); ok(); } catch (e) {} }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(ok, fallback);
  else fallback();
}
