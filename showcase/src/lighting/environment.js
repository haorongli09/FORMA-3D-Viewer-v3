// Environment lighting + backdrop, entirely offline.
//
// There is no HDRI file in this project, so we use three.js' procedural
// RoomEnvironment - a purpose-built studio box of emissive panels - run through
// PMREMGenerator. That gives real image-based diffuse and specular reflections
// with zero external assets.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PUBLIC_RENDER_PROFILE } from './profile.js';
import { requestRoomData } from '../runtime.js';

// r186 CubeUV samples levels -2 through 4 for roughness >= .21. These are
// the seven exact 16px tiles of our neutral RoomEnvironment at sigma=.04.
// The unlit border is unused. Never apply this atlas to arbitrary Studio assets.
export async function exhibitRoom(strip){
  if(THREE.REVISION!=='186'||!globalThis.crypto?.subtle)return prepareRoom();
  try{
    const result=await (strip??requestRoomData());
    if(!result)return prepareRoom();
    const {buffer}=result;
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
    if(Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==
       '09389a941e24fa2baa4d99e04f3a93383ef81df63e49d8ebc8e474ef10ca1218')
      throw Error('反射数据版本不符');
    const mono=new Uint16Array(buffer),data=new Uint16Array(336*64*4);
    for(let i=0;i<mono.length;i++){
      const j=i*4;
      data[j]=data[j+1]=data[j+2]=mono[i];
      data[j+3]=0x3c00;
    }
    const texture=new THREE.DataTexture(data,336,64,THREE.RGBAFormat,THREE.HalfFloatType);
    texture.mapping=THREE.CubeUVReflectionMapping;
    texture.magFilter=texture.minFilter=THREE.LinearFilter;
    texture.userData.exhibitOnly=true;
    texture.needsUpdate=true;
    return texture;
  }catch{
    return prepareRoom();
  }
}

export const BACKDROPS = {
  ink:      { outer: '#0e1014', inner: '#525051', halt: 0.66, wash: true },
  charcoal: { outer: '#080a0c', inner: '#1e242c', halt: 0.55 },
  slate:    { outer: '#070a0e', inner: '#18242f', halt: 0.6 },
  warm:     { outer: '#0b0907', inner: '#2a2320', halt: 0.55 },
  void:     { outer: '#000000', inner: '#0a0c0e', halt: 0.7 },
};

function makeBackdropTexture(spec) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S * 0.5, S * 0.46, 0, S * 0.5, S * 0.46, S * 0.62);
  grad.addColorStop(0, spec.inner);
  grad.addColorStop(spec.halt, mixHex(spec.inner, spec.outer, 0.65));
  grad.addColorStop(1, spec.outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  if (spec.wash) {
    // Warm pool on the floor, with a continuous sweep instead of a horizon line.
    g.save();
    g.translate(.5*S, .8*S);
    g.scale(1, .39);
    const floor = g.createRadialGradient(0, 0, 0, 0, 0, S*.54);
    floor.addColorStop(0, 'rgba(158,131,101,.43)');
    floor.addColorStop(1, 'rgba(98,87,81,0)');
    g.fillStyle = floor;
    g.fillRect(-S,-S,2*S,2*S);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.userData.shared = true;
  return tex;
}

function parseHex(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(rgb) {
  return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
function mixHex(a, b, t) {
  const A = parseHex(a), B = parseHex(b);
  return toHex(A.map((v, i) => v + (B[i] - v) * t));
}

// WebGL's first GGX convolution can compile synchronously for hundreds of milliseconds.
// Keep the same RoomEnvironment and return only its generated half-float reflection map.
async function bakeRoom({data:{moduleUrl,scene,sigma}}){
  const THREE=await import(moduleUrl);
  self.postMessage({stage:'modules'});
  const renderer=new THREE.WebGLRenderer({canvas:new OffscreenCanvas(1,1),powerPreference:'high-performance'});
  try {
    const room=new THREE.ObjectLoader().parse(scene);
    const generator=new THREE.PMREMGenerator(renderer);
    const rt=generator.fromScene(room,sigma);
    renderer.setRenderTarget(rt);
    const gl=renderer.getContext();
    const {width,height}=rt;
    const type=gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
    if(type!==gl.HALF_FLOAT && type!==gl.FLOAT)throw new Error('Unsupported reflection readback');
    const pixels=new (type===gl.FLOAT?Float32Array:Uint16Array)(4*width*height);
    gl.readPixels(0,0,width,height,gl.RGBA,type,pixels);
    if(gl.getError()!==gl.NO_ERROR || !pixels.some((n,i)=>i%4!==3 && n>0))throw new Error('Invalid reflection map');
    const data=type===gl.FLOAT?Uint16Array.from(pixels,n=>THREE.DataUtils.toHalfFloat(n)):pixels;
    const moduleBytes=performance.getEntriesByType('resource').reduce((sum,e)=>sum+e.encodedBodySize,0);
    self.postMessage({width,height,data,moduleBytes},[data.buffer]);
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export async function prepareRoom({signal,sigma=.04}={}){
  if(signal?.aborted)return null;
  if(navigator.connection?.saveData || ['2g','slow-2g'].includes(navigator.connection?.effectiveType) || navigator.deviceMemory<=2)return null;
  if(typeof OffscreenCanvas==='undefined'||typeof Worker==='undefined'||!import.meta.resolve)return null;
  let worker,url,timer,cancel;
  const room=new RoomEnvironment();
  try {
    const script='self.onmessage=event=>('+bakeRoom.toString()+')(event).catch(e=>self.postMessage({error:e.message}));';
    url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
    worker=new Worker(url,{type:'module'});
    const result=await new Promise(resolve=>{
      cancel=()=>resolve(null);
      // A slow module fetch must not consume the GPU's entire compilation window.
      // Both stages have hard limits, and a failed worker always uses the local path.
      timer=setTimeout(cancel,navigator.connection?.effectiveType==='3g'?5500:3500);
      signal?.addEventListener('abort',cancel,{once:true});
      worker.onmessage=({data})=>{
        if(data?.stage!=='modules'){resolve(data);return;}
        clearTimeout(timer);
        timer=setTimeout(cancel,3500);
      };
      worker.onerror=e=>{e.preventDefault();resolve(null);};
      room.updateMatrixWorld(true);
      worker.postMessage({moduleUrl:import.meta.resolve('three'),scene:room.toJSON(),sigma});
    });
    if(!result?.data)return null;
    const texture=new THREE.DataTexture(result.data,result.width,result.height,THREE.RGBAFormat,THREE.HalfFloatType);
    texture.mapping=THREE.CubeUVReflectionMapping;
    texture.userData.moduleBytes=result.moduleBytes;
    texture.magFilter=texture.minFilter=THREE.LinearFilter;
    // Context recovery regenerates the room. Do not pin another copy after upload.
    texture.onUpdate=()=>{texture.image.data=null;texture.onUpdate=null;};
    texture.needsUpdate=true;
    return texture;
  } catch { return null; }
  finally {
    clearTimeout(timer);
    if(cancel)signal?.removeEventListener('abort',cancel);
    worker?.terminate();
    if(url)URL.revokeObjectURL(url);
    room.dispose();
  }
}

export class Environment {
  constructor(renderer, scene, prepared) {
    this.renderer = renderer;
    this.scene = scene;
    this.envRT = null;
    this.backdrop = null;
    this.backdropKey = null;
    if(prepared){
      prepared.userData.shared=true;
      scene.environment=prepared;
      scene.environmentIntensity=PUBLIC_RENDER_PROFILE.environmentIntensity;
    }else this.build();
  }

  releaseMap(){
    if(this.envRT)this.envRT.dispose();
    else this.scene.environment?.dispose();
    this.envRT=null;
    this.scene.environment=null;
  }

  requireFull(){
    if(!this.scene.environment?.userData.exhibitOnly)return;
    const previous=this.scene.environment;
    this.build(this.scene.environmentIntensity);
    previous.dispose();
  }

  build(intensity=PUBLIC_RENDER_PROFILE.environmentIntensity) {
    const pmrem = new THREE.PMREMGenerator(this.renderer);

    const room = new RoomEnvironment();
    this.envRT = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = intensity;

    room.dispose();
    pmrem.dispose();

    // Keep for the lifetime of the page.
    this.envRT.texture.userData.shared = true;
  }

  setIntensity(v) { this.scene.environmentIntensity = v; }

  setBackdrop(key) {
    const spec = BACKDROPS[key] || BACKDROPS.charcoal;
    if (this.backdropKey === key && this.backdrop) return this.backdrop;
    if (this.backdrop) { this.backdrop.dispose(); this.backdrop = null; }
    this.backdrop = makeBackdropTexture(spec);
    this.scene.background = this.backdrop;
    this.backdropKey = key;
    return this.backdrop;
  }

  dispose() {
    if (this.backdrop) { this.backdrop.dispose(); this.backdrop = null; }
    this.releaseMap();
    this.scene.background = null;
  }
}
