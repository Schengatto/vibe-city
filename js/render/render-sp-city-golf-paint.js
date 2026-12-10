const SP_CITY_GOLF_POND_BANK = [[12, 'rgba(52,84,38,.20)'], [7, 'rgba(138,128,84,.55)'], [3.5, 'rgba(104,90,58,.6)']];
const SP_CITY_GOLF_POND_DEPTH = Array.from({ length: 12 }, (_, layer) => 4 + layer * 4);
const SP_CITY_GOLF_BUNKER_LIP = [[10, 'rgba(28,60,22,.16)'], [6, 'rgba(30,64,24,.24)']];
const SP_CITY_GOLF_LILY_CHANCE = 0.06;

function spCityGolfStroke(path, width, colour) {
  ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.stroke(path);
}

function spCityGolfInnerShadow(path, offsetX, offsetY, colour) {
  const shadow = new Path2D();
  shadow.rect(camX - vw, camY - vh, vw * 3, vh * 3);
  shadow.addPath(path, { e: offsetX, f: offsetY });
  ctx.fillStyle = colour; ctx.fill(shadow, 'evenodd');
}

function spCityGolfPatternFill(texture) {
  ctx.fillStyle = ctx.createPattern(texture, 'repeat'); ctx.fillRect(camX, camY, vw, vh);
}

function spCityGolfLilyPad(x, y) {
  const rand = tileRandom(hash2(x * 7 + 3, y * 13 + 1));
  if (rand() >= SP_CITY_GOLF_LILY_CHANCE) return;
  const cx = (x + 0.2 + rand() * 0.6) * T, cy = (y + 0.2 + rand() * 0.6) * T, radius = 3.5 + rand() * 2.5, notch = rand() * TAU;
  ctx.fillStyle = 'rgba(58,112,52,.92)';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, radius, notch + 0.5, notch + TAU - 0.1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(150,200,110,.35)'; ctx.fillRect(cx - 1, cy - radius * 0.6, 2, 1.5);
}

function drawSpCityGolfPonds(path, tiles, tint) {
  for (const [width, colour] of SP_CITY_GOLF_POND_BANK) spCityGolfStroke(path, width, colour);
  ctx.save();
  ctx.clip(path, 'evenodd');
  ctx.fillStyle = '#245a86'; ctx.fillRect(camX, camY, vw, vh);
  spCityGolfDrawTint(tint);
  spCityGolfPatternFill(spCityGolfRippleTexture());
  for (const width of SP_CITY_GOLF_POND_DEPTH) spCityGolfStroke(path, width, 'rgba(120,190,200,.045)');
  for (const [x, y] of tiles) spCityGolfLilyPad(x, y);
  spCityGolfInnerShadow(path, 4, 6, 'rgba(4,20,40,.32)');
  ctx.restore();
  spCityGolfStroke(path, 1.4, 'rgba(230,245,250,.5)');
}

function drawSpCityGolfBunkers(path, tint) {
  for (const [width, colour] of SP_CITY_GOLF_BUNKER_LIP) spCityGolfStroke(path, width, colour);
  ctx.save();
  ctx.clip(path, 'evenodd');
  spCityGolfPatternFill(spCityGolfSandTexture());
  spCityGolfDrawTint(tint);
  spCityGolfInnerShadow(path, 3, 5, 'rgba(112,80,40,.30)');
  spCityGolfInnerShadow(path, -2, -3, 'rgba(255,248,226,.32)');
  ctx.restore();
  spCityGolfStroke(path, 2, 'rgba(66,98,42,.55)');
}
