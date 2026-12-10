import * as THREE from 'three';
import { createExhibitionScene } from './exhibitionScene.js';
import { createFramePacer } from '../utils/framePacer.js';

// Small screens / reduced motion use the coherent still without fetching five GLBs.
export function createHero3D({ container, onMotion } = {}) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),small=matchMedia('(max-width:767px)');
  let active=false,visible=false,paused=false,disposed=false,session=null,raf=0,last=0,elapsed=0,frameCost=0,frames=0;
  const pacer=createFramePacer();
  function halt(){cancelAnimationFrame(raf);raf=0;last=0;pacer.reset();}
  function render(){if(session?.scene)session.renderer.render(session.scene.scene,session.scene.camera);}
  function tick(now){
    raf=0;
    if(!active||!visible||document.hidden||paused||!session?.scene)return;
    if(pacer.due(now)){
      elapsed+=last?Math.min(now-last,100):0;last=now;
      const {camera}=session.scene;
      camera.position.x=.5+Math.sin(elapsed/14000)*.09;camera.lookAt(0,.84,0);
      const begin=performance.now();render();frameCost+=performance.now()-begin;frames++;
      container.dataset.frames=String(frames);
      if(frames===45&&frameCost/frames>45){container.dataset.motion='still';paused=true;onMotion?.('still');return;}
    }
    raf=requestAnimationFrame(tick);
  }
  function animate(){if(!raf&&active&&visible&&!document.hidden&&!paused&&session?.scene)raf=requestAnimationFrame(tick);}
  function resize(){
    const w=container.clientWidth,h=container.clientHeight;
    if(!w||!h||!session?.scene)return;
    session.renderer.setSize(w,h);session.scene.frame(w/h);render();
  }
  function release(){
    halt();const old=session;session=null;
    if(!old)return;
    old.controller.abort();old.scene?.dispose();old.renderer.dispose();old.renderer.forceContextLoss();old.renderer.domElement.remove();
    container.dataset.modelState='poster';
  }
  async function load(){
    if(session||disposed||!active||!visible||small.matches||reduced.matches||navigator.connection?.saveData)return;
    let renderer,own;
    try{
      renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power'});
      renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NeutralToneMapping;
      renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
      own={renderer,controller:new AbortController(),scene:null};session=own;
      renderer.domElement.className='cur-live';renderer.domElement.setAttribute('aria-hidden','true');
      renderer.domElement.addEventListener('webglcontextlost',()=>{if(session===own){release();onMotion?.('still');}});
      container.append(renderer.domElement);container.dataset.modelState='loading';
      own.scene=await createExhibitionScene(renderer,{signal:own.controller.signal,previewFile:'./assets/curatorial-home/ensemble.glb.gz'});
      if(session!==own){own.scene.dispose();return;}
      resize();renderer.shadowMap.autoUpdate=false;
      container.dataset.modelState='ready';container.dataset.figures=String(own.scene.figures.size);
      frames=0;frameCost=0;onMotion?.(paused?'paused':'playing');animate();
    }catch{
      // Failed upgrades leave the complete still visible; late loads release resources.
      if(session===own){release();onMotion?.('still');}else renderer?.dispose();
    }
  }
  const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible){load();animate();}else halt();},{threshold:.03});io.observe(container);
  const ro=new ResizeObserver(resize);ro.observe(container);
  function preference(){release();onMotion?.('still');if(active)load();}
  function visibility(){document.hidden?halt():animate();}
  reduced.addEventListener('change',preference);small.addEventListener('change',preference);document.addEventListener('visibilitychange',visibility);
  container.dataset.modelState='poster';
  return {
    start(){active=true;load();animate();},stop(){active=false;release();},
    toggleMotion(){paused=!paused;if(paused)halt();else animate();onMotion?.(paused?'paused':'playing');},
    dispose(){disposed=true;active=false;release();io.disconnect();ro.disconnect();reduced.removeEventListener('change',preference);small.removeEventListener('change',preference);document.removeEventListener('visibilitychange',visibility);},
  };
}
