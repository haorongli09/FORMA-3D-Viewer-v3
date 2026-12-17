// Optional annotation layer. Labels are camera-independent, but a pin is
// clickable only when a live ray actually reaches its calibrated surface.
import { PARTS, LANDMARKS } from '../models/landmarks.js';
import { $, el } from '../utils/dom.js';

// First match is the default. Some motifs cross parts (e.g. pearls above
// the brow and on a crown). An explicit return takes priority for one stop.
const motifs=[
  ['face','sheng','jing-red'],['face','jing-yellow','jing-white'],
  ['robe','sheng','jing-yellow'],['side','dan','jing-red'],['side','sheng','jing-white'],
  ['face','dan','jing-red','side'],['robe','dan','jing-yellow','side'],
  ['robe','jing-red','sheng'],['robe','jing-white','jing-yellow'],
];
function related(id,part){
  for(const [left,a,b,right=left] of motifs){
    if(id===a&&part===left)return {id:b,part:right};
    if(id===b&&part===right)return {id:a,part:left};
  }
}
const shortName={sheng:'生角',dan:'旦角','jing-red':'红谱','jing-yellow':'黄谱','jing-white':'白谱'};

// The public chapter can be read before the renderer is ready. Keep the
// same controls, text and focus through the first frame and the HD handoff.
function guidePanel(){
  const keys=['full',...PARTS];
  const line=el('span',{}),link=el('button',{type:'button',id:'glRelated',hidden:true});
  const copy=el('p',{},line,link),title=el('h3',{});
  const text=el('div',{id:'glStory','aria-live':'polite','aria-atomic':'true'},title,copy);
  const strip=el('div',{id:'glStops',role:'group','aria-label':'导览部位'});
  let choose,entry;
  const tabs=keys.map(k=>el('button',{type:'button','data-part':k,onClick:()=>choose(k)}));
  strip.append(...tabs);
  $('bottombar').append(strip);
  document.querySelector('.gl-caption').prepend(text);
  document.body.classList.add('gl-guided');
  const trigger=$('glGuide');
  trigger.setAttribute('aria-pressed','true');
  trigger.textContent='退出导览';
  trigger.disabled=false;
  function read(work,k,back,onStop){
    choose=onStop;
    if(entry!==work){
      entry=work;
      tabs[0].textContent='全貌';
      PARTS.forEach((key,i)=>tabs[i+1].replaceChildren(el('span',{},i+1),LANDMARKS[work.id][key].label));
    }
    const stop=LANDMARKS[work.id][k];
    title.replaceChildren(el('span',{},work.name),stop.title);
    line.textContent=stop.copy;
    const peer=back||related(work.id,k);
    link.hidden=!peer;
    if(peer){
      link.dataset.peer=peer.id;
      link.dataset.part=peer.part;
      const label=shortName[peer.id]+LANDMARKS[peer.id][peer.part].label;
      link.textContent=back?'← 回看'+label:'转看'+label+' →';
    }else{
      delete link.dataset.peer;
      delete link.dataset.part;
      link.textContent='';
    }
    tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(k===keys[i])));
    return peer;
  }
  return {link,tabs,read,close(){
    strip.remove();text.remove();
    trigger.setAttribute('aria-pressed','false');
    trigger.textContent='导览';
    document.body.classList.remove('gl-guided');
  }};
}

function returnStop(entry,k){
  // The same motif can be reached from several different works.
  // Restore a return link only if the catalogue still connects both stops.
  const saved=k&&history.state?.formaGuide;
  const from=saved?.work===entry.id&&saved.part===k&&saved.from;
  const to=from&&related(from.id,from.part);
  return to?.id===entry.id&&to.part===k?from:null;
}

export function previewChapter(entry,open){
  const panel=guidePanel();
  function show(k){
    const back=returnStop(entry,k);
    const peer=panel.read(entry,k,back,part=>open(entry.id,part));
    panel.link.onclick=peer?()=>open(peer.id,peer.part,back?null:{id:entry.id,part:k}):null;
  }
  return {panel,show};
}

export function guidedVisit(viewer,inspect,select,panel=guidePanel()){
  const stage=viewer.canvas.parentElement;
  const vector=()=>viewer.camera.position.clone();
  const {link,tabs}=panel;
  link.onclick=null;
  const overlay=el('div',{class:'gl-annotations'});
  let work,part,peer,returnTo,active=true,delay;
  const pins=PARTS.map((k,i)=>{
    const button=el('button',{type:'button',class:'gl-pin','data-part':k,hidden:true,
      onClick:()=>{
        go(k);
        tabs[i+1].focus({preventScroll:true});
      }},el('span',{'aria-hidden':'true'},i+1));
    const name=el('strong',{'aria-hidden':'true'});
    button.append(name);
    overlay.append(button);
    return {button,k,name,point:vector(),normal:vector(),eye:vector()};
  });
  stage.append(overlay);

  link.addEventListener('click',async()=>{
    if(!active||link.hidden||link.hasAttribute('aria-busy')||viewer.busy||viewer.cameraLocked)return;
    link.setAttribute('aria-busy','true');
    // A retry belongs to this particular link, even when the two works
    // use different parts. Changing stops or reopening the guide retires it.
    const visit={to:peer,from:returnTo?null:{id:work.id,part}};
    try{await select(peer.id,{visit});}
    finally{link.removeAttribute('aria-busy');}
  });
  // Only public stops on the current history entry. Closing an old tour
  // after navigation must not overwrite the destination page's state.
  function stopAt(id,k,back){
    if(!PARTS.includes(k))return null;
    const stop={work:id,part:k};
    if(back)stop.from={id:back.id,part:back.part};
    return stop;
  }
  function stopFor(entry,visit){
    if(!work||!entry.detail)return null;
    const jump=peer&&visit?.to===peer&&peer.id===entry.id;
    return jump?stopAt(entry.id,peer.part,visit.from):
      stopAt(entry.id,part,entry===work?returnTo:null);
  }
  function remember(k,back){
    if(!work||!location.hash.startsWith('#/gallery?')||
       new URLSearchParams(location.hash.split('?')[1]).get('work')!==work.id)return;
    const state={...history.state};
    const stop=stopAt(work.id,k,back);
    if(stop)state.formaGuide=stop;
    else if(state.formaGuide)delete state.formaGuide;
    else return;
    try{history.replaceState(state,'');}catch{ /* History may be unavailable. */ }
  }
  function go(k,back=k===part?returnTo:null,keepFrame=false){
    if(!active||!work||viewer.currentEntry!==work||viewer.cameraLocked||!viewer.canInspect)return;
    part=k;
    remember(k,back);
    returnTo=back;
    peer=panel.read(work,k,back,go);
    for(const pin of pins){pin.side=0;pin.button.hidden=true;}
    // A detail link may already be framed and rotated on the first pass.
    // Publish its labels without superseding a more recent gesture.
    if(keepFrame)follow();
    else inspect(k);
  }
  function show(entry,visit,framed){
    work=entry;
    const stops=LANDMARKS[entry.id];
    for(const [i,pin] of pins.entries()){
      const item=stops[pin.k];
      pin.button.setAttribute('aria-label','近看 '+(i+1)+' '+item.label+'，'+item.title);
      pin.name.textContent=item.label;
      pin.point.fromArray(item.position);
      pin.normal.fromArray(item.normal);
    }
    const jump=peer&&visit?.to===peer&&peer.id===entry.id?visit:null;
    go(jump?.to.part||framed||part||'full',jump?.from||returnStop(entry,framed),!!framed);
  }

  const world=vector(),ndc=vector(),dir=vector(),normal=vector();
  function project(check){
    if(!active)return;
    const {camera,modelRoot,canvas}=viewer;
    // The grid can be fractional even when the GL drawing buffer cannot.
    // Project into the same CSS rectangle used by pickExhibit.
    const bounds=canvas.getBoundingClientRect();
    const {width:w,height:h}=bounds;
    if(!viewer.canInspect||viewer.currentEntry!==work||!w||!h){
      overlay.hidden=true;
      return;
    }
    overlay.hidden=false;
    const placed=[];
    for(const pin of pins){
      const {button,point,normal:n,k,eye,name}=pin;
      if(part!=='full'&&k!==part){button.hidden=true;continue;}
      world.copy(point).applyMatrix4(modelRoot.matrixWorld);
      ndc.copy(world).project(camera);
      dir.copy(camera.position).sub(world).normalize();
      normal.copy(n).transformDirection(modelRoot.matrixWorld);
      const x=(1+ndc.x)*w/2,y=(1-ndc.y)*h/2;
      if(dir.dot(normal)<.035||Math.abs(ndc.z)>1||x<6||x>w-6||y<7||y>h-7){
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
      // A tiny turn at the centre should not send a label across the face.
      const offset=x-w*.5;
      const sign=pin.side&&Math.abs(offset)<Math.min(38,w*.06)?pin.side:(offset<0?-1:1);
      const margin=Math.min(w*.43,h*(part==='full' ? .4 : .55));
      // On a narrow face close-up, a horizontal leader would put the
      // number over an eye, hat wing or side jewel. Aim above their line.
      const band=part==='face'&&w<h*1.2?Math.min(y,h*.26):y;
      const base=Math.max(24,Math.min(h-24,band));
      const levels=[base,...placed.flatMap(p=>[p.y-48,p.y+48])].sort((a,b)=>Math.abs(a-y)-Math.abs(b-y));
      let left,top;
      for(const side of [sign,-sign]){
        const outside=w*.5+margin*side;
        const u=Math.max(24,Math.min(w-24,x+Math.max(38,(outside-x)*side)*side));
        // A tassel or earring can be almost flush with the edge on a
        // phone. Keep its number on that side, clear of the touch point.
        if(part!=='full'&&Math.abs(u-x)<38){
          const rise=Math.sqrt(38*38-(u-x)*(u-x));
          const below=y+rise<=h-24&&(part==='robe'||y-rise<24);
          left=u;
          top=below?y+rise:Math.min(base,y-rise);
          break;
        }
        if((u-x)*side<24)continue;
        const v=levels.find(t=>t>=24&&t<=h-24&&
          placed.every(p=>Math.abs(p.y-t)>44||Math.abs(p.x-u)>44));
        if(v!=null){left=u;top=v;break;}
      }
      if(left==null){button.hidden=true;continue;}
      placed.push({x:left,y:top});
      pin.side=left>x?1:-1;
      const room=pin.side>0?w-left:left;
      const label=part==='full'&&w>=550&&room>=34+16*name.textContent.length;
      if(label)button.dataset.wing=pin.side>0?'right':'left';
      else delete button.dataset.wing;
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
  return {show,go,stopFor,
    close(){
      remember(null);
      active=false;
      viewer.onExhibitFrame=null;
      viewer.canvas.removeEventListener('webglcontextlost',lost);
      clearTimeout(delay);
      panel.close();overlay.remove();
    },
  };
}
