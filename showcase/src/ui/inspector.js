// Right-hand parameter panel.
//
// Contract: every control shows the value that is ACTUALLY in effect. Nothing is
// cosmetic. V2 displayed metalness 0.05 while the renderer used 1.0 (the glTF
// default when metallicFactor is absent); the fix in the assets plus the baseline
// snapshot in materials/override.js means "effective" is now literally what the
// material holds, so we can read it straight back after applying.
import { el, $, bindRange, bindCheck, bindDivider, setSegActive, onSeg, toast } from '../utils/dom.js';
import { baseFor, DEFAULT_STATE, observationKey } from '../state/viewState.js';
import { anglesOf } from '../lighting/studio.js';
import { MATERIAL_PRESETS } from '../materials/override.js';

const MAT_LABEL = { exhibit: '展陈表面', original: '原始贴图', ceramic: '陶瓷', matte: '哑光', metal: '金属', custom: '自定义' };

const hex2 = (v) => (v >= 0 ? v.toFixed(2) : '0.00');
const deg = (v) => Math.round(v) + '°';

/**
 * @param {{viewer, viewState, getEntry: () => object, onView: (state) => void}} ctx
 */
export function buildInspector(ctx) {
  const { viewer, viewState, getEntry } = ctx;
  const st = () => viewState.get(getEntry());
  const save = () => viewState.touch();
  const ui = {};

  // ------------------------------------------------------------- material --
  const picker=$('colorPicker'),hex=$('colorValue'),resetColor=$('colorPickerReset');
  let referenceColor;
  function toCustom() {
    const s = st();
    if (s.material.mode === 'custom') return;
    const actual=viewer.readMaterial();
    if(actual){
      for(const key of ['color','metalness','roughness']){
        if(actual[key]!=null)s.material[key]=actual[key];
      }
    }
    s.material.mode = 'custom';
  }

  function applyMaterial(edited=false) {
    const s = st();
    let res = viewer.applyMaterial(s.material) || {};
    const profile=getEntry()?.display;
    // Only the single-material exhibition pieces have a calibrated finish.
    // Returning all three fields to that finish restores the actual preset.
    if(edited&&profile&&s.material.mode==='custom'&&s.material.roughness===profile.finish&&
       s.material.metalness===res.sourceMetalness&&s.material.color===res.sourceColor){
      s.material.mode='exhibit';
      res=viewer.applyMaterial(s.material);
    }
    const eff = res.effective || viewer.readMaterial() || {};
    const custom=s.material.mode==='custom'&&profile;
    ui.metalness.reference(custom?res.sourceMetalness:null);
    ui.roughness.reference(custom?custom.finish:null);
    if (typeof eff.metalness === 'number') ui.metalness?.set(eff.metalness);
    if (typeof eff.roughness === 'number') ui.roughness?.set(eff.roughness);
    ui.envIntensity?.set(s.material.envIntensity);
    if(eff.color){picker.value=eff.color;hex.value=eff.color.toUpperCase();}
    referenceColor=custom&&res.sourceColor;
    resetColor.hidden=!referenceColor||picker.value===referenceColor;
    if(!resetColor.hidden){
      resetColor.title='仅还原基色至 '+referenceColor.toUpperCase();
      resetColor.setAttribute('aria-label',resetColor.title);
    }
    $('materialModes').querySelector('[data-mode="exhibit"]').hidden=!getEntry()?.display;
    setSegActive($('materialModes'), s.material.mode);
    $('matTag').textContent = MAT_LABEL[s.material.mode] || s.material.mode;
    $('matTag').classList.toggle('is-adjusted',s.material.mode==='custom');
    const hint = $('materialHint');
    hint.textContent = s.material.mode === 'original' ? '使用模型原始材质参数。'
      : s.material.mode==='exhibit'?'沿用原作贴图和金属度，只调整粗糙度。'
      : res.hasMap?'基色与贴图相乘，白色保留原图色彩。':'使用当前基色与表面参数。';
    hint.classList.toggle('on', s.material.mode !== 'original');
  }

  onSeg($('materialModes'), (mode) => {
    const s = st();
    if(mode==='exhibit'){
      if(!getEntry()?.display)return;
      s.material.roughness=getEntry().display.finish;
    }
    s.material.mode = mode;
    const p = MATERIAL_PRESETS[mode];
    if (p) {
      // Seed the sliders with the preset's true numbers so they stay honest.
      s.material.metalness = p.metalness;
      s.material.roughness = p.roughness;
      // The exhibition lamps and reflection are independent of the surface.
      // A fresh preset must not resurrect a hidden tint from a previous edit.
      if(getEntry()?.display)s.material.color='#'+p.color.toString(16).padStart(6,'0');
      else if(!locks.light)s.material.envIntensity = p.envMapIntensity;
    }
    applyMaterial();
    if(getEntry()?.display&&['original','exhibit'].includes(mode)){
      const values=viewer.readMaterial();
      if(values)for(const k of ['color','metalness','roughness'])s.material[k]=values[k];
    }
    save();
    applyLight();
  });

  ui.metalness = bindRange('metalness', 'metalnessValue', (v) => {
    toCustom(); st().material.metalness = v; applyMaterial(true); save();
  }, hex2);
  ui.roughness = bindRange('roughness', 'roughnessValue', (v) => {
    toCustom(); st().material.roughness = v; applyMaterial(true); save();
  }, hex2);
  ui.envIntensity = bindRange('envIntensity', 'envIntensityValue', (v) => {
    st().material.envIntensity = v; save(); applyLight();
  }, hex2);

  function tint(value){
    document.querySelector('#toastWrap .tint-error')?.remove();
    if(value===viewer.readMaterial()?.color){
      hex.value=value.toUpperCase();
      return;
    }
    toCustom();
    st().material.color=value;
    applyMaterial(true);
    save();
  }
  picker.addEventListener('input',()=>tint(picker.value));
  hex.addEventListener('change',()=>{
    const match=/^#?([0-9a-f]{6})$/i.exec(hex.value.trim());
    if(match)tint('#'+match[1].toLowerCase());
    else{
      hex.value=picker.value.toUpperCase();
      document.querySelector('#toastWrap .tint-error')?.remove();
      toast('请输入六位十六进制色号，如 #BD8754。已保留原基色。','warn tint-error',2600);
    }
  });
  hex.addEventListener('keydown',event=>{
    if(event.isComposing||!['Escape','Enter'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();
    if(event.key==='Escape')hex.value=picker.value.toUpperCase();
    hex.blur();
  });
  resetColor.addEventListener('click',()=>{
    if(!referenceColor||resetColor.hidden)return;
    tint(referenceColor);
    hex.focus({preventScroll:true});
  });

  // ---------------------------------------------------------------- light --
  function effectiveLight(s) { return sweep ? {...s.light,...sweep} : s.light; }

  function lightStatus(s){
    ui.shadowOpacity.visible(s.light.shadow&&s.view.shadowCatcher);
    const keys=['azimuth','elevation','key','fill','rim',...Object.keys(fineLights),
      'envIntensity','shadowOpacity','contactAO'];
    const changed=keys.filter(k=>ui[k].changed).length+Number(!s.light.shadow);
    const tag=$('lightTag');
    const mode=$('lightModes').querySelector('.active')?.textContent||s.light.mode;
    const text=mode+(sweep?' · 掠射光':changed?' · 已调 '+changed+' 项':'');
    if(tag.textContent!==text)tag.textContent=text;
    tag.classList.toggle('is-adjusted',!!(changed||sweep));
  }
  function applyLight() {
    const s = st();
    viewer.applyLighting({ ...effectiveLight(s), __envIntensity: s.material.envIntensity });
    lightStatus(s);
    $('lookRake').setAttribute('aria-pressed',String(!!sweep));
    $('rakingLight').textContent=$('lookRake').textContent=sweep?'收回掠射光':'掠射光';
    arrangeSweep();
    if(sweep){
      $('lookBearing').value=sweep.azimuth;
      $('lookDegrees').value=deg(sweep.azimuth);
    }
  }

  function lightPreset(mode){
    if(!getEntry()||locks.light)return;
    sweep=null;
    const s = st();
    const p = viewer.setLightMode(mode) || {};
    s.light.mode = mode;
    if (p.key) {
      s.light.key = p.key.intensity;
      s.light.fill = p.fill.intensity;
      s.light.rim = p.rim.intensity;
      s.light.hemi = p.hemi;
      Object.assign(s.light,viewer.lighting.aim);
      s.light.shadow=true;
      s.light.shadowOpacity=p.shadowOpacity??DEFAULT_STATE.light.shadowOpacity;
      s.light.contactAO=p.contactAO??DEFAULT_STATE.light.contactAO;
    }
    save();
    syncLight(s);
    applyLight();
  }
  onSeg($('lightModes'),lightPreset);
  function restoreLight(curated=false){
    const entry=getEntry();
    if(!entry||locks.light)return;
    const s=st(),defaults=baseFor(entry);
    s.material.envIntensity=defaults.material.envIntensity;
    s.env.exposure=defaults.env.exposure;
    viewer.setExposure(s.env.exposure);
    ui.exposure.set(s.env.exposure);
    ui.envIntensity.set(s.material.envIntensity);
    if(curated){
      s.env.toneMapping=defaults.env.toneMapping;
      viewer.setToneMapping(s.env.toneMapping);
      $('toneMapping').value=s.env.toneMapping;
      ui.exposure.visible(s.env.toneMapping!=='none');
      s.env.background=defaults.env.background;
      viewer.setBackground(s.env.background);
      setSegActive($('envModes'),s.env.background);
    }
    envStatus(s);
    lightPreset(curated ? defaults.light.mode : s.light.mode);
    if(curated)toast('已恢复本件布光、反射、色调、曝光与背景','ok',2400);
  }
  $('restoreLight').addEventListener('click',()=>restoreLight());

  // Raking light is temporary. A deliberate save captures its actual aim,
  // while a navigation or reload leaves the normal illumination intact.
  const compact=matchMedia('(max-width:767px), (max-height:650px)');
  const studioDrawer=matchMedia('(max-width:980px)');
  const compactViewer=()=>compact.matches||(studioDrawer.matches&&document.body.classList.contains('mode-studio'));
  const sweepControl=$('lookSweep');
  const endSweep=el('button',{type:'button',id:'lookEnd',onclick:()=>graze()},'收回');
  function rail() {
    const studio=document.body.classList.contains('mode-studio');
    return document.querySelector(studio?'#studioToolbar .st-identity':'#workspace .topbar');
  }
  function arrangeSweep(){
    const above=!!sweep&&compactViewer()&&!comparison&&!viewer.compareRig&&!locks.light;
    if(above){
      const parent=rail();
      if(parent && parent!==sweepControl.parentElement)parent.prepend(sweepControl);
      if(endSweep.parentElement!==sweepControl)sweepControl.append(endSweep);
    }else if(sweepControl.parentElement!==$('lookPanel')){
      endSweep.remove();
      $('lookPlans').before(sweepControl);
    }
    sweepControl.classList.toggle('look-bar',above);
    sweepControl.hidden=!sweep;
  }
  compact.addEventListener('change',arrangeSweep);
  studioDrawer.addEventListener('change',arrangeSweep);
  function graze(){
    if(!st()||locks.light)return;
    ctx.endPair(false);
    if(sweep)sweep=null;
    else {
      // Start near the camera's left edge; stay put while orbiting.
      const side=viewer.readCamera().yaw*180/Math.PI-90-76;
      sweep={azimuth:Math.round((side+540)%360-180),elevation:9};
    }
    syncLight(st());
    applyLight();
    if(compactViewer()&&!comparison&&!viewer.compareRig){
      ctx.showCanvas();
      (sweep?$('lookBearing'):viewer.canvas).focus({preventScroll:true});
    }
  }
  $('rakingLight').addEventListener('click',graze);
  $('lookRake').addEventListener('click',graze);
  $('lookBearing').addEventListener('input',e=>{
    if(!sweep||locks.light)return;
    sweep.azimuth=e.target.valueAsNumber;
    syncLight(st());applyLight();
  });

  function syncLight(s) {
    // Direction resets follow the selected lamp rig, including per-piece
    // gallery defaults. The temporary sweep owns its own two angles.
    // The live aim moves while grazing. A single-field reset always uses
    // the selected preset, even after sweeping or recalling a look.
    const {preset:p}=viewer.lighting;
    const defaults={...anglesOf(p),key:p.key.intensity,fill:p.fill.intensity,rim:p.rim.intensity,hemi:p.hemi,
      shadowOpacity:p.shadowOpacity??DEFAULT_STATE.light.shadowOpacity,contactAO:p.contactAO??DEFAULT_STATE.light.contactAO};
    for(const [key,v] of Object.entries(defaults))
      ui[key].reference(sweep&&(key==='azimuth'||key==='elevation')?null:v);
    ui.azimuth.set(effectiveLight(s).azimuth);
    ui.elevation.set(effectiveLight(s).elevation);
    ui.key?.set(s.light.key);
    ui.fill?.set(s.light.fill);
    ui.rim?.set(s.light.rim);
    for(const key of Object.keys(fineLights))ui[key].set(s.light[key]);
    ui.shadowOpacity?.set(s.light.shadowOpacity);
    ui.contactAO?.set(s.light.contactAO);
    ui.shadow?.set(s.light.shadow);
    setSegActive($('lightModes'), s.light.mode);
  }

  ui.azimuth=bindRange('lightAzimuth','lightAzimuthValue',v=>{(sweep||st().light).azimuth=v;if(!sweep)save();applyLight();},deg);
  ui.elevation=bindRange('lightElevation','lightElevationValue',v=>{(sweep||st().light).elevation=v;if(!sweep)save();applyLight();},deg);
  ui.key = bindRange('lightKey', 'lightKeyValue', (v) => { st().light.key = v; save(); applyLight(); }, hex2);
  ui.fill = bindRange('lightFill', 'lightFillValue', (v) => { st().light.fill = v; save(); applyLight(); }, hex2);
  ui.rim = bindRange('lightRim', 'lightRimValue', (v) => { st().light.rim = v; save(); applyLight(); }, hex2);
  const fineLights={fillAzimuth:'lightFillAz',fillElevation:'lightFillEl',rimAzimuth:'lightRimAz',rimElevation:'lightRimEl',hemi:'lightHemi'};
  for(const [key,id] of Object.entries(fineLights)){
    ui[key]=bindRange(id,id+'Value',v=>{
      if(!st()||locks.light)return;
      st().light[key]=v;
      save();applyLight();
    },key==='hemi'?hex2:deg);
  }
  ui.shadowOpacity = bindRange('shadowOpacity', 'shadowOpacityValue', (v) => { st().light.shadowOpacity = v; save(); applyLight(); }, hex2);
  ui.contactAO = bindRange('contactAO', 'contactAOValue', (v) => { st().light.contactAO = v; save(); applyLight(); }, hex2);
  ui.shadow = bindCheck('shadowToggle', (v) => { st().light.shadow = v; save(); applyLight(); });

  // ------------------------------------------------------- camera + env ----
  function envStatus(s){
    const mode=$('envModes').querySelector('.active')?.textContent;
    const tag=$('envTag'),mapping=s.env.toneMapping;
    const tone=mapping==='none'?'无映射':mapping==='aces'?'ACES':'';
    const exposure=mapping!=='none'&&ui.exposure.changed?'×'+hex2(s.env.exposure):'';
    tag.textContent=[mode,deg(s.camera.fov),tone,exposure].filter(Boolean).join(' · ');
    tag.classList.toggle('is-adjusted',!!(tone||exposure||ui.fov.changed));
  }
  onSeg($('envModes'), (mode) => {
    st().env.background = mode;
    viewer.setBackground(mode);
    save();
    setSegActive($('envModes'), mode);
    envStatus(st());
  });

  ui.exposure = bindRange('exposure', 'exposureValue', (v) => { st().env.exposure = v; viewer.setExposure(v); envStatus(st()); save(); }, hex2);
  ui.fov = bindRange('fov', 'fovValue', (v) => { st().camera.fov = v; viewer.setFov(v); envStatus(st()); save(); }, deg);

  $('toneMapping').addEventListener('change', (e) => {
    st().env.toneMapping = e.target.value;
    viewer.setToneMapping(e.target.value);
    ui.exposure.visible(e.target.value!=='none');
    envStatus(st());
    save();
  });

  // ----------------------------------------------------------------- post --
  function applyPost() {
    const s = st();
    viewer.setPost(s.post);
    ui.bloom?.set(s.post.bloom);
    for(const field of [ui.threshold,ui.strength,ui.radius])field.visible(s.post.bloom);
    $('postTag').textContent = s.post.bloom ? `辉光 ${(s.post.strength ?? 0).toFixed(2)}` : '关闭';
  }

  ui.bloom = bindCheck('bloomToggle', (v) => { st().post.bloom = v; save(); applyPost(); });
  ui.threshold = bindRange('bloomThreshold', 'bloomThresholdValue', (v) => { st().post.threshold = v; save(); applyPost(); }, hex2);
  ui.strength = bindRange('bloomStrength', 'bloomStrengthValue', (v) => { st().post.strength = v; save(); applyPost(); }, hex2);
  ui.radius = bindRange('bloomRadius', 'bloomRadiusValue', (v) => { st().post.radius = v; save(); applyPost(); }, hex2);

  // --------------------------------------------------------------- display --
  function applyView() {
    const s = st();
    viewer.setWireframe(s.view.wireframe);
    viewer.setGrid(s.view.grid);
    viewer.setPlinth(s.view.plinth);
    viewer.setShadowCatcher(s.view.shadowCatcher);
    viewer.setAutoRotate(s.view.autoRotate);
    viewer.setAutoRotateSpeed(s.view.autoRotateSpeed);
    ui.wire?.set(s.view.wireframe);
    ui.grid?.set(s.view.grid);
    ui.plinth?.set(s.view.plinth);
    ui.catcher?.set(s.view.shadowCatcher);
    ui.autoRotate?.set(s.view.autoRotate);
    ui.speed?.set(s.view.autoRotateSpeed);
    ui.speed.visible(s.view.autoRotate);
    lightStatus(s);
    ctx.onView?.(s);
  }

  ui.wire = bindCheck('wireframe', (v) => { st().view.wireframe = v; save(); applyView(); });
  ui.grid = bindCheck('gridToggle', (v) => { st().view.grid = v; save(); applyView(); });
  ui.plinth = bindCheck('plinthToggle', (v) => { st().view.plinth = v; save(); applyView(); });
  ui.catcher = bindCheck('shadowCatcherToggle', (v) => { st().view.shadowCatcher = v; save(); applyView(); });
  ui.autoRotate = bindCheck('autorotate', (v) => { st().view.autoRotate = v; save(); applyView(); });
  ui.speed = bindRange('autoRotateSpeed', 'autoRotateSpeedValue', (v) => { st().view.autoRotateSpeed = v; save(); applyView(); }, hex2);

  // ------------------------------------------------------------ animations --
  function setAnimations(list, activeIndex = 0) {
    const panel = $('animationPanel');
    panel.textContent = '';
    panel.closest('details').hidden=!list?.length;
    if (!list || !list.length) {
      panel.className = 'anim-empty';
      panel.textContent = '当前模型无动画。';
      return;
    }
    panel.className = 'anim-clip-wrap';
    for (let i = 0; i < list.length; i++) {
      const name = list[i].name || `Clip ${i + 1}`;
      const b = el('button', { type: 'button', class: i === activeIndex ? 'on' : '' }, name);
      b.addEventListener('click', () => {
        const idx = viewer.playClip(i);
        [...panel.children].forEach((c, n) => c.classList.toggle('on', n === i));
        toast(`播放动画剪辑：${name}（${typeof idx === 'string' ? idx : ''}）`.replace('（）', ''), 'ok', 2600);
      });
      panel.append(b);
    }
    if (list.length > 0) {
      const pause = el('button', { type: 'button' }, '暂停 / 继续');
      pause.addEventListener('click', () => {
        const playing = viewer.toggleAnimation();
        toast(playing ? '动画继续播放' : '动画已暂停', 'ok', 1800);
      });
      panel.append(pause);
    }
  }

  // Observations store a normalized camera and a lighting setup. Nothing in
  // this panel writes model materials or creates backend asset versions.
  const locks={camera:false,light:false};
  const disabled={camera:new Set(),light:new Set()};
  let owner=null,sweep=null,comparison=null;
  // A momentary view, never a recall. Change only the live renderer, at
  // the current camera and resolution. No slot, form value or saved setting
  // is replaced. A locked lighting rig limits the check to the finish.
  const reference=$('glReference');
  let endReference;
  function describeReference(){
    reference.textContent=locks.light?'对照材质':'按住对照';
    reference.title=locks.light?'按住看展陈材质，保留锁定布光':'按住看同机位的展陈光色、材质与背景，松开返回';
    reference.setAttribute('aria-label',reference.title);
  }
  function beginReference(event){
    const entry=getEntry();
    if(endReference||!entry?.detail||entry!==viewer.currentEntry||!viewer.canInspect||viewer.busy||
       viewer.pair||comparison||viewer.compareRig||reference.disabled||$('glDrawer').hidden)return;
    const hold=new AbortController(),options={signal:hold.signal,capture:true};
    const spinning=viewer.controls.autoRotate,finishOnly=locks.light;
    const defaults=baseFor(entry),current=st();
    const same=(values,base)=>Object.keys(base).every(k=>values[k]===base[k]);
    const unchanged=current.material.mode===defaults.material.mode && (finishOnly||
      (same(effectiveLight(current),defaults.light)&&same(current.env,defaults.env)&&
       current.material.envIntensity===defaults.material.envIntensity&&!current.post.bloom));
    const paint=(s,light=s.light)=>{
      if(unchanged)return;
      if(!finishOnly){
        viewer.setToneMapping(s.env.toneMapping);
        viewer.setExposure(s.env.exposure);
        viewer.setBackground(s.env.background);
        viewer.applyLighting({...light,__envIntensity:s.material.envIntensity});
        viewer.setPost(s.post);
      }
      viewer.applyMaterial(s.material);
    };
    const stop=endReference=()=>{
      hold.abort();
      endReference=null;
      reference.setAttribute('aria-pressed','false');
      describeReference();
      if(entry===viewer.currentEntry&&getEntry()===entry){
        paint(st(),effectiveLight(st()));
        if(spinning)viewer.setAutoRotate(true);
      }
    };
    for(const type of ['pointerup','pointercancel','pointerdown','wheel','resize','blur','hashchange','pagehide','input','change'])
      window.addEventListener(type,stop,type==='blur'?{signal:hold.signal}:options);
    document.addEventListener('visibilitychange',stop,options);
    viewer.canvas.addEventListener('webglcontextlost',stop,options);
    reference.addEventListener('lostpointercapture',stop,options);
    reference.addEventListener('blur',stop,options);
    window.addEventListener('keydown',e=>{
      if(e.repeat&&e.key===event.key)return;
      if(e.key==='Escape')e.preventDefault();
      stop();
    },options);
    window.addEventListener('keyup',e=>{if(e.key===event.key)stop();},options);
    reference.setAttribute('aria-pressed','true');
    reference.textContent=unchanged?'当前相同':finishOnly?'展陈材质':'展陈效果';
    if(spinning)viewer.setAutoRotate(false);
    viewer.holdReference(hold.signal);
    try{paint(defaults);}
    catch{stop();toast('暂时无法对照，请稍后重试','warn');}
  }
  reference.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary)return;
    reference.focus({preventScroll:true});
    reference.setPointerCapture(e.pointerId);
    beginReference(e);
  });
  reference.addEventListener('contextmenu',e=>e.preventDefault());
  reference.addEventListener('keydown',e=>{
    if(e.key!==' '&&e.key!=='Enter')return;
    e.preventDefault();
    if(!e.repeat)beginReference(e);
  });
  // A synthesized activation (e.g. a screen reader) can toggle the same view.
  reference.addEventListener('click',e=>{
    if(!e.detail){if(endReference)endReference();else beginReference(e);}
  });
  describeReference();
  const button=(id,label,fn)=>el('button',{id,type:'button',onclick:fn},label);
  const details=el('div',{id:'lookDetail',class:'look-detail',hidden:true,role:'group','aria-label':'展品视角'});
  const focusButtons=['full','face','robe','side'].map(part=>button('study-'+part,'',()=>{
    ctx.inspect(part);
    ctx.showCanvas();
    viewer.canvas.focus({preventScroll:true});
  }));
  details.append(...focusButtons);
  const snapshot=button('lookPNG','导出对照 PNG',()=>ctx.capture());
  snapshot.hidden=true;
  $('lookPanel').prepend(details);
  $('lookPanel').append(snapshot);
  const solo=button('lookReference','A',()=>slide(split.valueAsNumber===100?comparison.previous:100));
  const now=button('lookLive','当前',()=>slide(split.valueAsNumber===0?comparison.previous:0));
  const split=el('input',{type:'range',id:'lookSplit',min:0,max:100,step:1,value:50,'aria-label':'同机位布光分割'});
  const line=el('div',{class:'st-seam',id:'lookSeam',hidden:true,'aria-hidden':true});
  const bar=el('div',{class:'look-bar',id:'lookBar',hidden:true},solo,split,now,
    button('lookClose','结束对比',()=>closeComparison()));
  viewer.canvas.parentElement.append(line);
  split.addEventListener('input',()=>slide(split.valueAsNumber));
  bindDivider(viewer.canvas,line,n=>slide(n*100));

  // One control serves lighting and version comparisons. The seam and
  // slider belong to the normal split and return to precisely that value.
  const gain=el('select',{id:'differenceGain','aria-label':'屏显差异放大倍数'},
    ...[2,8,16].map(n=>el('option',{value:n},n+'×')));
  gain.value='8';
  const delta=button('lookDifference','显示差异',()=>setDifference(!activeDiff,true));
  const normal=button('differenceReturn','',()=>setDifference(false,true));
  normal.setAttribute('aria-label','返回分屏对比');
  normal.title='返回分屏对比';
  const measure=el('div',{class:'look-measure',hidden:true},
    delta,gain,el('p',{id:'differenceKey'},el('span',{},'蓝 · 左更亮'),el('span',{},'金 · 右更亮'),
      el('span',{},'紫 · 色偏'),el('span',{},'灰 · 相同')));
  delta.setAttribute('aria-pressed','false');
  delta.setAttribute('aria-describedby','differenceKey');
  measure.title='按屏幕 RGB 最大通道差放大，灰色底图保留轮廓。颜色不代表真实照度。';
  snapshot.before(measure);
  let activeDiff;
  function setDifference(on,focus=false){
    const range=activeDiff?.range || (comparison?split:$('stSplit'));
    if(on){
      if(!(comparison||viewer.compareRig)||!range||viewer.contextLost)return;
      if(viewer.canvas.width*viewer.canvas.height>viewer.post.differenceLimit){
        toast('画布过大，请缩小窗口后再显示差异。','warn');return;
      }
      if(!activeDiff){
        const seam=comparison?line:$('stSeam');
        const solo=range.parentElement.querySelector('button[aria-pressed=true]');
        solo?.setAttribute('aria-pressed','false');
        activeDiff={range,seam,hidden:seam.hidden,solo};
        range.before(normal);
        range.hidden=seam.hidden=true;
        normal.parentElement.classList.add('show-difference');
      }
      normal.textContent='差异 '+gain.value+'×';
      viewer.post.setDifference(Number(gain.value));
    }else{
      if(!activeDiff)return;
      viewer.post.setDifference();
      normal.parentElement.classList.remove('show-difference');
      normal.remove();
      range.hidden=false;
      activeDiff.seam.hidden=activeDiff.hidden;
      activeDiff.solo?.setAttribute('aria-pressed','true');
      activeDiff=null;
    }
    comparison?.draft?.difference(on);
    delta.setAttribute('aria-pressed',String(on));
    delta.textContent=on?'返回分屏':'显示差异';
    snapshot.textContent=on?'导出差异 PNG':'导出对照 PNG';
    showSlots();
    viewer._invalidate();
    if(focus){
      ctx.showCanvas();
      (on?normal:range).focus({preventScroll:true});
    }
  }
  gain.addEventListener('change',()=>{if(activeDiff)setDifference(true);});
  viewer.onComparisonSlide=()=>setDifference(false);
  viewer.post.onDifferenceLimit=()=>{
    setDifference(false);
    toast('分辨率超出差异显示上限，已回到分屏。','warn');
  };

  function slide(percent) {
    if(!comparison)return;
    setDifference(false);
    split.value=String(percent);
    if(percent>0&&percent<100)comparison.previous=percent;
    split.setAttribute('aria-valuetext',solo.textContent+' '+percent+'%，'+now.textContent+' '+(100-percent)+'%');
    line.style.left=percent+'%';
    line.hidden=percent===0||percent===100;
    solo.setAttribute('aria-pressed',String(percent===100));
    now.setAttribute('aria-pressed',String(percent===0));
    if(comparison.draft)viewer.setMaterialComparison(comparison.draft,percent/100);
    else viewer.setLightComparison(comparison.data,percent/100);
  }

  function closeComparison(focus=true) {
    if(!comparison)return false;
    setDifference(false);
    if(comparison.draft){
      viewer.setMaterialComparison(null);
      comparison.draft.release();
    }else viewer.setLightComparison(null);
    comparison=null;
    bar.hidden=line.hidden=true;
    viewer.canvas.parentElement.classList.remove('comparing-light');
    showSlots();
    if(focus)viewer.canvas.focus({preventScroll:true});
    return true;
  }

  function steady(){
    const s=st();
    if(!s)return;
    if(s.view.autoRotate){
      s.view.autoRotate=false;
      applyView();
      save();
    }
    if(viewer.modelRoot) {
      s.camera=viewer.readCamera();
      viewer.applyStoredView(s);
    }
  }
  const lens=$('lensPanel');
  const axes=[
    ['lensYaw','yaw',180/Math.PI],['lensPitch','pitch',180/Math.PI],
    ['lensDistance','distMul',100],['lensHeight','targetYMul',100],
  ];
  for(const [id,key,scale] of axes){
    ui[id]=bindRange(id,id+'Value',value=>{
      if(!viewer.modelRoot || locks.camera || !st())return;
      steady();
      viewer.applyViewAngle(false,{...viewer.readCamera(),[key]:value/scale});
      viewer.onStateChange();
    },v=>v.toFixed(1)+(scale===100?'%':'°'));
  }
  function syncLens(camera){
    if(!lens.open || !viewer.modelRoot)return;
    const c=viewer.controls,base=c.getDistance()/camera.distMul;
    const limit=(id,min,max)=>{
      for(const el of [$(id),$(id+'Number')]){
        const lo=String(Math.ceil(min*10-1e-6)/10),hi=String(Math.floor(max*10+1e-6)/10);
        if(el.min!==lo)el.min=lo;
        if(el.max!==hi)el.max=hi;
      }
    };
    limit('lensPitch',90-c.maxPolarAngle*180/Math.PI,90-c.minPolarAngle*180/Math.PI);
    limit('lensDistance',100*c.minDistance/base,100*c.maxDistance/base);
    const work=viewer.camera.userData.exhibit || viewer.camera.userData.study;
    const span=work ? 49 : viewer.modelHeight ? Math.max(80,45*viewer.focusUnit/viewer.modelHeight) : 45;
    limit('lensHeight',Math.max(-400,50-span),Math.min(500,50+span));
    for(const [id,key,scale] of axes){
      const value=Math.round(camera[key]*scale*10)/10;
      if(document.activeElement!==$(id+'Number') && (ui[id].get()!==value || +$(id+'Number').value!==value))ui[id].set(value);
    }
  }
  lens.addEventListener('toggle',()=>{
    if(lens.open&&viewer.modelRoot)syncLens(viewer.readCamera());
  });
  for(const section of [lens,$('lightTuning'),$('materialTuning'),$('lightFine')])section.addEventListener('toggle',()=>{
    const panel=section.closest('.gl-drawer-body');
    if(section.open && panel && compactViewer()){
      panel.scrollTop+=section.getBoundingClientRect().top-panel.getBoundingClientRect().top-8;
    }
  });
  $('lensReset').addEventListener('click',()=>{if(!locks.camera){steady();ctx.resetView();}});
  function setLock(kind,on) {
    if(kind==='camera'){
      if(on){ctx.endGuide?.();steady();}
      viewer.lockCamera(on);
    }
    locks[kind]=on;
    if(kind==='light')describeReference();
    const key=kind==='camera'?'lockCamera':'lockLight';
    $(key).setAttribute('aria-pressed',String(on));
    $(key).textContent=(on?'解锁':'锁')+(kind==='camera'?'机位':'布光');
    const set=disabled[kind];
    if(!on){
      for(const input of set)input.disabled=false;
      set.clear();
      return;
    }
    const fields=kind==='camera'?
      '#glGuide,#glSeries,#glFace,#glRobe,#glSide,#glFocus,#glReset,#glIn,#glOut,#immRotate,#autoRotateBtn,#resetChip,#autorotate,#viewPresets button,#fov,#fovNumber,#lensPanel input,#lensReset':
      '#lookRake,#lookBearing,#glCurate,#lightModes button,#restoreLight,#rakingLight,#exposure,#exposureNumber,#toneMapping';
    const list=[...document.querySelectorAll(fields)];
    if(kind==='light')list.push(...$('lightModes').closest('details').querySelectorAll('input'));
    for(const control of list)if(!control.disabled){set.add(control);control.disabled=true;}
  }
  for(const [id,kind] of [['lockCamera','camera'],['lockLight','light']]){
    $(id).addEventListener('click',()=>{
      setLock(kind,!locks[kind]);
      showSlots();
    });
  }
  function release(){
    endReference?.();
    closeComparison(false);
    if(locks.camera)setLock('camera',false);
    if(locks.light)setLock('light',false);
    owner=sweep=null;
    arrangeSweep();
    $('lookPanel').hidden=true;
    $('lookPlans').open=false;
  }

  function recall(data){
    const s=st();
    if(!data||!s)return;
    if(!locks.camera){
      ctx.endGuide?.(false);
      ctx.endSeries(false);
      steady();
      s.camera={...data.camera};
      viewer.applyStoredView(s);
      s.camera=viewer.readCamera();
      ui.fov.set(s.camera.fov);
      envStatus(s);
    }
    if(!locks.light){
      sweep=null;
      s.light={...data.light};
      s.material.envIntensity=data.reflection;
      s.env.exposure=data.exposure;
      viewer.setLightMode(s.light.mode);
      viewer.setExposure(data.exposure);
      ui.exposure.set(data.exposure);
      envStatus(s);
      ui.envIntensity.set(data.reflection);
      syncLight(s);
      applyLight();
    }
    save();
    ctx.showCanvas();
  }

  // Confirm saves beside the slots. Avoid covering the subject or
  // dismissing unrelated warnings just as comparison begins.
  const countLabel=$('lookCount');
  countLabel.setAttribute('role','status');
  let confirmation;
  function confirmed(message){
    const count=countLabel.textContent;
    countLabel.textContent=message+' · '+count;
    confirmation=setTimeout(()=>{countLabel.textContent=count;},2400);
  }

  function useSlot(name,action){
    const entry=getEntry();
    if(!owner || owner!==observationKey(entry) || viewer.currentEntry!==entry || viewer.contextLost)return;
    if(action==='store'){
      steady();
      const data=viewState.slot(entry,name,viewer.readCamera(),effectiveLight(st()));
      showSlots();
      if(!data)toast('当前机位超出保存范围，请调整构图后重试','warn',2400);
      else if(data.temporary)toast('本地存储不可用，方案 '+name+' 仅在当前页面有效','warn',3000);
      else confirmed('已保存 '+name);
      return;
    }
    const data=viewState.slot(entry,name);
    if(!data){showSlots();return;}
    if(action==='recall') {
      recall(data);
      showSlots();
      confirmed((locks.camera?'调取布光 ':locks.light?'调取机位 ':'已调取 ')+name);
      return;
    }
    if(viewer.compareRig)return;
    if(comparison?.name===name){closeComparison();return;}
    startComparison({name,data});
  }
  viewer.onDraftCompare=draft=>{
    if(!draft)return comparison?.draft?closeComparison(false):false;
    const entry=getEntry();
    if(!entry?.assetId||!owner||entry!==viewer.currentEntry||viewer.compareRig||viewer.contextLost)return false;
    startComparison({draft,name:entry.version?'v'+entry.version:'原件'});
    return true;
  };
  function startComparison(config){
    ctx.endGuide?.();
    ctx.endPair(false);
    closeComparison(false);
    steady();
    comparison=config;
    solo.textContent=config.draft?config.name:'布光 '+config.name;
    now.textContent=config.draft?'草稿':'当前';
    split.setAttribute('aria-label',config.draft?'同机位材质分割':'同机位布光分割');
    rail().prepend(bar);
    bar.hidden=false;
    viewer.canvas.parentElement.classList.add('comparing-light');
    slide(50);
    showSlots();
    ctx.showCanvas();
    split.focus({preventScroll:true});
  }
  const slots=['A','B'].map(name=>{
    const store=button('lookSave'+name,'',()=>useSlot(name,'store'));
    const open=button('lookRecall'+name,'调取',()=>useSlot(name,'recall'));
    const compare=button('lookCompare'+name,'比光',()=>useSlot(name,'compare'));
    open.setAttribute('aria-label','调取方案 '+name);
    compare.setAttribute('aria-label','同机位比较布光 '+name);
    $('lookSlots').append(el('div',{class:'look-row'},store,open,compare));
    return {name,store,open,compare};
  });
  function showSlots() {
    arrangeSweep();
    const entry=getEntry();
    $('lookPanel').hidden=!owner;
    $('rakingLight').hidden=!!owner;
    if(!owner)return;
    if(entry.detail)reference.disabled=!!(viewer.pair||comparison);
    const work=entry.study;
    details.hidden=!work;
    if(work){
      const labels=['全貌',...work.detail.labels,work.display.label];
      focusButtons.forEach((btn,i)=>{btn.textContent=labels[i];btn.disabled=locks.camera;});
    }
    measure.hidden=!(comparison||viewer.compareRig);
    snapshot.hidden=!(entry.assetId && (comparison||viewer.compareRig));
    let count=0,memory=false;
    for(const {name,store,open,compare} of slots){
      const value=viewState.slot(entry,name);
      const current=comparison?.name===name;
      if(value)count++;
      if(value?.temporary)memory=true;
      store.textContent=(value?'更新 ':'保存 ')+name;
      store.disabled=current;
      open.disabled=!value||(locks.camera&&locks.light);
      compare.disabled=!value||!!viewer.compareRig;
      compare.setAttribute('aria-pressed',String(current));
      compare.textContent=current?'结束':'比光';
      open.title=value?'方位 '+deg(value.camera.yaw*180/Math.PI)+' · 补光 '+hex2(value.light.fill):'尚未保存';
    }
    clearTimeout(confirmation);
    countLabel.textContent=count+' / 2';
    $('lookHint').textContent=memory?'本地存储不可用，新方案仅在当前页面有效。':
      activeDiff?'按屏幕 RGB 的最大通道差放大。点对比栏的倍数返回分屏。':
      viewer.compareRig?'版本对比中可调取方案。退出版本对比后可以单独比光。':
      comparison?.draft?'左侧为本版本材质，右侧为未保存草稿。共用机位、网格与布光。':
      comparison?'左侧为方案 '+comparison.name+'，右侧为当前布光。拖动分界线比较。':
      locks.light&&locks.camera?'机位与布光均已锁定。解锁其中一项即可单独调取。':
      '本机保存机位、光照、反射和曝光。比光时共用当前机位与材质。';
  }
  viewer.onStudioLoading=()=>{
    closeComparison(false);
    sweep=null;
    arrangeSweep();
  };
  viewer.onVersionCompare=active=>{
    setDifference(false);
    if(active){closeComparison(false);steady();}
    showSlots();
  };

  // --------------------------------------------------------------- reset ----
  $('resetAll').addEventListener('click', () => {
    const entry = getEntry();
    if(!entry)return;
    if(locks.camera||locks.light){
      toast('请先解除锁定，再恢复整套参数','warn',2600);
      return;
    }
    closeComparison(false);
    sweep=null;
    ctx.endGuide?.(false);
    ctx.endPair(false);
    ctx.endSeries(false);
    const s = viewState.reset(entry.id,entry);
    sync(s);
    viewer.applyStoredView(s);
    toast(`已恢复「${entry.name}」的默认展示参数`, 'ok');
  });

  // ------------------------------------------------------------ full sync --
  /** Push a whole state object into every control and every renderer call. */
  function sync(s = st()) {
    endReference?.();
    const entry=getEntry(),key=observationKey(entry);
    if(owner!==key)release();
    owner=key;
    const defaults=baseFor(entry);
    ui.exposure.reference(defaults.env.exposure);
    ui.envIntensity.reference(defaults.material.envIntensity);
    ui.fov.reference(defaults.camera.fov);
    ui.speed.reference(defaults.view.autoRotateSpeed);
    for(const key of ['threshold','strength','radius'])ui[key].reference(defaults.post[key]);
    ui.exposure.visible(s.env.toneMapping!=='none');
    showSlots();
    viewer.setToneMapping(s.env.toneMapping);
    viewer.setExposure(s.env.exposure);
    viewer.setBackground(s.env.background);
    viewer.setFov(s.camera.fov);
    $('toneMapping').value = s.env.toneMapping;
    ui.exposure?.set(s.env.exposure);
    ui.fov?.set(s.camera.fov);
    setSegActive($('envModes'), s.env.background);
    envStatus(s);

    viewer.setLightMode(s.light.mode);
    syncLight(s);
    applyLight();

    // Studio owns a live material draft. Its Gallery copy has the same
    // asset ID but must start with its own authored finish and controls.
    if(entry?.assetId&&!entry.library)ui.envIntensity?.set(s.material.envIntensity);
    else applyMaterial();

    ui.threshold?.set(s.post.threshold);
    ui.strength?.set(s.post.strength);
    ui.radius?.set(s.post.radius);
    applyPost();

    applyView();
  }

  return { sync, syncLens, setAnimations, applyView, applyMaterial, applyLight, applyPost, toCustom,
    closeComparison, restoreLight, release };
}
