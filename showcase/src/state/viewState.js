// Per-exhibit view state: every exhibit keeps its own camera, lighting, material,
// post-processing and display settings, and gets them back when you switch to it.
//
// Read the previous schema without writing it. Store each valid saved field;
// fresh installations and untouched legacy presets get the curated defaults.
import { getJSON, setJSON, storageAvailable } from '../utils/storage.js';
import { CATALOG, BY_ID, galleryView } from '../models/catalog.js';
import { LIGHT_PRESETS, lightingFor, anglesOf, PUBLIC_RENDER_PROFILE } from '../lighting/profile.js';

const LEGACY = 'forma3d.v3.views';
const KEY = 'forma3d.v4.views';
const SCHEMA = 4;
const DEBOUNCE_MS = 300;

export const DEFAULT_STATE = {
  camera: { yaw: 0.42, pitch: 0.2, distMul: 1.0, targetYMul: 0.5, targetXMul:0, targetZMul:0, fov: 38 },
  light: { ...anglesOf(LIGHT_PRESETS.studio), mode: 'studio', key: 2.2, fill: 0.55, rim: 1.1, hemi: 0.25, shadowOpacity: 0.26, contactAO: 0.35, shadow: true },
  material: { mode: 'original', color: '#ffffff', metalness: 0, roughness: 0.9, envIntensity: 0.85 },
  env: { background: 'charcoal', exposure: PUBLIC_RENDER_PROFILE.exposure, toneMapping: PUBLIC_RENDER_PROFILE.toneMapping },
  post: { bloom: false, threshold: 0.92, strength: 0.22, radius: 0.4 },
  view: { wireframe: false, grid: true, plinth: true, shadowCatcher: true, autoRotate: true, autoRotateSpeed: 1 },
};

function deepDefault(overrides = {}) {
  const out = JSON.parse(JSON.stringify(DEFAULT_STATE));
  for (const [k, v] of Object.entries(overrides || {})) out[k] = { ...out[k], ...v };
  return out;
}

// Presets declared by the catalogue entry (e.g. demos want bloom on by default).
export function baseFor(entry) {
  const o = {};
  if (entry.assetId) o.view = {autoRotate:false};
  if (entry.defaultPost) o.post = entry.defaultPost;
  if (entry.defaultMaterial) o.material = entry.defaultMaterial;
  if (entry.best) o.camera = { yaw: entry.best.yaw, pitch: entry.best.pitch, distMul: entry.best.distMul, targetYMul: entry.best.targetYMul, fov: 38 };
  if (entry.detail || entry.study) {
    const mode = PUBLIC_RENDER_PROFILE.lights;
    const preset=lightingFor(mode,entry);
    const {key,fill,rim,hemi,shadowOpacity,contactAO}=preset;
    // The first study, its full-view button and R share the curated framing.
    // Saved personal lenses still take precedence, as do same-asset switches.
    o.camera = galleryView(entry.study || entry);
    o.light = {mode,key:key.intensity,fill:fill.intensity,rim:rim.intensity,hemi,shadowOpacity,contactAO,...anglesOf(preset)};
    o.material = entry.study ? {envIntensity:PUBLIC_RENDER_PROFILE.environmentIntensity} :
      {mode:'exhibit',roughness:entry.display.finish,envIntensity:PUBLIC_RENDER_PROFILE.environmentIntensity};
    o.env = { background:'ink' };
    o.view = { grid:false, autoRotate:false };
  }
  return deepDefault(o);
}

// Treat saved fields independently: a bad FOV must not erase a valid orbit.
const limits = {
  yaw:[-2*Math.PI,2*Math.PI],pitch:[-Math.PI/2,Math.PI/2],distMul:[.3,3.2],targetYMul:[-4,5],targetXMul:[-4,4],targetZMul:[-4,4],fov:[20,70],
  azimuth:[-180,180],elevation:[4,86],
  fillAzimuth:[-180,180],fillElevation:[4,86],rimAzimuth:[-180,180],rimElevation:[4,86],
  key:[0,6],fill:[0,3],rim:[0,4],hemi:[0,3],shadowOpacity:[0,1],contactAO:[0,1],
  metalness:[0,1],roughness:[0,1],envIntensity:[0,2],exposure:[.3,2.2],
  threshold:[0,1],strength:[0,1.5],radius:[0,1],autoRotateSpeed:[.1,3],
};
const choices = {
  'light.mode':Object.keys(LIGHT_PRESETS),
  'material.mode':['original','exhibit','custom','ceramic','matte','metal'],
  'env.background':['ink','charcoal','slate','warm','void'],
  'env.toneMapping':['neutral','aces','none'],
};
export function migrate(entry, saved) {
  const base=baseFor(entry);
  for(const [section,defaults] of Object.entries(base)){
    for(const [key,fallback] of Object.entries(defaults)){
      const value=saved?.[section]?.[key];
      if(typeof value!==typeof fallback)continue;
      if(typeof fallback==='number'){
        const [min,max]=limits[key]||[-Infinity,Infinity];
        if(!Number.isFinite(value)||value<min||value>max)continue;
      }
      if(typeof fallback==='string' && !(key==='color' ? /^#[0-9a-f]{6}$/i.test(value) :
          choices[section+'.'+key]?.includes(value)))continue;
      defaults[key]=value;
    }
  }
  const angles=anglesOf(lightingFor(base.light.mode,entry));
  for(const key of Object.keys(angles)){
    const n=saved?.light?.[key],[lo,hi]=limits[key];
    if(!Number.isFinite(n)||n<lo||n>hi)base.light[key]=angles[key];
  }
  if(base.material.mode==='exhibit'){
    if(entry.display)base.material.roughness=entry.display.finish;
    else base.material.mode='original';
  }
  if(entry.display){
    base.camera.targetYMul=Math.max(0,Math.min(1,base.camera.targetYMul));
    for (const field of ['targetXMul','targetZMul']) {
      if (Math.abs(base.camera[field])>.5) base.camera[field]=0;
    }
  }
  return base;
}

// Reuse the same validation and catalogue defaults as the full renderer.
// A lightweight pass cannot reproduce a personal finish, rig or lens.
export function openingCamera(entry,data){
  if(data?.schema!==SCHEMA||!data.views||!entry.display)return null;
  const base=baseFor(entry);
  const s=migrate(entry,data.views[entry.id]);
  for(const key of ['material','env','post','light','view']){
    if(Object.keys(base[key]).some(field=>s[key][field]!==base[key][field]))return null;
  }
  const c=s.camera;
  if(c.fov!==base.camera.fov||c.pitch<.02||c.pitch>Math.PI/2-.36||
    c.targetYMul<.01||c.targetYMul>.99||c.distMul<.32||c.distMul>1.55)return null;
  return c;
}

// V3 wrote even unvisited entries. Preserve deliberate edits section by
// section, without mistaking the old uniform camera and finish for choices.
function legacyView(entry,view){
  if(!entry.display || !view)return view;
  const saved={...view};
  const matches=(state,defaults)=>Object.entries(defaults).every(([k,v])=>
    typeof v==='number'?Number.isFinite(state?.[k])&&Math.abs(state[k]-v)<1e-6:state?.[k]===v);
  if(matches(view.camera,{yaw:entry.best.yaw,pitch:.095,targetYMul:.435,distMul:1,fov:38}))delete saved.camera;
  if(matches(view.material,{mode:'original',roughness:.9,metalness:0,envIntensity:.62,color:'#ffffff'}))delete saved.material;
  if(matches(view.light,{mode:'gallery',key:1.92,fill:.52,rim:2.05,hemi:.18,shadowOpacity:.16,contactAO:.72,shadow:true}))delete saved.light;
  return saved;
}

// Two independently stored views per work. For exact catalogue originals the
// Gallery and its Studio derivatives share a name. Other workspace files are
// addressed by source digest, never by display name or by version alone.
export function observationKey(entry) {
  const figurine = entry?.study || (entry?.display && entry);
  // A technical source can use the same lens while keeping its existing
  // look slots separate from the display edition and other source files.
  if (figurine && !entry.studyStage) return 'collection.'+figurine.id;
  if (entry?.assetId && /^[0-9a-f]{64}$/.test(entry.sourceHash)) return 'asset.'+entry.sourceHash;
  return null;
}

function observation(s, camera) {
  return {camera:{...camera},light:{...s.light},exposure:s.env.exposure,reflection:s.material.envIntensity};
}

function readObservation(entry, raw) {
  if (!raw || ![1,2].includes(raw.schema)) return null;
  // In v1 only the key could move. Rebuild the two fixed lamps from the
  // original exhibit preset without accepting incomplete v2 observations.
  if(raw.schema===1 && raw.light){
    if(!choices['light.mode'].includes(raw.light.mode))return null;
    const {fillAzimuth,fillElevation,rimAzimuth,rimElevation}=anglesOf(lightingFor(raw.light.mode,entry));
    raw={...raw,light:{fillAzimuth,fillElevation,rimAzimuth,rimElevation,...raw.light}};
  }
  const checked=migrate(entry,{
    camera:raw.camera,light:raw.light,env:{exposure:raw.exposure},material:{envIntensity:raw.reflection},
  });
  const result=observation(checked,checked.camera);
  // A damaged preset must never silently compare a mixture of defaults and
  // the visitor's work. The regular browsing state can recover per field.
  for(const section of ['camera','light']){
    if(Object.keys(result[section]).some(key=>raw[section]?.[key]!==result[section][key]))return null;
  }
  return raw.exposure===result.exposure && raw.reflection===result.reflection ? result : null;
}

function viewKey(entry) {
  return entry.assetId && /^[a-f0-9]{64}$/.test(entry.viewHash)
    ? 'studio:view.'+entry.viewHash : entry.id;
}

export class ViewState {
  constructor() {
    const raw=getJSON(KEY,null),prior=raw?null:getJSON(LEGACY,null);
    const previous=prior?.schema===3?prior.views:null;
    this.saved=raw?.schema===SCHEMA?raw.views:null;
    this.temporary=new Map();
    this.data=Object.create(null);
    for(const c of CATALOG){
      const saved=this.saved?.[c.id]??legacyView(c,previous?.[c.id]);
      this.data[c.id]=saved?migrate(c,saved):baseFor(c);
    }
    if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      for(const state of Object.values(this.data))state.view.autoRotate=false;
    }
    this._timer = null;
    this._dirty = false;
  }

  get(entry) {
    if(!entry)return null;
    const key=viewKey(entry);
    if(!this.data[key]){
      // Migrate only a matching, reopened record. Unopened views stay intact.
      const raw=entry.assetId&&(this.saved?.[key]??this.saved?.[entry.id]);
      this.data[key]=raw?migrate(entry,raw):baseFor(entry);
      if(key!==entry.id&&this.saved)delete this.saved[entry.id];
    }
    return this.data[key];
  }

  slot(entry, name, camera, light) {
    const id=observationKey(entry);
    if(!id || !['A','B'].includes(name))return null;
    const key='forma3d.v1.look.'+id+'.'+name;
    if(camera){
      const state=this.get(entry);
      const data={schema:2,...observation({...state,light:light||state.light},camera)};
      if(!readObservation(entry,data))return null;
      if(storageAvailable && setJSON(key,data)) this.temporary.delete(key);
      else this.temporary.set(key,data);
    }
    const memory=this.temporary.get(key);
    const saved=readObservation(entry,memory || getJSON(key));
    return saved && {...saved,temporary:!!memory};
  }

  // A collection tour borrows each work's camera. Keep the user's own
  // framing across auto-save, navigation and a reload mid-tour.
  borrowCamera(entry) {
    this.returnCamera();
    const s=this.get(entry);
    this.borrowed={id:viewKey(entry),camera:{...s.camera},rotate:s.view.autoRotate};
    s.view.autoRotate=false;
  }

  returnCamera() {
    const old=this.borrowed;
    if(!old)return;
    const s=this.data[old.id];
    s.camera=old.camera;
    s.view.autoRotate=old.rotate;
    this.borrowed=null;
  }

  flush() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (!this._dirty) return;
    const views={};
    for(const [id,s] of Object.entries(this.saved||{})){
      if(id.startsWith('studio:'))views[id]=s;
    }
    for(const [id,s] of Object.entries(this.data)){
      if(!BY_ID.has(id)&&!/^studio:view\.[a-f0-9]{64}$/.test(id))continue;
      const previous=this.borrowed;
      views[id]=previous?.id===id ? {...s,camera:previous.camera,view:{...s.view,autoRotate:previous.rotate}} : s;
    }
    this._dirty=!setJSON(KEY,{schema:SCHEMA,views});
  }

  touch() {
    this._dirty = true;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), DEBOUNCE_MS);
  }

  reset(id,entry=BY_ID.get(id)) {
    const key=viewKey(entry);
    this.data[key]=baseFor(entry);
    this.touch();
    return this.data[key];
  }

  resetAll() { this.returnCamera();this.saved=null;this.data=Object.create(null); for (const c of CATALOG) this.data[c.id] = baseFor(c); this.touch(); this.flush(); }
}
