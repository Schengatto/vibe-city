const ISLAND_LAND_RADIUS = 600;
const ISLAND_LOOP_RADIUS = 300;

function islandBakeLand() {
  const centreX = MAP_W / 2, centreY = MAP_H / 2;
  const radiusSquared = ISLAND_LAND_RADIUS * ISLAND_LAND_RADIUS;
  for (let y = 0; y < MAP_H; y++) {
    const dy = y + 0.5 - centreY;
    for (let x = 0; x < MAP_W; x++) {
      const dx = x + 0.5 - centreX;
      grid[gi(x, y)] = dx * dx + dy * dy <= radiusSquared ? GRASS : WATER;
    }
  }
}

function islandBuildLoop() {
  const centreX = WORLD_W / 2, centreY = WORLD_H / 2, reach = ISLAND_LOOP_RADIUS * T;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sy] of corners) nodes.push({ x: centreX + sx * reach, y: centreY + sy * reach, edges: [], signal: false, live: true });
  for (let corner = 0; corner < corners.length; corner++) addRoadEdge(corner, (corner + 1) % corners.length);
}

function islandBakeLoopRoads() {
  for (const e of edges) {
    const A = nodes[e.a], B = nodes[e.b];
    stampRoadRect(Math.min(A.x, B.x) - HALF_ROAD, Math.min(A.y, B.y) - HALF_ROAD, Math.max(A.x, B.x) + HALF_ROAD, Math.max(A.y, B.y) + HALF_ROAD);
  }
}

function genIsland() {
  islandBakeLand();
  islandBuildLoop();
  islandBakeLoopRoads();
}
