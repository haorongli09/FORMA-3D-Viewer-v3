// FORMA V5 — Gallery 观展模式
//
// 目标：Gallery 是专业数字艺术展厅，不是资产生产软件。
//  · 右栏只留「观展」必要的：构图/视角、灯光、环境、自动旋转、截图、作品信息
//  · 观展设置使用右栏正常布局，复用 Studio 的真实控件与状态
//  · 生产工具（AI Pipeline / 后端状态 / 任务执行）在 Gallery 下彻底隐藏
//  · 程序化 Technical Demos 与五件正式作品在侧栏里明确分开
import { $, $$, el, toast } from '../utils/dom.js';
import { CULTURE } from '../models/curation.js';

const ADV_TITLES = ['相机与环境', '灯光', '材质', '后期处理', '显示与动效', '动画'];

function summaryOf(details) {
  return details.querySelector('summary');
}

export function buildGalleryMode({ viewer, capture, resetView, onToggleRail }) {
  const inspectorBody = document.querySelector('.inspector-body');
  const inspectorTitle = document.querySelector('.inspector-title');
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
      el('a',{class:'gl-reading-link',id:'glDetailLink',href:'#/work/sheng'},'作品详情 ↗')),
    el('dl', { class: 'gl-card-specs', id: 'glSpecs' },
      el('div', {}, el('dt', {}, '三角形'), el('dd', { id: 'glTris' }, '—')),
      el('div', {}, el('dt', {}, '顶点'), el('dd', { id: 'glVerts' }, '—')),
      el('div', {}, el('dt', {}, '网格'), el('dd', { id: 'glMeshes' }, '—')),
      el('div', {}, el('dt', {}, '格式'), el('dd', { id: 'glFormat' }, '—')),
    ),
    el('p', { class: 'gl-card-note', id: 'glNote' }, '拖动旋转 · 滚轮缩放 · Space 自动旋转 · P 导出 PNG'),
  );

  // ---- 观展动作条 ----
  const actions = el('div', { class: 'gl-actions' },
    el('button', { class: 'gl-btn', type: 'button', id: 'glReset' }, '最佳视角'),
    el('button', { class: 'gl-btn', type: 'button', id: 'glCurate', title: '切换美术馆布光并把背景设为暖砂' }, '展厅布光'),
    el('button', { class: 'gl-btn', type: 'button', id: 'glShot' }, '导出 PNG'),
    el('button', { class: 'gl-btn', type: 'button', id: 'glAdvanced' }, '观展设置'),
  );

  inspectorBody.insertBefore(info, inspectorBody.firstChild);
  inspectorBody.insertBefore(actions, info.nextSibling);

  const realReset = $('resetChip');
  actions.querySelector('#glReset').addEventListener('click', () => {
    if (realReset) realReset.click(); else resetView?.();
  });
  actions.querySelector('#glShot').addEventListener('click', () => capture?.());
  // 「展厅布光」：真实切换到美术馆灯光预设 + 暖砂环境（与右栏控件同一套状态）
  actions.querySelector('#glCurate').addEventListener('click', () => {
    const light = [...(document.querySelectorAll('#lightModes button') || [])].find((b) => b.dataset.mode === 'gallery');
    light?.click();
    const env = [...(document.querySelectorAll('#envModes button') || [])].find((b) => b.dataset.mode === 'warm');
    env?.click();
    toast('已切换到展厅布光 · 暖砂环境', 'ok', 2600);
  });

  // Nonmodal rail. Controls are moved only while Gallery is active.
  const drawerBody = el('div', { class: 'gl-drawer-body' });
  const drawer = el('section', { class: 'gl-drawer', id: 'glDrawer', hidden: true, 'aria-label': '观展设置' },
    el('div', { class: 'gl-drawer-head' },
      el('h3', {}, '观展设置'),
      el('button', { class: 'gl-btn', type: 'button', id: 'glDrawerClose' }, '返回信息'),
    ),
    drawerBody,
    el('p', { class: 'gl-drawer-note' }, '参数随展品独立保存。中央模型可继续操作。'),
  );
  inspectorBody.append(drawer);
  const trigger = actions.querySelector('#glAdvanced');
  function closeDrawer() {
    drawer.hidden = true;
    info.hidden = !active;
    trigger.setAttribute('aria-expanded', 'false');
    if (active) inspectorTitle.textContent = '观展';
  }
  trigger.setAttribute('aria-controls', 'glDrawer');
  trigger.setAttribute('aria-expanded', 'false');
  drawer.querySelector('#glDrawerClose').addEventListener('click', () => { closeDrawer(); trigger.focus(); });
  drawer.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeDrawer(); trigger.focus(); }
  });
  trigger.addEventListener('click', () => {
    if (!drawer.hidden) { closeDrawer(); return; }
    if (document.body.classList.contains('gl-rail-hidden')) onToggleRail?.();
    info.hidden = true;
    drawer.hidden = false;
    inspectorTitle.textContent = '观展设置';
    trigger.setAttribute('aria-expanded', 'true');
    if (matchMedia('(max-width:767px)').matches) drawer.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  const workspace=$('workspace'), sidebar=document.querySelector('.sidebar');
  const curation=el('section',{class:'gl-curation'},
    el('p',{class:'v5-eyebrow'},'QIONG OPERA · COLLECTION'),
    el('h2',{},'琼剧五相'),
    el('p',{},'从衣纹、冠饰到脸谱，近距离观察五件数字手办的形与色。'),
    el('a',{href:'#/works'},'返回作品集 ↗'),
  );
  sidebar.prepend(curation);
  const caption=el('div',{class:'gl-caption'}),strip=el('div',{class:'gl-selection','aria-label':'五件作品'});
  const position=el('span',{'aria-live':'polite'},'五件作品 · 可横向浏览');
  const previous=el('button',{type:'button',id:'glPrevious'},'← 上一件');
  const next=el('button',{type:'button',id:'glNext'},'下一件 →');
  const selectionNav=el('div',{class:'gl-selection-nav'},previous,position,next);
  const footer=el('div',{class:'gl-stage-controls'},el('div',{class:'gl-stage-head'},caption,actions),selectionNav,strip);
  for(const [button,delta] of [[previous,-1],[next,1]])button.addEventListener('click',()=>{
    const cards=[...strip.querySelectorAll('.asset')],index=cards.findIndex(n=>n.classList.contains('selected'));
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
  let active=false;
  const compact=matchMedia('(max-width:980px)');
  let restoreCompact=[];
  function adapt(){
    for(const restore of restoreCompact)restore();restoreCompact=[];
    if(!active || !compact.matches)return;
    for(const node of [document.querySelector('.sidebar-body'),document.querySelector('.sidebar-foot')]){
      if(!node)continue;
      const marker=document.createComment('gallery compact return');node.before(marker);
      restoreCompact.push(()=>marker.replaceWith(node));drawerBody.append(node);
    }
  }
  compact.addEventListener('change',adapt);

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

  function syncInfo(entry) {
    if (!entry) return;
    const cards=[...strip.querySelectorAll('.asset')],index=cards.findIndex(n=>n.dataset.id===entry.id);
    previous.disabled=index<=0;next.disabled=index===cards.length-1;
    position.textContent=index<0?'五件作品 · 可横向浏览':`${index+1} / ${cards.length} · 可横向浏览`;
    if(index>=0)requestAnimationFrame(()=>{
      if(!active)return;
      const card=cards[index],r=card.getBoundingClientRect(),s=strip.getBoundingClientRect();
      strip.scrollLeft+=r.left-s.left-(s.width-r.width)/2;
    });
    const st = viewer.stats || {};
    info.querySelector('#glTitle').textContent = entry.name || '—';
    info.querySelector('#glSub').textContent = entry.sub || '';
    info.querySelector('#glTris').textContent = (st.tris ?? entry.tris ?? '—').toLocaleString('en-US');
    info.querySelector('#glVerts').textContent = (st.verts ?? entry.verts ?? '—').toLocaleString('en-US');
    info.querySelector('#glMeshes').textContent = String(st.meshes ?? '—');
    info.querySelector('#glFormat').textContent = entry.id ? String(st.format || 'glb').toUpperCase() : '—';
    info.querySelector('#glRole').textContent = entry.group === 'demos' ? '技术实验' : '作品信息';
    const ordinal = entry.id && $('objNum')?.textContent;
    info.querySelector('#glIndex').textContent = entry.group === 'demos' ? 'DEMO' : (ordinal || '—');
    const culture=CULTURE[entry.id];
    info.querySelector('#glReading').hidden=!culture;
    if(culture){
      info.querySelector('#glReadingLine').textContent=culture.line;
      info.querySelector('#glReadingCopy').textContent=culture.desc;
      info.querySelector('#glDetailLink').href='#/work/'+entry.id;
    }
    info.querySelector('#glNote').textContent = entry.group === 'demos'
      ? '技术演示：由 Three.js 内置几何体实时生成，用于验证材质与渲染管线，不是角色建模作品。'
      : '拖动旋转 · 滚轮缩放 · Space 自动旋转 · P 导出 PNG';
  }

  return {
    enter() {
      if(!active){
        active=true;
        place($('groupFigurines'),strip);
        place(document.querySelector('.vp-meta-tr'),caption);
        for (const title of ADV_TITLES) {
          const section = byTitle.get(title);
          if (section) place(section, drawerBody);
        }
        place(document.querySelector('.inspector-foot'),drawerBody);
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
      active=false;adapt();
      for(const restore of relocations.splice(0).reverse())restore();
      document.body.classList.remove('mode-gallery');
      info.hidden = true;
      actions.hidden = true;
      closeDrawer();
      if (inspectorTitle) inspectorTitle.textContent = '参数';
      for (const s of sects) s.hidden = false;
    },
    syncInfo,
    drawer,
  };
}
