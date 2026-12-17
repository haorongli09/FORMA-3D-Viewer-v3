import { readMesh, uvWeights } from './meshCodec.js';
import { weldedField } from './weld.js';
import { fetchStreamPart } from './registry.js';

async function inflate(buffer){
  const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

// Only the five integrity-checked, single-map streams take this path. Decode
// the embedded AVIF while calculating positions and normals on the worker.
async function previewImage(glb){
  try{
    const n=new DataView(glb).getUint32(12,true);
    const {bufferViews,images}=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,n)));
    const view=bufferViews[images[0].bufferView];
    const bytes=new Uint8Array(glb,n+28+view.byteOffset,view.byteLength);
    return await createImageBitmap(new Blob([bytes],{type:'image/avif'}),
      {colorSpaceConversion:'none',premultiplyAlpha:'none'});
  }catch{return null;}
}

async function decode(input,inflate,read,weld,previewImage,predict){
  const [buffer,delta]=await Promise.all([inflate(input.buffer),input.exact&&inflate(input.exact)]);
  const pending=input.wantImage&&previewImage(buffer);
  try{
    const glb=read(buffer,delta,weld,predict);
    return {glb,image:await pending||null};
  }catch(error){
    (await pending)?.close?.();
    throw error;
  }
}

// Both the orbit and the renderer need the same checked texture. A blocked
// WebP must obey the small part's retry policy, including Retry-After.
export async function unpackPreview(transfer,signal,stream){
  const decoded=await unpack(transfer,signal,stream.preview.hash);
  if(decoded.image)return decoded;
  signal.throwIfAborted();
  const part=stream.compatible;
  const {buffer}=await fetchStreamPart(part.url,null,{signal,maxBytes:part.bytes,priority:'high'});
  signal.throwIfAborted();
  const image=await createImageBitmap(new Blob([buffer],{type:'image/webp'}),
    {colorSpaceConversion:'none',premultiplyAlpha:'none'});
  return {...decoded,image,compatible:true};
}

// Construct the isolated decoder during transfer. Never send it a partial
// or unverified response. The decode timeout starts only after delivery.
export async function unpack(transfer,signal,hash,coarse){
  let url,worker,timeout,stop,failed=false,input;
  try{
    if(typeof Worker==='function'&&typeof DecompressionStream==='function'){
      try{
        const code='self.onmessage=async({data})=>{try{const result=await ('+decode.toString()+
          ')(data,'+[inflate,readMesh,weldedField,previewImage,uvWeights].map(f=>f.toString()).join(',')+
          ');const {glb,image}=result;self.postMessage(result,image?[glb,image]:[glb])}catch{self.postMessage(null)}}';
        url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
        worker=new Worker(url,{name:'forma-preview'});
        worker.onerror=e=>{e.preventDefault();failed=true;stop?.();};
      }catch{failed=true;} // Host policy may disallow blob workers.
    }
    const {buffer}=await transfer;
    signal.throwIfAborted();
    input={buffer:coarse||buffer,exact:coarse&&buffer,wantImage:!coarse};
    if(worker&&!failed){
      const result=await new Promise(resolve=>{
        stop=()=>resolve(null);
        signal.addEventListener('abort',stop,{once:true});
        timeout=setTimeout(stop,2500);
        worker.onmessage=({data})=>resolve(data);
        worker.onmessageerror=stop;
        try{worker.postMessage(input);}catch{stop();}
      });
      if(result){
        const mark=coarse?'forma-precision-worker':'forma-preview-worker';
        performance.clearMarks(mark);
        performance.mark(mark,{detail:hash});
        // A device may expose an AVIF decoder on the window only. The
        // verified image bytes remain in this same GLB after reconstruction.
        if(!coarse&&!result.image&&!signal.aborted)result.image=await previewImage(result.glb);
        return {...result,packed:input.buffer};
      }
    }
  }finally{
    clearTimeout(timeout);
    if(stop)signal.removeEventListener('abort',stop);
    worker?.terminate();
    if(url)URL.revokeObjectURL(url);
  }
  signal.throwIfAborted();
  const unzip=async bytes=>typeof DecompressionStream==='function'?inflate(bytes):
    (await import('three/addons/libs/fflate.module.js')).gunzipSync(new Uint8Array(bytes)).buffer;
  const result=await decode(input,unzip,readMesh,weldedField,previewImage,uvWeights);
  return {...result,packed:input.buffer};
}
