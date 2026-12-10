function recoverCachedCanvases() {
  canvasCacheResets.forEach(reset => reset());
}
canvas.addEventListener('contextrestored', recoverCachedCanvases);
cityMini.addEventListener('contextrestored', recoverCachedCanvases);
document.addEventListener('visibilitychange', () => { if (!document.hidden) recoverCachedCanvases(); });
