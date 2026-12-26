function mapLegendTypes(places) {
  const present = new Set(places.map(place => place.type));
  return Object.keys(MAP_PLACES).filter(type => present.has(type));
}

function mapLegendItemHtml(type) {
  const { labelKey, ink, glyph } = MAP_PLACES[type];
  return `<li><span class="map-legend-icon" style="background:${mapPlaceBadge(type)}">`
    + `<svg viewBox="0 0 ${MAP_ICON_VIEWBOX} ${MAP_ICON_VIEWBOX}" aria-hidden="true"><path fill="${ink}" fill-rule="evenodd" d="${glyph}"/></svg>`
    + `</span>${t(labelKey)}</li>`;
}

function renderMapLegend(legendEl, places) {
  if (!legendEl) return;
  legendEl.innerHTML = mapLegendTypes(places).map(mapLegendItemHtml).join('');
}

function mapAreaBesideLegend(availableWidth, availableHeight, legend) {
  if (legend.stacked) return { width: availableWidth, height: availableHeight - legend.height - legend.gap };
  return { width: availableWidth - legend.width - legend.gap, height: availableHeight };
}
