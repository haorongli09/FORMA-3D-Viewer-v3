import { el } from '../utils/dom.js';
import { readingOrigin } from '../core/router.js';
import { navigationFrame, syncNavActive } from '../ui/shell.js';
import { loadingPhoto } from '../ui/feedback.js';

const DETAILS=[
  {id:'dan',image:'./assets/curatorial-home/headdress.webp',en:'CROWN & ORNAMENT',title:'冠饰，层叠的舞台轮廓',text:'蓝色花饰、红色绒球与珠串流苏，构成旦角头饰的层次。',focus:'face',link:'连看冠饰'},
  {id:'jing-red',image:'./assets/curatorial-home/painted-face.webp',en:'COLOUR & CHARACTER',title:'脸谱，以形与色传神',text:'红、白、黑与绿色线条，沿眉眼铺展。移近一步，看见脸谱的起伏。',focus:'face',link:'连看脸谱'},
  {id:'sheng',image:'./assets/curatorial-home/costume.webp',en:'PATTERN & SILHOUETTE',title:'衣纹，凝固的舞台节奏',text:'红袍上的金色纹样，与衣摆的蓝白波纹，在数字雕塑上延续。',focus:'robe',link:'连看衣纹'},
];
const INDEX=[['sheng','生','SHENG'],['dan','旦','DAN'],['jing-red','净 · 红谱','JING / RED'],['jing-yellow','净 · 黄谱','JING / YELLOW'],['jing-white','净 · 白谱','JING / WHITE']];

// The optimized entry can be used before the application module graph
// arrives. Pass the actual nodes and listeners to the router exactly once.
export function openHome(hint){
  const home=()=>location.hash==='#/';
  if(!location.hash&&!new URLSearchParams(location.search).has('entry'))
    history.replaceState(history.state,'','#/');
  const status=document.getElementById('bootStatus');
  let frame,lead,timer,actions;
  // A stalled application import can still resolve. Let the visitor stay,
  // reload or open the exhibition introduction without discarding it.
  function offer(){
    if(status.hidden||actions)return;
    actions=el('div',{class:'boot-choices'},
      el('a',{class:'v5-btn',href:'#/'},'展览首页'),
      el('button',{class:'v5-btn',type:'button',onClick:()=>location.reload()},'重新加载'));
    status.append(actions);
  }
  function clear(){
    clearTimeout(timer);
    actions?.remove();
    actions=null;
  }
  function changed(){
    clear();
    const active=home();
    if(active&&!lead){
      frame=navigationFrame(true);
      lead=buildIntroduction();
      lead.node.classList.add('v5-layer');
      frame.outlet.append(lead.node);
      syncNavActive(frame.nav,'/');
      document.body.append(frame.shell);
    }
    if(lead){
      lead.node.hidden=!active;
      frame.shell.inert=!active;
    }
    status.hidden=active;
    if(active)return;
    const item=hint();
    if(item)status.replaceChildren(loadingPhoto(item.still,item.avif),'正在载入 '+item.title+'…');
    else status.textContent='FORMA · 正在载入展览…';
    if(navigator.onLine===false)offer();
    else timer=setTimeout(offer,15000);
  }
  changed();
  window.addEventListener('hashchange',changed);
  window.addEventListener('offline',offer);
  return ()=>{
    clear();
    window.removeEventListener('hashchange',changed);
    window.removeEventListener('offline',offer);
    if(!lead)return;
    frame.shell.inert=false;
    if(home()){
      lead.node.hidden=false;
      frame.lead=lead;
    }else{
      lead.reveal.disconnect();
      lead.node.remove();
    }
    return frame;
  };
}

function buildIntroduction(deferPoster=false){
  const compact=matchMedia('(max-width:520px), (max-height:520px) and (orientation:landscape)').matches;
  const image=el('img',{class:'cur-poster',alt:'',width:1800,height:1400,fetchpriority:'high'});
  const avif=compact&&el('source',{type:'image/avif'});
  const poster=compact?el('picture',{},avif,image):image;
  function loadPoster(){
    if(image.hasAttribute('src'))return;
    if(avif){
      // Attach the preferred source before assigning src to avoid a second download.
      image.addEventListener('error',()=>avif.remove(),{once:true});
      avif.srcset='./assets/curatorial-home/ensemble-mobile.avif';
      image.src='./assets/curatorial-home/ensemble-mobile.webp';
    }else image.src='./assets/curatorial-home/ensemble.webp';
  }
  if(!deferPoster)loadPoster();
  const stage=el('div',{class:'cur-stage',role:'img','aria-label':'五件真实琼剧手办在阶梯式展览空间中错位陈列：旦角、生角、净角红谱、黄谱与白谱'},
    poster);
  const hero=el('section',{class:'cur-hero','aria-labelledby':'curTitle'},stage,
    el('div',{class:'cur-hero-copy'},
      el('p',{class:'cur-meta'},el('span',{},'数字展览'),el('span',{lang:'en'},'EXHIBITION')),
      el('h1',{id:'curTitle'},el('span',{},'琼剧'),el('span',{},'五相')),
      el('p',{class:'cur-english'},'QIONG OPERA · FIVE FIGURES'),
      el('p',{class:'cur-intro'},'五件数字雕塑，五种舞台神采。',el('br'),'从冠饰、衣纹到脸谱，在数字空间中重新观看琼剧角色的形与色。'),
      el('div',{class:'cur-actions'},el('a',{class:'cur-primary',href:'#/gallery?work=jing-red'},'开始观展',el('span',{'aria-hidden':'true'},'↗')),
        el('a',{class:'cur-text-link',href:'#/?section=prologue','data-scroll':'curPrologue'},'了解展览 ↓'))));
  const prologue=el('section',{class:'cur-prologue cur-wrap cur-reveal',id:'curPrologue','aria-labelledby':'curPrologueTitle',tabindex:-1},
    el('p',{class:'cur-section-no'},'展览序章'),
    el('h2',{id:'curPrologueTitle'},'从舞台的形与色，',el('br'),'走入数字空间。'),
    el('div',{class:'cur-prologue-text'},el('p',{},'冠饰勾勒轮廓，衣纹铺陈色彩，脸谱凝聚神情。琼剧角色鲜明的造型语言，在五件数字手办中获得新的观看尺度。'),
      el('p',{},'这里没有固定的观看距离。转动、移近，在不同角度与光线中，重新发现熟悉的形与色。'),el('a',{class:'cur-text-link',href:'#/works'},'浏览完整作品 →')));
  const node=el('div',{class:'v5-home cur-home'},hero,prologue);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const reveal=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('is-seen');reveal.unobserve(entry.target);}},{threshold:.08});
  reveal.observe(prologue);
  stage.dataset.modelState='poster';
  function openPrologue(behavior){
    prologue.scrollIntoView({behavior,block:'start'});
    prologue.focus({preventScroll:true});
  }
  node.addEventListener('click',event=>{
    if(!event.target.closest('[data-scroll]')||event.defaultPrevented||event.button!==0||
        event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
    event.preventDefault();
    openPrologue(reduced.matches?'instant':'smooth');
  });
  const restoreOrigin=readingOrigin(node,'a[href^="#/"]:not([data-scroll])');
  return {node,stage,reveal,reduced,openPrologue,restoreOrigin,loadPoster};
}

export function createHomePage(lead,{IS_SHOWCASE,openingMode,slowFirstPage}){
  // A browser's lazy-load radius can include the entire second and third
  // sections on 3G. Leave those downloads for visitors approaching them.
  // A short touch viewport may be wider than a tablet. Avoid starting the
  // 3D ensemble or unrelated detail transfers while the visitor enters Gallery.
  const small=matchMedia('(max-width:767px), (max-height:520px) and (orientation:landscape)');
  const touch=matchMedia('(pointer:coarse)');
  const deferImages=small.matches||touch.matches||openingMode(IS_SHOWCASE);
  const deferred=deferImages?new IntersectionObserver(entries=>{
    if(!active)return;
    for(const {target,isIntersecting} of entries)if(isIntersecting){
      target.src=target.dataset.src;
      deferred.unobserve(target);
    }
  },{rootMargin:'240px'}):null;
  const chapter=new URLSearchParams(location.hash.split('?')[1]).get('section');
  const {node,stage,reveal,reduced,openPrologue,restoreOrigin,loadPoster}=
    lead||buildIntroduction(chapter==='prologue'||chapter==='contact');
  const details=el('section',{class:'cur-details cur-wrap','aria-labelledby':'curDetailsTitle'},
    el('div',{class:'cur-detail-heading cur-reveal'},el('p',{class:'cur-section-no'},'细部观看'),el('h2',{id:'curDetailsTitle'},'移近一点。',el('br'),el('em',{},'再看见多一点。')),el('p',{},'三个观察切面，',el('br'),'从局部进入角色。')),
    el('div',{class:'cur-detail-grid'},...DETAILS.map(d=>el('a',{class:'cur-detail cur-reveal',
      href:`#/gallery?work=${d.id}&focus=${d.focus}`,'aria-label':d.link+' · '+d.title},
      el('figure',{},el('div',{class:'cur-detail-image'},
        el('img',{[deferred?'data-src':'src']:d.image,alt:d.title,width:d.id==='jing-red'?1400:1200,height:d.id==='jing-red'?1200:1400,loading:'lazy',decoding:'async'})),
        el('figcaption',{},el('p',{class:'cur-detail-meta'},el('span',{lang:'en'},d.en),
          el('span',{class:'cur-image-link','aria-hidden':'true'},d.link+' ↗')),
          el('h3',{},d.title),el('p',{},d.text)))))));
  const index=el('section',{class:'cur-index cur-wrap cur-reveal','aria-label':'五相导览'},
    el('div',{class:'cur-index-heading'},el('h2',{},'五相导览'),el('a',{class:'cur-text-link',href:'#/works'},'完整作品索引 ↗')),
    el('div',{class:'cur-index-list'},...INDEX.map(([id,name,en],i)=>el('a',{href:`#/gallery?work=${id}`},el('span',{class:'cur-index-number'},String(i+1).padStart(2,'0')),el('span',{class:'cur-index-name'},name),el('span',{class:'cur-index-en'},en),el('span',{'aria-hidden':'true'},'↗')))));
  const studio=el('section',{class:'cur-studio cur-wrap cur-reveal','aria-labelledby':'curStudioTitle'},
    el('div',{class:'cur-studio-copy'},el('p',{class:'cur-section-no'},'创作延伸 · AI STUDIO'),el('h2',{id:'curStudioTitle'},IS_SHOWCASE?'一张红谱，':'观看之后，',el('br'),IS_SHOWCASE?'两种光泽。':'继续创作。'),
      el('p',{},IS_SHOWCASE?'在本地工作区调整材质粗糙度，红谱眼周和冠珠上的反光也随之变化。打开对照图，拖动分界线细看。':'从观察三维作品，到分析、编辑与处理资产。保留原始版本，比较每一次变化，再导出你的结果。'),
      el('a',{class:'cur-primary',href:'#/studio'},IS_SHOWCASE?'查看材质对照':'进入 AI Studio',el('span',{'aria-hidden':'true'},'↗'))),
    el('figure',{class:'cur-studio-image'},el('img',{[deferred?'data-src':'src']:'./assets/curatorial-home/studio.webp',alt:'FORMA 本地 AI Studio 实际工作区：三维视口、专业参数与处理 Dock',width:1400,height:900,loading:'lazy',decoding:'async'}),el('figcaption',{},'本地 AI Studio 工作区')));
  node.append(details,index,studio);
  const connection=navigator.connection;
  let active=false, hero3d, generation=0, section, scrollFrame;
  let motionDelay, onstage=false;
  // Defer the renderer itself when the page opens on a lower section.
  // Touching the viewport boundary can count as intersecting at zero area.
  const stageObserver=new IntersectionObserver(entries=>{
    const last=entries[entries.length-1];
    const visible=last.isIntersecting&&last.intersectionRatio>=.03;
    if(visible)loadPoster();
    if(visible!==onstage){onstage=visible;updateHero();}
  },{threshold:.03});
  stageObserver.observe(stage);
  async function updateHero(settled=false){
    clearTimeout(motionDelay);
    const ticket=++generation;
    // On larger touch screens the optional 6.8 MB animation needs a positive
    // fast connection hint. Unknown mobile conditions keep the full artwork.
    const fastHint=connection?.effectiveType==='4g' && connection.downlink>5;
    if(!active || small.matches || reduced.matches || slowFirstPage() || (touch.matches&&!fastHint)){
      hero3d?.stop();
      return;
    }
    if(!onstage||document.hidden){
      hero3d?.suspend(document.hidden);
      return;
    }
    if(hero3d)return hero3d.start();
    // A cached landing can still report 4G after a handover. Give the
    // existing poster and the entrance first use of the connection. A
    // visitor who stays still gets the original animation.
    if(!hero3d&&settled!==true&&(touch.matches||IS_SHOWCASE)&&openingMode(true)==='probe'){
      motionDelay=setTimeout(()=>updateHero(true),650);
      return;
    }
    try {
      const {createHero3D}=await import('./home3d.js');
      if(generation!==ticket)return;
      hero3d=createHero3D({container:stage});
      hero3d.start();
    } catch { stage.dataset.modelState='poster'; }
  }
  // Embedded browsers may expose a connection snapshot without change events.
  const preferences=[small,touch,reduced,connection].filter(source=>
    typeof source?.addEventListener==='function'&&typeof source.removeEventListener==='function');
  document.addEventListener('visibilitychange',updateHero);
  for(const source of preferences)source.addEventListener('change',updateHero);
  function leave(){
    active=false;cancelAnimationFrame(scrollFrame);updateHero();
    // A tap on a chapter can leave three large photos competing with the
    // selected model. Keep completed images and re-observe the rest on Back.
    if(deferred){
      deferred.disconnect();
      for(const img of node.querySelectorAll('img[data-src][src]'))
        if(!img.complete||!img.naturalWidth)img.removeAttribute('src');
    }
  }
  for(const section of node.querySelectorAll('.cur-reveal:not(#curPrologue)'))reveal.observe(section);
  return {node,leave,keepPosition:!!lead,
    enter({query}={}){
      // A change from a chapter URL to #/ reuses the same router layer.
      const opening=active && section && !query?.section;
      active=true;
      if(deferred)for(const img of node.querySelectorAll('img[data-src]:not([src])'))deferred.observe(img);
      updateHero();
      section=query?.section;
      node.classList.toggle('cur-linked',!!section);
      cancelAnimationFrame(scrollFrame);
      if(opening) window.scrollTo({top:0,left:0,behavior:'instant'});
      scrollFrame=restoreOrigin();
      if(scrollFrame!=null)return;
      if(section==='prologue') scrollFrame=requestAnimationFrame(()=>openPrologue('instant'));
      if(section==='contact') scrollFrame=requestAnimationFrame(()=>{
        const contact=document.getElementById('contactBlock');
        if(contact){contact.open=true;contact.scrollIntoView({block:'center'});}
      });
    },
    unmount(){
      leave();hero3d?.dispose();reveal.disconnect();deferred?.disconnect();
      stageObserver.disconnect();
      document.removeEventListener('visibilitychange',updateHero);
      for(const source of preferences)source.removeEventListener('change',updateHero);
    },
  };
}
