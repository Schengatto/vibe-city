function recoverCachedCanvases() {
  worldChunks.clear();
  materialPatterns.clear();
  carSprites.clear();
  bakeCityMinimap();
}
canvas.addEventListener('contextrestored', recoverCachedCanvases);
cityMini.addEventListener('contextrestored', recoverCachedCanvases);
document.addEventListener('visibilitychange', () => { if (!document.hidden) recoverCachedCanvases(); });
