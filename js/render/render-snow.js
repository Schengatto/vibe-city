const SNOW_FLAKE_COUNT = 140;
const SNOW_ROAD = [138, 144, 153];
const SNOW_WHITE = [238, 243, 248];
const SNOW_MIX = 0.6;
const SNOW_ROAD_MAX_LUMINANCE = 70;
const SNOW_ROAD_MAX_SPREAD = 24;
const SNOW_WATER_BLUE_LEAD = 40;

function isWaterPixel(red, green, blue) {
  return blue - red > SNOW_WATER_BLUE_LEAD && blue > green;
}

function isRoadPixel(red, green, blue) {
  const luminance = 0.299 * red + 0.587 * green + 0.114 * blue;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return luminance < SNOW_ROAD_MAX_LUMINANCE && spread < SNOW_ROAD_MAX_SPREAD;
}

function frostPixels(data) {
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i], green = data[i + 1], blue = data[i + 2];
    if (isWaterPixel(red, green, blue)) continue;
    if (isRoadPixel(red, green, blue)) {
      data[i] = SNOW_ROAD[0]; data[i + 1] = SNOW_ROAD[1]; data[i + 2] = SNOW_ROAD[2];
      continue;
    }
    data[i] = Math.round(red + (SNOW_WHITE[0] - red) * SNOW_MIX);
    data[i + 1] = Math.round(green + (SNOW_WHITE[1] - green) * SNOW_MIX);
    data[i + 2] = Math.round(blue + (SNOW_WHITE[2] - blue) * SNOW_MIX);
  }
}

function frostCanvas(context, width, height) {
  const image = context.getImageData(0, 0, width, height);
  frostPixels(image.data);
  context.putImageData(image, 0, 0);
}

function drawSnowfall() {
  if (!TUNING.snow) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < SNOW_FLAKE_COUNT; i++) {
    const x = ((i * 97.3 + frame * (0.3 + (i % 5) * 0.1)) % vw + vw) % vw;
    const y = ((i * 53.7 + frame * (0.8 + (i % 7) * 0.15)) % vh + vh) % vh;
    const size = 1 + (i % 4) * 0.5;
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();
}
