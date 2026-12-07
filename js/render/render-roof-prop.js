function drawRoofProp(prop, ox, oy, roofColor = '#9a5a44') {
  const x = ox + prop.x, y = oy + prop.y, w = prop.w, h = prop.h, shadowLength = prop.height * SHADOW_LENGTH_PER_LIFT;
  const cx = x + w / 2, cy = y + h / 2, radius = Math.min(w, h) / 2;
  switch (prop.type) {
    case 'hvac': {
      const { topW, topH } = drawPropBox(x, y, w, h, prop.height, '#a9adb1');
      const fan = Math.max(2, Math.min(topW, topH) - 2), fanX = x + topW - fan / 2 - 1, fanY = y + topH / 2;
      ctx.fillStyle = 'rgba(0,0,0,.38)';
      for (let gy = y + 2; gy < y + topH - 1; gy += 2) ctx.fillRect(x + 2, gy, Math.max(0, topW - fan - 4), 1);
      ctx.fillStyle = '#3b4046'; ctx.beginPath(); ctx.arc(fanX, fanY, fan / 2, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#8b9096'; ctx.lineWidth = 1; ctx.beginPath();
      ctx.moveTo(fanX - fan / 2 + 1, fanY); ctx.lineTo(fanX + fan / 2 - 1, fanY); ctx.moveTo(fanX, fanY - fan / 2 + 1); ctx.lineTo(fanX, fanY + fan / 2 - 1); ctx.stroke();
      ctx.fillStyle = '#d4d7da'; ctx.fillRect(Math.round(fanX) - 1, Math.round(fanY) - 1, 2, 2);
      break;
    }
    case 'hvacBank': {
      const horizontal = w >= h, unit = horizontal ? h + 2 : w + 2, length = horizontal ? w : h;
      for (let offset = 0; offset + unit - 2 <= length; offset += unit) {
        drawRoofProp({ type: 'hvac', x: prop.x + (horizontal ? offset : 0), y: prop.y + (horizontal ? 0 : offset), w: horizontal ? unit - 2 : w, h: horizontal ? h : unit - 2, height: prop.height }, ox, oy);
      }
      break;
    }
    case 'stairHut': {
      const { topW, topH, depth } = drawPropBox(x, y, w, h, prop.height, '#948d82');
      ctx.fillStyle = '#5a554f'; ctx.fillRect(x + 2, y + 2, topW - 4, topH - 4);
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x + 2, y + 2, topW - 4, 1);
      ctx.fillStyle = '#231f1b'; ctx.fillRect(x + Math.round(topW / 2) - 2, y + topH + 1, 4, depth - 1);
      ctx.fillStyle = '#c9c3b6'; ctx.fillRect(x + Math.round(topW / 2) - 3, y + topH, 6, 1);
      break;
    }
    case 'silo':
      drawSiloGroup(x, y, w, h, shadowLength);
      break;
    case 'tank': {
      if (Math.min(w, h) >= STORAGE_TANK_MIN_SIZE) { drawStorageTank(cx, cy, radius, shadowLength); break; }
      drawRoundPropShadow(cx, cy, radius, shadowLength);
      const body = ctx.createRadialGradient(cx - radius * 0.4, cy - radius * 0.4, 0, cx, cy, radius);
      body.addColorStop(0, '#b48a5e'); body.addColorStop(1, '#5c3f28');
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      for (let sx = Math.floor(cx - radius) + 1; sx < cx + radius; sx += 2) ctx.fillRect(sx, cy - radius, 1, radius * 2);
      ctx.restore();
      ctx.strokeStyle = '#3a271a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, radius - 0.5, 0, TAU); ctx.stroke();
      const cap = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.3, 0, cx, cy, radius * 0.62);
      cap.addColorStop(0, '#e6dccb'); cap.addColorStop(1, '#8c8478');
      ctx.fillStyle = cap; ctx.beginPath(); ctx.arc(cx - 0.5, cy - 0.5, radius * 0.62, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4a443c'; ctx.fillRect(Math.round(cx) - 1, Math.round(cy) - 1, 1, 1);
      break;
    }
    case 'skylight': {
      fillPolygon(buildingShadowPolygon(x, y, w, h, Math.max(1, shadowLength)), 'rgba(10,14,24,.30)');
      ctx.fillStyle = '#c4c8cc'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#6f8ea3'; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
      ctx.fillStyle = 'rgba(28,44,60,.45)';
      for (let sx = x + 4; sx < x + w - 2; sx += 4) ctx.fillRect(sx, y + 1, 1, h - 2);
      ctx.save(); ctx.beginPath(); ctx.rect(x + 1, y + 1, w - 2, h - 2); ctx.clip();
      ctx.strokeStyle = 'rgba(235,245,255,.55)'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(x + w * 0.2, y + h); ctx.lineTo(x + w * 0.2 + h, y); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
      break;
    }
    case 'vent': {
      drawRoundPropShadow(cx, cy, radius, shadowLength);
      ctx.fillStyle = '#6e7379'; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b9bdc1'; ctx.beginPath(); ctx.arc(cx - 0.5, cy - 0.5, radius - 1, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2e3135'; ctx.fillRect(Math.round(cx) - 1, Math.round(cy) - 1, 2, 2);
      break;
    }
    case 'antenna': {
      const baseX = Math.round(x + w - 2) + 0.5, baseY = Math.round(y + h - 2) + 0.5, topX = x + 1.5, topY = y + 1.5;
      const shadowReach = Math.min(shadowLength, Math.hypot(w, h)) * Math.SQRT1_2;
      ctx.fillStyle = 'rgba(10,14,24,.22)'; ctx.fillRect(baseX - 1.5, baseY - 1.5, 4, 4);
      ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(10,14,24,.20)'; ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(baseX + shadowReach, baseY + shadowReach); ctx.stroke();
      ctx.lineWidth = 1; ctx.lineCap = 'butt';
      ctx.strokeStyle = '#d2d6da'; ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(topX, topY);
      for (const t of [0.35, 0.7]) {
        const mx = baseX + (topX - baseX) * t, my = baseY + (topY - baseY) * t;
        ctx.moveTo(mx - 2, my + 2); ctx.lineTo(mx + 2, my - 2);
      }
      ctx.stroke();
      ctx.fillStyle = '#2e3135'; ctx.fillRect(baseX - 1.5, baseY - 1.5, 3, 3);
      ctx.fillStyle = '#ff4a3a'; ctx.fillRect(Math.round(topX) - 1, Math.round(topY) - 1, 2, 2);
      break;
    }
    case 'dish': {
      const dishShadow = Math.min(shadowLength * 0.5, 3);
      ctx.fillStyle = 'rgba(10,14,24,.30)'; ctx.beginPath(); ctx.ellipse(cx + dishShadow, cy + dishShadow, w / 2, h / 2, -Math.PI / 4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4a4f56'; ctx.beginPath(); ctx.ellipse(cx, cy, w / 2, h / 2 - 0.5, -Math.PI / 4, 0, TAU); ctx.fill();
      const bowl = ctx.createRadialGradient(cx + radius * 0.35, cy + radius * 0.35, 0, cx, cy, radius);
      bowl.addColorStop(0, '#eef0f2'); bowl.addColorStop(0.6, '#b9bec4'); bowl.addColorStop(1, '#7d838b');
      ctx.fillStyle = bowl; ctx.beginPath(); ctx.ellipse(cx, cy, w / 2 - 1, h / 2 - 1.5, -Math.PI / 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#2b2f34'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + w - 2.5, y + h - 2.5); ctx.lineTo(cx - 1, cy - 1); ctx.stroke();
      ctx.fillStyle = '#23272c'; ctx.fillRect(Math.round(cx) - 2, Math.round(cy) - 2, 2, 2);
      break;
    }
    case 'solar': {
      fillPolygon(buildingShadowPolygon(x, y, w, h, Math.max(1, shadowLength)), 'rgba(10,14,24,.30)');
      ctx.fillStyle = '#1f2d44'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#3c5a82';
      for (let sx = x + 3; sx < x + w - 1; sx += 3) ctx.fillRect(sx, y + 1, 1, h - 2);
      for (let sy = y + 3; sy < y + h - 1; sy += 3) ctx.fillRect(x + 1, sy, w - 2, 1);
      ctx.fillStyle = '#9fb4d0'; ctx.fillRect(x, y, w, 1);
      ctx.fillStyle = '#0e141e'; ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x + w - 1, y, 1, h);
      break;
    }
    case 'duct': {
      const { topW, topH } = drawPropBox(x, y, w, h, prop.height, '#b0b4b8');
      ctx.fillStyle = 'rgba(0,0,0,.30)';
      if (w >= h) for (let sx = x + 4; sx < x + topW - 1; sx += 5) ctx.fillRect(sx, y, 1, topH);
      else for (let sy = y + 4; sy < y + topH - 1; sy += 5) ctx.fillRect(x, sy, topW, 1);
      break;
    }
    case 'chimney': {
      const { topW, topH } = drawPropBox(x, y, w, h, prop.height, '#8c5240');
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      for (let sy = y + 2; sy < y + topH; sy += 2) ctx.fillRect(x, sy, topW, 1);
      ctx.fillStyle = '#1e1a17'; ctx.fillRect(x + 1, y + 1, Math.max(1, topW - 2), Math.max(1, topH - 2));
      break;
    }
    case 'smokestack':
    case 'stack': {
      drawRoundPropShadow(cx, cy, radius, shadowLength);
      const body = ctx.createRadialGradient(cx - radius * 0.4, cy - radius * 0.4, 0, cx, cy, radius);
      body.addColorStop(0, '#c9c2b6'); body.addColorStop(1, '#5e5850');
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3a3632'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, radius - 0.5, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.30)'; ctx.beginPath(); ctx.arc(cx, cy, radius * 0.78, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#9c3a2c'; ctx.beginPath(); ctx.arc(cx, cy, radius * 0.62, 0, TAU); ctx.fill();
      ctx.fillStyle = '#141210'; ctx.beginPath(); ctx.arc(cx + 0.5, cy + 0.5, radius * 0.45, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.30)'; ctx.fillRect(Math.round(cx - radius * 0.5), Math.round(cy - radius * 0.62), Math.max(1, Math.round(radius * 0.5)), 1);
      break;
    }
    case 'dormer': {
      const front = Math.max(2, Math.round(h * 0.3)), capH = h - front;
      fillPolygon(buildingShadowPolygon(x, y, w, h, shadowLength), 'rgba(10,14,24,.32)');
      ctx.fillStyle = '#cfc4ae'; ctx.fillRect(x, y + capH, w, front);
      ctx.fillStyle = '#7fb2cc'; ctx.fillRect(x + Math.round(w * 0.3), y + capH, Math.max(2, Math.round(w * 0.4)), front - 1);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x, y + h - 1, w, 1);
      ctx.fillStyle = shade(roofColor, ROOF_PLANE_TONES.west); ctx.fillRect(x, y, w / 2, capH);
      ctx.fillStyle = shade(roofColor, ROOF_PLANE_TONES.east); ctx.fillRect(x + w / 2, y, w / 2, capH);
      ctx.strokeStyle = shade(roofColor, 0.42); ctx.lineWidth = 1; ctx.beginPath();
      ctx.moveTo(x + w / 2, y + 0.5); ctx.lineTo(x + w / 2, y + capH); ctx.stroke();
      break;
    }
    case 'helipad': {
      ctx.fillStyle = 'rgba(10,14,24,.25)'; ctx.fillRect(x + 1, y + 1, w, h);
      ctx.fillStyle = '#4a4f57'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y, 1, h);
      ctx.strokeStyle = '#e8c547'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, radius - 3, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#eef0f2';
      ctx.fillRect(Math.round(cx) - 5, Math.round(cy) - 6, 2, 12); ctx.fillRect(Math.round(cx) + 3, Math.round(cy) - 6, 2, 12); ctx.fillRect(Math.round(cx) - 3, Math.round(cy) - 1, 6, 2);
      break;
    }
  }
}
