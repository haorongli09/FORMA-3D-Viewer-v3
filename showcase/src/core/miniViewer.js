// FORMA V5 — 轻量独立 3D 查看器
// 与 gallery viewer 完全隔离的独立 WebGL 上下文，用于首页 Hero 与作品详情页。
// 职责：加载任意 GLB、底对齐归一化、影棚布光 + RoomEnvironment、
// 可选交互（OrbitControls）、慢速自转、完整 dispose。
import * as THREE from 'three';
import { createFramePacer } from '../utils/framePacer.js';
import {disposeObject} from '../utils/dispose.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadGLTF } from '../loaders/importers.js';
import { loadExhibit, enhance } from '../loaders/progressive.js';
import { streamFor } from '../runtime.js';
import { Environment, prepareFirstFrame } from '../lighting/environment.js';
import { Lighting, TONE_MAP } from '../lighting/studio.js';
import { Stage } from '../stage/ground.js';
import { PUBLIC_RENDER_PROFILE } from '../lighting/profile.js';
import { normalizeModel, applyView, readView } from '../models/place.js';
import { sanitizeMaterials } from '../materials/override.js';

export function createMiniViewer({
  container,
  modelUrl,
  surface,
  download,
  expected,
  preparedRoom,
  autoRotateSpeed = 0.05,
  view = {yaw:0.235,pitch:0.11,distMul:1,targetYMul:0.5},
  interactive = true,
  pageScroll = false,
  cameraFov = 38,
  onReady,
  onError,
  onMotionChange,
} = {}) {
  const renderer = new THREE.WebGLRenderer({ ...surface, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.toneMapping = TONE_MAP[PUBLIC_RENDER_PROFILE.toneMapping];
  renderer.toneMappingExposure = PUBLIC_RENDER_PROFILE.exposure;
  renderer.shadowMap.enabled=true;
  // The lights and exhibit are fixed. Orbiting only changes the camera.
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.type=THREE.VSMShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'v5-mini-canvas';
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(cameraFov, 1, 0.05, 80);
  camera.position.set(1.1, 0.5, 4.6);

  const lighting=new Lighting(scene,innerWidth<=767?1024:2048);
  const environment=new Environment(renderer,scene,preparedRoom);

  // The same footprint, contact shadow and fitted lens as the selected
  // Gallery work. No grid or production controls on the collection page.
  const display=expected?.display;
  const stage=display?new Stage(scene):null;
  if(stage){
    stage.setGrid(false);
    camera.userData.exhibit=true;
    camera.userData.fitScale=display.full[2];
  }

  const root = new THREE.Group();
  scene.add(root);

  const controls = interactive
    ? new OrbitControls(camera, renderer.domElement)
    : null;
  if (controls) {
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.2;
    controls.maxDistance = 9;
    controls.target.set(0, 0, 0);
    controls.enablePan = false;
    if(stage){
      controls.minPolarAngle=.36;
      controls.maxPolarAngle=Math.PI/2-.02;
    }
    if (pageScroll) {
      controls.enableZoom = false;
      renderer.domElement.style.touchAction = 'pan-y pinch-zoom';
    }
  }
  const cameraControls=controls||{target:new THREE.Vector3(),update(){}};

  // ---- 与 Gallery 共用底对齐归一化和纹理采样 ----
  let model = null, bounds=null, framed=false, disposed = false;
  const stats = { tris: 0, verts: 0, meshes: 0, textures:0, maxTextureWidth:0 };
  const controller=new AbortController();
  if (pageScroll && controls) {
    // A quick horizontal spin can start a browser fling which eats the next tap.
    // Leave vertical swipes and multi-touch to the page.
    const { signal }=controller;
    let origin;
    renderer.domElement.addEventListener('touchstart',e=>{
      origin=e.touches.length===1 ? e.touches[0] : null;
    },{passive:true,signal});
    renderer.domElement.addEventListener('touchmove',e=>{
      if(!origin||!e.cancelable||e.touches.length!==1)return;
      const touch=e.touches[0];
      if(Math.abs(touch.clientX-origin.clientX)>Math.abs(touch.clientY-origin.clientY))e.preventDefault();
    },{passive:false,signal});
  }
  let stopEnhancement;
  const loadPromise = (async()=>{
    try {
      const signal=controller.signal;
      const loaded=await loadExhibit(modelUrl,streamFor(modelUrl),{signal,download},
        (bytes,image)=>loadGLTF(modelUrl,{signal,bytes,image}));
      if(disposed){disposeObject(loaded.root,{closeImages:true});return null;}
      const exhibit=loaded.root;
      root.add(exhibit);
      sanitizeMaterials(exhibit,renderer.capabilities.getMaxAnisotropy());
      const box=normalizeModel(exhibit,undefined,display?.pivot).box;
      lighting.setMode(PUBLIC_RENDER_PROFILE.lights,expected);lighting.fitTo(box);
      if(stage){
        stage.fitTo(box,true,display.base);
        stage.setShadowOpacity(lighting.preset.shadowOpacity);
        stage.setContactAO(lighting.preset.contactAO);
      }
      const textures=new Set();
      exhibit.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow=true;o.receiveShadow=true;
        stats.meshes++;
        const pos = o.geometry?.getAttribute?.('position');
        if (pos) { stats.verts += pos.count; stats.tris += (o.geometry.index ? o.geometry.index.count : pos.count) / 3; }
        const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of mats) {
          if(expected?.display&&'roughness' in m)m.roughness=expected.display.finish;
          for(const value of Object.values(m))if(value?.isTexture)textures.add(value);
        }
      });
      if(expected&&(stats.tris!==expected.tris||stats.verts!==expected.verts||!textures.size))
        throw new Error('模型与作品图录不符');
      stats.textures=textures.size;stats.maxTextureWidth=Math.max(0,...[...textures].map(t=>t.image?.width||0));
      // Let visitors follow a detail link while the scene compiles. Hold
      // the model back from the resize and controls callbacks until ready.
      if(display&&renderer.extensions.has('KHR_parallel_shader_compile')){
        try{await prepareFirstFrame(renderer,scene,camera,scene,signal);}
        catch{ /* A normal first render can compile on demand. */ }
        if(disposed)return null;
      }
      model=exhibit;bounds=box;
      renderer.shadowMap.needsUpdate=true;
      frame();
      start();
      stopEnhancement=enhance(loaded,renderer,container,geometryChanged=>{
        if(geometryChanged)renderer.shadowMap.needsUpdate=true;
        render();
        // Refining attributes keeps the preview texture. Report only the
        // actual bound image after its upload and swap have finished.
        if(geometryChanged)return;
        stats.maxTextureWidth=model.getObjectByProperty('isMesh',true).material.map.image.width;
        onReady?.(stats);
      },()=>readView(camera,cameraControls,bounds).distMul<.78);
      onReady?.(stats);
      return stats;
    } catch(err){if(!disposed)onError?.(err);return null;}
  })();

  // ---- 尺寸与渲染循环 ----
  function frame() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const current=bounds&&framed?readView(camera,cameraControls,bounds):view;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if(bounds){applyView(camera,cameraControls,bounds,current);framed=true;}
    render();
  }
  let raf = 0, running = false, visible = true;
  const pacer = createFramePacer();
  const clock = new THREE.Timer();
  clock.connect(document);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if(controls){
    controls.enableDamping=!reduced.matches;
    controls.autoRotate=!reduced.matches&&autoRotateSpeed>0;
    controls.autoRotateSpeed=autoRotateSpeed*30;
    controls.addEventListener('change',()=>{if(!running){render();start();}});
    controls.addEventListener('start',()=>setAutoRotate(false));
  }
  function render(){if(model&&!disposed&&!document.hidden&&renderer.domElement.getClientRects().length)renderer.render(scene,camera);}

  function tick(now) {
    raf=0;
    if(disposed||document.hidden||!visible){running=false;return;}
    if(!pacer.due(now)){raf=requestAnimationFrame(tick);return;}
    clock.update(now);
    const changed=controls?.update(Math.min(clock.getDelta(),.1));
    render();
    if(controls?.autoRotate||changed)raf=requestAnimationFrame(tick);
    else running=false;
  }
  function start() { if (running || disposed || !model || !visible || document.hidden) return; running = true; clock.reset(); pacer.reset(); raf=requestAnimationFrame(tick); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function setAutoRotate(enabled){
    if(!controls||disposed)return;
    controls.autoRotate=Boolean(enabled);
    onMotionChange?.(controls.autoRotate);start();
  }
  function resetView(){
    if(!bounds||disposed)return;
    setAutoRotate(false);
    // Drain damping before restoring the stored view; do not retain drag momentum.
    const damping=controls?.enableDamping;
    if(controls){controls.enableDamping=false;controls.update(0);}
    applyView(camera,cameraControls,bounds,view);
    if(controls)controls.enableDamping=damping;
    render();
  }
  function rotate(yaw,pitch=0){
    if(!controls||!bounds||disposed)return;
    setAutoRotate(false);controls.rotateLeft(yaw);controls.rotateUp(pitch);render();start();
  }
  function preference(){
    if(!controls)return;
    controls.enableDamping=!reduced.matches;
    if(reduced.matches)setAutoRotate(false);
  }
  reduced.addEventListener('change',preference);
  const contextLost=e=>{if(!disposed){e.preventDefault();stop();onError?.(new Error('webglcontextlost'));}};
  renderer.domElement.addEventListener('webglcontextlost',contextLost);
  const io = new IntersectionObserver(([e]) => { visible=e.isIntersecting;visible ? start() : stop(); }, { threshold: 0.02 });
  io.observe(container);
  const visibility=()=>document.hidden?stop():container.getClientRects().length&&start();
  document.addEventListener('visibilitychange',visibility);
  const ro = new ResizeObserver(frame);
  ro.observe(container);
  frame();

  function dispose() {
    if(disposed)return;disposed=true;
    controller.abort();
    stopEnhancement?.();
    clock.dispose();
    stop();
    reduced.removeEventListener('change',preference);
    renderer.domElement.removeEventListener('webglcontextlost',contextLost);
    document.removeEventListener('visibilitychange',visibility);
    io.disconnect(); ro.disconnect(); controls?.dispose();
    disposeObject(scene,{closeImages:true});
    // A mini viewer has no successor in this scene. The shared contact
    // texture and alternate floor are intentionally skipped by disposeObject.
    stage?.aoTex.dispose();
    stage?.flatFloor.dispose();
    stage?.floorShadow.dispose();
    lighting.key.shadow.dispose();
    environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }

  return { loadPromise, stats, dispose, start, stop, render, resetView, rotate, setAutoRotate, renderer, scene, camera, controls, root,
    get modelRoot() { return model; }, get running() { return running; } };
}
