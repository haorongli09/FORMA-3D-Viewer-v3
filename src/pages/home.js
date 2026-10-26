import { el } from '../utils/dom.js';
import { createHero3D } from './home3d.js';
import { IS_SHOWCASE } from '../runtime.js';

const DETAILS=[
  {id:'dan',image:'./assets/curatorial-home/headdress.webp',n:'01',en:'CROWN & ORNAMENT',title:'冠饰，层叠的舞台轮廓',text:'蓝色花饰、红色绒球与珠串流苏，构成旦角头饰的层次。',link:'近看旦角'},
  {id:'jing-red',image:'./assets/curatorial-home/painted-face.webp',n:'02',en:'COLOUR & CHARACTER',title:'脸谱，以形与色传神',text:'红、白、黑与绿色线条，沿眉眼铺展。移近一步，看见脸谱的起伏。',link:'近看红谱'},
  {id:'sheng',image:'./assets/curatorial-home/costume.webp',n:'03',en:'PATTERN & SILHOUETTE',title:'衣纹，凝固的舞台节奏',text:'红袍上的金色纹样，与衣摆的蓝白波纹，在数字雕塑上延续。',link:'近看生角'},
];
const INDEX=[['sheng','生','SHENG'],['dan','旦','DAN'],['jing-red','净 · 红谱','JING / RED'],['jing-yellow','净 · 黄谱','JING / YELLOW'],['jing-white','净 · 白谱','JING / WHITE']];

export function createHomePage(){
  const motion=el('button',{class:'cur-motion',type:'button',hidden:true,'aria-pressed':'false'},'暂停动态 Ⅱ');
  const stage=el('div',{class:'cur-stage',role:'img','aria-label':'五件真实琼剧手办在阶梯式展览空间中错位陈列：旦角、生角、净角红谱、黄谱与白谱'},
    el('img',{class:'cur-poster',src:'./assets/curatorial-home/ensemble.webp',alt:'',width:1800,height:1400,fetchpriority:'high'}));
  const hero=el('section',{class:'cur-hero','aria-labelledby':'curTitle'},stage,
    el('div',{class:'cur-hero-copy'},
      el('p',{class:'cur-meta'},el('span',{},'数字展陈'),el('span',{},'EXHIBITION — 01')),
      el('h1',{id:'curTitle'},el('span',{},'琼剧'),el('span',{},'五相')),
      el('p',{class:'cur-english'},'QIONG OPERA · FIVE FIGURES'),
      el('p',{class:'cur-intro'},'五件数字雕塑，五种舞台神采。',el('br'),'从冠饰、衣纹到脸谱，在数字空间中重新观看琼剧角色的形与色。'),
      el('div',{class:'cur-actions'},el('a',{class:'cur-primary',href:'#/gallery?work=jing-red'},'开始观展',el('span',{'aria-hidden':'true'},'↗')),
        el('a',{class:'cur-text-link',href:'#/?section=prologue','data-scroll':'curPrologue'},'了解展览 ↓'))),
    el('div',{class:'cur-hero-foot'},el('span',{},'五相入场 · 形色之间'),motion,el('span',{class:'cur-hero-count'},el('strong',{},'05'),' DIGITAL FIGURES')));
  const prologue=el('section',{class:'cur-prologue cur-wrap cur-reveal',id:'curPrologue','aria-labelledby':'curPrologueTitle',tabindex:-1},
    el('p',{class:'cur-section-no'},'01 / 展览序章'),
    el('h2',{id:'curPrologueTitle'},'从舞台的形与色，',el('br'),'走入数字空间。'),
    el('div',{class:'cur-prologue-text'},el('p',{},'冠饰勾勒轮廓，衣纹铺陈色彩，脸谱凝聚神情。琼剧角色鲜明的造型语言，在五件数字手办中获得新的观看尺度。'),
      el('p',{},'这里没有固定的观看距离。转动、移近，在不同角度与光线中，重新发现熟悉的形与色。'),el('a',{class:'cur-text-link',href:'#/works'},'浏览完整作品 →')));
  const details=el('section',{class:'cur-details cur-wrap','aria-labelledby':'curDetailsTitle'},
    el('div',{class:'cur-detail-heading cur-reveal'},el('p',{class:'cur-section-no'},'02 / 细部观看'),el('h2',{id:'curDetailsTitle'},'移近一点。',el('br'),el('em',{},'再看见多一点。')),el('p',{},'三个观察切面，',el('br'),'从局部进入角色。')),
    el('div',{class:'cur-detail-grid'},...DETAILS.map(d=>el('figure',{class:'cur-detail cur-reveal'},
      el('a',{class:'cur-detail-image',href:`#/gallery?work=${d.id}`,'aria-label':d.link},el('img',{src:d.image,alt:d.title,width:d.id==='jing-red'?1400:1200,height:d.id==='jing-red'?1200:1400,loading:'lazy',decoding:'async'}),el('span',{class:'cur-image-link','aria-hidden':'true'},'↗')),
      el('figcaption',{},el('p',{class:'cur-detail-meta'},d.n+' / '+d.en),el('h3',{},d.title),el('p',{},d.text))))));
  const index=el('section',{class:'cur-index cur-wrap cur-reveal','aria-label':'五相导览'},
    el('div',{class:'cur-index-heading'},el('h2',{},'五相导览'),el('a',{class:'cur-text-link',href:'#/works'},'完整作品索引 ↗')),
    el('div',{class:'cur-index-list'},...INDEX.map(([id,name,en],i)=>el('a',{href:`#/gallery?work=${id}`},el('span',{class:'cur-index-number'},String(i+1).padStart(2,'0')),el('span',{class:'cur-index-name'},name),el('span',{class:'cur-index-en'},en),el('span',{'aria-hidden':'true'},'↗')))));
  const studio=el('section',{class:'cur-studio cur-wrap cur-reveal','aria-labelledby':'curStudioTitle'},
    el('div',{class:'cur-studio-copy'},el('p',{class:'cur-section-no'},'03 / 创作延伸 · AI STUDIO'),el('h2',{id:'curStudioTitle'},'观看之后，',el('br'),'继续创作。'),
      el('p',{},'从观察三维作品，到分析、编辑与处理资产。保留原始版本，比较每一次变化，再导出你的结果。'),el('a',{class:'cur-primary',href:'#/studio'},IS_SHOWCASE?'了解创作工作流':'进入 AI Studio',el('span',{'aria-hidden':'true'},'↗'))),
    el('figure',{class:'cur-studio-image'},el('img',{src:'./assets/curatorial-home/studio.webp',alt:'FORMA 本地 AI Studio 实际工作区：三维视口、专业参数与处理 Dock',width:1400,height:900,loading:'lazy',decoding:'async'}),el('figcaption',{},'FORMA / 从展览现场，延伸至创作工作台')));
  const node=el('div',{class:'v5-home cur-home'},hero,prologue,details,index,studio);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const hero3d=createHero3D({container:stage,onMotion:state=>{motion.hidden=state==='still';motion.textContent=state==='playing'?'暂停动态 Ⅱ':'继续动态 ▷';motion.setAttribute('aria-pressed',String(state==='paused'));}});
  motion.addEventListener('click',()=>hero3d.toggleMotion());
  const reveal=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('is-seen');reveal.unobserve(entry.target);}},{threshold:.08});
  for(const section of node.querySelectorAll('.cur-reveal'))reveal.observe(section);
  node.addEventListener('click',event=>{const link=event.target.closest('[data-scroll]');if(!link)return;event.preventDefault();prologue.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});prologue.focus({preventScroll:true});});
  return {node,hero3d,
    enter({query}={}){hero3d.start();if(query?.section==='prologue')requestAnimationFrame(()=>prologue.scrollIntoView({block:'start'}));if(query?.section==='contact')requestAnimationFrame(()=>{const c=document.getElementById('contactBlock');if(c){c.open=true;c.scrollIntoView({block:'center'});}});},
    leave(){hero3d.stop();},unmount(){hero3d.dispose();reveal.disconnect();},
  };
}
