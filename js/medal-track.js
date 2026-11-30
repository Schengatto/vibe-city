const MEDAL_TRACK_HEADROOM = 1.25;

function medalTrackView(thresholds, best, previous) {
  const end = Math.max(thresholds.gold * MEDAL_TRACK_HEADROOM, best == null ? 0 : best);
  return {
    end,
    ticks: SHIFT_MEDAL_ORDER.map(medal => ({ medal, at: thresholds[medal] / end })),
    fill: Math.min(best == null ? 0 : best, end) / end,
    previousAt: previous == null ? null : Math.min(previous, end) / end,
  };
}

function createMedalTrack(job, best, { previous = null, labels = false, hero = false } = {}) {
  const thresholds = MEDAL_THRESHOLDS[job];
  const view = medalTrackView(thresholds, best, previous);
  const percent = share => (share * 100).toFixed(1) + '%';
  const track = document.createElement('div');
  track.className = hero ? 'medal-track hero' : 'medal-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'fill';
  fill.setAttribute('style', 'width:' + percent(view.fill));
  track.appendChild(fill);
  if (view.previousAt !== null) {
    const marker = document.createElement('span');
    marker.className = 'prev';
    marker.setAttribute('style', 'left:' + percent(view.previousAt));
    const markerLabel = document.createElement('small');
    markerLabel.textContent = t('shift.previous', { score: formatRunScore(previous) });
    marker.appendChild(markerLabel);
    track.appendChild(marker);
  }
  for (const tick of view.ticks) {
    const mark = document.createElement('span');
    mark.className = 'tick';
    mark.setAttribute('style', 'left:' + percent(tick.at));
    mark.appendChild(createShiftMedalIcon(tick.medal, best != null && best >= thresholds[tick.medal], thresholds[tick.medal]));
    if (labels) {
      const thresholdLabel = document.createElement('small');
      thresholdLabel.textContent = formatRunScore(thresholds[tick.medal]);
      mark.appendChild(thresholdLabel);
    }
    track.appendChild(mark);
  }
  return track;
}
