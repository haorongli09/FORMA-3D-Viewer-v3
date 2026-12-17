import { STREAMS } from './models/streamManifest.js';
import { fetchWithProgress } from './loaders/registry.js';
import { getJSON } from './utils/storage.js';

// Only the static packager changes this marker. A connection failure never changes edition.
export const IS_SHOWCASE = document.documentElement.dataset.edition === 'showcase';
const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);

// Triggered by Gallery or an individual work, never the catalogue landing.
let requested=false;
export function preloadEngine(){
  if(requested)return;
  requested=true;
  // Fetch the renderer at the same time as its importing module, never on the landing page.
  const engine=document.querySelector('meta[name="forma-engine"]')?.content;
  const modulesToLoad=engine?[engine]:[];
  if(!engine&&import.meta.resolve){
    // The native r186 entry imports its core only after the entry has arrived.
    // Respect relative import maps and avoid preloading a different vendor.
    const main=import.meta.resolve('three');
    if(main.endsWith('/build/three.module.js'))modulesToLoad.push(main,new URL('three.core.js',main).href);
  }
  for(const url of modulesToLoad){
    const module=document.createElement('link');
    module.rel='modulepreload';module.href=url;
    document.head.append(module);
  }
}

export function requestRoomData(signal){
  return fetchWithProgress('./assets/stream-v1/room-09389a941e24fa2b.bin',null,
    {signal,idleMs:2400,maxBytes:21504}).catch(()=>null);
}

export function constrainedNetwork(){
  const connection=navigator.connection;
  return !!connection?.saveData || ['slow-2g','2g','3g'].includes(connection?.effectiveType) ||
    (!local && connection?.downlink>0 && connection.downlink<=5);
}

// A fast network label can outlive a handover to a constrained link.
// Prefer a recent uncached body transfer over that label. Ignore latency,
// stale samples, cache hits and small documents.
export function openingMode(allowProbe){
  if(constrainedNetwork())return 'slow';
  const doc=performance.getEntriesByType?.('navigation')[0];
  if(!doc?.transferSize||doc.transferSize<doc.encodedBodySize||doc.encodedBodySize<16000||
     !doc.responseEnd||performance.now()-doc.responseEnd>45000)return allowProbe?'probe':null;
  const ms=doc.responseEnd-doc.responseStart;
  return ms>=90 && doc.encodedBodySize*8/ms<=3200?'slow':null;
}

export function slowFirstPage(){
  return openingMode(false)==='slow';
}

// Avoid competing with the first mesh for a slow downlink. This short head
// start belongs to the selection, not to a particular model. Flicking
// through the rail never extends the absolute deadline.
export function firstVisit(mode,warmRoom){
  let enabled=!!mode&&!!globalThis.Worker&&!!globalThis.DecompressionStream&&!!globalThis.ResizeObserver;
  let snapshot;
  // Use the same read path as ViewState, including in a tab without
  // persistent storage. The old schema still needs the renderer to migrate.
  if(enabled){
    snapshot=getJSON('forma3d.v4.views');
    if(snapshot ? !snapshot.views : getJSON('forma3d.v3.views'))enabled=false;
  }
  // At most five camera records, never the temporary camera of a chapter.
  const edits=new Map();
  let closed=false,started=!enabled,resolveReady,timer;
  const probeWindow=160;
  const staged=enabled&&IS_SHOWCASE&&!!document.querySelector('meta[name="forma-engine"]')?.content;
  const connected=navigator.onLine!==false;
  let deadline,probeStart,lastByte,firstByte,initial,tail,reconnect;
  const ready=enabled?new Promise(r=>{resolveReady=r;}):Promise.resolve();
  function cancelTail(){
    clearTimeout(tail);
    tail=null;
    reconnect?.abort();
    reconnect=null;
  }
  function pause(){
    cancelTail();
    clearTimeout(timer);
    timer=null;
  }
  function begin(){
    if(started)return;
    started=true;
    pause();
    resolveReady();
  }
  // A response can finish from a buffer after an offline event. Importing
  // the renderer then would cache a failed module for this document.
  // A local exhibition opened offline must still be able to start.
  function disconnected(){
    if(reconnect)return true;
    if(!connected||navigator.onLine!==false)return false;
    pause();
    reconnect=new AbortController();
    const resume=()=>{
      if(!document.hidden&&navigator.onLine!==false)begin();
    };
    window.addEventListener('online',resume,{signal:reconnect.signal});
    document.addEventListener('visibilitychange',resume,{signal:reconnect.signal});
    return true;
  }
  function launch(){
    if(!disconnected())begin();
  }
  function check(){
    const left=Math.min(deadline,lastByte+(firstByte==null?2800:1600))-performance.now();
    if(left<=0)launch();
    else timer=setTimeout(check,left);
  }
  function arm(){
    if(started||timer!=null)return;
    // On a cached page we have no recent speed estimate. A fast response
    // can still take the direct path during the first UI layout.
    lastByte=performance.now();
    firstByte=undefined;
    // A very slow but active first transfer can take longer than 9 s.
    // Keep the idle guard and a shared hard cap across rapid selections.
    deadline=lastByte+(staged?20000:9000);
    probeStart=mode==='probe'?lastByte:-Infinity;
    check();
  }
  arm();

  async function prepare(intent,stream,canvas,caps,entry,pose){
    if(!enabled||closed)return;
    cancelTail();
    arm();
    lastByte=performance.now();
    firstByte=undefined;
    const {download}=intent,{signal,result}=download;
    try{
      // The short pass cannot reproduce a personal grade, surface or lens.
      // Start the full renderer immediately in those cases, before imports.
      const current=snapshot?.views?.[entry.id];
      if(current&&(current.camera?.fov!==38||current.material?.mode!=='exhibit'||
        current.env?.exposure!==1||current.env?.toneMapping!=='neutral'||current.post?.bloom)){
        begin();
        return;
      }
      const wait=probeStart+probeWindow-performance.now();
      if(wait>0){
        await new Promise(resolve=>setTimeout(resolve,wait));
        if(!enabled||closed||signal.aborted)return;
      }
      const [{prepareLook},{unpackPreview},state]=await Promise.all([
        import('./core/firstLook.js'),import('./loaders/unpack.js'),
        snapshot?import('./state/viewState.js'):null,
      ]);
      if(closed||signal.aborted)return;
      const lens=state?.openingCamera(entry,snapshot);
      if(state&&!lens){begin();return;}
      const seed=intent.subject?null:edits.get(entry)||lens;
      const remember=intent.subject?null:camera=>edits.set(entry,camera);
      const fresh=saved=>prepareLook(canvas,caps,entry,pose,signal,saved,remember);
      let surface=intent.surface=fresh(seed);
      // Both stages share this checked transfer and decode. The regular
      // loader retains ownership after take(), including a pending WebP.
      download.decoded=unpackPreview(result,signal,stream);
      const data=await download.decoded;
      if(signal.aborted){data.image?.close();return;}
      if(closed||data.image?.width!==1024||data.image.height!==1024)return;
      signal.addEventListener('abort',()=>data.image.close(),{once:true});
      // A phone can hide this tab while the bytes arrive, or reclaim
      // the context before Three takes over. Reuse the verified decode.
      intent.present=()=>{
        if(closed||signal.aborted||document.hidden||surface.active)return;
        // Refit an active catalogue stop at the restored size. A new stop
        // selected during context loss takes precedence over the lost frame.
        const prior=surface.camera,reframe=intent.reframe||surface.fitOnResize;
        if(surface.closed)surface=intent.surface=fresh(reframe?null:prior||seed);
        const handoff=surface.show(data,prior&&!reframe?null:intent.subject);
        if(handoff){
          intent.reframe=false;
          intent.finish=handoff;
          intent.onPreview();
        }
      };
      intent.present();
    }catch(error){
      // A compatibility transfer can fail before the engine arrives too.
      intent.surface?.release();
      if(!signal.aborted&&!intent.interrupted)intent.interrupt(error);
      if(!signal.aborted&&!intent.interrupted)begin();
    }
  }
  function stop(intent){
    closed=true;
    snapshot=null;
    intent?.surface?.release();
    intent?.bridge?.remove();
    edits.clear();
  }
  return {ready,begin,pause,prepare,stop,
    get canPreview(){return enabled&&!closed;},
    restore(state){
      for(const [entry,pose] of edits)Object.assign(state.get(entry).camera,pose);
      if(edits.size)state.touch();
      edits.clear();
    },
    progress(fraction){
      if(closed||started)return;
      lastByte=performance.now();
      const elapsed=lastByte-probeStart;
      // Require a substantial prefix and a projected transfer below
      // half a second. A short RTT alone says little about throughput.
      if(elapsed<=probeWindow&&fraction>=.06&&elapsed<=500*fraction){
        enabled=false;
        begin();
        return;
      }
      if(firstByte==null){firstByte=lastByte;initial=fraction;}
      const duration=fraction>initial?(lastByte-firstByte)/(fraction-initial):0;
      // Overlap one request round-trip with the tail, not the bulk of the mesh.
      const lead=Math.max(.05,Math.min(.19,375/Math.max(1,duration)));
      if(fraction<1-lead||disconnected())return;
      if(staged&&duration>1750){
        // The small lighting strip and thumbnails fit in the first gesture
        // window. The renderer module cannot be cancelled on a new choice.
        warmRoom?.();
        if(fraction===1)tail??=setTimeout(launch,615);
      }else{
        preloadEngine();
        if(fraction>=1-lead*.58)begin();
      }
    },
    async finish(intent){
      closed=true;
      snapshot=null;
      if(!intent)return;
      intent.present=null;
      try{intent.bridge=await intent.finish?.();}
      finally{intent.surface?.release();}
    },
  };
}

// A fast loopback desktop keeps direct access to the master. Public hosts,
// touch devices and constrained networks must not depend on NetworkInformation.
export function streamFor(file){
  const mode=new URLSearchParams(location.search).get('quality');
  if(mode==='original' || !globalThis.createImageBitmap || !globalThis.crypto?.subtle)return null;
  if(mode==='progressive'||IS_SHOWCASE||!local||constrainedNetwork()||
     matchMedia('(pointer:coarse), (max-width:800px)').matches)return STREAMS[file]||null;
  return null;
}
