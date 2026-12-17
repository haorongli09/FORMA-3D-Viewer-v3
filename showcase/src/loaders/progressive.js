// A single mesh through first inspection, exact vertex restoration and HD.
import { TextureSource } from 'three';
import { fetchStreamPart, fetchWithProgress, previewInterrupted, waitForPage } from './registry.js';
import { disposeObject } from '../utils/dispose.js';
import { unpack, unpackPreview } from './unpack.js';

function mapsOf(root,size){
  const materials=new Set();
  root.traverse(o=>{
    if(!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
  });
  const maps=new Set([...materials].map(m=>m?.map));
  const [map]=maps;
  if(maps.size!==1 || map?.image?.width!==size || map.image.height!==size)
    throw Error('baseColorTexture 缺失或尺寸不符');
  return {materials,map};
}

// parse() must return a new, privately owned root. Never reuse partial data on fallback.
export async function loadExhibit(file,stream,{download,signal,onProgress,checkpoint},parse){
  const options={signal,idleMs:15000};
  if(stream){
    let loaded,image;
    try{
      const {preview}=stream;
      const prepared=download?.decoded;
      const transfer=download ? download.take(onProgress,signal,prepared) :
        fetchStreamPart(preview.url,onProgress,{signal,maxBytes:preview.bytes,checkpoint});
      const {glb,image:bitmap,packed,compatible:fallback=false}=await (
        prepared?transfer:unpackPreview(transfer,signal,stream));
      image=bitmap;
      signal.throwIfAborted();
      loaded=await parse(glb,image);
      signal.throwIfAborted();
      const {map}=mapsOf(loaded.root,stream.size);
      if(map.image!==image)throw Error('展品贴图绑定不符');
      if(fallback)map.userData.mimeType='image/webp';
      loaded.stream=stream;
      loaded.coarse=packed;
      loaded.skipFine=fallback;
      // Only count a complete transfer on this origin. Cached responses and
      // range resumes are poor indicators of the next request's bandwidth.
      const timing=performance.getEntriesByName?.(new URL(preview.url,document.baseURI).href,'resource')?.at(-1);
      loaded.slowFirst=timing?.encodedBodySize===preview.bytes&&timing.transferSize>0&&
        timing.responseEnd-timing.responseStart>950;
      return loaded;
    }catch(error){
      if(loaded)disposeObject(loaded.root,{closeImages:true});
      if(image?.width)image.close();
      signal.throwIfAborted();
      if(previewInterrupted(error))throw error;
      console.warn('[exhibit] 改用完整原件',error.message);
      download=null;
    }
  }
  const {buffer}=await (download ? download.take(onProgress,signal) :
    fetchWithProgress(file,onProgress,options));
  signal.throwIfAborted();
  return parse(buffer);
}

async function restorePrecision(loaded,signal,onProgress,redraw){
  const {correction}=loaded.stream;
  // A verified part still belongs to this model while its publication is
  // deferred. Reopening it must not displace a later HD range checkpoint.
  const transfer=loaded.pendingCorrection ? {buffer:loaded.pendingCorrection} :
    fetchStreamPart(correction.url,onProgress,{
      signal,background:true,maxBytes:correction.bytes,checkpoint:loaded,
    }).then(async result=>{
      signal.throwIfAborted();
      loaded.pendingCorrection=result.buffer;
      if(document.hidden)await waitForPage(signal);
      return result;
    });
  const {glb}=await unpack(transfer,signal,correction.hash,loaded.coarse);
  if(document.hidden)await waitForPage(signal);
  signal.throwIfAborted();
  const n=new DataView(glb).getUint32(12,true);
  const {bufferViews}=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,n)));
  const geom=loaded.root.getObjectByProperty('isMesh',true).geometry;
  const list=[geom.index,geom.attributes.position,geom.attributes.uv,geom.attributes.normal];
  // Validate all four arrays before publishing any of them. Keep the same
  // mesh, attribute objects, camera, material, skin and GPU buffer bindings.
  const data=list.map((attr,i)=>{
    if(attr.array.byteLength!==bufferViews[i].byteLength)throw Error('精细模型尺寸不符');
    return new attr.array.constructor(glb,n+28+bufferViews[i].byteOffset,attr.array.length);
  });
  // Keep downloading the texture even if the visitor is comparing grades.
  // Postpone only the in-place publication. A switch discards the listener.
  function publish(){
    // A blur releases the comparison even if the tab is still in the
    // background. Re-check both conditions each time it becomes eligible.
    if(signal.aborted)return;
    if(document.hidden){
      document.addEventListener('visibilitychange',publish,{once:true,signal});
      return;
    }
    if(loaded.heldQuality){
      loaded.heldQuality.signal.addEventListener('abort',publish,{once:true,signal});
      return;
    }
    for(let i=0;i<list.length;i++){
      list[i].array.set(data[i]);
      list[i].needsUpdate=true;
    }
    if(geom.boundingBox)geom.computeBoundingBox();
    geom.computeBoundingSphere();
    loaded.coarse=null;
    delete loaded.pendingCorrection;
    redraw(true);
  }
  publish();
}

// Keep the visible preview intact until every row and the final mipmaps are
// ready. Three r186 allocates storage when source.dataReady is false. The same
// bitmap remains on the texture so a restored WebGL context can re-upload it.
async function uploadHD(renderer,texture,signal){
  const {width,height}=texture.image;
  const source=texture.clone();
  const generate=texture.generateMipmaps;
  let frame,resume;
  const stop=()=>{cancelAnimationFrame(frame);resume?.();};
  signal.addEventListener('abort',stop,{once:true});
  try{
    texture.source.dataReady=false;
    renderer.initTexture(texture);
    texture.source.dataReady=true;
    const rows=256;
    for(let y=0;y<height;y+=rows){
      if(y)await new Promise(resolve=>{resume=resolve;frame=requestAnimationFrame(resolve);});
      if(document.hidden)await waitForPage(signal);
      signal.throwIfAborted();
      const end=Math.min(y+rows,height);
      texture.generateMipmaps=generate&&end===height;
      const region={min:{x:0,y},max:{x:width,y:end}};
      renderer.copyTextureToTexture(source,texture,region,{x:0,y});
    }
  }finally{
    signal.removeEventListener('abort',stop);
    texture.source.dataReady=true;
    texture.generateMipmaps=generate;
    source.dispose();
  }
}

// Swap only after every mip has reached the GPU. A cancelled upload never
// touches the material, including when the definitive WebP wins the race.
async function installMap(loaded,renderer,buffer,signal,fine){
  const type=fine?'image/avif':'image/webp';
  let image,next;
  try{
    if(document.hidden)await waitForPage(signal);
    signal.throwIfAborted();
    image=await createImageBitmap(new Blob([buffer],{type}),
      {colorSpaceConversion:'none',premultiplyAlpha:'none'});
    if(document.hidden)await waitForPage(signal);
    signal.throwIfAborted();
    if(image.width!==2048 || image.height!==2048)throw Error('高清尺寸不符');
    const {materials,map}=mapsOf(loaded.root,loaded.fineBound?2048:loaded.stream.size);
    next=map.clone();
    next.source=new TextureSource(image);
    next.userData.mimeType=type;
    next.needsUpdate=true;
    await uploadHD(renderer,next,signal);
    signal.throwIfAborted();
    // A comparison can begin midway through the upload. The unbound
    // texture stays private until release, or is disposed on cancellation.
    while(loaded.heldQuality||document.hidden){
      if(document.hidden){await waitForPage(signal);continue;}
      const release=loaded.heldQuality.signal;
      await new Promise(resolve=>{
        release.addEventListener('abort',resolve,{once:true,signal});
        signal.addEventListener('abort',resolve,{once:true,signal:release});
      });
      signal.throwIfAborted();
    }
    if(renderer.getContext().isContextLost())throw Error('图形上下文中断');
    for(const m of materials)m.map=next;
    loaded.fineBound=fine;
    next=image=null;
    map.dispose();
    map.image.close?.();
  }finally{
    next?.dispose();
    image?.close?.();
  }
}

// This handle belongs to a mounted view, never to a cached model.
export function enhance(loaded,renderer,container,redraw,inspecting){
  if(!loaded?.stream)return;
  const {hd,fine,correction}=loaded.stream;
  const controller=new AbortController(),{signal}=controller;
  const badge=document.createElement('div');
  badge.className='exhibit-quality';
  badge.setAttribute('role','status');
  badge.setAttribute('aria-live','polite');
  const retry=document.createElement('button');
  retry.type='button';
  retry.textContent='重试高清';
  const progress=document.createElement('progress');
  progress.max=1;
  const meter=document.createElement('span'),percent=document.createElement('span');
  meter.className='quality-meter';
  meter.setAttribute('aria-live','off');
  percent.setAttribute('aria-hidden','true');
  meter.append(progress,percent);
  function transferred(fraction){
    progress.value=fraction;
    // The final transfer can finish before the texture is ready to display.
    // Keep the actual fraction for assistive technology and announce the
    // installation once. Never read out one live update per network chunk.
    const value=Math.min(99,Math.floor(fraction*100))+'%';
    if(value!==percent.textContent)percent.textContent=value;
  }
  let scheduled,busy=false,optional,timer,waiting=false,reconnected=false;
  let preparingPreview=false,lastDetailByte=0;
  function showProgress(preparing=false){
    preparingPreview=preparing;
    progress.setAttribute('aria-label',preparing?'预览已可操作，正在准备高清':'无损原图加载进度');
    badge.replaceChildren(loaded.fineBound?'精细预览':preparing?'预览可操作':'高清载入中',meter);
  }
  // A close-up can spend the first transfer on a detail map. Show its
  // provisional state immediately, without counting it toward the original.
  showProgress(loaded.slowFirst && eligible());
  container.append(badge);
  function stop(){
    controller.abort();
    optional?.abort();
    cancelAnimationFrame(scheduled);
    clearTimeout(timer);
    badge.remove();
  }

  function eligible(){
    return inspecting&&fine&&!optional&&!loaded.skipFine&&!loaded.fineBound&&!loaded.pendingHD&&!signal.aborted&&
      !document.hidden&&!navigator.connection?.saveData&&!(navigator.deviceMemory<=2);
  }
  // Only a deliberate close view can use the intermediate map. Release the
  // original transfer as soon as the optional bytes arrive, before decoding.
  async function sharpen(resume){
    optional=new AbortController();
    const {signal}=optional;
    try{
      const {buffer}=await fetchWithProgress(fine.url,resume&&((_,received)=>{
        // Start the next handshake while the last part of this map arrives.
        if(received>=fine.bytes*.88)resume();
        else if(received>0)lastDetailByte=performance.now();
      }),{
        signal,priority:'high',idleMs:4000,resumeOnce:false,maxBytes:fine.bytes,
      });
      resume?.();
      await installMap(loaded,renderer,buffer,signal,true);
      showProgress();
      redraw();
    }catch(err){
      resume?.();
      if(!signal.aborted){
        loaded.skipFine=true;
        console.warn('[exhibit] 精细预览不可用，继续载入原图',err.message);
      }
    }
  }

  async function upgrade(){
    if(busy||signal.aborted)return;
    waiting=false;
    busy=true;
    const started=performance.now(),total=correction.bytes+hd.bytes;
    const initial=(loaded.coarse&&!loaded.pendingCorrection?0:correction.bytes)+(loaded.partial?.received||0);
    transferred(initial/total);
    if(!progress.isConnected || preparingPreview)showProgress();
    let pendingDetail;
    function advance(received,remaining,pausable){
      transferred(received/total);
      // Keep the original moving during the handshake. Yield only once
      // the requested map is actually transferring, never on a stalled URL.
      if(pendingDetail&&lastDetailByte&&pausable&&remaining>fine.bytes*.6){
        const wait=pendingDetail;
        pendingDetail=null;
        return ()=>wait;
      }
      if(!eligible())return;
      const elapsed=performance.now()-started,left=total-received;
      if(elapsed<650||left<fine.bytes*3||elapsed*left<(received-initial)*4500)return;
      if(!inspecting())return;
      if(pausable&&remaining>fine.bytes*.8&&(received-initial)<elapsed*240){
        pendingDetail=detailFirst();
        pendingDetail.then(()=>{pendingDetail=null;});
      }else sharpen();
    }
    try{
      if(document.hidden)await waitForPage(signal);
      if(loaded.coarse){
        await restorePrecision(loaded,signal,(_,n,size,canPause)=>advance(n,size-n,canPause),redraw);
        signal.throwIfAborted();
      }
      // Keep only the checked compressed original across an interrupted
      // decode or upload. The private GPU texture and bitmap are disposable.
      if(!loaded.pendingHD){
        if(document.hidden)await waitForPage(signal);
        const result=await fetchStreamPart(hd.url,(_,n,size,canPause)=>advance(correction.bytes+n,size-n,canPause),{
          signal,priority:'low',background:true,maxBytes:hd.bytes,checkpoint:loaded,
        });
        signal.throwIfAborted();
        loaded.pendingHD=result.buffer;
      }
      optional?.abort();
      badge.replaceChildren('正在应用高清');
      await installMap(loaded,renderer,loaded.pendingHD,signal,false);
      delete loaded.pendingHD;
      loaded.stream=null;
      stop();
      redraw();
    }catch(error){
      optional?.abort();
      if(signal.aborted)return;
      console.warn('[exhibit] 高清暂不可用',error.message);
      // Don't turn an online event into another request after a 429,
      // a corrupt payload or an earlier successful recovery attempt.
      const offline=navigator.onLine===false &&
        (error instanceof TypeError||error.name==='TimeoutError'||error.name==='NetworkError');
      waiting=offline&&!reconnected;
      badge.replaceChildren(offline?'离线预览':loaded.fineBound?'精细预览':'正在预览',retry);
    }finally{busy=false;}
  }
  function resume(){
    if(!waiting||document.hidden||navigator.onLine===false)return;
    reconnected=true;
    upgrade();
  }
  retry.addEventListener('click',()=>{reconnected=false;upgrade();});
  window.addEventListener('online',resume,{signal});
  document.addEventListener('visibilitychange',resume,{signal});
  // A brief first gesture window on a measured slow link lets an immediate
  // pinch or a detail link precede geometry corrections. Never stall the
  // lossless upgrade on an optional transfer or hold a hidden tab open.
  function detailFirst(){
    return new Promise(resolve=>{
      let released=false;
      const start=()=>{
        if(released)return;
        clearTimeout(timer);
        released=true;
        resolve();
      };
      // A working detail transfer gets the lane until its tail. Never let
      // missing, stalled, or trickling optional data block the original.
      const deadline=performance.now()+5500;
      function releaseLane(){
        const remaining=Math.min(deadline,lastDetailByte+750)-performance.now();
        if(!lastDetailByte||remaining<=0)start();
        else timer=setTimeout(releaseLane,remaining);
      }
      timer=setTimeout(releaseLane,1800);
      sharpen(start);
    });
  }
  function prioritize(deadline){
    if(signal.aborted||busy)return;
    if(!eligible())return upgrade();
    if(inspecting()){
      detailFirst().then(upgrade);
    }else if(performance.now()<deadline){
      scheduled=requestAnimationFrame(()=>prioritize(deadline));
    }else upgrade();
  }
  scheduled=requestAnimationFrame(()=>{scheduled=requestAnimationFrame(()=>{
    if(loaded.slowFirst&&eligible()){
      loaded.slowFirst=false;
      prioritize(performance.now()+265);
    }else upgrade();
  });});
  return stop;
}
