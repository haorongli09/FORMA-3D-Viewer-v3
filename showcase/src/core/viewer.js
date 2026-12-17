// The rendering core: renderer, scene graph, camera rig, model lifecycle and every
// parameter that affects how an exhibit is presented.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';


import { Environment, BACKDROPS, prepareFirstFrame } from '../lighting/environment.js';
import { Lighting, TONE_MAP } from '../lighting/studio.js';
import { PUBLIC_RENDER_PROFILE } from '../lighting/profile.js';
import { Stage } from '../stage/ground.js';
import { refitDetail } from '../models/catalog.js';
import { PostFX } from '../post/composer.js';
import {
  normalizeModel, fitDistance, applyView, readView, countGeometry, PADDING_STANDARD, PADDING_IMMERSIVE,
} from '../models/place.js';
import { snapshotBaseline, applyMaterialState, readEffective, sanitizeMaterials, ensureWireframeOverlay } from '../materials/override.js';
import { buildProcedural } from '../models/procedural.js';
import { loadGLTF, loadLocalModel } from '../loaders/importers.js';
import { loadExhibit, enhance } from '../loaders/progressive.js';
import { previewCheckpoint } from '../loaders/registry.js';
import { computeWeldedNormals } from '../loaders/normals.js';
import { disposeObject, purgeRenderLists, snapshotMemory } from '../utils/dispose.js';
import { setProgress, toast, formatNumber } from '../utils/dom.js';
import { MAX_FILE_BYTES } from '../loaders/importers.js';
import { createFramePacer } from '../utils/framePacer.js';

export class Viewer {
  // This stage owns no WebGL state until the renderer uses it. Assemble
  // lights, contact mask and plinth while the live orbit still owns input.
  static prepareStage(caps) {
    const scene = new THREE.Scene();
    return {scene, lighting: new Lighting(scene, caps.shadowMapSize), stage: new Stage(scene)};
  }

  constructor(canvas, caps, preparedRoom, previewParts = new Map(), preparedStage, warming=false) {
    this.warming=warming;
    this.canvas = canvas;
    this.caps = caps;
    this.container = canvas.parentElement;
    this.shell = canvas.closest('.viewport-shell') || this.container;
    this.viewport = canvas.closest('.viewport') || this.container;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: caps.antialias,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: caps.testMode,   // only where it helps automated capture
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = TONE_MAP[PUBLIC_RENDER_PROFILE.toneMapping];
    this.renderer.toneMappingExposure = PUBLIC_RENDER_PROFILE.exposure;
    this.renderer.shadowMap.enabled = true;
    // three r186 removed PCFSoftShadowMap. VSM is the only remaining type whose
    // blur radius can be tuned, and soft contact shadow is a stated requirement,
    // so we use VSM with a tight frustum (see Lighting.fitTo) to keep it clean.
    // ?shadow=pcf switches to the crisper, artifact-free fallback.
    this.renderer.shadowMap.type = caps.params?.get('shadow') === 'pcf'
      ? THREE.PCFShadowMap
      : THREE.VSMShadowMap;

    const {scene,lighting,stage}=preparedStage||Viewer.prepareStage(caps);
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.02, 220);
    this.camera.position.set(0, 1.2, 4);

    // Environment below owns the single PMREM environment target.
    this.controls = new OrbitControls(this.camera, warming ? null : canvas);
    this.controls.enabled=!warming;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 1;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.52;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = true;
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.2;

    this.environment = new Environment(this.renderer, this.scene, preparedRoom);
    this.lighting = lighting;
    this.stage = stage;
    this.post = new PostFX(this.renderer, this.scene, this.camera, caps);

    this.modelRoot = null;
    this.currentEntry = null;
    this.currentMeta = null;
    this.box = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 1.6, 0.4));
    this.padding = PADDING_STANDARD;
    this.immersive = false;

    this.cache = new Map();
    this.previewParts = previewParts;
    this.pinned = new Set();   // pinned entries are never evicted (Before/After compare)
    this.ticket = 0;
    this.mixer = null;
    this.timer = new THREE.Timer();
    this.timer.connect(document);   // keeps delta sane when the tab is restored
    this.animations = [];
    this.clipIndex = 0;
    this.busy = false;

    this.onStateChange = null;   // called on every camera move, for persistence
    this.onMount = null;

    this._cameraDirty = false;
    this._sceneDirty = true;
    // CPU geometry and images survive a context loss. Generated render targets do not.
    this.contextLost=false;
    this.canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      this.contextLost=true;
      this.stopEnhancement?.();
      this.environment.releaseMap();
      const shadow=this.lighting.key.shadow;
      shadow.dispose();
      shadow.map=shadow.mapPass=null;
      this.releaseVariant?.();
      // Detach bloom targets and fullscreen geometry while their original
      // context is still lost. Otherwise the next resize disposes stale GL handles.
      this.post.releaseDifference();
      this.post.dispose();
      this._releaseContextBindings();
      this.onContextChange?.('lost');
    });
    this.canvas.addEventListener('webglcontextrestored',()=>{
      try {
        this.environment.build(this.scene.environmentIntensity);
        this.renderer.shadowMap.needsUpdate=true;
        this._invalidate();
        this.contextLost=false;
        this.size=null;
        this.applyResize();
        if(this.postSettings?.bloom)this.post.configure(this.postSettings);
        this.render();
        if(!this.busy && this.galleryActive)this._enhanceCurrent();
        this.onContextChange?.('ready');
      } catch(err){
        this.contextLost=true;
        this.onContextChange?.('failed');
        console.error('[restore]',err);
      }
    });
    this.controls.addEventListener('change', () => {
      this._boundFocus();
      this._invalidate(true);
    });
    // OrbitControls owns both pinch and translation. Stop angular inertia
    // before starting a precise pan, and never leave a decaying pan behind.
    const touches=new Set(), c=this.controls;
    let damping;
    const finish=()=>{
      if(damping===undefined)return;
      c.enableDamping=damping;
      damping=undefined;
      canvas.classList.remove('panning');
    };
    canvas.addEventListener('pointerdown',e=>{
      if(e.button===1)e.preventDefault();
      if(!c.enabled || !this.modelRoot)return;
      if(e.pointerType==='touch')touches.add(e.pointerId);
      if(damping!==undefined || !(e.button===1 || e.button===2 || touches.size===2 ||
        (e.pointerType==='mouse' && (e.shiftKey || e.ctrlKey || e.metaKey))))return;
      if(e.button===1)canvas.focus({preventScroll:true});
      const eye=this.camera.position.clone(), target=c.target.clone();
      damping=c.enableDamping;
      c.enableDamping=false;
      // Clear any accumulated rotation without re-fitting the frame. This
      // keeps an immersive or version-comparison camera exactly where it was.
      const spin=c.autoRotate;
      c.autoRotate=false;
      c.update();
      this.camera.position.copy(eye);
      c.target.copy(target);
      c.update();
      c.autoRotate=spin;
      canvas.classList.add('panning');
    },true);
    const release=e=>{if(touches.delete(e.pointerId) && touches.size<2)finish();};
    document.addEventListener('pointerup',release,true);
    document.addEventListener('pointercancel',release,true);
    c.addEventListener('end',finish);
    window.addEventListener('blur',()=>{touches.clear();finish();});
    // Keep a completed two-finger gesture from consuming the next toolbar
    // tap in Chromium. Single taps, double taps and page scrolling stay native.
    canvas.addEventListener('touchstart',e=>{
      if(c.enabled && e.targetTouches.length>1 && e.cancelable)e.preventDefault();
    },{passive:false});
    // Keep a quick one-finger orbit from starting a browser fling. Only
    // consume a movement on the active stage. Taps still reach the model.
    canvas.addEventListener('touchmove',e=>{
      if(c.enabled&&e.targetTouches.length===1&&e.cancelable)e.preventDefault();
    },{passive:false});
    canvas.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault();});

    this._start();
    this._bindResize();
  }

  // ------------------------------------------------------------------ loop --

  _releaseContextBindings(){
    // Detach Three's old disposal listeners before it installs a fresh GL context.
    // Keep the CPU-side meshes, material settings and bitmaps for the next upload.
    const objects=new Set();
    const collect=node=>{
      if(node.geometry)objects.add(node.geometry);
      for(const material of [node.material].flat()){
        if(!material)continue;
        for(const value of Object.values(material))if(value?.isTexture)objects.add(value);
        objects.add(material);
      }
    };
    this.scene.traverse(collect);
    for(const mat of this.materialComparison?.draft.materials||[])objects.add(mat);
    for(const {root} of this.cache.values())if(root!==this.modelRoot)root.traverse(collect);
    if(this.scene.background?.isTexture)objects.add(this.scene.background);
    for(const object of objects)object.dispose();
  }

  // The fast renderer owned all frames and gestures until its last paint.
  // Drop Three's cached assumptions before binding the shared canvas.
  takeStage(){
    this.renderer.resetState();
    this.controls.connect(this.canvas);
    this.controls.enabled=true;
    this.warming=false;
    this.applyResize();
  }

  get awaitingExhibit() {
    if(this.warming)return true;
    if(this.firstPaint&&this.firstPaint.root===this.modelRoot)return true;
    return !this.modelRoot?.visible&&(this.busy||document.body.classList.contains('mode-gallery'));
  }

  _invalidate(cameraOnly=false) {
    if(cameraOnly)this._cameraDirty=true;
    else this._sceneDirty=true;
    this._wake();
  }

  _wake() {
    if(this.frame==null&&!this.contextLost&&!document.hidden)
      this.frame=requestAnimationFrame(this._tick);
  }

  _start() {
    const pacer=createFramePacer(),previous=new THREE.Vector3();
    let asleep=true;
    this._tick=now=>{
      this.frame=null;
      if(this.contextLost||document.hidden||this.awaitingExhibit||this.closeTextureStudy){
        this._sceneDirty=true;
        asleep=true;
        return;
      }
      if(asleep){pacer.reset();this.timer.reset();asleep=false;}
      if(!pacer.due(now)){this._wake();return;}
      if(!this.canvas.getClientRects().length){
        this._sceneDirty=asleep=true;
        return;
      }
      this.timer.update();
      const dt=Math.min(this.timer.getDelta(),.1);
      const mounted=!!(this.modelRoot?.visible||this.compareRig);
      const playing=!!(this.modelRoot?.visible&&this.mixer&&!this.action?.paused);
      if(playing)this.mixer.update(dt);
      previous.copy(this.camera.position);
      if(mounted&&!this.cameraLocked&&!this.referenceHeld)this.controls.update(dt);
      const continuous=playing||(mounted&&this.controls.autoRotate);
      if(continuous||this._cameraDirty||this._sceneDirty)this.render();
      if(this._cameraDirty){
        this._cameraDirty=false;
        if(mounted)this.onStateChange?.('camera');
      }
      // Damping can keep moving by less than the OrbitControls event threshold.
      // Let it settle before suspending both the camera and layout polling.
      if(continuous||previous.distanceToSquared(this.camera.position)>1e-12)this._wake();
      asleep=this.frame==null;
    };
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)this._invalidate();});
    this._wake();
  }

  render() {
    // Do not compile a separate empty stage while the first exhibit is downloading.
    if(this.contextLost || this.awaitingExhibit)return;
    // The fixed orthographic key and the exhibit do not move when orbiting.
    const shadows=this.renderer.shadowMap,auto=shadows.autoUpdate;
    if(this.camera.userData.exhibit && !this._sceneDirty && !this.mixer && !this.compareRig && !this.lightComparison && !this.materialComparison)
      shadows.autoUpdate=false;
    try { this._drawFrame(); this._sceneDirty=false; this.onExhibitFrame?.(); }
    finally { shadows.autoUpdate=auto; }
  }

  // ---------------------------------------------------------------- resize --

  _bindResize() {
    const apply = () => {
      if(this.warming)return;
      const w = this.viewport.clientWidth;
      const h = this.viewport.clientHeight;
      if(!w||!h){
        if(!this.size&&this.renderer.getPixelRatio()!==this.caps.dpr)this.renderer.setPixelRatio(this.caps.dpr);
        return;
      }
      // A hidden route can reappear at exactly the old size.
      if(this.size?.w===w && this.size.h===h){this._wake();return;}
      let previous = (this.camera.userData.exhibit || this.currentEntry?.assetId) && this.modelRoot && this.size &&
        this.camera.aspect !== w/h ? this.readCamera() : null;
      if(previous&&this.fitOnResize&&this.currentEntry?.detail&&!this.pair&&!this.cameraLocked&&
        !this.lightComparison&&!this.materialComparison&&!this.compareRig){
        const size=this.box.getSize(new THREE.Vector3());
        const wide=Math.max(size.x,size.z)/this.modelHeight;
        previous=refitDetail(this.currentEntry,previous,wide,this.camera.aspect,w/h);
      }
      this.size = { w, h };
      // The opening canvas already has physical dimensions. Applying the
      // ratio to those a second time allocates an oversized buffer first.
      this.renderer.setDrawingBufferSize(w, h, this.caps.dpr);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.post.setSize(w, h, this.caps.dpr);
      this._invalidate();
      if (previous) this.applyViewAngle(false, previous, this.fitOnResize);
    };
    apply();
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', () => setTimeout(apply, 120));
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => apply());
      this._ro.observe(this.viewport);
    }
    this.applyResize = apply;
  }

  // ----------------------------------------------------------- load / mount --

  primeExhibit(){
    if(this.releaseVariant||this.contextLost||this.modelRoot||!this.renderer.extensions.has('KHR_parallel_shader_compile'))return;
    const texture=new THREE.Texture();
    texture.colorSpace=THREE.SRGBColorSpace;
    const material=new THREE.MeshStandardMaterial({map:texture});
    // Compile the five catalogue materials' shared variant (normals, UV,
    // single sRGB colour map). Borrow the base attributes without drawing it.
    const variant=new THREE.Mesh(this.stage.plinth.geometry,material);
    this.releaseVariant=()=>{
      // A fast mesh can finish transfer before its materials are ready.
      // Retire the pending shadow pass with the variant, including on loss.
      if(this.stageFrame!=null)cancelAnimationFrame(this.stageFrame);
      this.stageFrame=null;
      material.dispose();
      texture.dispose();
      this.releaseVariant=null;
    };
    try{
      this.renderer.compile(variant,this.camera,this.scene);
      this.stage.fitTo(this.box,true);
      this.renderer.compile(this.stage.group,this.camera,this.scene);
      // With an active first look only enqueue shaders. A render, even
      // one with an empty scissor, could disturb the current gesture.
      if(this.warming)this.renderer.getContext().flush();
      else this.stageFrame=requestAnimationFrame(()=>this._primeStage());
    }catch{ this.releaseVariant(); }
  }

  // Surface shaders alone do not prepare the VSM targets, filter passes or
  // backdrop. Use the download gap once, without writing any canvas pixels.
  _primeStage(){
    this.stageFrame=null;
    if(!this.galleryActive||!this.busy||this.modelRoot||!this.releaseVariant||
       document.hidden||this.contextLost)return;
    const renderer=this.renderer;
    const scissor=renderer.getScissor(new THREE.Vector4()),enabled=renderer.getScissorTest();
    const group=this.stage.group,visible=group.visible;
    try{
      if(!this.scene.background)this.environment.setBackdrop('ink');
      renderer.setScissorTest(true);
      renderer.setScissor(0,0,0,0);
      // Use the empty scissor to prime only the VSM filters and backdrop.
      // No colour pass should wait on the pending foreground shaders.
      group.visible=false;
      renderer.render(this.scene,this.camera);
    }catch{
      // A warm-up must never prevent the regular first draw.
      renderer.shadowMap.needsUpdate=true;
    }finally{
      group.visible=visible;
      renderer.setScissor(scissor);
      renderer.setScissorTest(enabled);
    }
  }

  async _loadEntry(entry, ticket, signal, download, stream, fromOrbit) {
    if (entry.sourceFiles?.length) {
      const [file, ...resources] = entry.sourceFiles;
      return loadLocalModel(file, resources, signal);
    }
    if (entry.procedural) {
      const proc = buildProcedural(entry.procedural);
      return { root: proc, animations: [], extras: { format: 'procedural', name: entry.name } };
    }
    const switching = entry.group === 'figurines' && this.modelRoot?.visible && this.camera.userData.exhibit;
    const onProgress = (r, loaded, total) => {
      if(ticket!==this.ticket)return;
      if(stream && !this.modelRoot && r===1)this.onPreviewTransferred?.();
      const pct = r===1?100:Math.min(99,Math.round(r*100));
      if (switching || stream) {
        const label = total && pct >= 100 ? '正在准备' : '正在载入';
        setProgress(pct, `${label} ${entry.name}${total && pct < 100 ? ' · ' + pct + '%' : '…'}`);
        return;
      }
      setProgress(pct, total ? `载入 ${(loaded / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB` : '载入中…');
    };
    const t0 = performance.now();
    // Keep at most one previous transfer alongside the current request. Only
    // catalogue previews have a fixed, verified size and a content-addressed URL.
    let checkpoint;
    if(stream){
      const url=stream.preview.url;
      checkpoint=previewCheckpoint(this.previewParts,url,download?.checkpoint);
      if(!this.releaseVariant && !this.modelRoot && !this.contextLost && this.renderer.extensions.has('KHR_parallel_shader_compile')){
        // Compile the real gallery base while bytes arrive. Never draw an
        // empty room, change the model, or wait on this optional work.
        try{
          this.stage.fitTo(this.box,true);
          this.renderer.compile(this.stage.group,this.camera,this.scene);
        }catch{ /* A failed precompile still has the regular first draw. */ }
      }
    }
    const res = stream
      ? await loadExhibit(entry.file,stream,{onProgress,signal,download,checkpoint},(bytes,image)=>loadGLTF(entry.file,{signal,bytes,image}))
      : await loadGLTF(entry.file, {onProgress,signal,download,digest:entry.sha256,idleMs:entry.detail ? 15000 : undefined});
    res.ownsImages=entry.group==='figurines';
    res.extras.loadMs = Math.round(performance.now() - t0);
    if(res.ownsImages && !this.contextLost && !this.modelRoot && !signal?.aborted &&
       this.renderer.extensions.has('KHR_parallel_shader_compile')){
      const ready=this._warmMaterials(res,signal);
      if(fromOrbit&&res.stream){
        // The fast pass already yielded its canvas. Bind the real camera
        // in this task so a new drag cannot be reset after shader polling.
        // Delay only this root's first draw, never a subsequent selection.
        const paint=this.firstPaint={root:res.root,ready};
        ready.then(()=>{
          if(this.firstPaint!==paint)return;
          this.firstPaint=null;
          if(this.modelRoot===paint.root)this._invalidate();
        });
      }else await ready;
    }
    return res;
  }

  async _warmMaterials(res,signal){
    const start=performance.now();
    try {
      setProgress(100,'正在准备展品材质…');
      await prepareFirstFrame(this.renderer,res.root,this.camera,this.scene,signal);
    } catch {
      // Optional warm-up only. The normal render path compiles on demand.
    } finally {
      res.extras.warmupMs=Math.round(performance.now()-start);
    }
  }

  // Damping can move the camera even with auto-rotation off. Keep the same
  // frame of reference until the visitor releases the momentary comparison.
  holdReference(signal){
    this.referenceHeld=true;
    const current=this.cache.get(this.currentEntry.id);
    if(current?.stream){
      clearTimeout(current.releaseQuality);
      current.heldQuality??=new AbortController();
    }
    signal.addEventListener('abort',()=>{
      this.referenceHeld=false;
      this._wake();
      // Show the live grade at the same precision first. A second press
      // during that interval shares the hold instead of stacking changes.
      if(current?.heldQuality)current.releaseQuality=setTimeout(()=>{
        const pending=current.heldQuality;
        current.heldQuality=null;
        pending.abort();
      },300);
    },{once:true});
  }

  _enhanceCurrent(){
    this.stopEnhancement?.();
    const current=this.cache.get(this.currentEntry?.id);
    if(!this.contextLost && current?.root===this.modelRoot)
      this.stopEnhancement=enhance(current,this.renderer,document.getElementById('glQuality')||this.viewport,geometryChanged=>{
        const wire=current.root.userData.wireOverlay;
        if(geometryChanged&&wire){
          wire.removeFromParent();
          disposeObject(wire);
          current.root.userData.wireOverlay=null;
          this._syncWireframe();
        }
        this._invalidate();
      },()=>this.readCamera().distMul<.78);
  }

  cancelPending() {
    // A pending shader belongs to the viewer, not the request. Keep the
    // single reference across cancellation until a real exhibit takes over.
    this.galleryActive=false;
    this.stopEnhancement?.();
    this.stopEnhancement=null;
    this.ticket++;
    this.pending?.controller.abort();
    this.previewParts.clear();
    this.pending=null;
    if(this.busy)setProgress(null);
    this.busy=false;
  }

  async showEntry(entry, { force = false, download, stream, fromOrbit = false } = {}) {
    if(!force && this.pending?.id===entry.id)return false;
    this.stopEnhancement?.();
    this.stopEnhancement=null;
    this.galleryActive=!!stream;
    this.pending?.controller.abort();
    const controller=new AbortController();
    this.pending={id:entry.id,controller};
    const ticket = ++this.ticket;
    setProgress(0, '载入 ' + entry.name + '…');
    this.busy = true;
    try {
      let loaded = this.cache.get(entry.id);
      if (!loaded || force || (loaded.stream && !stream)) {
        loaded = await this._loadEntry(entry, ticket, controller.signal, download, stream, fromOrbit);
        if (ticket !== this.ticket) { this._disposeLoaded(loaded); throw { stale: true }; }
        this._prepare(loaded,entry);
        const previous = this.cache.get(entry.id);
        this.cache.set(entry.id, loaded);
        if (previous && previous !== loaded) this._disposeLoaded(previous);
      } else {
        this.cache.delete(entry.id);
        this.cache.set(entry.id, loaded);
      }
      this._mount(loaded, entry);
      if (entry.group === 'figurines') this.releaseVariant?.();
      this._evictCache();
      setProgress(null);
      return true;
    } catch (err) {
      if (ticket!==this.ticket || err?.stale) return false;
      setProgress(null);
      throw err;
    } finally {
      if (ticket === this.ticket) {
        this.busy = false;this.pending=null;
        if(this.galleryActive)this._enhanceCurrent();
      }
    }
  }

  _evictCache() {
    const cap = this.caps.mobile ? 2 : 5;
    const keys = [...this.cache.keys()];
    for (const oldest of keys) {
      if(this.cache.size <= cap)break;
      if (this.currentEntry && oldest === this.currentEntry.id) { continue; }
      if (this.pinned && this.pinned.has(oldest)) { continue; }
      const victim = this.cache.get(oldest);
      this.cache.delete(oldest);
      this._disposeLoaded(victim);
    }
  }

  pin(id) { this.pinned.add(id); }
  unpin(id) { this.pinned.delete(id); }

  _disposeLoaded(loaded) {
    if (!loaded) return;
    delete loaded.partial;
    delete loaded.coarse;
    delete loaded.pendingCorrection;
    delete loaded.pendingHD;
    disposeObject(loaded.root,{closeImages:loaded.ownsImages===true});
    purgeRenderLists(this.renderer);
  }

  _prepare(loaded, entry) {
    try {
      if(entry.group==='figurines') {
        // A structural guard also works where Web Crypto is unavailable.
        const {verts,tris}=countGeometry(loaded.root);
        if(verts!==entry.verts||tris!==entry.tris)throw new Error('展品几何与图录不符：'+entry.name);
        loaded.root.traverse(object=>{
          if(!object.isMesh)return;
          const materials=Array.isArray(object.material)?object.material:[object.material];
          if(materials.some(m=>!m?.map?.image))throw new Error('baseColorTexture 缺失或无法解码：'+entry.name);
        });
      }
      snapshotBaseline(loaded.root);
      sanitizeMaterials(loaded.root,this.caps.maxAnisotropy);
      if(!normalizeModel(loaded.root,undefined,(entry.study || entry).display?.pivot))throw new Error('模型为空或无法归一化：'+entry.name);
    } catch(e) {
      this._disposeLoaded(loaded);
      throw e;
    }
  }

  _mount(loaded, entry) {
    if(entry.group!=='figurines')this.environment.requireFull();
    this._invalidate();
    // Anything already on stage goes away first; cached roots are never freed.
    if (this.modelRoot && this.modelRoot !== loaded.root) this.scene.remove(this.modelRoot);

    this.modelRoot = loaded.root;
    // Studio temporarily hides the outgoing root; cached Gallery entries must be visible again.
    this.modelRoot.visible = true;
    this.currentEntry = entry;
    this.currentMeta = loaded.extras;
    this.scene.add(loaded.root);

    const info = normalizeModel(loaded.root);
    if (!info) throw new Error('模型为空或无法归一化：' + entry.name);
    this.box = info.box;
    this.modelHeight = info.height;
    this.originalHeight = info.originalHeight;

    this.lighting.fitTo(this.box);
    const exhibit = !!entry.detail && document.body.classList.contains('mode-gallery');
    this.stage.fitTo(this.box, exhibit || !!entry.study, (entry.study || entry).display?.base);
    this.camera.userData.exhibit = exhibit;
    this.camera.userData.study = !!entry.study;
    this.camera.userData.fitScale = (entry.study || entry).display?.full[2] ?? 1;
    this.focusUnit = Math.max(info.size.x,info.size.y,info.size.z);
    this.controls.minPolarAngle = exhibit ? .36 : .08;
    this.controls.maxPolarAngle = exhibit ? Math.PI/2-.02 : Math.PI*.52;

    this.animations = loaded.animations || [];
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.action = null;
    this.clipIndex = 0;
    if (this.animations.length) {
      this.mixer = new THREE.AnimationMixer(loaded.root);
      this.clipIndex = 0;
      this.action = this.mixer.clipAction(this.animations[0]);
      this.action.play();
    }

    const stats = countGeometry(loaded.root);
    this.stats = { ...stats, height: info.height, originalHeight: info.originalHeight, format: loaded.extras.format };

    this.applyViewAngle(true);
    this.applyMaterial(this.materialState || { mode: 'original' });
    this._syncWireframe();
  }

  /** Cache then mount a user import, so it can be navigated back to like any
   *  catalogue exhibit and is disposed by the same LRU policy. */
  mountImported(loaded, entry) {
    const previous = this.cache.get(entry.id);
    if(previous!==loaded)this._prepare(loaded,entry);
    this.cancelPending();
    if(previous)this.cache.delete(entry.id);
    this.cache.set(entry.id, loaded);
    this._mount(loaded, entry);
    if (previous && previous !== loaded) this._disposeLoaded(previous);
    this._evictCache();
  }

  forget(id) {
    const victim = this.cache.get(id);
    if (!victim) return;
    this.cache.delete(id);
    if (this.modelRoot === victim.root) this.scene.remove(victim.root);
    this._disposeLoaded(victim);
  }

  // --------------------------------------------------------------- visuals --

  setToneMapping(mode) {
    const next=TONE_MAP[mode] ?? TONE_MAP.neutral;
    if(next===this.renderer.toneMapping)return;
    this._invalidate();
    this.renderer.toneMapping = next;
    this.scene.traverse((o) => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach(x => (x.needsUpdate = true)); } });
  }

  setExposure(v) { this.renderer.toneMappingExposure = v; this._invalidate(); }

  setBackground(key) { this.environment.setBackdrop(key || 'charcoal'); this._invalidate(); }
  static get backgrounds() { return Object.keys(BACKDROPS); }

  setFov(v) {
    this._invalidate();
    // Read the old fit before changing the lens. A pan is part of the pose.
    if(this.modelRoot)return this.applyViewAngle(false,{...this.readCamera(),fov:v});
    this.camera.fov = v;
    this.camera.updateProjectionMatrix();
  }

  applyLighting(state) {
    this._invalidate();
    this.lightState={...state};
    this._useLighting(state);
  }

  _useLighting(state) {
    if(this.lighting.mode!==state.mode)this.lighting.setMode(state.mode,this.currentEntry);
    this.lighting.apply(state);
    this.stage.setShadowOpacity(state.shadowOpacity);
    this.stage.setContactAO(state.contactAO);
    this.environment.setIntensity(state.__envIntensity ?? 0.85);
  }

  setLightMode(mode) {
    this._invalidate();
    return this.lighting.setMode(mode,this.currentEntry);
  }

  applyMaterial(state) {
    this._invalidate();
    this.materialState = state;
    const res = applyMaterialState(this.modelRoot, state, !!this.currentEntry?.display);
    if(res.effective?.roughness<.21)this.environment.requireFull();
    return res;
  }

  readMaterial() { return readEffective(this.modelRoot); }

  setWireframe(on) {
    this._invalidate();
    this.wireframeOn = on;
    this._syncWireframe();
  }

  _syncWireframe() {
    if (!this.modelRoot) return;
    if (!this.wireframeOn) {
      this.wireAdded?.removeFromParent();
      this.wireAdded = null;
      return;
    }
    const grp = ensureWireframeOverlay(this.modelRoot);
    grp.visible = true;
    if (this.wireAdded !== grp) {
      this.wireAdded?.removeFromParent();
      this.scene.add(grp);
      this.wireAdded = grp;
    }
  }

  setGrid(on) { this.stage.setGrid(on); this._invalidate(); }
  setPlinth(on) { this.stage.setPlinth(on); this._invalidate(); }
  setShadowCatcher(on) { this.stage.setCatcher(on); this._invalidate(); }
  setAutoRotate(on) {
    this.controls.autoRotate = !this.cameraLocked && !!on;
    if(this.controls.autoRotate)this._wake();
  }
  lockCamera(locked) {
    if(locked && !this.cameraLocked && this.modelRoot) {
      this.controls.autoRotate=false;
      this.applyViewAngle(false,this.readCamera());
    }
    this.cameraLocked=locked;
    this.controls.enabled=!locked;
  }
  setAutoRotateSpeed(v) { this.controls.autoRotateSpeed = 1.2 * v; }

  // 视角预设：yaw/pitch（度）。yaw 0 = 正面（+z），pitch 90 = 顶视。
  // 保持当前距离，仅改方位——不破坏用户已调好的取景。
  setViewPreset(yawDeg = 0, pitchDeg = 0) {
    if(this.cameraLocked)return;
    const c = this.controls;
    const r = c.getDistance();
    const phi = THREE.MathUtils.clamp(
      Math.PI / 2 - THREE.MathUtils.degToRad(pitchDeg), 0.08, Math.PI - 0.08,
    );
    const sph = new THREE.Spherical(r, phi, THREE.MathUtils.degToRad(yawDeg));
    c.object.position.setFromSpherical(sph).add(c.target);
    c.update();
    this.onStateChange?.();
    this.render();
  }
  setEnvIntensity(v) {
    if(this.lightState)this.lightState.__envIntensity=v;
    this.environment.setIntensity(v);
    this._invalidate();
  }

  setPost(state) {
    this._invalidate();
    this.postSettings={...state};
    if(!this.contextLost)this.post.configure(this.postSettings);
  }

  // ---------------------------------------------------------------- camera --

  // A pending selection has no camera of its own. Keep the currently
  // displayed exhibit fully operable until the replacement is mounted.
  get canInspect() {
    return !!(this.camera.userData.exhibit || this.camera.userData.study) &&
      !!(this.modelRoot?.visible || this.compareRig) && !this.contextLost;
  }

  pickExhibit(clientX, clientY) {
    if (!this.canInspect || (this.pair&&!this.pair.isLive(clientX,clientY))) return null;
    const b = this.canvas.getBoundingClientRect();
    if (!b.width || !b.height) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX-b.left)*2/b.width-1, 1-(clientY-b.top)*2/b.height), this.camera);
    // Version comparison draws different geometry on either side of the seam.
    const pair=this.compareRig;
    if(pair&&this.post.gain)return ray.intersectObject(pair.groupB,true)[0]??ray.intersectObject(pair.groupA,true)[0]??null;
    const root=pair ? ((clientX-b.left)<b.width*pair.split ? pair.groupA : pair.groupB) : this.modelRoot;
    return ray.intersectObject(root, true)[0] ?? null;
  }

  // Translate eye and target together. Never change zoom or roll at a stop.
  _boundFocus() {
    const unit=this.focusUnit;
    if(!unit || !this.modelRoot)return;
    const {camera,controls:c,modelHeight:h}=this,t=c.target;
    const work=camera.userData.exhibit || camera.userData.study;
    const half=c.getDistance()*Math.tan(camera.fov*Math.PI/360);
    const width=half*camera.aspect*(this.pair?.liveFraction??1);
    const radius=Math.min(unit*(work ? .48 : .85),Math.max(.17*unit,width*.82));
    const scale=Math.min(1,radius/(Math.hypot(t.x,t.z)||1));
    const height=work?h*.49:Math.max(h*.8,unit*.45);
    const y=THREE.MathUtils.clamp(t.y,h*.5-height,h*.5+height);
    if(scale===1 && y===t.y)return;
    camera.position.x+=t.x*(scale-1);
    camera.position.z+=t.z*(scale-1);
    camera.position.y+=y-t.y;
    t.set(t.x*scale,y,t.z*scale);
    camera.updateMatrixWorld();
  }

  applyViewAngle(reset, viewState, fitOnResize=false) {
    if (!this.modelRoot) return;
    // An exact saved observation may have the same numbers as a catalogue
    // close-up. Only a live request for that close-up follows the viewport.
    this.fitOnResize=fitOnResize;
    // Buttons and keyboard move the camera just like OrbitControls. The fixed
    // exhibit shadow only needs rebuilding after an actual scene change.
    this._invalidate(true);
    const view = reset
      ? { yaw: this.currentEntry?.best?.yaw ?? 0.42, pitch: this.currentEntry?.best?.pitch ?? 0.2, distMul: this.currentEntry?.best?.distMul ?? 1, targetYMul: this.currentEntry?.best?.targetYMul ?? 0.5, fov: this.camera.fov }
      : (viewState || this.lastView || this.currentEntry?.best);
    if (!view) return;
    if (view.fov && Math.abs(view.fov - this.camera.fov) > 0.01) { this.camera.fov = view.fov; this.camera.updateProjectionMatrix(); }
    // Consume the outgoing orbit's inertia before assigning the new pose.
    // The public update path also clears any pending pan/zoom.
    const c = this.controls, {autoRotate, enableDamping} = c;
    c.autoRotate = c.enableDamping = false;
    c.update();
    const r = applyView(this.camera, c, this.box, view, this.padding);
    c.enableDamping = enableDamping;
    c.autoRotate = autoRotate;
    this.fitBase = r.base;
    this.lastView = r.view ?? view;
    this.camera.updateMatrixWorld();
  }

  /** Restore the stored camera for the current exhibit. */
  applyStoredView(state) { this.applyViewAngle(false, state.camera); }

  readCamera() { return readView(this.camera, this.controls, this.box); }

  setImmersive(on) {
    this.immersive = on;
    this.padding = on ? PADDING_IMMERSIVE : PADDING_STANDARD;
    document.body.classList.toggle('mode-immersive', on);
    const root = this.modelRoot;
    const view = this.camera.userData.exhibit ? this.readCamera() : this.lastView;
    requestAnimationFrame(() => {
      this.applyResize();
      if (this.modelRoot === root) this.applyViewAngle(false, view || this.currentEntry?.best);
    });
  }

  // ------------------------------------------------------------ animations --

  playClip(i) {
    if (!this.animations.length || !this.mixer) return null;
    this.clipIndex = ((i % this.animations.length) + this.animations.length) % this.animations.length;
    this.mixer.stopAllAction();
    this.action = this.mixer.clipAction(this.animations[this.clipIndex]);
    this.action.reset().play();
    this._invalidate();
    return this.animations[this.clipIndex].name;
  }
  toggleAnimation() {
    if (!this.action) return null;
    this.action.paused = !this.action.paused;
    this._invalidate();
    return !this.action.paused;
  }

  setLightComparison(reference,split=.5) {
    this.lightComparison=reference && {
      state:{...reference.light,__envIntensity:reference.reflection},
      exposure:reference.exposure,split:THREE.MathUtils.clamp(split,0,1),
    };
    this._invalidate();
  }

  setMaterialComparison(draft,split=.5) {
    this.materialComparison=draft&&{draft,split:THREE.MathUtils.clamp(split,0,1)};
    this._invalidate();
  }

  _drawFrame() {
    if (this.compareRig) return this.compareRig.render();
    if(this.materialComparison){
      const {draft,split}=this.materialComparison;
      try { return this.post.renderSplit(split,left=>draft.show(left)); }
      finally { draft.show(false); }
    }
    const ref=this.lightComparison;
    if (!ref) return this.post.render();
    const live=this.lightState, exposure=this.renderer.toneMappingExposure;
    const restore=()=>{
      this._useLighting(live);
      this.renderer.toneMappingExposure=exposure;
    };
    // The lens, texture, material draft, background and tone mapping stay
    // identical. Never commit a reference to the live controls or storage.
    let applied=false;
    try {
      this.post.renderSplit(ref.split,left=>{
        if (left) {
          applied=true;
          this._useLighting(ref.state);
          this.renderer.toneMappingExposure=ref.exposure;
        } else if(applied) {
          restore();
          applied=false;
        }
      });
    } finally {
      if(applied)restore();
    }
  }

  // --------------------------------------------------------------- capture --

  // Read in the same turn as the draw (preserveDrawingBuffer is normally off).
  // toBlob snapshots before returning, so the live viewport can recover immediately.
  _capture(scale, read) {
    if (!this.size || this.contextLost || this.awaitingExhibit)
      throw new Error('画面尚未准备好');
    const { w, h } = this.size;
    const base = this.renderer.getPixelRatio();
    const maxDim = Math.min(this.caps.maxTextureSize, 8192);
    const limit=this.post.gain?Math.sqrt(this.post.differenceLimit/(w*h)):Infinity;
    const ratio = this.pair?base:Math.min(limit,base * Math.min(scale, 4, Math.max(1, maxDim / (Math.max(w, h) * base))));
    if (!(ratio > 0)) throw new RangeError('无效的导出比例');
    const resize = pr => {
      this.renderer.setDrawingBufferSize(w, h, pr);
      this.post.setSize(w, h, pr);
    };
    try {
      if (ratio !== base) resize(ratio);
      this._drawFrame();
      const gl = this.renderer.getContext();
      if (gl.isContextLost() || gl.drawingBufferWidth !== this.canvas.width ||
          gl.drawingBufferHeight !== this.canvas.height) throw new Error('无法创建导出画面');
      return read();
    } finally {
      if (ratio !== base) {
        resize(base);
        if (!this.contextLost) this._drawFrame();
      }
    }
  }

  _download(url, filename) {
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    try { a.click(); } finally { a.remove(); }
  }

  photograph() {
    if(this.canvas.width*this.canvas.height>this.post.differenceLimit)
      throw new RangeError('画布过大，请缩小窗口后再定格。');
    return this._capture(1,()=>{
      const photo=document.createElement('canvas');
      photo.width=this.canvas.width;photo.height=this.canvas.height;
      photo.getContext('2d',{alpha:false}).drawImage(this.canvas,0,0);
      return photo;
    });
  }

  // Keep synchronous data URLs for local rendering tools.
  capturePNG(scale = 1, filename) {
    const url = this._capture(scale, () => (this.pair?.compose()??this.canvas).toDataURL('image/png'));
    if (!url.startsWith('data:image/png;')) throw new Error('PNG 编码失败');
    if (filename) this._download(url, filename);
    return url;
  }

  async downloadPNG(scale, filename) {
    const blob = await this._capture(scale, () => new Promise(resolve =>
      (this.pair?.compose()??this.canvas).toBlob(resolve, 'image/png')));
    this.savePNG(blob,filename);
  }

  savePNG(blob,filename) {
    if (blob?.type !== 'image/png' || !blob.size) throw new Error('PNG 编码失败');
    const url = URL.createObjectURL(blob);
    try { this._download(url, filename); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 3000); }
  }

  // Snapshot identity follows the frame being read. Do not copy a local
  // path or user-supplied display name into a download filename.
  captureSource() {
    const entry=this.currentEntry;
    const demo=entry?.group==='demos';
    const draft=!!entry?.assetId && this.draftEntryId===entry.id && !this.compareRig;
    const publicId=entry?.studyStage?null:entry?.study?.id;
    const key=publicId || (/^[a-f0-9]{64}$/.test(entry?.sourceHash)?entry.sourceHash.slice(0,10):'');
    const asset=entry?.assetId?key:demo?'live':this.lightComparison && entry?.group==='figurines'?entry.id:'';
    const split=(this.compareRig||this.materialComparison||this.lightComparison)?.split;
    const left=Math.round(split*100);
    const view=this.post.gain?'delta'+this.post.gain+'x':split==null?'':split===1?'left':split===0?'right':'split'+left;
    return {asset,draft,demo,view};
  }

  currentFilename(ext = 'png') {
    const n = this.pair ? this.pair.mode+'-'+this.pair.id+'-'+this.currentEntry.id :
      this.materialComparison ? 'material-v'+this.currentEntry.version+'-draft-m'+(this.materialComparison.draft.index+1) :
      this.lightComparison ? 'compare-light' : this.compareRig?.versions ? 'compare-v' + this.compareRig.versions.join('-v') :
      this.currentEntry?.assetId ? 'studio-v' + this.currentEntry.version : (this.currentEntry?.id || 'model');
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    const {asset,draft,view}=this.captureSource();
    const mode=view?'-'+view:'';
    const suffix=(asset?'-'+asset:'')+(this.lightComparison && this.currentEntry?.assetId?'-v'+this.currentEntry.version:'')+
      (draft && !this.materialComparison?'-draft':'');
    return `FORMA-${n}${mode}${suffix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}.${ext}`;
  }

  // -------------------------------------------------------------- analytics --

  get info() {
    return {
      model: this.currentEntry?.id || null,
      modelTris: this.stats?.tris ?? 0,
      modelVerts: this.stats?.verts ?? 0,
      meshes: this.stats?.meshes ?? 0,
      bboxHeight: +(this.modelHeight ?? 0).toFixed(4),
      format: this.stats?.format ?? null,
      renderTriangles: this.renderer.info.render.triangles,
      renderCalls: this.renderer.info.render.calls,
      memory: snapshotMemory(this.renderer),
      toneMapping: this.renderer.toneMapping,
      exposure: this.renderer.toneMappingExposure,
      padding: this.padding,
      immersive: this.immersive,
      animations: this.animations.map(a => a.name),
      wireframe: !!this.wireframeOn,
      postActive: this.post.active,
    };
  }

  describe() {
    return {
      tri: formatNumber(this.stats?.tris ?? 0),
      vert: formatNumber(this.stats?.verts ?? 0),
      mesh: this.stats?.meshes ?? 0,
    };
  }
}
