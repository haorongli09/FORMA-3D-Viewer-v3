// Optional annotation layer. Labels are camera-independent, but a pin is
// clickable only when a live ray actually reaches its calibrated surface.
import { Vector3 } from 'three';
import { PARTS, LANDMARKS } from '../models/landmarks.js';
import { $, el } from '../utils/dom.js';

// Only pair stops with a visible shared motif. A second press follows the
// same route back, without starting another compare mode or storing a pose.
const motifs=[
  ['face','sheng','jing-red'],['face','jing-yellow','jing-white'],
  ['robe','sheng','jing-yellow'],['side','dan','jing-red'],['side','sheng','jing-white'],
];
const shortName={sheng:'生角',dan:'旦角','jing-red':'红谱','jing-yellow':'黄谱','jing-white':'白谱'};

export function guidedVisit(viewer,inspect,select){
  const stage=viewer.canvas.parentElement;
  const keys=['full',...PARTS];
  const line=el('span',{}),link=el('button',{type:'button',id:'glRelated',hidden:true});
  const copy=el('p',{},line,link),title=el('h3',{});
  const text=el('div',{id:'glStory','aria-live':'polite','aria-atomic':'true'},title,copy);
  const strip=el('div',{id:'glStops',role:'group','aria-label':'导览部位'});
  const overlay=el('div',{class:'gl-annotations'});
  let work,part,active=true,delay;
  const tabs=keys.map(k=>el('button',{type:'button','data-part':k,onClick:()=>go(k)}));
  const pins=PARTS.map((k,i)=>{
    const button=el('button',{type:'button',class:'gl-pin','data-part':k,hidden:true,
      onClick:()=>{
        go(k);
        tabs[i+1].focus({preventScroll:true});
      }},el('span',{'aria-hidden':'true'},i+1));
    overlay.append(button);
    return {button,k,point:new Vector3(),normal:new Vector3(),eye:new Vector3()};
  });
  strip.append(...tabs);
  $('bottombar').append(strip);
  document.querySelector('.gl-caption').prepend(text);
  stage.append(overlay);
  const trigger=$('glGuide');
  trigger.setAttribute('aria-pressed','true');
  trigger.textContent='退出导览';
  document.body.classList.add('gl-guided');

  link.addEventListener('click',async()=>{
    if(!active||link.hidden||link.hasAttribute('aria-busy')||viewer.busy||viewer.cameraLocked)return;
    link.setAttribute('aria-busy','true');
    try{await select(link.dataset.peer);}
    finally{link.removeAttribute('aria-busy');}
  });
  function go(k){
    if(!active||!work||viewer.currentEntry!==work||viewer.cameraLocked||!viewer.canInspect)return;
    part=k;
    const stop=LANDMARKS[work.id][k];
    title.replaceChildren(el('span',{},work.name),stop.title);
    line.textContent=stop.copy;
    const pair=motifs.find(([part,a,b])=>part===k&&(work.id===a||work.id===b));
    link.hidden=!pair;
    if(pair){
      const id=pair[1]===work.id?pair[2]:pair[1];
      link.dataset.peer=id;
      link.textContent='转看'+shortName[id]+LANDMARKS[id][k].label+' →';
    }
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(k===keys[i])));
    for(const {button} of pins)button.hidden=true;
    inspect(k);
  }
  function show(entry){
    work=entry;
    const stops=LANDMARKS[entry.id];
    tabs[0].textContent='全貌';
    for(const [i,pin] of pins.entries()){
      const item=stops[pin.k];
      tabs[i+1].replaceChildren(el('span',{},i+1),item.label);
      pin.button.setAttribute('aria-label','近看'+item.title);
      pin.point.fromArray(item.position);
      pin.normal.fromArray(item.normal);
    }
    go(part||'full');
  }

  const world=new Vector3(),ndc=new Vector3(),dir=new Vector3(),normal=new Vector3();
  function project(check){
    if(!active)return;
    const {camera,modelRoot,canvas,size}=viewer;
    if(!viewer.canInspect||viewer.currentEntry!==work||!size||!canvas.getClientRects().length){
      overlay.hidden=true;
      return;
    }
    overlay.hidden=false;
    const bounds=check?canvas.getBoundingClientRect():null;
    const placed=[];
    for(const {button,point,normal:n,k,eye} of pins){
      if(part!=='full'&&k!==part){button.hidden=true;continue;}
      world.copy(point).applyMatrix4(modelRoot.matrixWorld);
      ndc.copy(world).project(camera);
      dir.copy(camera.position).sub(world).normalize();
      normal.copy(n).transformDirection(modelRoot.matrixWorld);
      const x=(1+ndc.x)*size.w/2,y=(1-ndc.y)*size.h/2;
      if(dir.dot(normal)<.035||Math.abs(ndc.z)>1||x<6||x>size.w-6||y<7||y>size.h-7){
        button.hidden=true;continue;
      }
      if(check){
        const hit=viewer.pickExhibit(bounds.x+x,bounds.y+y);
        if(!hit||hit.point.distanceToSquared(world)>.000036){button.hidden=true;continue;}
        eye.copy(dir);
      }else if(button.hidden||eye.dot(dir)<.99){
        button.hidden=true;continue;
      }
      // Put the label in the side margin, leaving the painted detail clear.
      // Close points share the same margin with separate, 44px touch targets.
      const sign=x<size.w*.5?-1:1;
      const margin=Math.min(size.w*.43,size.h*(part==='full' ? .4 : .55));
      // On a narrow face close-up, a horizontal leader would put the
      // number over an eye, hat wing or side jewel. Aim above their line.
      const band=part==='face'&&size.w<size.h*1.2?Math.min(y,size.h*.26):y;
      const base=Math.max(24,Math.min(size.h-24,band));
      const levels=[base,...placed.flatMap(p=>[p.y-48,p.y+48])].sort((a,b)=>Math.abs(a-y)-Math.abs(b-y));
      let left,top;
      for(const side of [sign,-sign]){
        const outside=size.w*.5+margin*side;
        const u=Math.max(24,Math.min(size.w-24,x+Math.max(38,(outside-x)*side)*side));
        if((u-x)*side<24)continue;
        const v=levels.find(t=>t>=24&&t<=size.h-24&&
          placed.every(p=>Math.abs(p.y-t)>44||Math.abs(p.x-u)>44));
        if(v!=null){left=u;top=v;break;}
      }
      if(left==null){button.hidden=true;continue;}
      placed.push({x:left,y:top});
      button.style.transform='translate3d('+(left-22)+'px,'+(top-22)+'px,0)';
      button.style.setProperty('--reach',Math.hypot(x-left,y-top)+'px');
      button.style.setProperty('--direction',Math.atan2(y-top,x-left)+'rad');
      button.hidden=false;
    }
  }
  function follow(){
    project(false);
    clearTimeout(delay);
    // Avoid three 50k-triangle raycasts on every pointer event.
    delay=setTimeout(()=>project(true),90);
  }
  viewer.onExhibitFrame=follow;
  const lost=()=>{overlay.hidden=true;clearTimeout(delay);};
  viewer.canvas.addEventListener('webglcontextlost',lost);
  return {show,go,
    close(){
      active=false;
      viewer.onExhibitFrame=null;
      viewer.canvas.removeEventListener('webglcontextlost',lost);
      clearTimeout(delay);
      strip.remove();text.remove();overlay.remove();
      trigger.setAttribute('aria-pressed','false');
      trigger.textContent='导览';
      document.body.classList.remove('gl-guided');
    },
  };
}
