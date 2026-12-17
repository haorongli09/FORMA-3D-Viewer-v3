// FORMA V5 — 作品详情页 #/work/:id
// 公开详情的技术参数来自本页载入的模型，不猜测私人工作区的同名资产。
import { el } from '../utils/dom.js';
import { stageContext } from '../core/capabilities.js';
import { v5State } from '../ui/feedback.js';
import { LANDMARKS, PARTS } from '../models/landmarks.js';
import { readingOrigin, navigate } from '../core/router.js';

import { CULTURE } from '../models/curation.js';
import { galleryView } from '../models/catalog.js';
import { streamFor, requestRoomData, preloadEngine } from '../runtime.js';
import { leaveExhibit, prepareDownload } from '../loaders/registry.js';
import { catalogueImage } from './collection.js';

const FIGURINE_IDS = ['sheng', 'dan', 'jing-red', 'jing-yellow', 'jing-white'];

// Stage context is distinct from the marks observed on each sculpture.
// Sources and attribution limits are in docs/QUALITY-SOURCES.md.
const READINGS={
  sheng:['一顶乌纱','琼剧生行中，扮演年轻官员的有官生，扮演布衣文生的有巾生。演员还没开口，头上的装束便能提示身份。'],
  dan:['画眉的分寸','在琼剧的妆台前，眉峰的位置、眉线的粗细都能改变神情。沿着这串白珠往下看，眉梢怎样藏进了红妆里？'],
  'jing-red':['花脸怎样开脸','琼剧的净行俗称花脸。传统的“开脸”常用生油调和颜料，在脸上勾画。细看手办上挑的眼梢，黑色眼窝和红底之间还隔着一圈白边。'],
  'jing-yellow':['髯口传神','戏台上，须髯的一丝轻颤也能传出人物的神情。转到侧面，看这把黑髯怎样从脸颊垂下，在袍面前留出空隙。'],
  'jing-white':['从台下看眉眼','戏台离观众远，演员要借油彩把眉眼画得分明。先看白谱上相接的黑白两色，再靠近看额间的三笔红。'],
};

export function createWorkPage({ params, catalog = [], takePreview } = {}) {
  const id = params?.id || 'sheng';
  const entry = catalog.find((c) => c.id === id);
  if (!entry) return v5State({
    title: '找不到这件作品',
    desc: '此链接中的作品不在当前图录中。',
    actionLabel: '查看五件作品',
    onAction: () => navigate('/works'),
  });
  const culture = CULTURE[id] || { role: entry.name, line: '', desc: '此展品的谱式说明待补充。' };
  const reading=READINGS[id];
  const idx = FIGURINE_IDS.indexOf(id);
  const prevId = FIGURINE_IDS[(idx - 1 + FIGURINE_IDS.length) % FIGURINE_IDS.length];
  const nextId = FIGURINE_IDS[(idx + 1) % FIGURINE_IDS.length];

  // ---- 3D 展示（独立轻量查看器，可拖拽旋转）----
  const stream=streamFor(entry.file);
  const poster=el('img',{class:'v5-work-poster',src:stream?catalogueImage(id):entry.thumb,alt:`${entry.name}静态预览`});
  poster.addEventListener('error',()=>poster.hidden=true);
  const status=el('div',{class:'v5-work-status',role:'status','aria-live':'polite'});
  const stage = el('div', { class: 'v5-work-stage', 'aria-busy':'true' },poster,status);
  const rotate=el('button',{class:'v5-btn',type:'button',disabled:true,'aria-pressed':'false',onClick:()=>viewer3d?.setAutoRotate(!viewer3d.controls.autoRotate)},'自动旋转');
  const reset=el('button',{class:'v5-btn',type:'button',disabled:true,onClick:()=>viewer3d?.resetView()},'最佳视角');
  const workViewer=el('div',{class:'v5-work-viewer'},stage,
    el('div',{class:'v5-work-tools',role:'group','aria-label':'模型观察'},
      rotate,reset,el('a',{class:'v5-work-back',href:'#/works'},'返回作品集 ↗')),
    el('p',{class:'work-controls',id:'workControls-'+id},
      el('span',{},'横向拖动旋转，纵向滑动浏览页面。'),
      el('span',{},'聚焦后用方向键微调，Home 复位，空格暂停或继续。')));
  let viewer3d = null,generation=0,preparing;
  let arrival;
  function clearArrival(){
    arrival?.remove();
    arrival=null;
  }
  poster.addEventListener('load',()=>{
    clearArrival();
    poster.hidden=stage.dataset.state==='ready';
  });
  function cancelPreparation(){
    if(!preparing)return;
    const {surface,download,controller}=preparing;
    preparing=null;
    controller.abort();
    download?.cancel();
    surface.context.getExtension('WEBGL_lose_context')?.loseContext();
    surface.canvas.remove();
  }
  let scrollFrame;
  function releaseViewer(){
    clearArrival();
    cancelAnimationFrame(scrollFrame);
    generation++;
    cancelPreparation();
    viewer3d?.dispose();
    viewer3d=null;
  }
  function motionChanged(playing){
    rotate.textContent=playing?'暂停旋转':'自动旋转';
    rotate.setAttribute('aria-pressed',String(playing));
  }
  // Keep the same catalogue plate and the three authored readings on
  // devices without WebGL. A later retry can restore the normal controls.
  let notes,retry3d;
  function readingMode(){
    status.hidden=true;
    stage.dataset.state='plate';
    if(!stream&&poster.getAttribute('src')!==catalogueImage(id))poster.src=catalogueImage(id);
    if(!notes){
      notes=el('section',{class:'work-notes','aria-label':'作品细节'},
        ...PARTS.map((key,index)=>{
          const point=LANDMARKS[id][key];
          return el('details',{'data-part':key},el('summary',{},
            el('span',{},'0'+(index+1)+' · '+point.label),point.title),el('p',{},point.copy));
        }));
      infoPanel.querySelector('.work-visits').before(notes);
      retry3d=el('button',{class:'v5-btn',type:'button',onClick:mountViewer},'重试三维');
      rotate.before(retry3d);
      workViewer.querySelector('.work-controls').before(el('p',{class:'work-plate-note',role:'status'},
        '当前浏览器暂时无法显示三维画面，已切换到图录。'));
    }
    node.classList.add('work-plate');
  }
  function failed(error){
    cancelPreparation();
    viewer3d?.dispose();viewer3d=null;
    stage.dataset.state='error';stage.setAttribute('aria-busy','false');
    poster.hidden=!poster.naturalWidth;status.hidden=false;
    rotate.disabled=true;reset.disabled=true;motionChanged(false);
    if(error?.message==='webglunavailable'&&reading){
      readingMode();
      return;
    }
    const title=error?.message==='webglcontextlost'?'三维画面已中断':'模型加载失败';
    status.replaceChildren(el('span',{},`${title} · 可重试载入，或返回作品集。`),
      el('button',{class:'v5-btn',type:'button',onClick:mountViewer},'重新加载'));
    techBox.querySelector('.v5-tech-body').textContent='模型尚未载入，暂时无法读取技术参数。';
  }
  async function mountViewer({paintFirst=false}={}){
    if(viewer3d||preparing)return;
    const ticket=++generation;
    stage.dataset.state='loading';stage.setAttribute('aria-busy','true');
    poster.hidden=!!arrival;status.hidden=false;status.textContent='正在载入三维作品…';
    rotate.disabled=true;reset.disabled=true;
    techBox.querySelector('.v5-tech-body').textContent='等待模型解析…';
    // A cold WebGL context can block the main thread. Let the catalogue
    // and its reading links paint first, and skip work after navigation.
    if(paintFirst){
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(ticket!==generation)return;
    }
    let preparedRoom;
    try{
      // Reuse the capability check as the actual canvas. A device without
      // WebGL keeps the named poster without downloading an unusable model.
      const plane=document.createElement('canvas');
      const context=stageContext(plane,false,'low-power');
      if(!context)throw new Error('webglunavailable');
      if(notes){
        node.classList.remove('work-plate');
        notes.remove();retry3d.remove();workViewer.querySelector('.work-plate-note').remove();
        notes=retry3d=null;
      }
      const surface={canvas:plane,context},controller=new AbortController();
      const job=preparing={surface,controller};
      preloadEngine();
      const room=stream&&requestRoomData(controller.signal);
      const module=import('../core/miniViewer.js');
      if(stream)job.download=prepareDownload(stream.preview.url,null,stream.preview.bytes);
      const {createMiniViewer}=await module;
      if(ticket!==generation)return;
      if(stream)preparedRoom=await (await import('../lighting/environment.js')).exhibitRoom(room);
      if(ticket!==generation){preparedRoom?.dispose();return;}
      if(context.isContextLost())throw new Error('webglcontextlost');
      viewer3d = createMiniViewer({
        container: stage,
        surface,download:job.download,expected:entry,
        preparedRoom,
        modelUrl: entry.file || `./assets/models/${id}.glb`,
        autoRotateSpeed: 0.04,
        pageScroll: true,
        view:entry.display?galleryView(entry):entry.best,
        onReady:stats=>{
          stage.dataset.state='ready';stage.setAttribute('aria-busy','false');
          clearArrival();
          poster.hidden=true;status.hidden=true;rotate.disabled=false;reset.disabled=false;
          motionChanged(viewer3d.controls.autoRotate);
          techBox.querySelector('.v5-tech-body').replaceChildren(buildReportStats(stats));
        },
        onMotionChange:motionChanged,
        onError:failed,
      });
      preparing=null;preparedRoom=null;
      const canvas=viewer3d.renderer.domElement;
      canvas.tabIndex=0;canvas.setAttribute('role','group');
      canvas.setAttribute('aria-label',`${entry.name}三维模型`);
      canvas.setAttribute('aria-describedby','workControls-'+id);
      canvas.addEventListener('keydown',e=>{
        if(e.ctrlKey||e.metaKey||e.altKey)return;
        const commands={ArrowLeft:()=>viewer3d.rotate(.12),ArrowRight:()=>viewer3d.rotate(-.12),ArrowUp:()=>viewer3d.rotate(0,.08),ArrowDown:()=>viewer3d.rotate(0,-.08),Home:()=>viewer3d.resetView(),' ':()=>viewer3d.setAutoRotate(!viewer3d.controls.autoRotate)};
        if(commands[e.key]){e.preventDefault();commands[e.key]();}
      });
    }catch(error){preparedRoom?.dispose();if(ticket===generation)failed(error);}
  }

  // ---- 信息面板 ----
  const infoPanel = el('aside', { class: 'v5-work-info' },
    el('p', { class: 'v5-eyebrow' }, `Work ${String(idx + 1).padStart(2, '0')} / 05`),
    el('h1', { class: 'v5-h1' }, entry.name),
    el('p', { class: 'v5-work-line' }, culture.line),
    el('hr', { class: 'v5-rule' }),
    el('p', { class: 'v5-work-desc' }, culture.desc),
    reading&&el('section',{class:'work-story'},
      el('h2',{},reading[0]),
      el('p',{},reading[1])),
    reading&&el('nav',{class:'work-visits','aria-label':entry.name+' · 三处细看'},
      ...PARTS.map((key,index)=>{
        const point=LANDMARKS[id][key];
        return el('a',{class:'work-visit',href:'#/gallery?work='+id+'&guide='+key,
          'aria-label':'在展厅细看'+point.label+'，'+point.title},
          el('span',{'aria-hidden':'true'},'0'+(index+1)),point.label,el('i',{'aria-hidden':'true'},'↗'));
      })),
    el('div', { class: 'v5-work-actions' },
      el('a', { class: 'v5-btn v5-btn-gold', href: `#/gallery?work=${id}` }, '在展厅中细看'),
      el('a', { class: 'v5-btn', href: `#/work/${prevId}` }, '‹ 上一件'),
      el('a', { class: 'v5-btn', href: `#/work/${nextId}` }, '下一件 ›'),
    ),
  );

  // ---- 技术参数（异步：当前模型加载后的真实统计）----
  const techBox = el('div', { class: 'v5-card v5-tech', id: 'v5Tech-'+id },
    el('h3', { class: 'v5-h3' }, '技术参数'),
    el('div', { class: 'v5-tech-body' },
      el('div', { class: 'v5-skeleton v5-skeleton-text' }),
      el('div', { class: 'v5-skeleton v5-skeleton-text', style: { width: '70%' } }),
    ),
  );

  const node = el('div', { class: 'v5-work' },
    el('div', { class: 'v5-container' },
      el('div', { class: 'v5-work-layout' }, workViewer, infoPanel),
      techBox,
      el('div', { class: 'v5-work-nav' },
        el('a', { class: 'v5-work-navlink', href: `#/work/${prevId}` }, `‹ ${catalog.find(c=>c.id===prevId)?.name||prevId}`),
        el('a', { class: 'v5-work-navlink', href: `#/work/${nextId}` }, `${catalog.find(c=>c.id===nextId)?.name||nextId} ›`),
      ),
    ),
  );

  const restoreOrigin=readingOrigin(node,'a[href^="#/"]');
  return {
    node,
    enter({query}={}){
      if(stream&&!poster.naturalWidth&&!arrival&&!viewer3d){
        arrival=takePreview?.(stream.still);
        if(arrival){
          arrival.querySelector('img').className='v5-work-poster';
          stage.prepend(arrival);
        }
      }
      // A static deep link needs its open panel before restoring focus.
      const chapter=query?.read;
      mountViewer({paintFirst:!notes&&!PARTS.includes(chapter)});
      cancelAnimationFrame(scrollFrame);
      scrollFrame=restoreOrigin();
      if(!notes||!PARTS.includes(chapter)||scrollFrame!=null)return;
      const note=notes.querySelector('[data-part="'+chapter+'"]');
      note.open=true;
      scrollFrame=requestAnimationFrame(()=>{
        note.scrollIntoView({block:'center',behavior:'instant'});
        note.querySelector('summary').focus({preventScroll:true});
      });
    },
    leave(next){
      const same=next?.path==='/gallery'&&next.query.work===id;
      leaveExhibit(same?stream:null,releaseViewer);
    },
    unmount:releaseViewer,
  };
}

function statRow(label, value, sub) {
  return el('div', { class: 'v5-stat' },
    el('div', { class: 'v5-stat-label' }, label),
    el('div', { class: 'v5-stat-value v5-num' }, String(value)),
    sub ? el('div', { class: 'v5-stat-sub' }, sub) : null,
  );
}

function buildReportStats(s) {
  const row = el('div', { class: 'v5-stat-row' },
    statRow('格式', 'GLB', '当前展品'),
    statRow('顶点', (s.verts ?? 0).toLocaleString('en-US'), '真实解析'),
    statRow('三角形', (s.tris ?? 0).toLocaleString('en-US'), '真实解析'),
    statRow('贴图最大宽', s.maxTextureWidth ? `${s.maxTextureWidth}px` : '—', `${s.textures} 张 · 当前载入资源`),
  );
  return row;
}
