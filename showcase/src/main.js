import { createBrand } from './ui/brand.js';
import { IS_SHOWCASE, firstVisit, openingMode, slowFirstPage, constrainedNetwork, streamFor, requestRoomData, preloadEngine } from './runtime.js';
// Application entry: wires detection -> renderer -> catalogue -> panels, and
// owns every cross-cutting action (switching exhibits, shortcuts, persistence).
import { detectCapabilities } from './core/capabilities.js';
import { BY_ID, CATALOG, FIGURINES, figurineOrdinal, galleryView } from './models/catalog.js';
import { buildSidebar } from './ui/sidebar.js';
import { buildGalleryMode } from './ui/gallery.js';
import { buildV5Shell, syncNavActive } from './ui/shell.js';
import { activePattern, startRouter, registerRoute, setNotFound, onNavigate, navigate } from './core/router.js';
import { loadingPhoto, v5State } from './ui/feedback.js';
import { createHomePage } from './pages/home.js';
import { createWorkPage } from './pages/work.js';
import { catalogueImage, createCollectionPage } from './pages/collection.js';
import { setupChrome, importTarget } from './ui/chrome.js';
import { importFiles, leaveExhibit, prepareDownload, previewInterrupted } from './loaders/registry.js';
import { describeError } from './loaders/errors.js';
import { $, el, setProgress, toast, clearToasts, formatNumber } from './utils/dom.js';

const pad2 = (n) => String(n).padStart(2, '0');

// Keep the same lightweight catalogue still through both module and model loading.
function showPreview(container,entry,force=false){
  const previous=document.getElementById('loadingPreview');
  const stream=entry?.group==='figurines'&&streamFor(entry.file);
  const src=entry?.group==='figurines'&&(stream?.still||catalogueImage(entry.id));
  if(!src||(!force&&!stream&&!constrainedNetwork())){previous?.remove();return;}
  if(previous?.querySelector('img')?.getAttribute('src')===src){container.prepend(previous);return;}
  previous?.remove();
  container.prepend(loadingPhoto(src,stream?.stillAVIF?.url));
}

const FORMAT_LABEL = {
  glb: 'glTF 2.0 / GLB', gltf: 'glTF 2.0 / .gltf',
  obj: 'Wavefront OBJ', fbx: 'Autodesk FBX', procedural: 'Three.js 内置几何体',
};

function boot(canvas,caps,startPart) {
  const compactRoom=!!startPart;
  const galleryStart=location.hash.startsWith('#/gallery');
  const previewParts=new Map();
  // A detail page can use the decoded Gallery picture until its large
  // catalogue image or 3D view is ready. Transfer just this one node.
  let lastPhoto;
  function takePreview(src){
    const photo=lastPhoto,image=photo?.querySelector('img');
    if(!image?.naturalWidth||image.getAttribute('src')!==src||photo.isConnected)return;
    lastPhoto=null;
    photo.removeAttribute('id');
    return photo;
  }
  const pace=galleryStart&&compactRoom&&openingMode(caps.mobile||IS_SHOWCASE);
  // Start the chosen preview before building the rails and measuring the
  // mobile stage. Only that route may claim the in-flight transfer.
  // The router finishes the previous work page just before enter(). Let it
  // release any partial mesh before starting a second request for that URL.
  const early=pace&&activePattern()!=='/work/:id';
  let headStart=early?prepareDownload(startPart.url,null,startPart.bytes,previewParts):null;
  function abandon(){
    headStart?.cancel();
    headStart=null;
  }
  let roomData;
  const warmRoom=()=>roomData??=requestRoomData();
  const opening=firstVisit(pace,warmRoom);
  let layout;
  const layoutReady=import('./studio/layout.js').then(({createViewerLayout})=>{
    layout=createViewerLayout(()=>viewer,caps);
    if(IS_SHOWCASE)window.addEventListener('resize',layout.reflow);
    if(document.body.classList.contains('mode-gallery'))layout.setMode('gallery');
  });
  let SavedViews;
  const modules=opening.ready.then(()=>{
    preloadEngine();
    // Prepare lighting in parallel with the first exhibit. The viewer brings its own engine imports.
    const strip=galleryStart&&compactRoom?warmRoom():null;
    if(preparing?.surface?.active && !document.hidden){
      // Fetch only when the engine needs this same calibration module.
      import('./lighting/profile.js').then(({stageInk})=>{
        if(!viewer&&preparing?.surface?.active)stageInk();
      }).catch(()=>{});
    }
    roomData=null;
    const roomPromise=galleryStart && (compactRoom||caps.mobile||constrainedNetwork())
      ? import('./lighting/environment.js').then(module=>compactRoom?module.exhibitRoom(strip):module.prepareRoom()) : null;
    return Promise.all([
      import('./core/viewer.js'), import('./state/viewState.js').then(state=>{
        SavedViews=state.ViewState;
        return state;
      }),
      IS_SHOWCASE ? {} : import('forma/studio'), import('./ui/inspector.js'),roomPromise,layoutReady,
    ]);
  });
  let viewer,viewState,inspector,local,preparing,failed=false;
  function cancelPreparation(){
    closeChapter();
    clearTimeout(preparing?.timer);
    if(preparing?.finish)sidebar.select(null,false);
    preparing?.download?.cancel();
    preparing?.bridge?.remove();
    preparing?.resume?.(false);
    preparing=null;
  }
  const extra = new Map();          // imported entries, keyed by id
  const libraryMap = new Map();     // published library entries, keyed by 'lib:' id
  const current = { entry: null };
  let resolveReady;
  // 观展模式 / AI Studio 在下方构建；这里先占位，供早于它们执行的钩子安全访问。
  let gallery = null;
  let studio = null;
  const galleryError=el('div',{class:'gl-load-error',id:'galleryLoadError',role:'alert',hidden:true});
  $('viewportShell').before(galleryError);
  const back=el('a',{id:'loaderBack',href:'#/works',hidden:true},'返回作品集');
  $('loader').append(back);
  const still=el('div',{id:'galleryStill',hidden:true});
  $('viewport').append(still);
  const contextStatus=el('div',{id:'contextStatus',role:'status',hidden:true});
  $('viewport').append(contextStatus);
  const onContextChange=state=>{
    contextStatus.hidden=state==='ready';
    if(contextStatus.hidden){contextStatus.replaceChildren();return;}
    const src=viewer?.currentEntry?catalogueImage(viewer.currentEntry.id):null;
    contextStatus.replaceChildren(
      ...(src?[el('img',{src,alt:'',onError:e=>e.target.remove()})]:[]),
      el('span',{},state==='lost'?'三维画面暂时中断，正在等待设备恢复…':'三维画面未能恢复，请重新载入。'),
      el('button',{class:'gl-btn',type:'button',onClick:()=>location.reload()},'重新载入'));
  };

  // detectCapabilities has already acquired the real context. It can be
  // lost before the viewer chunk arrives, even before the first image.
  // Keep navigation available and the transfer intact during that gap.
  const bootEvents=new AbortController();
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    onContextChange('lost');
  },{signal:bootEvents.signal});
  canvas.addEventListener('webglcontextrestored',()=>{
    onContextChange('ready');
    preparing?.present?.();
  },{signal:bootEvents.signal});
  document.addEventListener('visibilitychange',()=>preparing?.present?.(),{signal:bootEvents.signal});

  const resolveEntry = (id) => BY_ID.get(id) || extra.get(id) || libraryMap.get(id) || null;
  const getEntry = () => current.entry;

  // The main renderer and the verified first mesh have different failure
  // modes. A module outage must not erase an intact, movable exhibit.
  function recoverPreview(intent){
    if(!intent?.pass||!opening.canPreview){intent?.resume(false);return;}
    intent.pass.then(()=>{
      if(preparing===intent)intent.resume(intent.surface?.active?'preview':false);
    });
  }
  function reload(){
    // Save only actual camera edits through the ordinary validated store.
    // The view module can still arrive if the large renderer chunk failed.
    if(!viewer&&SavedViews){
      try{
        const saved=new SavedViews();
        opening.restore(saved);
        saved.flush();
      }catch{ /* storage is optional */ }
    }
    location.reload();
  }

  // ------------------------------------------------------------- panels ----
  const sidebar = buildSidebar({ onSelect: (id) => { select(id); },deferThumbs:!!streamFor(FIGURINES[0].file)||constrainedNetwork() });

  // ------------------------------------------------------------- actions ---
  function toggle(field) {
    if(field==='autoRotate' && (viewer?.cameraLocked||tour))return;
    const entry = getEntry();
    if (!entry) return;
    const s = viewState.get(entry);
    s.view[field] = !s.view[field];
    viewState.touch();
    inspector.applyView();
  }

  let capturing = false;
  function capture(asURL = false) {
    const entry = getEntry();
    if (!entry || capturing || viewer.busy || entry !== viewer.currentEntry || (!viewer.modelRoot?.visible && !viewer.compareRig)) return null;
    if(viewer.pair?.preview){
      toast('左侧定格使用预览画质。请切回该件，高清就绪后点「更新定格」。','warn');
      return null;
    }
    if(viewer.cache.get(entry.id)?.stream){
      toast('当前为预览画质，高清载入后可导出原作细节。','warn');
      return null;
    }
    const complete = () => toast('已导出 PNG 截图', 'ok');
    const failed = err => {
      toast('截图失败：' + (err?.message || err), 'err', 8000);
      return null;
    };
    const name = viewer.currentFilename();
    if (asURL === true) {
      try {
        const url = viewer.capturePNG(2, name);
        complete();
        return url;
      } catch (err) { return failed(err); }
    }
    capturing = true;
    return viewer.downloadPNG(2, name).then(complete, failed)
      .finally(() => { capturing = false; });
  }

  let pairing=null;
  function cancelPairing(){
    if(!pairing)return false;
    pairing.cancelled=true;
    if(pairing.photo)pairing.photo.width=pairing.photo.height=0;
    pairing=null;
    gallery.waitForPair(false);
    return true;
  }
  async function pairWith(peer){
    const entry=getEntry();
    if(!entry?.detail||!viewer?.canInspect||viewer.currentEntry!==entry||pairing)return;
    endGuide();
    if(viewer.busy){toast('请在切换完成后定格。','warn');return;}
    const intent=pairing={};
    let photo;
    try{
      inspector.closeComparison(false);
      const scale=viewer.readCamera().distMul;
      const anchor=following||scale<.85?subject:'full';
      const preview=!!viewer.cache.get(entry.id)?.stream;
      photo=viewer.photograph();
      const reference={entry,photo,scale,preview,subject:anchor};
      if(viewer.pair){
        viewer.pair.replace(reference);
        photo=null;
        gallery.syncInfo(entry);
        viewer.pair.focus();
        toast('已用当前画面更新左侧定格。','ok');
        return;
      }
      intent.photo=photo;
      gallery.waitForPair(true);
      const {pairedView}=await import('./ui/pairedView.js');
      if(pairing!==intent||!viewer.canInspect||viewer.currentEntry!==entry)return;
      pairing=intent.photo=null;
      gallery.waitForPair(false);
      viewer.pair=pairedView({canvas,...reference,close:endPair});
      photo=null;
      // The first live picture remains usable if its partner is still
      // loading or fails. Protect that camera as well as subsequent ones.
      if(!viewState.borrowed){
        viewState.get(entry).camera=viewer.readCamera();
        viewState.borrowCamera(entry);
      }
      gallery.syncInfo(entry);
      viewer.pair.focus();
      await select(peer);
    }catch(error){
      if(intent.cancelled)return;
      toast(error instanceof RangeError?error.message:'无法定格，请稍后重试。','warn');
      console.warn('[pair]',error.message);
    }finally{
      if(photo)photo.width=photo.height=0;
      if(pairing===intent)cancelPairing();
    }
  }
  function endPair(focus=true){
    const pair=viewer?.pair;
    if(!pair)return cancelPairing();
    viewer.pair=null;
    pair.dispose();
    const entry=getEntry();
    if(!following&&viewState.borrowed){
      viewState.returnCamera();
      if(entry&&viewer.currentEntry===entry){
        const previous=viewState.get(entry);
        inspector.sync(previous);
        viewer.applyStoredView(previous);
      }
    }
    gallery.syncInfo(entry);
    if(focus)canvas.focus({preventScroll:true});
    return true;
  }

  function manualOrbit() {
    if ((viewer.camera.userData.exhibit || current.entry?.assetId) && viewer.controls.autoRotate) toggle('autoRotate');
  }
  let tour,guideLoad,beforeGuide,chapter;
  function closeChapter(){
    if(chapter?.preview){
      chapter.preview.panel.close();
      if(!viewer?.currentEntry)$('glGuide').disabled=true;
    }
    chapter=null;
  }
  // Only a deep link requests this module during startup. Moving to another
  // stop reuses the download, including changes before the first mesh arrives.
  function readChapter(entry,part){
    if(!part){closeChapter();return;}
    if(chapter?.entry===entry){
      chapter.part=part;
      chapter.preview?.show(part);
      return;
    }
    closeChapter();
    const token=chapter={entry,part};
    import('./ui/guidedVisit.js').then(({previewChapter})=>{
      if(token!==chapter)return;
      token.preview=previewChapter(entry,(id,k,from)=>{
        if(token===chapter)select(id,k==='full'?{restore:true,overview:true}:{guide:k,from});
      });
      token.preview.show(token.part);
    }).catch(()=>{if(token===chapter)closeChapter();});
  }
  function endGuide(restore=true,focus=false){
    if(guideLoad)closeChapter();
    guideLoad=null;
    $('glGuide').removeAttribute('aria-busy');
    if(!tour&&!beforeGuide)return false;
    const entry=getEntry();
    if(!tour&&entry)cancelCue(entry.id);
    tour?.close();
    tour=null;
    viewState.returnCamera();
    const previous=beforeGuide?.entry===entry?beforeGuide:null;
    beforeGuide=null;
    subject=previous?.subject||'face';
    gallery.showSeries(subject,false);
    gallery.showDetail(entry,previous?.detail||null);
    if(restore&&entry===viewer.currentEntry){
      const state=viewState.get(entry);
      inspector.sync(state);
      viewer.applyStoredView(state);
    }
    if(focus)$('glGuide').focus({preventScroll:true});
    return true;
  }
  async function toggleGuide(framed){
    if(!framed&&chapter){select(chapter.entry.id,{restore:true});return;}
    if(guideLoad)return;
    if(endGuide(true,true))return;
    const entry=getEntry();
    if(!entry?.detail||!viewer?.canInspect||viewer.cameraLocked||viewer.busy||viewer.currentEntry!==entry)return;
    // A detail-page link has already borrowed the work's camera. Keep
    // the frame (and any subsequent drag) while the labels are loading.
    if(framed){
      following=false;
      gallery.showSeries(framed==='full'?'face':framed,false);
      beforeGuide={entry,subject:'face',detail:null};
    }
    const token=guideLoad={framed};
    const trigger=$('glGuide');
    trigger.setAttribute('aria-busy','true');
    try{
      const {guidedVisit}=await import('./ui/guidedVisit.js');
      if(token!==guideLoad||entry!==getEntry()||viewer.busy||viewer.cameraLocked||
         viewer.contextLost||!document.body.classList.contains('mode-gallery'))return;
      if(framed){
        if(!gallery.drawer.hidden||!$('helpModal').hidden)return;
      }else{
        endPair(false);
        endSeries();
        inspector.closeComparison(false);
        gallery.closeSettings();
        beforeGuide={entry,subject,detail:$('glClue').hidden?null:subject};
        viewState.get(entry).camera=viewer.readCamera();
        borrow(entry);
        inspector.sync(viewState.get(entry));
      }
      tour=guidedVisit(viewer,inspect,select,chapter?.preview?.panel);
      chapter=null;
      tour.show(entry,null,framed);
    }catch{
      if(token===guideLoad){
        endGuide();
        toast('导览暂时无法打开，请重试。','warn');
      }
    }finally{
      if(token===guideLoad){
        if(framed&&!tour)endGuide();
        else {guideLoad=null;trigger.removeAttribute('aria-busy');}
      }
    }
  }
  let subject='face', following=false;
  function endSeries(draw=true){
    if(!following)return false;
    following=false;
    if(!viewer.pair)viewState.returnCamera();
    gallery.showSeries(subject,false);
    const entry=getEntry();
    gallery.showDetail(entry,null);
    if(draw&&entry&&viewer.currentEntry===entry){
      const saved=viewState.get(entry);
      inspector.sync(saved);
      viewer.applyStoredView(saved);
    }
    return true;
  }
  function borrow(entry){
    viewState.borrowCamera(entry);
    viewState.get(entry).camera.fov=38;
  }
  function toggleSeries(){
    const entry=getEntry();
    if(!entry?.detail||!viewer?.canInspect||viewer.cameraLocked||viewer.currentEntry!==entry)return;
    endGuide();
    if(endSeries())return;
    following=true;
    borrow(entry);
    inspector.sync(viewState.get(entry));
    inspect(subject);
  }
  // Focus on the hit without adding the surface depth to the zoom distance.
  // The first pass and Three use the very same projection and headroom.
  function focusOn(hit,yaw,unit,height){
    const x=Math.cos(yaw), z=-Math.sin(yaw);
    const side=(hit.point.x*x+hit.point.z*z)/unit;
    return {yaw,targetXMul:x*side,targetZMul:z*side,
      targetYMul:Math.max(.09,Math.min(.91,hit.point.y/height))};
  }
  function cancelCue(id){
    if(chapter?.entry.id===id)closeChapter();
    if(history.state?.formaGuide?.work===id&&location.hash.startsWith('#/gallery?'))
      history.replaceState(null,'');
  }
  function inspect(part, hit) {
    if(!viewer){
      const focus=hit&&focusOn(hit,hit.yaw,1.6,hit.height);
      if(preparing?.surface?.inspect(part,focus)){
        if(hit||history.state?.formaGuide?.part!==part)cancelCue(preparing.id);
        preparing.subject=part;
        preparing.picked=!!hit;
        gallery.showDetail(resolveEntry(preparing.id),hit?null:part);
      }
      return;
    }
    const entry = getEntry();
    const work=entry?.study||entry;
    if (!work?.detail || !viewer.canInspect || viewer.cameraLocked || entry!==viewer.currentEntry) return;
    if(entry.detail){
      if(guideLoad?.framed)endGuide(false);
      if(part==='full')endSeries();
      subject=part==='full'?'face':part;
      gallery.showSeries(subject,following);
      gallery.showDetail(entry,hit ? null : part);
    }
    manualOrbit();
    const view = galleryView(work,part,viewer);
    if(hit)Object.assign(view,focusOn(hit,viewer.readCamera().yaw,viewer.focusUnit,viewer.modelHeight));
    viewer.applyViewAngle(false, view, !!entry.detail&&!hit&&part!=='full');
    if(!hit)viewer.pair?.align(part,viewer.readCamera().distMul);
    viewer.onStateChange();
  }
  canvas.addEventListener('dblclick', e => {
    const hit=viewer?viewer.pickExhibit(e.clientX,e.clientY):preparing?.surface?.pick(e.clientX,e.clientY);
    if(hit)inspect(hit.point.y>(viewer?.modelHeight??hit.height)*.43?'face':'robe',hit);
  });
  function nudge(yaw, zoom) {
    if(!viewer)return preparing?.surface?.nudge(yaw,zoom);
    if (!viewer?.canInspect || viewer.cameraLocked) return;
    manualOrbit();
    const v = viewer.readCamera();
    viewer.applyViewAngle(false, {...v, yaw:v.yaw+yaw, distMul:v.distMul*zoom});
    viewer.onStateChange();
  }

  function resetView() {
    if(!viewer){
      if(preparing?.surface?.active){
        cancelCue(preparing.id);
        preparing.subject=null;
        preparing.picked=false;
        gallery.showDetail(resolveEntry(preparing.id),null);
        preparing.surface.reset();
      }
      return;
    }
    if(viewer?.cameraLocked)return;
    const entry = getEntry();
    if (!entry) return;
    if(tour)return tour.go('full');
    if (viewer.canInspect) return inspect('full');
    const s = viewState.get(entry);
    const best = entry.best || { yaw: 0.42, pitch: 0.2, distMul: 1, targetYMul: 0.5 };
    s.camera = { ...best, targetXMul:0, targetZMul:0, fov: s.camera.fov };
    viewState.touch();
    viewer.applyViewAngle(false, s.camera);
    toast('已回到最佳展示视角', 'ok', 1800);
  }

  function setImmersive(on) {
    const next = on === undefined ? !document.body.classList.contains('mode-immersive') : !!on;
    if(!viewer||(next&&document.body.classList.contains('mode-gallery')&&!current.entry))return;
    if(next){endGuide();endPair(false);inspector?.closeComparison(false);}
    viewer.setImmersive(next);
    chrome.setImmersiveUI(next);
  }

  function step(delta) {
    const entry = getEntry();
    const list = studio?.isActive ? CATALOG : [...FIGURINES, ...libraryMap.values()];
    const id = studio?.isActive ? (entry?.study?.id ?? entry?.id) : viewer?.pending?.id ?? preparing?.id ?? entry?.id ?? gallery?.navigationId;
    const i = id ? list.findIndex((c) => c.id === id) : 0;
    const next = list[((i + delta) % list.length + list.length) % list.length];
    select(next.id);
  }

  // Bind a file choice to the workspace where it started. A late local
  // parse may neither replace a newer selection nor become a Studio upload.
  let localPreview;
  function stopPreview(){
    if(!localPreview)return;
    localPreview.abort();
    localPreview=null;
    if(!viewer?.busy)setProgress(null);
  }
  async function doImport(files,target=importTarget()) {
    if(!target||target!==importTarget())return;
    if(target==='studio'){
      if(studio?.isActive)return studio.core.importFiles([...files]);
      return;
    }
    if(studio?.isActive)return;
    stopPreview();
    const owner=localPreview=new AbortController();
    try{
      if(!await initialized||owner.signal.aborted||!canvas.getClientRects().length||studio?.isActive)return;
      return await importFiles(files, viewer, {signal:owner.signal,onMounted:imported=>{
        extra.set(imported.id, imported);
        sidebar.addImported(imported, (id) => select(id));
        adoptImported(imported);
        // 本地预览条目进 Studio 资源树（明确标注「未上传后端」）
        try { studio?.tree?.setLocalEntries([...extra.values()].map((e) => ({ id: e.id, name: e.name, format: e.format || 'model' }))); } catch { /* ignore */ }
      }});
    }finally{if(localPreview===owner)localPreview=null;}
  }

  const chrome = setupChrome({
    toggleImmersive: () => setImmersive(),
    setImmersive,
    resetView,
    capture,
    step,
    toggle,
    importFiles: doImport,
  });

  // --------------------------------------------------------------- select --
  function updateMeta(entry) {
    const st = viewer?.stats || {};
    const tri = st.tris ?? entry.tris;
    const vtx = st.verts ?? entry.verts;

    $('crumbItem').textContent = entry.name;
    $('objectName').textContent = entry.name;
    $('objectRoman').textContent = entry.sub || '';

    const ord = figurineOrdinal(entry.id);
    const index=ord
      ? `${pad2(ord.index + 1)} / ${pad2(ord.total)}`
      : entry.library ? 'LIBRARY' : entry.group==='demos' ? 'TECHNICAL DEMO' : 'IMPORTED';
    $('objNum').textContent = index;

    $('objectCaption').textContent = [
      tri ? `${formatNumber(tri)} 三角形` : '',
      vtx ? `${formatNumber(vtx)} 顶点` : '',
    ].filter(Boolean).join(' · ');

    $('modelType').textContent = entry.formatLabel
      || (entry.procedural ? FORMAT_LABEL.procedural : null)
      || FORMAT_LABEL[entry.format] || (/\.glb$/i.test(entry.file) ? FORMAT_LABEL.glb : FORMAT_LABEL[st.format]) || '—';
    $('meshCount').textContent = st.meshes == null ? '—' : `${st.meshes} 个网格`;

    $('immName').textContent = entry.name;
    $('immRoman').textContent = entry.sub || '';

    // 观展信息卡：跟随当前展品刷新（同一份真实数据，不做二次估算）
    try { gallery?.syncInfo(entry); } catch { /* 面板尚未构建 */ }
    // AI Studio 的实时面板（材质/几何/贴图）依赖当前载入的模型
    try { studio?.refreshViewerPanels(); } catch { /* 同上 */ }
    $('immIndex').textContent = index;
  }

  // An import is adopted exactly like a catalogue exhibit - same wiring, same
  // per-exhibit parameter persistence - it just lives in its own sidebar group.
  function localPreviewRoute(){
    if(location.hash.startsWith('#/gallery?'))history.replaceState(null,'','#/gallery');
  }

  async function adoptImported(entry) {
    localPreviewRoute();
    endGuide();
    endPair(false);
    endSeries(false);
    current.entry = entry;
    const s = viewState.get(entry);
    inspector.sync(s);
    inspector.setAnimations(viewer.animations, 0);
    sidebar.select(entry.id);
    updateMeta(entry);
    viewer.applyStoredView(s);
    viewState.touch();
  }

  // Restore the first exhibit once after a genuine loss of connectivity.
  // A hidden tab, a later choice or an already-viewable work keeps priority.
  let reconnect,retarget;
  // Distinct links to this work resolve to the same short URL. Back and
  // Forward can then change the history entry without firing hashchange.
  let lastWorkHash;
  window.addEventListener('popstate',()=>{
    if(activePattern()!=='/gallery'||location.hash!==lastWorkHash)return;
    const id=new URLSearchParams(location.hash.split('?')[1]).get('work');
    if(!id||id!==(viewer?.pending||preparing||current.entry)?.id||!BY_ID.get(id)?.detail)return;
    const saved=history.state?.formaGuide;
    select(id,{restore:true,guide:saved?.work===id?saved.part:null});
  });
  function retryOnReturn(id,focus,guide){
    const waiter=reconnect=new AbortController();
    const retry=()=>{
      if(document.hidden||navigator.onLine===false||waiter.signal.aborted)return;
      waiter.abort();
      if(!galleryError.hidden&&document.body.classList.contains('mode-gallery'))
        select(id,{focus,guide,reconnected:true});
    };
    window.addEventListener('online',retry,{signal:waiter.signal});
    document.addEventListener('visibilitychange',retry,{signal:waiter.signal});
  }

  async function select(id, opts = {}) {
    const entry = resolveEntry(id);
    if (!entry) { toast('找不到展品：' + id, 'err'); return false; }
    if (studio?.isActive) {
      return studio.core.selectEntry(entry);
    }

    reconnect?.abort();
    reconnect=null;
    stopPreview();
    cancelPairing();
    if(!entry.detail)endPair(false);
    if (entry.group === 'demos') return navigate(`/studio?demo=${entry.id}`);
    const same=!opts.force&&(viewer?.pending||preparing)?.id===entry.id;
    const part=value=>entry.detail&&['face','robe','side'].includes(value)?value:null;
    let guide=part(opts.guide),focus=guide||part(opts.focus);
    if(same&&!focus&&!opts.restore)return false;
    const stop=history.state?.formaGuide;
    if(guide)endPair(false);
    if(!entry.detail||focus||guideLoad||opts.restore)endGuide();
    if(!same)cancelPreparation();
    galleryError.hidden=true;
    still.hidden=true;

    // Record the requested public exhibit before loading. A completed older
    // request must never overwrite a newer route or selection.
    if(entry.imported||entry.library)localPreviewRoute();
    if (/^#\/gallery(?:\?|$)/.test(location.hash) && BY_ID.has(entry.id)) {
      const query = new URLSearchParams(location.hash.split('?')[1] || '');
      query.set('work', entry.id);
      // A detail link is an entry cue, not a permanent camera setting.
      query.delete('focus');
      query.delete('guide');
      // A weak connection can leave a long gap between normalizing the URL
      // and displaying the requested stop. A reload in that gap must work too.
      const cue=guide?(opts.from?{work:entry.id,part:guide,from:opts.from}:
        stop?.work===entry.id&&stop.part===guide?stop:{work:entry.id,part:guide}):
        tour?.stopFor(entry,opts.visit);
      history.replaceState(cue?{formaGuide:cue}:null, '', '#/gallery?' + query.toString());
      lastWorkHash=location.hash;
    }

    if(same){
      retarget?.(opts.overview?'full':guide,focus);
      return false;
    }
    // The active item already owns the camera, progress element and request.
    // A different pending selection still needs to be cancelled on a return.
    if(!opts.force&&viewer?.galleryActive&&!viewer.pending&&current.entry?.id===entry.id&&
       viewer.currentEntry?.id===entry.id&&viewer.modelRoot?.visible){
      if(focus&&!viewer.cameraLocked){
        subject=focus;
        if(following)inspect(subject);
        else toggleSeries();
        if(guide&&following)toggleGuide(subject);
      }
      return true;
    }

    // Hand the outgoing camera to its own exhibit before switching away.
    if (current.entry && current.entry.id !== entry.id) {
      try { viewState.get(current.entry).camera = viewer.readCamera(); } catch { /* no model yet */ }
      viewState.touch();
    }

    back.hidden=!!current.entry;
    if (!current.entry) { updateMeta(entry);gallery.showDetail(entry,null); }
    else gallery?.setNavigation(entry.id);
    showPreview($('loader'),current.entry?null:entry);
    const preview=$('loader').querySelector('#loadingPreview');
    lastPhoto=preview;
    sidebar.loading(entry.id);
    setProgress(0, '载入 ' + entry.name + '…');
    let bridge;
    // Another link can name a different detail before this very same
    // transfer completes. Keep its bytes and update both viewing stages.
    const follow=(mark,point)=>{
      guide=mark;
      focus=point;
      if(preparing||chapter)readChapter(entry,guide);
      if(preparing){
        preparing.subject=point;
        preparing.picked=false;
        preparing.reframe=!!preparing.surface?.closed;
        if(point)preparing.surface?.inspect(point);
        else preparing.surface?.reset();
        gallery.showDetail(entry,point);
      }else if(bridge){
        bridge.subject=point;
        bridge.picked=false;
        bridge.camera=null;
      }
    };
    retarget=follow;
    try {
      const stream=entry.group==='figurines' ? streamFor(entry.file) : null;
      if(failed&&!(opening.canPreview&&stream?.preview&&entry.display))throw new Error('三维模块不可用');
      let download;
      if(!viewer){
        let advanced=performance.now();
        const intent=preparing={id:entry.id,subject:focus,onPreview(){
          advanced=performance.now();
          // Only the first verified drawing releases the small thumbnails.
          // They should not have to wait for all of Three to arrive.
          if(preparing===intent)sidebar.select(entry.id,!navigator.connection?.saveData&&navigator.onLine!==false);
        }};
        // Retain only the current waiter while the shared import is in flight.
        const outcome=new Promise(resolve=>{intent.resume=resolve;});
        // Module imports have no abort signal. Keep navigation available while
        // waiting and offer a reload without throwing away a late success.
        intent.timer=setTimeout(function checkStall(){
          if(preparing!==intent||!contextStatus.hidden)return;
          // Active transfers and the first visible drawing are progress.
          // A late retry banner would move the canvas during a gesture.
          const left=15000-(performance.now()-advanced);
          if(left>0){intent.timer=setTimeout(checkStall,left);return;}
          galleryError.replaceChildren(
            el('div',{},el('strong',{},'三维模块仍在载入'),el('p',{},intent.surface?.active?'可先旋转、缩放或查看细节。':'可以继续等待，或先查看作品集。')),
            el('button',{class:'gl-btn',type:'button',onClick:reload},'重新载入'));
          galleryError.hidden=false;
        },15000);
        if(entry.group==='figurines'){
          const part=stream?.preview;
          if(headStart&&headStart.url!==part?.url)abandon();
          download=intent.download=headStart||prepareDownload(part?.url||entry.file,null,part?.bytes,previewParts);
          headStart=null;
          if(part?.bytes&&entry.display){
            // Offer the retry immediately. The renderer may still be several
            // seconds away or offline. Decode errors keep the regular fallback.
            intent.interrupt=error=>{
              if(preparing!==intent||!previewInterrupted(error))return;
              intent.interrupted=error;
              opening.pause();
              intent.resume(false);
            };
            download.result.catch(intent.interrupt);
            if(focus)gallery.showDetail(entry,focus);
            intent.pass=opening.prepare(intent,stream,canvas,caps,entry,galleryView(entry));
            if(failed)recoverPreview(intent);
          }
          else opening.begin();
          download.watch(fraction=>{
            if(intent!==preparing||fraction<=0)return;
            advanced=performance.now();
            opening.progress(fraction);
            if(fraction===1&&!download?.decoded&&navigator.onLine!==false)sidebar.loadThumbs();
            const pct=fraction===1?100:Math.min(99,Math.round(100*fraction));
            setProgress(pct,pct>=100?'正在准备 '+entry.name+'…':'正在载入 '+entry.name+' · '+pct+'%');
          });
        }else opening.begin();
        if(guide)readChapter(entry,guide);
        const ok=await outcome;
        if(intent!==preparing)return false;
        clearTimeout(intent.timer);
        galleryError.hidden=true;
        if(ok==='preview'){
          sidebar.loadThumbs();
          galleryError.replaceChildren(
            el('div',{},el('strong',{},'高清渲染暂不可用'),el('p',{},'速览中仍可旋转、缩放或切换作品。')),
            el('button',{class:'gl-btn',type:'button',onClick:reload},'重新载入'));
          galleryError.hidden=false;
          return false;
        }
        if(!ok){
          cancelPreparation();
          throw intent.interrupted||new Error('三维模块不可用');
        }
        bridge=intent.bridge;
        if(bridge){
          bridge.subject=intent.subject;
          bridge.picked=intent.picked;
          if(intent.reframe)bridge.camera=null;
        }
        preparing=null;
      }
      if (!await viewer.showEntry(entry, {...opts,stream,download,fromOrbit:!!bridge})) return false;
    } catch (err) {
      if (err && err.stale) return false;
      const info = describeError(err);
      console.error('[showEntry]', info.detail || err);
      if(/^#\/gallery(?:\?|$)/.test(location.hash)){
        const previous=current.entry;
        const hasPrevious=previous&&['figurines','library','imported'].includes(previous.group)&&viewer.modelRoot?.visible;
        if(hasPrevious){
          gallery?.setNavigation(previous.id);
          const query=new URLSearchParams(location.hash.split('?')[1]||'');
          if(previous.imported||previous.library)localPreviewRoute();
          else{
            query.set('work',previous.id);
            const cue=tour?.stopFor(previous);
            history.replaceState(cue?{formaGuide:cue}:null,'','#/gallery?'+query.toString());
            lastWorkHash=location.hash;
          }
        }else{
          current.entry=null;
          if(viewer){
            viewer.currentEntry=null;viewer.stats=null;
            if(viewer.modelRoot)viewer.modelRoot.visible=false;
          }
          closeChapter();
          gallery.showDetail(null,null);
          sidebar.select(null,!!viewer);
          updateMeta({id:'',name:'展品未载入',formatLabel:'—'});
          $('objNum').textContent='—';$('immIndex').textContent='—';
          gallery?.setNavigation(entry.id);
          if(entry.group==='figurines'){
            // Reuse the same picture on failure. An illustration is never a selected 3D model.
            still.replaceChildren(el('span',{},entry.name+' · 静态图录'));
            if(preview?.querySelector('img')?.naturalWidth)still.prepend(preview);
            else showPreview(still,entry,true);
            still.hidden=false;
          }
        }
        const offline=!failed&&entry.group==='figurines'&&navigator.onLine===false&&
          previewInterrupted(err)&&!err.cause?.status;
        const automatic=offline&&!hasPrevious&&!opts.reconnected;
        if(automatic)retryOnReturn(entry.id,focus,guide);
        const reason=offline?'网络已断开。':err?.name==='TimeoutError'?'下载超时。':
          err?.name==='PreviewNetworkError'?'展品连接暂不可用。':err?.name==='CatalogueMismatch'?'文件校验未通过。':'';
        const action=hasPrevious?
          `当前仍展示${previous.name}。可重试，或选择其他作品。`:'请重试或选择其他作品。';
        galleryError.replaceChildren(
          el('div',{},el('strong',{},failed?'三维模块未能载入':`${entry.name}未能载入`),
            el('p',{},automatic?'已断网，联网后自动重试一次。':reason+action)),
          failed?el('button',{class:'gl-btn',type:'button',onClick:()=>location.reload()},'重新载入'):
            el('button',{class:'gl-btn',type:'button',onClick:()=>select(entry.id,{focus,guide,visit:opts.visit})},'重试加载'));
        galleryError.hidden=false;
      }else toast(info.message, 'err', 9000);
      setProgress(null);
      return false;
    }finally{
      if(retarget===follow)retarget=null;
      if(!preparing&&!viewer?.pending)sidebar.loading(null);
      if(bridge){
        if(viewer?.currentEntry!==entry)bridge.remove();
        else if(viewer.firstPaint)viewer.firstPaint.ready.then(()=>viewer.currentEntry===entry?bridge.retire():bridge.remove());
        else bridge.retire();
      }
    }
    setProgress(null);

    viewState.returnCamera();
    current.entry = entry;
    if(focus){
      // Follow the visitor's last explicit part, including a reset during
      // the first pass. Never re-aim after a gesture on the chapter view.
      subject=bridge?bridge.subject:focus;
      following=!!subject&&(!guide||(guide===subject&&!bridge?.picked));
    }
    const overview=guide==='full'&&chapter?.entry===entry;
    if((tour||following||viewer.pair||overview) && entry.detail)borrow(entry);
    else {following=false;subject=bridge?.subject||'face';}
    gallery.showSeries(subject,following);
    gallery.showDetail(entry,bridge?.picked?null:bridge?.subject||null);
    if(viewer.contextLost)viewer.onContextChange('lost');
    const s = viewState.get(entry);
    if(bridge?.camera)Object.assign(s.camera,bridge.camera);
    inspector.sync(s);
    inspector.setAnimations(viewer.animations, 0);
    sidebar.select(entry.id);
    updateMeta(entry);
    if(tour)tour.show(entry,opts.visit);
    else if(viewer.pair)inspect(viewer.pair.subject);
    else if((following||overview)&&!bridge?.camera)inspect(overview?'full':subject);
    else if(bridge?.camera&&bridge.fitOnResize)viewer.applyViewAngle(false,s.camera,true);
    else viewer.applyStoredView(s);
    if(overview||(guide&&following&&subject===guide&&!bridge?.picked))toggleGuide(guide);
    else if(!tour)cancelCue(entry.id);
    // Cached works can mount while the hidden Home link still owns focus.
    // Respect a control the visitor chose during an actual download.
    if(focus&&(document.activeElement===document.body||document.activeElement?.closest('.cur-detail')))
      canvas.focus({preventScroll:true});
    viewState.touch();

    // Legacy V3 uses a bare exhibit hash; V5 keeps the Gallery route above.
    if (!entry.imported && !document.getElementById('v5Outlet')) {
      try { history.replaceState(null, '', '#' + entry.id); } catch { /* file:// may refuse */ }
    }
    resolveReady?.(true);
    return true;
  }

  // ------------------------------------------------------------ Gallery --
  // Gallery 观展模式：右栏策展化 + 高级控制台抽屉 + 隐藏生产工具。
  gallery = buildGalleryMode({
    canvas, getViewer:()=>viewer, capture, resetView, inspect:part=>tour?tour.go(part):inspect(part), nudge,
    restoreLight:()=>inspector?.restoreLight(true),toggleSeries,toggleGuide,pairWith,
    // Gallery 的辅助信息栏折叠走同一套布局系统（状态按模式分别保存）
    onToggleRail: async () => {
      if(!layout)await layoutReady.catch(()=>{});
      if(!layout||!document.body.classList.contains('mode-gallery'))return;
      const fromRailButton = ['glRailToggle', 'glRailRestore'].includes(document.activeElement.id);
      const hidden = layout.toggleRail();
      if (fromRailButton) $(hidden ? 'glRailRestore' : 'glRailToggle')?.focus({ preventScroll: true });
      toast(hidden ? '已收起右侧信息栏' : '已展开右侧信息栏', 'ok', 2000);
    },
  });
  // ------------------------------------------------------------- Studio --
  // V5 之前挂在右栏顶部的「AI 管线」折叠面板已由 Studio 的五个区域取代，
  // 这里不再构建，保证生产入口只有一个。
  function setMode(mode) {
    const next = mode === 'pipeline' ? 'studio' : 'gallery';
    if (IS_SHOWCASE && next === 'studio') { navigate('/studio'); return next; }
    local?.appState.setMode(next === 'studio' ? 'pipeline' : 'gallery');
    if (next === 'studio') {
      stopPreview();
      endGuide();
      gallery.leave();
      studio?.enter();
    } else {
      studio?.leave();
      gallery.enter();
      if (current.entry) gallery.syncInfo(current.entry);
    }
    return next;
  }

  // ------------------------------------------------------------ shortcuts --
  const KEYS = {
    r: () => resetView(),
    p: () => capture(),
    g: () => toggle('grid'),
    t: () => toggle('plinth'),
    w: () => toggle('wireframe'),
    h: () => $('helpBtn').click(),
    f: () => chrome.toggleFullscreen(),
    i: () => setImmersive(),
    arrowleft: () => step(-1),
    arrowright: () => step(1),
  };

  window.addEventListener('keydown', (e) => {
    if(e.defaultPrevented || !canvas.getClientRects().length) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (!$('helpModal').hidden) { e.preventDefault(); $('helpClose').click(); return; }
      if (document.body.classList.contains('mode-immersive')) { setImmersive(false); return; }
      if (inspector?.closeComparison()) return;
      if (gallery?.closeSettings()) return;
      if(chapter&&preparing){select(preparing.id,{restore:true});return;}
      if (endGuide(true,true)) return;
      if (endPair()) return;
      if (!viewer?.cameraLocked && endSeries()) return;
      if ($('inspector').classList.contains('open')) { $('inspector').classList.remove('open'); $('shade').hidden = true; }
      return;
    }
    if (!$('helpModal').hidden || (studio?.isActive&&studio.core.state.selectionStatus!=='ready')) return;
    if (e.target.closest?.('#immDock, #immStrip') && ['ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      step(e.key==='ArrowLeft'?-1:1);
      return;
    }
    if (e.target === canvas && (viewer?.canInspect||preparing?.surface?.active)) {
      const offsets = {a:[-.2,1], d:[.2,1], '+':[0,.82], '=':[0,.82], '-':[0,1/.82]};
      const delta = offsets[e.key.toLowerCase()];
      if (delta) { e.preventDefault(); nudge(...delta); return; }
    }
    if(e.target?.closest('input,select,textarea,button,a,summary,[contenteditable]:not([contenteditable="false"]),[role="tab"],[role="slider"],[role="button"]')) return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      toggle('autoRotate');
      return;
    }
    const fn = KEYS[(e.key || '').toLowerCase()];
    if (fn) { e.preventDefault(); fn(); }
  });

  // Flush pending writes before the tab goes away, so nothing is lost.
  window.addEventListener('pagehide', () => viewState?.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) viewState?.flush(); });

  // ------------------------------------------------------------- startup ---
  const hash = (location.hash || '').replace(/^#/, '');
  const requested = caps.params.get('entry') || hash;
  const first = (requested && resolveEntry(requested)) || FIGURINES[0];


  let ready = new Promise((r) => { resolveReady = r; });

  if (caps.params.has('test')) {
    $('engineLabel').textContent = `本地运行 · TEST · ${caps.renderer ? caps.renderer.slice(0, 46) : 'unknown GPU'}`;
  } else if (caps.software) {
    $('engineLabel').textContent = '本地运行 · 软件渲染模式';
  }

  // 视角预设（右栏「相机与环境」分组）：正/右/背/左/顶
  $('viewPresets')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-yaw]');
    if (!b || viewer?.cameraLocked) return;
    manualOrbit();
    const frontYaw = (getEntry()?.group === 'figurines' || getEntry()?.study) ? getEntry().best.yaw * 180 / Math.PI : 0;
    viewer.setViewPreset(frontYaw + Number(b.dataset.yaw), Number(b.dataset.pitch));
  });

  // --------------------------------------------------------- V5 shell ------
  // #app 作为常驻的「展厅图层」直接移入外壳；路由切换只改 hidden，
  // canvas 永不 detach，WebGL 上下文不会被回收。
  const existingApp = document.getElementById('app');
  const legacyBrand=document.querySelector('#sidebar .brand');
  if(legacyBrand)legacyBrand.replaceChildren(createBrand({size:'small',lockup:'wordmark'}));
  // 展厅层初始隐藏：路由首次激活 gallery 时由 router 显示。
  // 不隐藏的话，首帧 #app（未入 router 缓存）会盖住首页。
  existingApp.hidden = true;

  // Gallery / Studio 是「模式」而非一次性页面：实例只构建一次并复用，
  // 否则 ?work=<id> 这类不同 cacheKey 会各自再建一份观展面板（重复 DOM）。
  // A local entry can contain the original filename. Keep the choice in
  // this document, outside history, copied links and the persisted view store.
  let previewFromTree;
  const galleryLayer = {
    node: existingApp,
    enter: ({ query }) => {
      if (studio) studio.leave();
      if(!viewer&&!failed&&!resolveReady)ready=new Promise(r=>{resolveReady=r;});
      // Move the controls into their final, mostly hidden mobile containers
      // before any layout measurements. Avoid laying out the full editor.
      gallery.enter();
      if (!studio) layout?.setMode('gallery');
      if (BY_ID.get(query?.work)?.group === 'demos') {
        navigate('/studio?demo=' + query.work, {replace:true}); return;
      }
      const localChoice=query?.preview==='local'&&previewFromTree;
      previewFromTree=null;
      const want = localChoice || query?.work || (current.entry?.group === 'figurines' || current.entry?.group === 'library' ? current.entry.id : first.id);
      if (resolveEntry(want)) {
        // A shared chapter takes precedence over this tab's reading position.
        const stop=history.state?.formaGuide;
        const resume=stop&&stop.work===want&&!localChoice&&!query.focus?stop.part:null;
        select(want,{focus:query?.focus,guide:query?.guide??resume});
      } else {
        const fallback=current.entry?.group==='figurines'?current.entry:FIGURINES[0];
        select(fallback.id);
        galleryError.replaceChildren(
          el('div',{},el('strong',{},'找不到这件作品'),el('p',{},'此链接中的作品不在当前图录中，可继续浏览其他作品。')),
          el('button',{class:'gl-btn',type:'button',onClick:()=>navigate('/works')},'查看五件作品'));
        galleryError.hidden=false;
      }
      if (current.entry) gallery.syncInfo(current.entry);
    },
    leave: next => {
      reconnect?.abort();
      reconnect=null;
      stopPreview();
      const work=next?.path.startsWith('/work/')&&BY_ID.get(next.params.id);
      leaveExhibit(work?streamFor(work.file):null,()=>{
        if(preparing){
          opening.pause();
          cancelPreparation();
          setProgress(null);
        }
        if(!viewer)previewParts.clear();
        viewer?.cancelPending();
      });
      sidebar.loading(null);
      closeChapter();
      endGuide();
      endPair(false);
      endSeries();
      inspector?.release();
      if(viewer?.immersive)setImmersive(false);
      gallery.leave();
    },
    // 从隐藏恢复显示：canvas 在 hidden 期间尺寸为 0，需重算并补帧
    refresh: () => {
      if(!viewer||IS_SHOWCASE)return; // setMode already schedules a single resize and draw.
      try { window.dispatchEvent(new Event('resize')); viewer.render(); } catch { /* ignore */ }
    },
  };

  // AI Studio：独立工作区（左右Tool容器 + 底部任务 Dock）。
  // 与 Gallery 共用常驻的 3D 图层，进入时只切换模式与面板，不重建 Viewer。
  const studioLayer = {
    node: existingApp,
    beforeLeave:()=>{
      const ok=studio?.core?.canLeave()??true;
      if(!ok)previewFromTree=null;
      return ok;
    },
    leave:()=>{inspector?.release();studio?.leave();},
    enter: ({query}) => {
      gallery.leave();
      studio?.enter(BY_ID.get(query?.demo)?.group === 'demos' ? BY_ID.get(query.demo) : null);
    },
    refresh: () => {
      try { window.dispatchEvent(new Event('resize')); viewer.render(); } catch { /* ignore */ }
      studio?.refreshViewerPanels();
    },
  };

  onNavigate(({pattern})=>{
    if(pattern!=='/gallery'){
      abandon();
      if(viewer)sidebar.loadThumbs();
      galleryError.hidden=true;
      still.hidden=true;still.replaceChildren();
      resolveReady?.(true);
      if(!viewer)resolveReady=null;
    }
  });

  // The route owns its DOM immediately. Only the active intent may hand
  // its transfer to the viewer once the real renderer and lighting arrive.
  function initialize([{Viewer},{ViewState},{startStudio},{buildInspector},room],stage,prepared){
    prepared?.takeStage();
    viewer = prepared || new Viewer(canvas, caps, room, previewParts,stage);
    if(galleryStart&&compactRoom)viewer.primeExhibit();
    viewState = new ViewState();
    opening.restore(viewState);
    viewer.onContextChange=onContextChange;
    viewer.onPreviewTransferred=sidebar.loadThumbs;
    viewer.controls.addEventListener('start', manualOrbit);
    inspector = buildInspector({
      viewer, viewState, getEntry, inspect, capture, endGuide,endSeries,endPair,resetView,
      onView: (state) => chrome.syncView(state),
      showCanvas: () => {
        if (matchMedia('(max-width:767px), (max-height:650px)').matches || (studio?.isActive && matchMedia('(max-width:980px)').matches)) {
          if (studio?.isActive) {
            studio.toolbar.closePanels();
            $('workspace').scrollTop=0;
          }
          // Compact Gallery keeps a live canvas above or beside the drawer.
          // Recall and lighting comparisons can stay at the current control.
          window.scrollTo({top:0,behavior:'instant'});
        }
      },
    });
    // Camera moves are persisted to the *current* exhibit only.
    viewer.onStateChange = () => {
      if (!current.entry) return;
      try {
        const camera=viewer.readCamera();
        viewState.get(current.entry).camera=camera;
        inspector.syncLens(camera);
      } catch { /* ignore */ }
      viewState.touch();
    };
    // AI Studio 是独立的工作区（顶部工具条 / 左侧资源树 / 中央视口 / 右侧 Lab 坞 /
    // 底部任务 Dock），与 Gallery 共用同一个 Viewer 与同一份 DOM，不重复初始化 WebGL。
    local = startStudio?.({
      viewer, layout, sidebar, libraryMap, select,
      onSelection: (entry) => {
        const previous = current.entry;
        current.entry = entry; sidebar.select(entry.id);
        if (location.hash.startsWith('#/studio')) history.replaceState(null, '', entry.group === 'demos' ? '#/studio?demo=' + entry.id : '#/studio');
        const s = viewState.get(entry);
        if (entry.assetId && previous?.assetId === entry.assetId && previous.id !== entry.id) {
          const old = viewState.get(previous);
          // Camera and lights follow a version switch. Never copy a material
          // override or draft between versions.
          for (const key of ['camera','light','env','post','view']) s[key] = {...old[key]};
          s.material.envIntensity = old.material.envIntensity;
          viewState.touch();
        }
        s.material.mode = 'original';
        inspector.sync(s);
        viewer.applyStoredView(s);
        updateMeta(entry); inspector.setAnimations(viewer.animations, 0);
      },
      // 本地预览条目（拖进来但还没上传到后端）——在资源树里单列，不与后端资产混淆
      getLocalEntries: () => [...extra.values()].map((e) => ({ id: e.id, name: e.name, format: e.format || 'model' })),
      onPreview: id => {
        if(!studio?.isActive||!extra.has(id)&&!libraryMap.has(id))return;
        previewFromTree=id;
        navigate('/gallery?preview=local');
      },
    });
    studio = local?.ui;
    if(document.body.classList.contains('mode-gallery'))studio?.leave();
    // Automation surface. Everything the test harness needs to assert real
    // rendering happens against this object - no mocking, no shortcuts.
    window.__FORMA = {
      version: '3.0.0',
      caps,
      viewer,
      viewState,
      appState: local?.appState,
      catalog: CATALOG.map((c) => ({ id: c.id, name: c.name, group: c.group, file: c.file })),
      ready,
      select,
      actions: { toggle, capture: () => capture(true), resetView, setImmersive, step, importFiles: doImport, viewPreset: (y, p) => viewer.setViewPreset(y, p) },
      get current() { return current.entry; },
      get info() { return viewer.info; },
      renderNow: () => viewer.render(),
      flushState: () => viewState.flush(),
      ...(local?.tools || {studio:{active:false}}),
      // V5 路由（供测试与调试驱动页面切换）。
      v5: { navigate, version: 'V5' },
      // 工作区布局（供测试驱动；生产入口是拖拽手柄与工具栏「布局」按钮）
      layout: {
        read: () => layout.read(),
        reset: () => layout.reset(),
        toggleDock: () => studio?.layout.toggleDock(),
        toggleRail: () => layout.toggleRail(),
        reflow: () => studio ? studio.reflow() : layout.reflow(),
        get defaults() { return layout.DEFAULTS; },
        get limits() { return layout.LIMITS; },
      },
      // Gallery 观展模式（供测试驱动；生产入口由路由负责）
      gallery: {
        enter: () => gallery?.enter(),
        leave: () => gallery?.leave(),
        syncInfo: (entry) => gallery?.syncInfo(entry || current.entry),
        get drawerOpen() { return !!(gallery?.drawer && !gallery.drawer.hidden); },
      },
    };
    return true;
  }
  const initialized=modules.then(async modules=>{
    const {Viewer}=modules[0],room=modules[4];
    let stage,prepared;
    if(galleryStart&&compactRoom&&preparing?.surface?.active&&!document.hidden){
      stage=Viewer.prepareStage(caps);
      // Allow the current gesture or a route change to run before capture.
      // Only the selection still active after the yield may hand off a pose.
      await new Promise(resolve=>setTimeout(resolve,0));
      if(room?.userData.exhibitOnly&&preparing?.surface?.active&&!document.hidden){
        // No PMREM generation on a live canvas. Only a complete, verified
        // lighting strip allows us to prepare shaders before the handoff.
        prepared=preparing.surface.prepareRenderer(()=>{
          const next=new Viewer(canvas,caps,room,previewParts,stage,true);
          next.primeExhibit();
          return next;
        });
        if(prepared)await new Promise(resolve=>setTimeout(resolve,0));
      }
    }
    await opening.finish(preparing);
    const gl=canvas.getContext('webgl2');
    // Three queries shader precision during construction, which is null on
    // a lost context. The browser's restore event is the safe hand-off point.
    while(gl?.isContextLost())
      await new Promise(resolve=>canvas.addEventListener('webglcontextrestored',resolve,{once:true}));
    bootEvents.abort();
    return initialize(modules,stage,prepared);
  }).catch(error=>{
    abandon();
    if(!opening.canPreview){
      bootEvents.abort();
      onContextChange('ready');
      opening.stop(preparing);
    }
    console.error('[engine]',error);
    failed=true;
    previewParts.clear();
    resolveReady?.(false);
    ready=Promise.resolve(false);
    return false;
  });

  initialized.then(ok=>{
    if(ok)preparing?.resume(true);
    else recoverPreview(preparing);
  });
  return {galleryLayer,studioLayer,initialized,takePreview,requireEngine:opening.begin,get ready(){return ready;}};
}

// Keep the catalogue usable without creating a GPU context or downloading the editor.
export function start(frame) {
  const {shell,outlet,nav}=buildV5Shell(frame,IS_SHOWCASE);
  if(!shell.isConnected)document.body.append(shell);
  let lead=frame?.lead;
  const params=new URLSearchParams(location.search);
  const initial=BY_ID.get(params.get('entry')) || FIGURINES[0];
  let layers,home;
  function noGraphics(gallery=false){
    const node=el('div');
    return {failed:true,node,enter({query}){
      const entry=gallery&&BY_ID.get(query.work||initial.id);
      node.replaceChildren(cataloguePlate(entry,query));
    }};
  }
  function cataloguePlate(exhibit,query){
    const image=exhibit&&catalogueImage(exhibit.id);
    const node=v5State({
      tone:'warn',title:image?exhibit.name:'当前设备暂时无法显示三维画面',
      desc:image?'浏览器暂时无法显示三维画面。可通过图录阅读作品与三处细节。':
        '可先浏览五件作品的图录与说明，或检查 WebGL 2 和硬件加速设置后重试。',
      actionLabel:'查看五件作品',onAction:()=>navigate('/works'),
    });
    if(image){
      node.classList.add('v5-plate');
      const saved=history.state?.formaGuide;
      const part=query.guide||query.focus||(saved?.work===exhibit.id&&saved.part);
      const suffix=['face','side','robe'].includes(part)?'?read='+part:'';
      const poster=el('img',{src:image,alt:exhibit.name+'全身图录',width:800,height:1000});
      poster.addEventListener('error',()=>poster.remove());
      node.querySelector('.v5-state-icon').replaceWith(poster);
      node.querySelector('.v5-state-title').replaceWith(el('h1',{class:'v5-state-title'},exhibit.name));
      node.querySelector('button').before(el('a',{class:'v5-btn v5-btn-gold',href:'#/work/'+exhibit.id+suffix},'阅读这件作品 ↗'));
    }
    return node;
  }

  async function layer(key,query) {
    home?.leave();
    if(!layers){
      const canvas=$('stage');
      const caps=canvas&&detectCapabilities(canvas);
      if(!caps?.webgl2)return noGraphics(key==='galleryLayer');
      const exhibit=key==='galleryLayer'&&BY_ID.get(query.work||initial.id);
      layers=boot(canvas,caps,streamFor(exhibit?.file)?.preview);
    }
    // The local library is indexed by Studio. Public catalogue entries are
    // already known and the visitor can select them throughout the first load.
    if(key==='studioLayer'||(!IS_SHOWCASE&&query.work?.startsWith('lib:'))){
      layers.requireEngine();
      const status=$('bootStatus');
      status.replaceChildren(el('span',{},'FORMA · 正在准备三维视图…'),el('a',{href:'#/works'},'返回作品集'));
      status.hidden=false;
      if(!await layers.initialized)return noGraphics();
    }
    return layers[key];
  }
  registerRoute('/',()=>{
    home=createHomePage(lead,{IS_SHOWCASE,openingMode,slowFirstPage});
    lead=null;
    return home;
  },{title:()=>'琼剧五相 · FORMA 数字展览'});
  registerRoute('/works', () => createCollectionPage({ catalog: CATALOG }), { title: () => 'FORMA · 作品' });

  registerRoute('/gallery', ({query})=>layer('galleryLayer',query), { title: () => 'FORMA V5 · 数字展厅' });

  // Mount the reading and its return link immediately. The 3D viewer
  // remains lazy, so a stalled chunk cannot delay the old page's leave().
  registerRoute('/work/:id',
    ({ params }) => {
      if (BY_ID.get(params.id)?.group === 'demos') {
        navigate('/studio?demo=' + params.id, {replace:true});
        return {node:el('div',{hidden:true})};
      }
      return createWorkPage({ params, catalog: CATALOG, takePreview:src=>layers?.takePreview(src) });
    },
    { title: (p) => `FORMA V5 · ${BY_ID.get(p?.id)?.name || '作品'}` });

  registerRoute('/studio', IS_SHOWCASE
    ? async () => (await import('forma/studio')).createStudioShowcase()
    : ({query})=>layer('studioLayer',query), { title: () => IS_SHOWCASE ? 'FORMA V5 · Studio 功能与实录' : 'FORMA V5 · AI Studio' });

  setNotFound(() => v5State({
    tone: 'empty',
    title: '页面不存在',
    desc: '这个链接可能已失效。可从展览首页重新选择作品。',
    actionLabel: '返回首页',
    onAction: () => navigate('/'),
  }));

  // 兼容 V3 时代的分享链接（#sheng 等单段锚点）：重定向到展厅并选中该展品。
  // 必须最后注册，避免抢占具名路由。
  registerRoute('/:legacyId', ({ params }) => {
    const id = params.legacyId;
    if (BY_ID.has(id)) navigate(BY_ID.get(id).group === 'demos' ? `/studio?demo=${id}` : `/gallery?work=${encodeURIComponent(id)}`, { replace: true });
    else navigate('/', { replace: true });
    return { node: el('div', { hidden: true }) }; // 立即被重定向，节点只是占位
  });

  if(params.has('entry')&&!location.hash){
    const id=IS_SHOWCASE&&params.get('entry')||initial.id;
    location.replace('#/gallery?work='+encodeURIComponent(id));
  }
  onNavigate(({pattern})=>{
    window.__FORMA??={
      version:'3.0.0',v5:{navigate,version:'V5'},ready:Promise.resolve(true),
      studio:{get active(){return document.body.classList.contains('mode-studio');}},
    };
    // Gallery can appear before the renderer, including after a mobile reload.
    // Do not resolve the shell's readiness ahead of the real selection.
    if(pattern==='/gallery'&&layers&&!window.__FORMA.viewer)window.__FORMA.ready=layers.ready;
    $('bootStatus').hidden=true;
    clearToasts();
    syncNavActive(nav,pattern);
    if(pattern!=='/gallery'&&(pattern!=='/studio'||IS_SHOWCASE))document.body.classList.remove('mode-gallery','mode-studio');
  });
  startRouter({outlet,resolve(path,query){
    // Use the catalogue's existing missing-work page before mounting
    // Gallery. A broken public link should not download another sculpture.
    if(IS_SHOWCASE&&path==='/gallery'&&query.work&&!BY_ID.has(query.work))
      return '/work/'+encodeURIComponent(query.work);
    return path;
  }});
}
