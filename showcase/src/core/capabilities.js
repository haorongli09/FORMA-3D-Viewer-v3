// Device tier detection. Everything expensive keys off this object so a phone
// never asks for the same GPU budget as a workstation.
// Reuse the renderer's own canvas and pixel format, including at direct entry.
export function stageContext(canvas,testMode,powerPreference='high-performance') {
  try{
    return canvas.getContext('webgl2',{
      alpha:true,antialias:!testMode,stencil:false,preserveDrawingBuffer:testMode,powerPreference
    });
  }catch{
    // A blocked context can throw before the browser returns a null result.
    return null;
  }
}

export function detectCapabilities(stage) {
  const params = new URLSearchParams(location.search);
  const canvas = stage || document.createElement('canvas');
  const testMode = params.has('test');
  const gl = stageContext(canvas,testMode);
  const renderer = gl ? (() => {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const info = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    return String(info || '').toLowerCase();
  })() : '';

  const dpr = window.devicePixelRatio || 1;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const touchPoints = navigator.maxTouchPoints || 0;
  // Reading innerWidth here would lay out the entire shell before the
  // router hides the footer and places the mobile gallery controls.
  const mobile = window.matchMedia(coarse && touchPoints > 0 ? '(max-width:1024px)' : '(max-width:800px)').matches;

  // Software rasterisers (CI / headless SwiftShader) need the cheapest path.
  const software = /swiftshader|llvmpipe|software|basic render|angle \(google/.test(renderer);

  const maxTexture = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 4096;
  const maxAniso = (() => {
    if (!gl) return 1;
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    return ext ? gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  })();
  // Read capabilities while the temporary context is still alive.
  if(!stage)gl?.getExtension('WEBGL_lose_context')?.loseContext();

  return {
    webgl2:!!gl,
    mobile,
    software,
    testMode,
    lowPower: mobile || software || testMode,
    dprCap: testMode ? 1 : (mobile ? 1.5 : 2),
    dpr: Math.min(dpr, testMode ? 1 : (mobile ? 1.5 : 2)),
    shadowMapSize: testMode ? 512 : (mobile ? 1024 : 2048),
    antialias: !testMode,
    maxTextureSize: maxTexture || 4096,
    maxAnisotropy: Math.min(8, maxAniso || 1),
    renderer,
    params,
  };
}
