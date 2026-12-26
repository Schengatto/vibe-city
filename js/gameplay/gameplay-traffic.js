const SAFE_GAP = 16;
const TRAFFIC_BRAKE = 0.6;

function carProj(c, ux, uy) {
  const ca = dcos(c.angle), sa = dsin(c.angle);
  return (c.w || 46) / 2 * Math.abs(ux * ca + uy * sa)
       + (c.h || 24) / 2 * Math.abs(uy * ca - ux * sa);
}

function gapAhead(c, maxLook, push) {
  let gap = maxLook;
  const ax = c.dir.x, ay = c.dir.y;
  const myFront = carProj(c, ax, ay);
  const myHalfW = carProj(c, -ay, ax);
  for (const o of cars) {
    if (o === c) continue;
    if (!o.storyBlocker && (o.role === 'parked' ||
        push && Math.abs(o.speed) < 0.2 && c.dir.x * o.dir.x + c.dir.y * o.dir.y < 0.3)) continue;
    const dx = o.x - c.x, dy = o.y - c.y;
    const along = dx * ax + dy * ay;
    if (along <= 0) continue;
    const otherMaxReach = ((o.w || 46) + (o.h || 24)) / 2;
    if (along - myFront - otherMaxReach >= gap) continue;
    const side = -dx * ay + dy * ax;
    if (Math.abs(side) > myHalfW + otherMaxReach + 4) continue;
    if (Math.abs(side) > myHalfW + carProj(o, -ay, ax) + 4) continue;
    const g = along - myFront - carProj(o, ax, ay);
    if (g < gap) gap = g;
  }
  return Math.max(0, gap);
}
function signalStop(c) {
  const e = edges[c.edge];
  const node = c.ed > 0 ? nodes[e.b] : nodes[e.a];
  if (!node.signal) return Infinity;
  const horiz = Math.abs(c.dir.x) >= Math.abs(c.dir.y);
  if (horiz ? greenH : greenV) return Infinity;
  const distToNode = (c.ed > 0 ? (1 - c.t) : c.t) * e.len;
  const gap = distToNode - HALF_ROAD * 1.1;
  return gap > 0 ? gap : Infinity;
}
function pickTrafficExit(nodeIdx, arrival) {
  const node = nodes[nodeIdx], inDir = arrivalHeading(arrival), outs = [];
  for (const ei of node.edges) {
    if (ei === arrival.edgeIndex && node.edges.length > 1) continue;
    const e = edges[ei], startsHere = e.a === nodeIdx, ed = startsHere ? 1 : -1;
    const tan = edgeTangent(e, startsHere ? 0 : 1);
    const align = (tan.x * ed) * inDir.x + (tan.y * ed) * inDir.y;
    outs.push({ edgeIndex: ei, direction: ed, align });
  }
  if (!outs.length) return { edgeIndex: arrival.edgeIndex, direction: -arrival.direction };
  outs.sort((p, q) => q.align - p.align);
  while (outs.length > 1 && outs[outs.length - 1].align < -0.99) outs.pop();
  return random() < 0.6 ? outs[0] : pick(outs);
}
function carTargetNode(c) {
  const e = edges[c.edge];
  return { ni: c.ed > 0 ? e.b : e.a,
           d:  (c.ed > 0 ? (1 - c.t) : c.t) * e.len };
}
function crossingYield(c, ni, myDist) {
  const node = nodes[ni];
  const WATCH = HALF_ROAD * 3.4;
  const BOX   = HALF_ROAD * 1.3;
  const stopGap = myDist - HALF_ROAD * 1.15;
  if (stopGap <= 0 || myDist > WATCH) return Infinity;
  const brake = clamp((stopGap - 6) * 0.06, 0, c.maxSpeed);
  for (const o of cars) {
    if (o === c || o.role !== 'traffic') continue;
    if (o.edge === c.edge) continue;
    const od = dist(o.x, o.y, node.x, node.y);
    if (od > WATCH) continue;
    if (c.dir.x * o.dir.x + c.dir.y * o.dir.y < -0.5) continue;
    if (od < BOX) return brake;
    const ot = carTargetNode(o);
    if (ot.ni !== ni) continue;
    if (ot.d < myDist - 4 || (Math.abs(ot.d - myDist) <= 4 && o.id < c.id)) return brake;
  }
  return Infinity;
}
function updateCar(c) {
  if (c.driver === 'player') return;
  if (c.role === 'parked') { c.speed *= 0.8; applyKnockback(c); return; }
  if (c.storyDrive && typeof driveStoryCar === 'function') { driveStoryCar(c); return; }
  if (c.role === 'police') { updatePoliceCar(c); return; }
  if (c.role === 'armycar') { updateArmyCar(c); return; }
  if (c.role === 'getaway' && typeof updateGetawayCar === 'function') { updateGetawayCar(c); return; }
  const e = edges[c.edge];
  let cap = c.maxSpeed * junctionSpeedShare(c);
  const tA = edgeTangent(e, c.t), tB = edgeTangent(e, clamp(c.t + c.ed * 0.06, 0, 1));
  const turn = Math.abs(angDiff(datan2(tA.y, tA.x), datan2(tB.y, tB.x)));
  cap = Math.min(cap, c.maxSpeed * (1 - clamp(turn * 1.6, 0, 0.6)));
  const sg = signalStop(c);
  if (sg !== Infinity) cap = Math.min(cap, clamp((sg - 24) * 0.05, 0, c.maxSpeed));
  const gap = gapAhead(c, T * 5, c.pushT > 0);
  cap = Math.min(cap, clamp((gap - SAFE_GAP) * 0.16, 0, c.maxSpeed));
  const nodeAheadIdx = c.ed > 0 ? e.b : e.a;
  const nodeAhead = nodes[nodeAheadIdx];
  const distNode = (c.ed > 0 ? (1 - c.t) : c.t) * e.len;
  if (!nodeAhead.signal && distNode < HALF_ROAD * 1.6) cap = Math.min(cap, c.maxSpeed * 0.5);
  const yg = c.junctionPriorityUntil > frame ? Infinity : crossingYield(c, nodeAheadIdx, distNode);
  if (yg !== Infinity) cap = Math.min(cap, yg);
  if (trainBlocking(c)) cap = 0;
  if (c.pushT > 0) { c.pushT--; cap = Math.min(cap, 1.0); }
  if (c.derailT > 0) cap = 0;
  c.speed += clamp(cap - c.speed, -TRAFFIC_BRAKE, c.accel * 1.4);
  if (c.speed < 0) c.speed = 0;
  if (gap < T * 1.6 && c.speed < 0.7 && sg === Infinity) {
    c.stuckT = (c.stuckT || 0) + 1;
    if (c.stuckT > 70 && fxRandom() < 0.03) sfx.horn(hear(c.x, c.y, 850), c);
    if (c.stuckT > 150) { c.pushT = 90; c.stuckT = 0; }
  } else c.stuckT = 0;
  advanceAlongRoad(c, pickTrafficExit);
  applyRailKnockback(c);
  runOverPlayer(c, false);
  runOver(c, false);
}
function applyRailKnockback(c) {
  if (c.derailT > 0) { slideDerailedCar(c); return; }
  if (c.koa) { c.koa = Math.abs(c.koa) < 0.01 ? 0 : c.koa * 0.9; c.angle += c.koa; }
  if (!(c.kvx || c.kvy || c.kox || c.koy)) return;
  c.kox = (c.kox + c.kvx) * 0.9; c.koy = (c.koy + c.kvy) * 0.9;
  c.kvx *= 0.85; c.kvy *= 0.85;
  if (Math.abs(c.kvx) < 0.05) c.kvx = 0;
  if (Math.abs(c.kvy) < 0.05) c.kvy = 0;
  if (Math.abs(c.kox) < 0.05) c.kox = 0;
  if (Math.abs(c.koy) < 0.05) c.koy = 0;
  const laneX = c.x, laneY = c.y;
  moveBox(c, c.kox, c.koy, c.colH, c.colH);
  c.kox = c.x - laneX; c.koy = c.y - laneY;
}
