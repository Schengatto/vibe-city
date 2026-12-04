function edgePos(e, t) { return bez(nodes[e.a], nodes[e.b], e.cx, e.cy, t); }
function edgeTangent(e, t) {
  const A = nodes[e.a], B = nodes[e.b];
  let x = 2 * (1 - t) * (e.cx - A.x) + 2 * t * (B.x - e.cx);
  let y = 2 * (1 - t) * (e.cy - A.y) + 2 * t * (B.y - e.cy);
  const m = dhypot(x, y) || 1; return { x: x / m, y: y / m };
}

const crosswalks = [];
const roadDeco = [];
(function bakeRoadDetails() {
  for (const n of nodes) {
    if (n.live === false) continue;
    if (n.edges.length < 3) continue;
    for (const ei of n.edges) {
      const e = edges[ei], fromA = nodes[e.a] === n;
      const target = HALF_ROAD * 1.05 + 16, steps = Math.max(10, Math.ceil(e.len / 8));
      for (let s = 1; s <= steps; s++) {
        const t = fromA ? s / steps : 1 - s / steps;
        const p = edgePos(e, t);
        if (dist(p.x, p.y, n.x, n.y) >= target) {
          const tan = edgeTangent(e, t);
          crosswalks.push({ x: p.x, y: p.y, a: datan2(tan.y, tan.x) });
          break;
        }
      }
    }
  }
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i], count = Math.floor(e.len / 240);
    for (let k = 1; k <= count; k++) {
      const t = k / (count + 1), p = edgePos(e, t), tan = edgeTangent(e, t);
      const h = hash2(i * 31 + k, k * 7 + 3);
      const off = h % 3 === 0 ? 0 : ((h & 1) ? LANE : -LANE);
      roadDeco.push({ x: p.x - tan.y * off, y: p.y + tan.x * off, a: datan2(tan.y, tan.x), kind: h % 3 });
    }
  }
})();
