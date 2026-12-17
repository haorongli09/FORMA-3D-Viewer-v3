// FORMA V5 — Gallery 观展模式
//
// 目标：Gallery 是专业数字艺术展厅，不是资产生产软件。
//  · 右栏只留「观展」必要的：构图/视角、灯光、环境、自动旋转、截图、作品信息
//  · 观展设置使用右栏正常布局，复用 Studio 的真实控件与状态
//  · 生产工具（AI Pipeline / 后端状态 / 任务执行）在 Gallery 下彻底隐藏
//  · 程序化 Technical Demos 与五件正式作品在侧栏里明确分开
import { $, $$, el, toast, formatNumber } from '../utils/dom.js';
import { CULTURE, DETAILS } from '../models/curation.js';

const ADV_TITLES = ['镜头精调', '灯光', '相机与环境', '材质', '后期处理', '显示与动效', '动画'];

function summaryOf(details) {
  return details.querySelector('summary');
}

export function buildGalleryMode({ canvas, getViewer, capture, resetView, inspect, nudge, restoreLight, toggleSeries, toggleGuide, pairWith, onToggleRail }) {
  const inspectorBody = document.querySelector('.inspector-body');
  const inspectorTitle = document.querySelector('.inspector-title');
  const looks = $('lookPanel');
  if (!inspectorBody) return { enter() { }, leave() { } };

  const sects = $$(':scope > details.sect', inspectorBody);
  const byTitle = new Map();
  for (const s of sects) {
    const label = summaryOf(s)?.textContent?.trim().split(/\s+/)[0] || '';
    byTitle.set(label, s);
  }

  // ---- 观展信息条（右栏顶部）：真实来自当前展品的名称/行当/三角面 ----
  const info = el('section', { class: 'gl-card', id: 'glCard' },
    el('div', { class: 'gl-card-head' },
      el('span', { class: 'gl-card-eyebrow', id: 'glRole' }, '作品信息'),
      el('span', { class: 'gl-card-index', id: 'glIndex' }, '01 / 05'),
    ),
    el('h2', { class: 'gl-card-title', id: 'glTitle' }, '生角'),
    el('p', { class: 'gl-card-sub', id: 'glSub' }, 'SHENG'),
    el('div',{class:'gl-reading',id:'glReading'},
      el('p',{class:'gl-reading-line',id:'glReadingLine'}),
      el('p',{class:'gl-reading-copy',id:'glReadingCopy'}),
      el('a',{class:'gl-reading-link',id:'glDetailLink',href:'#/work/sheng','aria-label':'作品详情'},'详情 ↗')),
    el('dl', { class: 'gl-card-specs', id: 'glSpecs' },
      el('div', {}, el('dt', {}, '三角形'), el('dd', { id: 'glTris' }, '—')),
      el('div', {}, el('dt', {}, '顶点'), el('dd', { id: 'glVerts' }, '—')),
      el('div', {}, el('dt', {}, '网格'), el('dd', { id: 'glMeshes' }, '—')),
      el('div', {}, el('dt', {}, '格式'), el('dd', { id: 'glFormat' }, '—')),
    ),
    el('p', { class: 'gl-card-note', id: 'glNote' }, '拖动旋转 · 滚轮缩放 · Space 自动旋转 · P 导出 PNG'),
  );

  const specs=info.querySelector('#glSpecs');
  const modelInfo=el('details',{class:'gl-model-info'},el('summary',{},'模型数据'));
  specs.before(modelInfo);
  modelInfo.append(specs);

  // ---- 观展动作条 ----
  const actions = el('div', { class: 'gl-actions' },
    el('button', { class: 'gl-btn', type: 'button', id: 'glReset' }, '最佳视角'),
    el('button', { class: 'gl-btn', type: 'button', id: 'glCurate', title: '还原本件的灯光、反射、色调、曝光与背景，保留机位和材质' }, '还原展厅光色'),
    el('button', { class: 'gl-btn', type: 'button', id: 'glShot' }, '导出 PNG'),
    el('button', { class: 'gl-btn', type: 'button', id: 'glAdvanced' }, '观展设置'),
  );

  inspectorBody.insertBefore(info, inspectorBody.firstChild);
  inspectorBody.insertBefore(actions, info.nextSibling);

  const realReset = $('resetChip');
  actions.querySelector('#glReset').addEventListener('click', () => {
    if (realReset) realReset.click(); else resetView?.();
    revealStage();
  });
  actions.querySelector('#glShot').addEventListener('click', () => capture?.());
  actions.querySelector('#glCurate').addEventListener('click', restoreLight);

  // Nonmodal rail. Controls are moved only while Gallery is active.
  const quality=el('div',{id:'glQuality'});
  const drawerBody = el('div', { class: 'gl-drawer-body' });
  // The compact drawer replaces the stage toolbar. Keep the part shortcuts
  // here as well, without moving the sliders or losing the scroll position.
  const parts=el('div',{class:'gl-parts',id:'glParts',role:'group','aria-label':'选择近看部位',hidden:true});
  const choose=el('button',{class:'gl-btn',id:'glFocus',type:'button','aria-controls':parts.id,
    'aria-expanded':'false',onClick:()=>toggleParts(parts.hidden)},'近看 ▾');
  const peek=el('button',{class:'gl-btn',id:'glReference',type:'button','aria-pressed':'false'},'按住对照');
  const quick=el('div',{class:'gl-quick'},choose,parts,peek);
  const jumps=['full','face','robe','side'].map(part=>{
    const jump=el('button',{type:'button',class:'gl-btn','data-part':part,onClick:()=>{
      toggleParts(false,true);
      if(part==='full')resetView();
      else inspect(part);
    }});
    parts.append(jump);
    return jump;
  });
  function toggleParts(open,focus=false){
    parts.hidden=!open;
    choose.setAttribute('aria-expanded',String(open));
    if(focus)choose.focus({preventScroll:true});
  }
  const dismiss=e=>{if(!parts.hidden&&!parts.contains(e.target)&&!choose.contains(e.target))toggleParts(false);};
  document.addEventListener('pointerdown',dismiss,true);
  document.addEventListener('focusin',dismiss);
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!parts.hidden){
      e.preventDefault();
      toggleParts(false,true);
    }
  },true);
  const drawer = el('section', { class: 'gl-drawer', id: 'glDrawer', hidden: true, 'aria-label': '观展设置' },
    el('div', { class: 'gl-drawer-head' },
      el('h3', {}, el('span',{},'观展'),'设置'),quick,
      el('button', { class: 'gl-btn', type: 'button', id: 'glDrawerClose' }, '返回信息'),
    ),
    drawerBody,
    el('p', { class: 'gl-drawer-note' }, '按展品独立保存。点金色 ↺ 仅还原这一项。'),
  );
  // The viewer can preview a local file without entering Studio. Keep this
  // secondary task out of the default exhibition controls.
  const local=el('details',{class:'gl-local',id:'glLocal'},
    el('summary',{},'本机模型预览'),
    el('p',{},'仅在本页打开。请同时选择模型和配套文件。'));
  inspectorBody.append(drawer);
  const trigger = actions.querySelector('#glAdvanced');
  function closeDrawer() {
    toggleParts(false);
    caption.append(quality);
    drawer.hidden = true;
    info.hidden = !active;
    trigger.setAttribute('aria-expanded', 'false');
    if (active) {
      inspectorTitle.textContent = '观展';
      modelInfo.before(looks);
    }
  }
  trigger.setAttribute('aria-controls', 'glDrawer');
  trigger.setAttribute('aria-expanded', 'false');
  const stacked = matchMedia('(max-width:767px), (max-height:650px)');
  const back = drawer.querySelector('#glDrawerClose');
  function closeSettings() {
    if (drawer.hidden) return false;
    closeDrawer();
    trigger.focus({preventScroll:true});
    if (stacked.matches) window.scrollTo({top:0,behavior:'instant'});
    return true;
  }
  function alignSettings() {
    if (drawer.hidden) return;
    back.textContent=stacked.matches?'返回观展':'返回信息';
    if (stacked.matches && drawer.contains(document.activeElement)) {
      window.scrollTo({top:0,behavior:'instant'});
    }
  }
  // A portrait scroll offset can put the focused close button above the
  // sticky header after rotation. Keep the inner control list at its offset.
  const reflow=()=>{if(!drawer.hidden) requestAnimationFrame(alignSettings);};
  stacked.addEventListener('change',reflow);
  matchMedia('(orientation:landscape)').addEventListener('change',reflow);
  back.addEventListener('click', closeSettings);
  trigger.addEventListener('click', () => {
    if (closeSettings()) return;
    if (document.body.classList.contains('gl-rail-hidden')) onToggleRail?.();
    info.hidden = true;
    drawer.querySelector('.gl-drawer-head').append(quality);
    drawer.hidden = false;
    secondary.after(looks);
    drawerBody.scrollTop=0;
    inspectorTitle.textContent = '观展设置';
    trigger.setAttribute('aria-expanded', 'true');
    back.focus({preventScroll:true});
    alignSettings();
  });

  const workspace=$('workspace'), sidebar=document.querySelector('.sidebar');
  const series=el('button',{class:'tool-btn',type:'button',id:'glSeries','aria-pressed':'false',
    title:'按相同部位依次观看五件作品，结束后恢复原机位',onClick:toggleSeries},'连看冠面');
  const guide=el('button',{class:'tool-btn',type:'button',id:'glGuide','aria-pressed':'false',
    title:'从全貌到三处细节，跟着标注读懂这件手办',onClick:()=>{revealStage();toggleGuide();}},'导览');
  $('modeBtn').after(series,guide);
  function showSeries(part,active){
    const label=({face:'冠面',robe:'戏服',side:'侧饰'})[part];
    series.textContent=active?'结束连看 · '+label:'连看'+label;
    series.setAttribute('aria-pressed',String(active));
    series.title=active?'换件时保持部位。再点一次恢复各件原机位':'换件时继续近看'+label+'，也可随时切换部位';
    for(const [key,button] of Object.entries({face,robe,side}))
      button.classList.toggle('tour-mark',active&&part===key);
  }
  const side=el('button',{type:'button',class:'gl-side',id:'glSide',onClick:()=>{
    inspect('side');
    revealStage();
    canvas.focus({preventScroll:true});
  }});
  const partners={sheng:['dan','旦角'],dan:['sheng','生角'],'jing-red':['jing-yellow','黄谱'],
    'jing-yellow':['jing-white','白谱'],'jing-white':['jing-yellow','黄谱']};
  const pair=el('button',{type:'button',class:'gl-side',id:'glPair',onClick:()=>{
    revealStage();
    pairWith(pair.dataset.peer);
  }});
  const detail=info.querySelector('#glDetailLink');
  info.querySelector('#glReading').append(el('div',{class:'gl-reading-actions'},side,pair,detail));
  const technical = el('div',{class:'gl-technical'});
  info.append(technical);
  const detailButton = (id, label, action) => el('button',{type:'button',id,class:'chip',onClick:()=>{
    action();
    revealStage();
  }},label);
  const face = detailButton('glFace','面部',()=>inspect('face'));
  const robe = detailButton('glRobe','衣纹',()=>inspect('robe'));
  const focus = el('div',{class:'gl-focus',role:'group','aria-label':'局部近看'},
    el('span',{},'近看'),face,robe);
  const zoom = el('div',{class:'gl-zoom',role:'group','aria-label':'缩放'},
    detailButton('glOut','−',()=>nudge(0,1/.82)),detailButton('glIn','+',()=>nudge(0,.82)));
  zoom.children[0].setAttribute('aria-label','缩小');
  zoom.children[1].setAttribute('aria-label','放大');
  const curation=el('section',{class:'gl-curation'},
    el('p',{class:'v5-eyebrow'},'QIONG OPERA · COLLECTION'),
    el('h2',{},'琼剧五相'),
    el('p',{},'从生角的乌纱、旦角的珠串，看到净角红、黄、白三幅脸谱。'),
    el('a',{href:'#/works'},'返回作品集 ↗'),
  );
  sidebar.prepend(curation);
  const caption=el('div',{class:'gl-caption'}),strip=el('div',{class:'gl-selection','aria-label':'五件作品'});
  const position=el('span',{'aria-live':'polite'},'五件作品 · 可横向浏览');
  const previous=el('button',{type:'button',id:'glPrevious'},'← 上一件');
  const next=el('button',{type:'button',id:'glNext'},'下一件 →');
  const selectionNav=el('div',{class:'gl-selection-nav'},previous,position,next);
  function revealStage(){
    if(!compact.matches||!window.scrollY)return;
    const header=document.querySelector('.v5-topbar');
    if(canvas.getBoundingClientRect().top < (header?.getBoundingClientRect().bottom??0))
      window.scrollTo({top:0,behavior:'instant'});
  }
  // Reading further down a phone can leave the next detail behind the
  // fixed header. Only an explicit choice should move the viewport.
  workspace.addEventListener('click',e=>{
    if(e.target.closest('.gl-selection .asset,#glStops button,#glRelated,.gl-pin'))revealStage();
  },true);
  const footer=el('div',{class:'gl-stage-controls'},el('div',{class:'gl-stage-head'},caption,actions),selectionNav,strip);
  let navigationId;
  for(const [button,delta] of [[previous,-1],[next,1]])button.addEventListener('click',()=>{
    const cards=[...strip.querySelectorAll('.asset')];
    const index=cards.findIndex(n=>n.dataset.id===navigationId);
    cards[index+delta]?.click();
  });
  workspace.append(footer);
  const secondary=el('div',{class:'gl-secondary'},actions.querySelector('#glCurate'),actions.querySelector('#glShot'));
  drawerBody.prepend(secondary);
  // Move the actual buttons and label; their existing state and handlers remain authoritative.
  const relocations=[];
  function place(node,target,before=null){
    if(!node)return;
    const marker=document.createComment('gallery return');node.before(marker);
    relocations.push(()=>marker.replaceWith(node));target.insertBefore(node,before);
  }
  let active=false,lightPanelOpen=false;
  const compact=matchMedia('(max-width:980px), (max-height:650px)');
  function adapt(){
    if(!active || compact.matches) footer.append(strip);
    else curation.after(strip);
    trackCard(strip.querySelector('.selected'));
  }
  compact.addEventListener('change',adapt);

  // The same compact layout can fit five cards or only three. Position the
  // active card after layout, including when rotation changes just the strip.
  let trackedCard;
  const stripSize=typeof ResizeObserver==='function'?new ResizeObserver(()=>reveal(trackedCard)):null;
  function trackCard(card){
    stripSize?.disconnect();
    trackedCard=active?card:null;
    if(!trackedCard)return;
    if(stripSize)stripSize.observe(strip);
    else requestAnimationFrame(()=>reveal(card));
  }
  function reveal(card){
    if (!active || !card || card!==trackedCard) return;
    const r=card.getBoundingClientRect(),s=strip.getBoundingClientRect();
    if (compact.matches) strip.scrollLeft+=r.left-s.left-(s.width-r.width)/2;
    else if (r.top<s.top || r.bottom>s.bottom) strip.scrollTop+=r.top-s.top-(s.height-r.height)/2;
  }

  // ---- 辅助信息栏折叠（Gallery 专属：观展时可以把右栏整个收起来）----
  const railToggle = el('button', { class: 'gl-rail-btn', type: 'button', id: 'glRailToggle', title: '收起右侧信息栏' },
    el('span', { 'aria-hidden': 'true' }, '›'),
  );
  const inspectorHead = document.querySelector('.inspector-head');
  inspectorHead?.append(railToggle);
  railToggle.addEventListener('click', () => onToggleRail?.());

  // 展开入口必须常驻在视口里：收起后右栏宽度为 0，按钮不能放在右栏内
  const railRestore = el('button', { class: 'gl-rail-restore', type: 'button', id: 'glRailRestore', title: '展开右侧信息栏' },
    el('span', { 'aria-hidden': 'true' }, '‹'), el('span', {}, '信息栏'),
  );
  const viewportEl = document.querySelector('.viewport');
  viewportEl?.append(railRestore);
  railRestore.addEventListener('click', () => onToggleRail?.());

  // ---- 侧栏策展：正式作品 vs Technical Demos ----
  const figurines = document.querySelector('.group[data-group="figurines"]');
  const demos = document.querySelector('.group[data-group="demos"]');
  if (demos) {
    demos.classList.add('is-demos');
    const head = demos.querySelector('.group-title');
    if (head) head.textContent = 'Technical Playground / 技术实验区';
  }
  if (figurines) figurines.classList.add('is-exhibits');

  // A second tap should move from the requested work. The title and
  // selected card continue to describe the visible model until it is ready.
  function setNavigation(id,cards=[...strip.querySelectorAll('.asset')]){
    if(!active)return;
    navigationId=id;
    const index=cards.findIndex(n=>n.dataset.id===id);
    previous.disabled=index<=0;
    next.disabled=index===cards.length-1;
  }

  // Do not offer camera or parameter controls before the first real model.
  // Navigation and help remain usable, even if the first transfer fails.
  const clue=el('p',{id:'glClue',hidden:true,'aria-live':'polite'});
  $('objectRoman').after(clue);
  function showDetail(entry,part){
    const copy=DETAILS[entry?.id]?.[part];
    clue.hidden=!copy;
    clue.textContent=copy||'';
  }
  const waiting=new Set();
  function setWaiting(wait){
    if(wait){
      for(const button of [guide,series,face,robe,side,choose,peek,pair,...zoom.children,...actions.querySelectorAll('button'),
          ...secondary.querySelectorAll('button'),
          ...technical.querySelectorAll('button'),$('autoRotateBtn'),$('modeBtn'),$('immRotate'),$('immShot')]){
        if(button&&!button.disabled){button.disabled=true;waiting.add(button);}
      }
      $('autoRotateBtn').classList.remove('active');
      $('autoRotateBtn').setAttribute('aria-pressed','false');
    }else{
      for(const button of waiting)button.disabled=false;
      waiting.clear();
    }
  }

  function waitForPair(wait){
    pair.setAttribute('aria-busy',String(wait));
    pair.textContent=wait?'准备中…':pair.dataset.label;
  }
  function syncInfo(entry) {
    if (!entry) return;
    const viewer=getViewer();
    const cards=[...strip.querySelectorAll('.asset')],index=cards.findIndex(n=>n.dataset.id===entry.id);
    setNavigation(viewer?.pending?.id??entry.id,cards);
    position.textContent=index<0?'五件作品 · 可横向浏览':`${index+1} / ${cards.length} · 可横向浏览`;
    trackCard(cards[index]);
    const ready=viewer?.modelRoot?.visible&&viewer.currentEntry?.id===entry.id;
    if(active)setWaiting(!ready);
    const st = viewer?.stats || {};
    info.querySelector('#glTitle').textContent = entry.name || '—';
    info.querySelector('#glSub').textContent = entry.sub || '';
    info.querySelector('#glTris').textContent = formatNumber(st.tris ?? entry.tris ?? '—');
    info.querySelector('#glVerts').textContent = formatNumber(st.verts ?? entry.verts ?? '—');
    info.querySelector('#glMeshes').textContent = String(st.meshes ?? '—');
    const format = entry.imported ? entry.kind : entry.group==='figurines' && /\.glb$/i.test(entry.file) ? 'GLB' : st.format;
    info.querySelector('#glFormat').textContent = entry.id && format ? String(format).toUpperCase() : '—';
    info.querySelector('#glRole').textContent = entry.group === 'demos' ? '技术实验' : entry.imported ? '本机预览' : entry.library ? '本地作品' : '作品信息';
    const ordinal = entry.id && $('objNum')?.textContent;
    info.querySelector('#glIndex').textContent = entry.group === 'demos' ? 'DEMO' : (ordinal || '—');
    const culture=CULTURE[entry.id];
    const exhibit = !!entry.detail;
    toggleParts(false);
    quick.hidden = focus.hidden = zoom.hidden = guide.hidden = series.hidden = !exhibit;
    if (exhibit) {
      [face.textContent,robe.textContent] = entry.detail.labels;
      side.textContent='近看'+entry.display.label;
      const labels=['全貌',...entry.detail.labels,entry.display.label];
      jumps.forEach((jump,i)=>{jump.textContent=labels[i];});
      if(ready)peek.disabled=!!(viewer.pair||viewer.lightComparison);
      const [id,label]=partners[entry.id];
      pair.dataset.peer=id;
      pair.dataset.label=viewer?.pair?'更新定格':'并看'+label;
      if(pair.getAttribute('aria-busy')!=='true')pair.textContent=pair.dataset.label;
      pair.title=viewer?.pair?'用右侧当前画面替换左侧定格':'定格本件，右侧打开'+label+'。可继续换件';
      viewer?.pair?.show(entry);
      canvas.setAttribute('aria-label',entry.name+(ready?'，拖动旋转，中键或双指平移，滚轮或双指缩放，双击近看，A 和 D 旋转，加减键缩放，R 重置':'，正在载入'));
      canvas.tabIndex=ready?0:-1;
    } else {
      canvas.removeAttribute('aria-label');
      canvas.removeAttribute('tabindex');
    }
    info.querySelector('#glReading').hidden=!culture;
    if(culture){
      info.querySelector('#glReadingLine').textContent=culture.line;
      info.querySelector('#glReadingCopy').textContent=culture.desc;
      info.querySelector('#glDetailLink').href='#/work/'+entry.id;
    }
    $('glShot').title=viewer?.pair?'按当前画布分辨率导出双侧画面':'导出 PNG 截图';
    info.querySelector('#glNote').textContent = viewer?.pair?
      '左侧定格，右侧可转动或换件。点「更新定格」替换左图。并看按画布分辨率导出。':entry.group === 'demos'
      ? '技术演示：由 Three.js 内置几何体实时生成，用于验证材质与渲染管线，不是角色建模作品。'
      : exhibit ? '双击细节近看，中键或双指平移。聚焦画面后，A / D 旋转，+ / − 缩放，R 回全貌。' : '拖动旋转 · 滚轮缩放 · Space 自动旋转 · P 导出 PNG';
  }

  return {
    enter() {
      if(!active){
        active=true;
        place($('groupFigurines'),strip);
        place(looks,info,modelInfo);
        // Keep the public drawer concise without closing Studio's controls.
        const tuning=$('lightTuning');
        tuning.open=lightPanelOpen;
        relocations.push(()=>{lightPanelOpen=tuning.open;tuning.open=true;});
        for (const id of ['wireframeQuick','gridQuick','plinthQuick','captureBtn']) place($(id),technical);
        $('autoRotateBtn').before(focus);
        document.querySelector('#bottombar .tool-cluster-right').append(zoom);
        place(document.querySelector('.vp-meta-tr'),caption);
        if(drawer.hidden)caption.append(quality);
        for (const title of ADV_TITLES) {
          const section = byTitle.get(title);
          if (section) place(section, drawerBody);
        }
        // Keep the working direction controls above the fold in the short
        // landscape drawer. Return this same group to Studio on leave.
        place($('viewPresets'),secondary);
        place(document.querySelector('.inspector-foot'),drawerBody);
        place(sidebar.querySelector('.sidebar-body'),drawerBody);
        drawerBody.append(local);
        place(sidebar.querySelector('.sidebar-foot'),local);
        adapt();
      }
      document.body.classList.add('mode-gallery');
      document.body.classList.remove('mode-studio');
      info.hidden = !drawer.hidden;
      actions.hidden = false;
      if (inspectorTitle) inspectorTitle.textContent = drawer.hidden ? '观展' : '观展设置';
      // Gallery 下生产类分组不显示
      for (const s of sects) {
        const label = summaryOf(s)?.textContent?.trim().split(/\s+/)[0] || '';
        const inDrawer = ADV_TITLES.includes(label);
        s.hidden = !inDrawer;
      }
    },
    leave() {
      setWaiting(false);
      showDetail(null);
      active=false;adapt();
      focus.remove();zoom.remove();
      canvas.removeAttribute('aria-label');
      canvas.removeAttribute('tabindex');
      for(const restore of relocations.splice(0).reverse())restore();
      document.body.classList.remove('mode-gallery');
      info.hidden = true;
      actions.hidden = true;
      closeDrawer();
      if (inspectorTitle) inspectorTitle.textContent = '参数';
      for (const s of sects) s.hidden = false;
    },
    syncInfo,
    setNavigation, showSeries, showDetail, waitForPair,
    get navigationId(){return navigationId;},
    closeSettings,
    drawer,
  };
}
