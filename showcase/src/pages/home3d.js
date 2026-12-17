import * as THREE from 'three';
import { createExhibitionScene } from './exhibitionScene.js';
import { createFramePacer } from '../utils/framePacer.js';

// Small screens / reduced motion use the coherent still without fetching five GLBs.
export function createHero3D({ container, onMotion } = {}) {
  let active=false,paused=false,disposed=false,session=null,raf=0,last=0,elapsed=0,frames=0;
  let cancelDelay,needsResize=false,slowFrames=0;
  const pacer=createFramePacer();
  function halt(){cancelAnimationFrame(raf);raf=0;last=0;slowFrames=0;pacer.reset();}
  function render(){if(session?.scene)session.renderer.render(session.scene.scene,session.scene.camera);}
  function tick(now){
    raf=0;
    if(!active||document.hidden||paused||!session?.scene)return;
    if(pacer.due(now)){
      elapsed+=last?Math.min(now-last,100):0;last=now;
      const {camera}=session.scene;
      camera.position.x=.5+Math.sin(elapsed/14000)*.09;camera.lookAt(0,.84,0);
      const begin=performance.now();
      render();
      container.dataset.frames=String(++frames);
      // Yield one more frame only after sustained main-thread pressure.
      // A slow start must never leave the exhibition permanently frozen.
      slowFrames=performance.now()-begin>45?slowFrames+1:0;
      if(slowFrames>=45){raf=requestAnimationFrame(()=>{raf=0;animate();});return;}
    }
    raf=requestAnimationFrame(tick);
  }
  function animate(){if(!raf&&active&&!document.hidden&&!paused&&session?.scene)raf=requestAnimationFrame(tick);}
  function resize(){
    needsResize=true;
    if(!active||document.hidden)return;
    const w=container.clientWidth,h=container.clientHeight;
    if(!w||!h||!session?.scene)return;
    session.renderer.setSize(w,h);session.scene.frame(w/h);render();needsResize=false;
    // The scene can finish during a brief scroll. Keep the original poster
    // until the first visible render, including its full shadow pass.
    if(container.dataset.modelState!=='ready'){
      session.renderer.shadowMap.autoUpdate=false;
      container.dataset.figures=String(session.scene.figures.size);
      container.dataset.modelState='ready';
      onMotion?.(paused?'paused':'playing');animate();
    }
  }
  function release(){
    clearTimeout(cancelDelay);
    halt();const old=session;session=null;
    if(!old)return;
    old.controller.abort();old.scene?.dispose();old.renderer.dispose();old.renderer.forceContextLoss();old.renderer.domElement.remove();
    container.dataset.modelState='poster';
    delete container.dataset.figures;
    delete container.dataset.frames;
    delete container.dataset.roomBytes;
  }
  async function load(){
    if(session||disposed||!active||document.hidden)return;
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
      container.dataset.roomBytes=String(own.scene.scene.environment.userData.moduleBytes??0);
      frames=0;resize();
    }catch{
      // Failed upgrades leave the complete still visible; late loads release resources.
      if(session===own){release();onMotion?.('still');}
    }
  }
  const ro=new ResizeObserver(resize);ro.observe(container);
  // Keep a completed scene for a return to the top. If a visitor scrolls
  // past the hero, let a short scroll bounce pass before abandoning a fetch.
  function suspend(immediate){
    active=false;halt();clearTimeout(cancelDelay);
    if(!session||session.scene)return;
    if(immediate)release();
    else cancelDelay=setTimeout(()=>{if(!active&&!session?.scene)release();},650);
  }
  container.dataset.modelState='poster';
  return {
    start(){
      clearTimeout(cancelDelay);
      if(disposed||active)return;
      active=true;
      if(needsResize&&session?.scene)resize();
      load();animate();
    },
    suspend,
    stop(){active=false;release();},
    toggleMotion(){paused=!paused;if(paused)halt();else animate();onMotion?.(paused?'paused':'playing');},
    dispose(){disposed=true;active=false;release();ro.disconnect();},
  };
}
