const SP_CITY_GOLF_SAND_SIDE = 128;
const SP_CITY_GOLF_RIPPLE_SIDE = 256;
const SP_CITY_GOLF_RAKE_SPACING = 4;
const spCityGolfTextures = { sand: null, sandImage: undefined, ripples: null };
registerCanvasCacheReset(() => { spCityGolfTextures.sand = null; spCityGolfTextures.ripples = null; });

function spCityGolfTextureCanvas(side) {
  const canvas = document.createElement('canvas');
  canvas.width = side; canvas.height = side;
  return canvas;
}

function spCityGolfWrapped(side, draw) {
  for (const offsetX of [-side, 0, side]) for (const offsetY of [-side, 0, side]) draw(offsetX, offsetY);
}

function spCityGolfRakeTexture(context, side) {
  context.lineWidth = 1;
  for (const [shift, colour] of [[0, 'rgba(132,100,56,.13)'], [1, 'rgba(255,250,232,.17)']]) {
    context.strokeStyle = colour; context.beginPath();
    for (let row = -SP_CITY_GOLF_RAKE_SPACING; row <= side; row += SP_CITY_GOLF_RAKE_SPACING) {
      const phase = (row / side) * TAU * 2;
      context.moveTo(0, row + shift + Math.sin(phase) * 2.5);
      for (let x = 4; x <= side; x += 4) context.lineTo(x, row + shift + Math.sin((x / side) * TAU + phase) * 2.5);
    }
    context.stroke();
  }
}

function spCityGolfSandTexture() {
  const image = spCitySeaState.sandImage || null, side = SP_CITY_GOLF_SAND_SIDE;
  if (spCityGolfTextures.sand && spCityGolfTextures.sandImage === image) return spCityGolfTextures.sand;
  const canvas = spCityGolfTextureCanvas(side), context = canvas.getContext('2d'), rand = tileRandom(9137);
  context.fillStyle = '#e2d3a6'; context.fillRect(0, 0, side, side);
  if (image) context.drawImage(image, 0, 0, side, side);
  context.fillStyle = 'rgba(246,232,190,.22)'; context.fillRect(0, 0, side, side);
  spCityGolfRakeTexture(context, side);
  for (let speck = 0; speck < 150; speck++) {
    context.fillStyle = speck % 3 ? 'rgba(120,92,52,.28)' : 'rgba(255,252,238,.7)';
    context.fillRect(Math.floor(rand() * side), Math.floor(rand() * side), 1 + Math.round(rand()), 1);
  }
  spCityGolfTextures.sand = canvas; spCityGolfTextures.sandImage = image;
  return canvas;
}

function spCityGolfRippleTexture() {
  if (spCityGolfTextures.ripples) return spCityGolfTextures.ripples;
  const side = SP_CITY_GOLF_RIPPLE_SIDE, canvas = spCityGolfTextureCanvas(side), context = canvas.getContext('2d'), rand = tileRandom(4421);
  context.lineWidth = 1.2;
  for (let ripple = 0; ripple < 38; ripple++) {
    const x = rand() * side, y = rand() * side, radius = 4 + rand() * 7;
    context.strokeStyle = `rgba(225,240,250,${(0.1 + rand() * 0.12).toFixed(3)})`;
    spCityGolfWrapped(side, (offsetX, offsetY) => {
      context.beginPath(); context.ellipse(x + offsetX, y + offsetY, radius, radius * 0.4, 0, Math.PI * 1.1, Math.PI * 1.9); context.stroke();
    });
  }
  spCityGolfTextures.ripples = canvas;
  return canvas;
}
