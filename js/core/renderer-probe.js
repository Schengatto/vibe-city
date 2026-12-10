const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|software|basic render/i;

function isSoftwareRenderer(rendererName) {
  return SOFTWARE_RENDERER_PATTERN.test(String(rendererName || ''));
}

function probeRendererName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return '';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = debugInfo ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '') : '';
    const contextLoss = gl.getExtension('WEBGL_lose_context');
    if (contextLoss) contextLoss.loseContext();
    return rendererName;
  } catch {
    return '';
  }
}
