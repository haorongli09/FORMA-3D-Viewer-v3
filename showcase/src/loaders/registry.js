// Drop / dialog import router.
//
// A failed import must never leave the stage empty or half-swapped: the model is
// only handed to the viewer after it has loaded and parsed successfully.
import { STREAMS } from '../models/streamManifest.js';
import { describeError, MESSAGES } from './errors.js';
import { toast, setProgress, formatBytes } from '../utils/dom.js';

const KNOWN_EXT = /\.(glb|gltf|obj|fbx|mtl|bin|png|jpe?g|webp|bmp|tga)$/i;
const MAIN_EXT = /\.(glb|gltf|obj|fbx)$/i;
const ASSET_EXT = /\.(mtl|bin|png|jpe?g|webp|bmp|tga)$/i;

const FORMAT_LABEL = {
  glb: 'glTF 2.0 / GLB', gltf: 'glTF 2.0 / .gltf',
  obj: 'Wavefront OBJ', fbx: 'Autodesk FBX', procedural: 'Three.js 内置几何体',
};

function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

function clearLoadedNotice() {
  document.querySelector('#toastWrap .import-loaded')?.remove();
}

function entryFor(res, file) {
  const base = (file?.name || 'model').replace(/\.[^.]+$/, '');
  const id = 'imported:' + base;
  const fmt = res.extras?.format || 'gltf';
  let verts = 0, tris = 0;
  res.root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const p = o.geometry.attributes.position;
    if (!p) return;
    verts += p.count;
    tris += o.geometry.index ? o.geometry.index.count / 3 : p.count / 3;
  });
  return {
    id, group: 'imported', imported: true,
    name: file?.name || base,
    sub: extOf(file.name).toUpperCase()+(fmt==='obj'&&!res.extras.hasMtl?' · 仅几何预览':' · LOCAL PREVIEW'),
    glyph: '↧', tone: 't-sheng', kind: extOf(file.name),
    source: file?.name,
    verts, tris,
    best: { yaw: 0.42, pitch: 0.2, distMul: 1.0, targetYMul: 0.5 },
    formatLabel: FORMAT_LABEL[fmt] || FORMAT_LABEL[extOf(file?.name)] || '外部模型',
  };
}

/**
 * @param {File[]} rawFiles
 * @param {import('../core/viewer.js').Viewer} viewer
 * @param {{ onMounted: (entry, res) => void }} hooks
 */
export async function importFiles(rawFiles, viewer, hooks = {}) {
  const {loadLocalModel,releaseLocalModel,MAX_FILE_BYTES}=await import('./importers.js');
  if(hooks.signal?.aborted)return null;
  const files = [...(rawFiles || [])];
  if (!files.length) return null;
  clearLoadedNotice();

  const rejected = new Set();
  const usable = files.filter((f) => {
    const ok = KNOWN_EXT.test(f.name);
    if (!ok) rejected.add(extOf(f.name) || f.name);
    return ok;
  });
  if (rejected.size) toast(MESSAGES.unsupportedExt([...rejected].join(' / ')), 'warn');

  const tooLarge = usable.filter((f) => f.size > MAX_FILE_BYTES);
  if (tooLarge.length) toast(MESSAGES.tooLarge(tooLarge[0].size, MAX_FILE_BYTES), 'warn');

  const accepted = usable.filter((f) => f.size <= MAX_FILE_BYTES);
  const mains = accepted.filter((f) => MAIN_EXT.test(f.name));

  if (!mains.length) {
    toast(MESSAGES.noSupportedFile, 'err');
    return null;
  }
  if (mains.length > 1) toast(MESSAGES.multipleMain, 'warn');

  const main = mains[0];
  const assets = accepted.filter((f) => f !== main && ASSET_EXT.test(f.name));
  const ext = extOf(main.name);

  setProgress(0, `正在解析 ${main.name}（${formatBytes(main.size)}）…`);
  try {
    const res = await loadLocalModel(main, assets, hooks.signal);
    if(hooks.signal?.aborted){releaseLocalModel(res);return null;}

    const entry = entryFor(res, main);
    entry.sourceFiles = [main,...assets];
    if (!entry.tris){releaseLocalModel(res);throw new Error('no mesh: this file contains no drawable geometry');}

    viewer.mountImported(res, entry);
    setProgress(null);

    // Anything less than perfect is reported, never silently swallowed.
    const x = res.extras || {};
    if (x.uvGenerated) toast('这个 OBJ 没有 UV 坐标，已生成空 UV，贴图无法贴合显示。', 'warn', 6000);
    if (x.normalsComputed) console.info(`[import] computed normals for ${x.normalsComputed} mesh(es)`);
    if (ext === 'fbx') {
      toast(res.animations?.length ? MESSAGES.fbxAnimation(res.animations[0].name) : MESSAGES.fbxNoAnimation,
        res.animations?.length ? 'ok' : '', 5000);
    }

    clearLoadedNotice();
    if(ext==='obj'&&!x.hasMtl)toast(MESSAGES.objWithoutMtl,'warn import-loaded',7000);
    else toast(MESSAGES.loaded(main.name), 'ok import-loaded');
    hooks.onMounted?.(entry, res);
    return entry;
  } catch (err) {
    if(hooks.signal?.aborted)return null;
    setProgress(null);
    const info = describeError(err);
    console.error('[import]', info.detail || err);
    toast(info.message, 'err', 9000);
    return null;
  }
}

// A bad immutable response can survive a normal retry. Bind only the small
// fixed catalogue to the approved digests. Keep no response bodies in memory.
const catalogue=new Map(),invalid=new Set(),joined=new Map();
for(const [file,s] of Object.entries(STREAMS)){
  catalogue.set(file,{hash:s.source});
  for(const part of ['correction','hd'])joined.set(s[part].url,file+'?forma-joined='+part);
  for(const part of [s.preview,s.compatible,s.correction,s.fine,s.hd])catalogue.set(part.url,part);
}
function mismatch(url,message='展品资源长度不符'){
  invalid.add(url);
  return Object.assign(new Error(message),{name:'CatalogueMismatch'});
}
async function verifyResponse(url,buffer){
  const part=catalogue.get(url);
  if(!part)return;
  // Browsers without Web Crypto already use the full, non-streaming loader.
  if(!part.bytes&&!globalThis.crypto?.subtle)return;
  const match=part.bytes===undefined||buffer.byteLength===part.bytes;
  if(match){
    const digest=await crypto.subtle.digest('SHA-256',buffer);
    const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if(hex===part.hash){invalid.delete(url);return;}
  }
  throw mismatch(url,match?'展品资源版本不符':undefined);
}

// Explicit If-Range can leave the browser HTTP cache with only the original
// prefix. Keep a verified reassembly only for public immutable parts. Keys
// are local to this installation, one per work and part, never user uploads.
const JOINED_CACHE='forma-joined-v1';
function reusableUntil(res){
  if(res.type!=='basic'||res.redirected||res.headers.has('vary'))return 0;
  const policy=(res.headers.get('cache-control')||'').toLowerCase().split(/\s*,\s*/);
  if(!policy.includes('public')||!policy.includes('immutable')||
     policy.some(v=>/^(?:no-store|no-cache|private)\b/.test(v)))return 0;
  const ttl=Number(policy.find(v=>/^max-age=\d+$/.test(v))?.slice(8));
  const age=Number(res.headers.get('age')||0);
  if(!Number.isFinite(ttl)||!Number.isFinite(age)||age<0||age>=ttl)return 0;
  return Date.now()+Math.min(31536000,ttl-age)*1000;
}
async function rememberJoined(url,bytes,until){
  const storage=globalThis.caches;
  if(!storage)return;
  const body=new Response(bytes,{headers:{
    'Content-Length':String(bytes.byteLength),'X-Forma-Until':String(until),
    'X-Forma-Source':catalogue.get(url).hash,
  }});
  const store=await storage.open(JOINED_CACHE);
  await store.put(joined.get(url),body);
}
async function readJoined(url){
  const part=catalogue.get(url);
  const hit=await caches.match(joined.get(url),{cacheName:JOINED_CACHE});
  if(!hit||hit.status!==200||!(Number(hit.headers.get('X-Forma-Until'))>Date.now())||
     hit.headers.get('X-Forma-Source')!==part.hash||Number(hit.headers.get('content-length'))!==part.bytes)return;
  const body=await hit.blob();
  if(body.size===part.bytes)return body.arrayBuffer();
}

// Work and Gallery own distinct renderers. Their synchronous leave hook
// can move one public prefix to the same work. Other routes, completed
// transfers, private responses and different assets keep no shared state.
let destination,handoff;
function forgetHandoff(){
  clearTimeout(handoff?.timer);
  handoff=null;
}
export function leaveExhibit(next,close){
  forgetHandoff();
  destination=next;
  try{close();}finally{destination=null;}
}
function offerPrefix(checkpoint){
  const {partial}=checkpoint;
  if(!destination||handoff||!(partial.until>Date.now())||invalid.has(partial.url))return;
  const {preview,correction,hd}=destination;
  if(![preview,correction,hd].some(part=>part?.url===partial.url))return;
  // Transfer ownership. The outgoing GPU scene must never be retained.
  delete checkpoint.partial;
  handoff={partial,expires:Date.now()+30000,timer:setTimeout(forgetHandoff,30000)};
  handoff.timer.unref?.();
}
function takePrefix(url,checkpoint,limit){
  if(handoff?.partial.url!==url)return;
  const {partial,expires}=handoff;
  forgetHandoff();
  if(!checkpoint.partial&&partial.target.length===limit&&!invalid.has(url)&&
     Math.min(expires,partial.until)>Date.now())checkpoint.partial=partial;
}

// These failures already exhausted the small transfer's retry policy.
// They must offer a retry on that file instead of fetching the full GLB.
export function previewInterrupted(error){
  return error?.name==='PreviewNetworkError'||error?.name==='TimeoutError';
}

// One retry per catalogue part, including any resume. Avoid repeating a
// substantial background download when the host cannot validate its prefix.
export async function fetchStreamPart(url,onProgress,{signal,maxBytes,checkpoint={},priority='auto',background=false}){
  signal?.throwIfAborted();
  takePrefix(url,checkpoint,maxBytes);
  if(background&&joined.has(url)&&!invalid.has(url)&&!checkpoint.partial&&maxBytes===catalogue.get(url).bytes){
    // A blocked, slow or damaged cache must not stall the network fallback.
    let timer,buffer;
    try{
      buffer=await Promise.race([readJoined(url),new Promise(r=>{timer=setTimeout(r,200);})]);
      if(buffer)await verifyResponse(url,buffer);
    }catch{buffer=null;}
    finally{clearTimeout(timer);}
    signal?.throwIfAborted();
    if(buffer){
      onProgress?.(1,buffer.byteLength,buffer.byteLength,false);
      return {buffer,total:buffer.byteLength};
    }
  }
  for(let attempt=0;attempt<2;attempt++){
    const idleMs=background?15000:attempt?11000:4000;
    let received=0;
    try{
      return await fetchWithProgress(url,(fraction,bytes,total,pausable)=>{
        received=bytes;
        return onProgress?.(fraction,bytes,total,pausable);
      },{signal,maxBytes,checkpoint,idleMs,resumeOnce:false,priority,background});
    }catch(error){
      signal?.throwIfAborted();
      // Recover an invalid small first response before resorting to a large
      // master. HD and precision wait for the viewer's explicit retry.
      if(error.name==='CatalogueMismatch'&&!attempt&&!background&&globalThis.navigator?.onLine!==false)continue;
      const timeout=error.name==='TimeoutError';
      const transient=timeout||error instanceof TypeError||[408,500,502,503,504].includes(error.status);
      if(!transient&&error.status!==429)throw error;
      if(background&&(timeout||received>=65536)&&!checkpoint.partial)throw error;
      if(attempt||error.status===429||(error.retryAfter&&error.retryAfter!=='0')||globalThis.navigator?.onLine===false){
        if(timeout||background)throw error;
        throw Object.assign(new Error('展品连接暂不可用',{cause:error}),{name:'PreviewNetworkError'});
      }
      if(!timeout)await new Promise(resolve=>{
        const done=()=>{
          clearTimeout(timer);
          signal?.removeEventListener('abort',done);
          resolve();
        };
        const timer=setTimeout(done,300);
        signal?.addEventListener('abort',done,{once:true});
      });
    }
  }
}

// The early Gallery and its renderer share two bounded transfers. Both
// sides must see an abort immediately when a visitor switches back.
export function previewCheckpoint(parts,url,adopt){
  const entry=adopt??parts.get(url)??{};
  parts.delete(url);
  parts.set(url,entry);
  if(parts.size>2)parts.delete(parts.keys().next().value);
  return entry;
}

/** Start only the requested first exhibit while its renderer modules are in flight. */
export function prepareDownload(url,progress,maxBytes,parts) {
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  const checkpoint=maxBytes?(parts?previewCheckpoint(parts,url):{}):null;
  const request=maxBytes?fetchStreamPart:fetchWithProgress;
  // The engine is on the critical path too. Let its modules arrive while the
  // first mesh streams. Later selections use the regular request priority.
  // The transfer can already be complete when the renderer takes ownership.
  let latest;
  const result=request(url,(...args)=>{
    latest=args;
    progress?.(...args);
  },{
    signal:controller.signal,idleMs:15000,maxBytes,checkpoint,priority:maxBytes?'low':'auto',
  });
  // The network can fail before the renderer is ready. take() still receives the original rejection.
  result.catch(()=>{});
  function watch(listener){
    progress=listener;
    if(latest&&!controller.signal.aborted)progress?.(...latest);
  }
  // A shared preview can still be obtaining its compatible texture after
  // the original bytes arrived. Keep cancellation linked until it settles.
  return {url,cancel,checkpoint,result,signal:controller.signal,watch,async take(onProgress,signal,completion=result){
    if(signal.aborted)cancel();
    else watch(onProgress);
    signal.addEventListener('abort',cancel,{once:true});
    try { return await completion; }
    finally { signal.removeEventListener('abort',cancel); }
  }};
}

// A response can finish behind another tab. Keep the verified compressed
// bytes, but defer the next transfer, bitmap allocation and GPU work.
// Switching the exhibit also wakes this waiter so its resources can close.
export async function waitForPage(signal){
  while(document.hidden){
    signal.throwIfAborted();
    await new Promise(resolve=>{
      const wake=()=>{
        document.removeEventListener('visibilitychange',wake);
        signal.removeEventListener('abort',wake);
        resolve();
      };
      document.addEventListener('visibilitychange',wake);
      signal.addEventListener('abort',wake);
    });
  }
  signal.throwIfAborted();
}

const MAX_DOWNLOAD=256*1024*1024;
export async function fetchWithProgress(url,onProgress,{signal,idleMs,priority='auto',maxBytes=MAX_DOWNLOAD,checkpoint,resumeOnce=true,background=false}={}) {
  const limit=Math.min(MAX_DOWNLOAD,maxBytes);
  const controller=new AbortController();
  const abort=()=>controller.abort(signal.reason);
  signal?.throwIfAborted();
  signal?.addEventListener('abort',abort,{once:true});
  let timer;
  const heartbeat=()=>{
    if(!idleMs)return;
    clearTimeout(timer);
    timer=setTimeout(()=>controller.abort(new DOMException('展品下载长时间没有进展','TimeoutError')),idleMs);
  };
  try {
    let received=0,total=0,target,etag,resumable=false,until=0;
    const preview=checkpoint&&!background&&Object.values(STREAMS).some(s=>s.preview.url===url&&s.preview.bytes===limit);
    if(checkpoint){
      const saved=checkpoint.partial;
      delete checkpoint.partial;
      if(saved?.url===url && saved.target.length===limit){
        ({received,target,etag,until=0}=saved);
        total=target.length;
        resumable=true;
        onProgress?.(received/total,received,total);
      }
      // Only a bounded Gallery preview or HD cache entry may keep the prefix.
      // Abort hands off ownership synchronously, before a rapid return can re-use it.
      // A short swipe away can cost a full second on a slow link. Keep a
      // smaller prefix only for the two in-memory catalogue previews. The
      // correction, original and non-catalogue paths keep the larger floor.
      const floor=preview?16384:65536;
      controller.signal.addEventListener('abort',()=>{
        if(resumable&&target&&received>=floor&&received<total){
          checkpoint.partial={url,received,target,etag,until};
          if(signal?.aborted&&(preview||background&&joined.has(url)))offerPrefix(checkpoint);
        }
      },{once:true});
    }
    const chunks=[];
    // A single resume is safe only for a known, unchanged, uncompressed representation.
    for(let attempt=0;attempt<2;attempt++){
      // A cache miss, backoff or range handoff may finish behind another
      // tab. Do not start the next background transfer or its idle clock.
      if(background&&globalThis.document?.hidden){
        clearTimeout(timer);
        await waitForPage(controller.signal);
      }
      heartbeat();
      const headers=received ? {Range:'bytes='+received+'-','If-Range':etag} : {};
      const res=await fetch(url,{signal:controller.signal,headers,priority,cache:invalid.has(url)?'reload':'default'});
      controller.signal.throwIfAborted();
      if(!res.ok){
        // A busy server has not invalidated the saved representation. Keep
        // the prefix for the next If-Range, but discard it after a rejection.
        if(![408,429,500,502,503,504].includes(res.status))resumable=false;
        // Some hosts accept the initial range but reject the resume. Use
        // the existing one-retry budget on the small, hashed preview, never
        // append an uncertain tail or jump directly to a multi-MB master.
        if(res.status===416&&received&&preview)throw mismatch(url,'展品续传范围已失效');
        throw Object.assign(new Error('Failed to load '+url+' (HTTP '+res.status+')'),{
          status:res.status,retryAfter:res.headers.get('retry-after'),
        });
      }
      resumable=false;
      const tag=res.headers.get('etag');
      const encoded=res.headers.has('content-encoding');
      const length=encoded?0:Number(res.headers.get('content-length'));
      const expectedBytes=catalogue.get(url)?.bytes;
      if(expectedBytes&&res.status===200&&!encoded&&res.headers.has('content-length')&&length!==expectedBytes)
        throw mismatch(url);
      if(!Number.isSafeInteger(length)||length<0||length>limit)throw new Error('too complex: invalid model length');
      if(res.status===206){
        const expected='bytes '+received+'-'+(total-1)+'/'+total;
        if(!received||encoded||tag!==etag||res.headers.get('content-range')!==expected||
           (length && length!==total-received)){
          const reason='展品续传版本或范围不一致';
          if(received&&preview)throw mismatch(url,reason);
          throw new Error(reason);
        }
      } else {
        // If-Range may intentionally fall back to 200 after an update. Never append to the old prefix.
        total=length;received=0;etag=tag;
        target=total?new Uint8Array(total):null;
      }
      resumable=!!target && /^"[^"]+"$/.test(etag) && res.headers.get('accept-ranges')==='bytes';
      if(preview||background&&joined.has(url))until=res.status===206?Math.min(until,reusableUntil(res)):reusableUntil(res);
      const reader=res.body?.getReader?.();
      let paused=false;
      if(!reader){
        const data=new Uint8Array(await res.arrayBuffer());
        controller.signal.throwIfAborted();
        if(received+data.length>limit)throw new Error('too complex: model exceeds byte limit');
        if(target)target.set(data,received);else chunks.push(data);
        received+=data.length;
      } else {
        let interrupted;
        for(;;){
          let chunk;
          try { chunk=await reader.read(); }
          catch(err){controller.signal.throwIfAborted();interrupted=err;break;}
          controller.signal.throwIfAborted();
          if(chunk.done)break;
          const {value}=chunk;
          if(!value.length)continue;
          heartbeat();
          if(received+value.length>(total||limit)){
            if(expectedBytes)throw mismatch(url);
            throw new Error('too complex: model exceeds byte limit');
          }
          if(target)target.set(value,received);else chunks.push(value);
          received+=value.length;
          // A proxy may stream a checked asset without Content-Length. Use
          // its manifest size for progress only, never to permit resuming.
          const size=total||expectedBytes||0;
          // A slow background part may yield once for an explicit close-up.
          // Only park a verified, byte-addressable prefix. The same If-Range,
          // length and final digest checks still apply after the pause.
          const pausable=background&&!attempt&&resumable&&received>=16384&&received<total;
          const park=onProgress?.(size?received/size:0,received,size,pausable);
          if(pausable&&typeof park==='function'){
            clearTimeout(timer);
            reader.cancel().catch(()=>{});
            await park();
            controller.signal.throwIfAborted();
            paused=true;
            break;
          }
        }
        if(paused)continue;
        if(resumeOnce && !attempt && resumable && received>0 && received<total)continue;
        if(interrupted)throw interrupted;
      }
      if(total && total!==received)throw new TypeError('模型数据不完整');
      clearTimeout(timer);
      const buffer=target?target.buffer:await new Blob(chunks).arrayBuffer();
      if(catalogue.has(url)){
        resumable=false;
        const repair=invalid.has(url);
        await verifyResponse(url,buffer);
        controller.signal.throwIfAborted();
        if(joined.has(url)&&(res.status===206||repair)&&until>Date.now())rememberJoined(url,buffer,until).catch(()=>{});
      }
      onProgress?.(1,received,received);
      return {buffer,total:received};
    }
  } catch(err){
    controller.signal.throwIfAborted();
    controller.abort();
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
  }
}
