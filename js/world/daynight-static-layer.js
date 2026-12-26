const NIGHT_STATIC_MARGIN = 128;
const nightStaticLayer = { canvas: null, worldX: 0, worldY: 0 };
registerCanvasCacheReset(() => { nightStaticLayer.canvas = null; });

function nightStaticLayerCoversView() {
  const { canvas, worldX, worldY } = nightStaticLayer;
  return canvas !== null
    && canvas.width === nightStaticLayerSize(vw) && canvas.height === nightStaticLayerSize(vh)
    && camX >= worldX && camX <= worldX + 2 * NIGHT_STATIC_MARGIN
    && camY >= worldY && camY <= worldY + 2 * NIGHT_STATIC_MARGIN;
}

function nightStaticLayerSize(viewSize) {
  return Math.ceil((viewSize + 2 * NIGHT_STATIC_MARGIN) * NIGHT_LIGHT_SCALE);
}

function nightStaticLayerOrigin(cameraPosition) {
  const lightPixel = 1 / NIGHT_LIGHT_SCALE;
  return Math.floor(cameraPosition / lightPixel) * lightPixel - NIGHT_STATIC_MARGIN;
}

function blitNightStaticSources(lightContext) {
  for (const { color, bucket } of nightLightLampGroups()) nightLightBlitBucket(lightContext, bucket, nightLampSprite(color), NIGHT_LAMP_RADIUS);
  nightLightBlitBucket(lightContext, nightLightLanternBucket(), nightLightSprites.lantern, NIGHT_LANTERN_RADIUS);
  nightLightBlitBucket(lightContext, nightLightWindowBucket(), nightLightSprites.window, NIGHT_WINDOW_RADIUS);
}

function prepareNightStaticCanvas() {
  const width = nightStaticLayerSize(vw), height = nightStaticLayerSize(vh);
  if (!nightStaticLayer.canvas) nightStaticLayer.canvas = nightLightCreateCanvas(width, height);
  const { canvas } = nightStaticLayer;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const layerContext = canvas.getContext('2d');
  layerContext.globalCompositeOperation = 'source-over';
  layerContext.clearRect(0, 0, width, height);
  layerContext.globalCompositeOperation = 'lighter';
  return layerContext;
}

function bakeNightStaticLayer() {
  const layerContext = prepareNightStaticCanvas();
  const viewX = camX, viewY = camY, viewWidth = vw, viewHeight = vh;
  nightStaticLayer.worldX = camX = nightStaticLayerOrigin(viewX);
  nightStaticLayer.worldY = camY = nightStaticLayerOrigin(viewY);
  vw = viewWidth + 2 * NIGHT_STATIC_MARGIN;
  vh = viewHeight + 2 * NIGHT_STATIC_MARGIN;
  blitNightStaticSources(layerContext);
  camX = viewX; camY = viewY; vw = viewWidth; vh = viewHeight;
}

function drawNightStaticLights(lightContext) {
  if (!nightStaticLayerCoversView()) bakeNightStaticLayer();
  const { canvas, worldX, worldY } = nightStaticLayer;
  lightContext.drawImage(canvas, (worldX - camX) * NIGHT_LIGHT_SCALE, (worldY - camY) * NIGHT_LIGHT_SCALE);
}
