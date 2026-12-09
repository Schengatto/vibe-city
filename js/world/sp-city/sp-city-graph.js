const spCityBridgeEdgeSet = new Set();
let spCityPelicanGateNode = -1;

function spCityNewDraft() {
  return { nodes: [], edges: [], latticeDraftId: new Int32Array(NX * NY).fill(-1) };
}

function spCityDraftAdjacency(draft) {
  const adjacency = draft.nodes.map(() => []);
  for (const edge of draft.edges) { adjacency[edge.a].push(edge.b); adjacency[edge.b].push(edge.a); }
  return adjacency;
}

function spCityFloodDraft(adjacency, start, component, label) {
  const stack = [start];
  component[start] = label;
  let size = 0;
  while (stack.length) {
    const current = stack.pop();
    size++;
    for (const next of adjacency[current]) {
      if (component[next] >= 0) continue;
      component[next] = label;
      stack.push(next);
    }
  }
  return size;
}

function spCityMainComponent(draft) {
  const adjacency = spCityDraftAdjacency(draft), component = new Int32Array(draft.nodes.length).fill(-1);
  let largestLabel = -1, largestSize = 0;
  for (let start = 0; start < draft.nodes.length; start++) {
    if (component[start] >= 0) continue;
    const size = spCityFloodDraft(adjacency, start, component, start);
    if (size > largestSize) { largestSize = size; largestLabel = start; }
  }
  return component.map(label => (label === largestLabel ? 1 : 0));
}

function spCityEmitDraft(draft, keep) {
  const remap = new Int32Array(draft.nodes.length).fill(-1);
  draft.nodes.forEach((node, index) => {
    if (!keep[index]) return;
    remap[index] = nodes.length;
    nodes.push({ x: node.x, y: node.y, edges: [], signal: false, live: true });
  });
  for (const edge of draft.edges) {
    if (remap[edge.a] < 0 || remap[edge.b] < 0) continue;
    if (edge.onBridgeRow) spCityBridgeEdgeSet.add(edges.length);
    addRoadEdge(remap[edge.a], remap[edge.b]);
  }
  return remap;
}

function spCityBuildGraph() {
  const draft = spCityNewDraft();
  spCityAddLatticeNodes(draft);
  for (const bridge of SP_CITY_BRIDGES) spCityBridgeRows.push(spCityNearestRow(bridge.fy));
  const spans = SP_CITY_BRIDGES.map((bridge, index) => spCityBridgeSpan(draft, bridge, spCityBridgeRows[index])).filter(span => span.westI >= 0);
  spCityAddLatticeStreets(draft, street => spCityStreetUnderBridge(street, spans));
  for (const span of spans) spCityAddBridgeWithIslets(draft, span);
  const remap = spCityEmitDraft(draft, spCityMainComponent(draft));
  const pelicanSpan = spans.find(span => span.pelican);
  spCityPelicanGateNode = pelicanSpan ? remap[pelicanSpan.lastRowDraftId] : -1;
  spCityBuildBridgeDecks();
  assignRoadSignals(node => !spCityOnBridge(Math.floor(node.x / T), Math.floor(node.y / T)));
}
