const spCityRoadBlendState = { scratch: null };
registerCanvasCacheReset(() => { spCityRoadBlendState.scratch = null; });

function spCityDistrictsInBlend() {
  const { x0, y0, x1, y1 } = visibleTileRange(), districts = [];
  const firstCell = tile => Math.floor((tile - 1) / PERIOD - 0.5), lastCell = tile => Math.floor((tile + 2) / PERIOD - 0.5) + 1;
  for (let by = firstCell(y0); by <= lastCell(y1); by++) {
    for (let bx = firstCell(x0); bx <= lastCell(x1); bx++) {
      const district = spCityClampedDistrictAt(bx, by);
      if (!districts.includes(district)) districts.push(district);
    }
  }
  return districts;
}

function spCityLayerAlpha(districts, layer, x, y) {
  let cumulative = 0, own = 0;
  for (const [district, weight] of spCityBlendWeights(x + 0.5, y + 0.5)) {
    const order = districts.indexOf(district);
    if (order <= layer) cumulative += weight;
    if (order === layer) own += weight;
  }
  return cumulative > 0 ? own / cumulative : 0;
}

function spCityRoadScratch() {
  let scratch = spCityRoadBlendState.scratch;
  if (!scratch || scratch.width !== vw || scratch.height !== vh) {
    scratch = document.createElement('canvas');
    scratch.width = vw; scratch.height = vh;
    spCityRoadBlendState.scratch = scratch;
  }
  return scratch;
}

function spCityStrokeMaskedRoadLayer(visibleEdges, districts, layer) {
  const scratch = spCityRoadScratch(), target = ctx;
  ctx = scratch.getContext('2d');
  ctx.clearRect(0, 0, scratch.width, scratch.height);
  ctx.lineJoin = 'miter'; ctx.lineCap = 'square';
  strokeRoadLayers(visibleEdges, roadLayers(districts[layer]));
  ctx.globalCompositeOperation = 'destination-in';
  spCityDrawTileField(spCityViewTileField((data, offset, x, y) => { data[offset + 3] = Math.round(255 * spCityLayerAlpha(districts, layer, x, y)); }));
  ctx.globalCompositeOperation = 'source-over';
  ctx = target;
  ctx.drawImage(scratch, 0, 0);
}

function drawSpCityBlendedRoads(visibleEdges) {
  const districts = spCityDistrictsInBlend();
  ctx.save(); clipOutSpCityDecks();
  strokeRoadLayers(visibleEdges, roadLayers(districts[0]));
  for (let layer = 1; layer < districts.length; layer++) spCityStrokeMaskedRoadLayer(visibleEdges, districts, layer);
  ctx.restore();
}
