const AUTOSAVE_INTERVAL_MS = 10000;
setInterval(autosaveFreePlay, AUTOSAVE_INTERVAL_MS);
window.addEventListener('pagehide', autosaveFreePlay);
document.addEventListener('visibilitychange', () => { if (document.hidden) autosaveFreePlay(); });
