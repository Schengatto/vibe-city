import vm from 'node:vm';
import runtime from './sim-runtime.js';
import stubs from '../js/sim/sim-stubs.js';

const { BUNDLE } = runtime;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  OK ', msg); } else { fail++; console.log('  XX FAIL:', msg); } };

const context = stubs.makeSimStubs('ISLAND', 900, { setTimeout, clearTimeout, setInterval, clearInterval });
vm.createContext(context);
vm.runInContext(BUNDLE, context, { timeout: 30000 });
const read = expression => vm.runInContext(expression, context);

const T = read('T'), LANDMASS = read('SP_CITY_LANDMASS');
const nodes = read('nodes'), edges = read('edges'), rowY = read('rowY');
const bridgeRows = read('spCityBridgeRows'), bridgeEdgeSet = read('spCityBridgeEdgeSet');
const landmassOfPoint = point => read(`spCityLandmassAt(${Math.floor(point.x / T)}, ${Math.floor(point.y / T)})`);
const nodeLandmass = nodes.map(landmassOfPoint);
const bridgeRowYs = new Set(bridgeRows.map(j => rowY[j]));
const onBridgeRow = node => bridgeRowYs.has(node.y);

console.log('--- shape');
ok(nodes.length > 300 && edges.length > nodes.length, `the city has a real road graph (${nodes.length} nodes, ${edges.length} edges)`);
ok(edges.every(e => nodes[e.a].x === nodes[e.b].x || nodes[e.a].y === nodes[e.b].y), 'every edge is axis-aligned');
ok(nodes.every(node => node.live === true), 'every node is live');
ok(nodes.every(node => node.edges.length > 0), 'no node has degree 0');
ok(nodes.every((node, index) => nodeLandmass[index] !== 0 || onBridgeRow(node)), 'only bridge-row nodes stand on the sea');

console.log('--- connectivity');
const component = new Int32Array(nodes.length).fill(-1);
const stack = [0];
component[0] = 0;
while (stack.length) {
  const current = stack.pop();
  for (const edgeIndex of nodes[current].edges) {
    const edge = edges[edgeIndex], next = edge.a === current ? edge.b : edge.a;
    if (component[next] >= 0) continue;
    component[next] = 0;
    stack.push(next);
  }
}
ok(component.every(label => label === 0), 'the whole graph is one connected component');
for (const name of ['west', 'east', 'pelican', 'golf', 'coral']) {
  ok(nodeLandmass.some(landmass => landmass === LANDMASS[name]), `the component reaches ${name}`);
}

console.log('--- edge lengths and signals');
const minEdgeLength = Math.min(...edges.map(edge => edge.len));
ok(minEdgeLength >= 4 * T, `every edge is at least 4 tiles long (min ${(minEdgeLength / T).toFixed(2)} tiles)`);
const coastalStubs = edges.filter(edge => nodes[edge.a].edges.length === 1 || nodes[edge.b].edges.length === 1);
const shortestStub = Math.min(...coastalStubs.map(edge => edge.len));
ok(coastalStubs.length > 0 && shortestStub >= 8 * T, `coastal stub edges are at least 8 tiles long (${coastalStubs.length} stubs, min ${(shortestStub / T).toFixed(2)} tiles)`);
const touchesBridge = node => node.edges.some(index => bridgeEdgeSet.has(index));
const nodeOnDeck = node => read(`spCityOnBridge(${Math.floor(node.x / T)}, ${Math.floor(node.y / T)})`);
ok(nodes.filter(nodeOnDeck).every(node => !node.signal), 'no node on a deck has a signal');
ok(nodes.some(node => touchesBridge(node) && !nodeOnDeck(node) && node.edges.length >= 3 && node.signal === true), 'a bridgehead land junction can have a signal');
ok(nodes.some(node => onBridgeRow(node) && !touchesBridge(node) && node.edges.length >= 3 && node.signal === true), 'a land junction on a bridge row keeps its signal');
console.log(`  signals: ${nodes.filter(node => node.signal).length}`);

console.log('--- bridges');
ok(bridgeRows.length === 5 && new Set(bridgeRows).size === 5, `five distinct bridge rows (${bridgeRows.join(', ')})`);
ok(bridgeEdgeSet.size > 0 && [...bridgeEdgeSet].every(index => onBridgeRow(nodes[edges[index].a]) && nodes[edges[index].a].y === nodes[edges[index].b].y), 'bridge edges lie on bridge rows');
for (const j of bridgeRows) {
  const overSea = [...bridgeEdgeSet].some(index => {
    const edge = edges[index];
    return nodes[edge.a].y === rowY[j] && landmassOfPoint({ x: edge.cx, y: edge.cy }) === 0;
  });
  ok(overSea, `bridge row ${j} crosses the sea`);
}

console.log('--- islets');
const isletNodes = name => nodes.filter((node, index) => nodeLandmass[index] === LANDMASS[name]);
const distinctYs = list => [...new Set(list.map(node => node.y))].sort((a, b) => a - b);
const pelican = isletNodes('pelican'), golf = isletNodes('golf'), coral = isletNodes('coral');
ok(pelican.length >= 1 && pelican.length <= 3, `Pelican has 1 to 3 nodes (${pelican.length})`);
ok(pelican.every(onBridgeRow), 'Pelican nodes sit on its bridge row');
ok(golf.length >= 1 && distinctYs(golf).length === 1 && golf.every(onBridgeRow), `Golf nodes share one bridge-row y (${golf.length} nodes)`);
const coralYs = distinctYs(coral), coralGap = coralYs.length === 2 ? (coralYs[1] - coralYs[0]) / T : NaN;
ok(coralYs.length === 2 && coralGap >= 12 && coralGap <= 14, `Coral has two rows 12 to 14 tiles apart (gap ${coralGap})`);
ok(coralYs.length === 2 && bridgeRowYs.has(coralYs[0]), 'the northern Coral row is its bridge row');
ok(coral.filter(node => !onBridgeRow(node)).length === 2, 'the southern Coral row has its two corner nodes');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
