import { el } from '../utils/dom.js';

// Real local-workflow captures. No backend probe, mock workspace or automatic media playback.
function finishStudy(){
  const status=el('span',{role:'status'},'正在载入对照图…');
  const control=el('input',{type:'range',id:'finishSplit',min:0,max:100,value:50,disabled:true,
    'aria-label':'原件所占比例','aria-describedby':'finishGuide'});
  const plate=el('div',{class:'finish-plate'},
    el('img',{alt:'净角红谱原件，眉眼与冠饰近景',width:832,height:596,src:'./assets/studio-demo/original.webp'}),
    el('img',{alt:'同一机位降低粗糙度后，眼周与冠珠的高光更集中',width:832,height:596,src:'./assets/studio-demo/polished.webp'}),
    el('span',{class:'finish-line','aria-hidden':'true'},el('span',{},'↔')),control);
  const figure=el('figure',{class:'finish-study'},plate,
    el('figcaption',{},el('span',{},'原件 · 0.904'),status,el('span',{},'v1 · 0.370')));
  const set=value=>{
    control.value=String(Math.round(Math.max(0,Math.min(100,value))));
    plate.style.setProperty('--cut',control.value+'%');
    control.setAttribute('aria-valuetext','原件 '+control.value+'%，v1 '+(100-control.value)+'%');
  };
  const move=e=>{
    const b=plate.getBoundingClientRect();
    if(b.width)set((e.clientX-b.left)*100/b.width);
  };
  control.addEventListener('input',()=>set(+control.value));
  control.addEventListener('pointerdown',e=>{
    if(control.disabled||!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    control.focus({preventScroll:true});
    control.setPointerCapture(e.pointerId);
    move(e);
  });
  control.addEventListener('pointermove',e=>{if(control.hasPointerCapture(e.pointerId))move(e);});
  control.addEventListener('dblclick',()=>set(50));
  Promise.all([...plate.querySelectorAll('img')].map(i=>i.decode())).then(()=>{
    set(50);
    status.textContent='粗糙度';
    control.disabled=false;
    plate.classList.add('ready');
  }).catch(()=>{
    plate.hidden=true;
    status.textContent='对照图未载入，请查看下方实录。';
  });
  return figure;
}

export function createStudioShowcase() {
  const steps = [
    ['01', '核对原件', '打开净角红谱，查看网格、材质与贴图。原件有 49,178 个三角面，保留为只读版本。', './assets/studio-demo/analysis.webp'],
    ['02', '试调高光', '在 Material Lab 中将粗糙度从 0.903602 调到 0.37。左侧保留原件，右侧预览草稿。确认后另存为 v1。', './assets/studio-demo/material.webp'],
    ['03', '检查差异', '锁定机位，重读两个版本。将画面差异放大 8 倍，金色表示 v1 更亮，蓝色表示原件更亮。可再导出模型或对比图。', './assets/studio-demo/comparison.webp'],
  ];
  const node = el('article', { class: 'v5-studio-showcase v5-container' },
    el('div',{class:'finish-intro'},
    el('header', {class:'v5-studio-showcase-head'},
      el('p', {class:'v5-eyebrow'}, 'AI STUDIO · MATERIAL LAB'),
      el('h1', {class:'v5-h1'}, '红谱的光泽'),
      el('p', {class:'v5-lede',id:'finishGuide'}, '拖动分界线，留意眼周和冠珠。粗糙度降低后，高光更集中。'),
      el('p', {class:'v5-studio-edition',role:'note'}, '两幅画面来自同一机位和灯光，只改变了材质粗糙度。编辑与导出请在本地 Studio 中完成。'),
      el('div', {class:'v5-studio-showcase-actions'},
        el('button',{class:'v5-btn v5-btn-gold',id:'studioLocalAction',type:'button'},'本地启动说明 ↓'),
        el('a',{class:'v5-btn v5-btn-ghost',href:'#/gallery?work=jing-red'},'在展厅看红谱 →'))),
    finishStudy()),
    el('section', {class:'v5-studio-demo','aria-label':'真实资产工作流截图'}, ...steps.map(([n,title,desc,src]) =>
      el('figure',{},
        el('figcaption',{},el('span',{class:'v5-eyebrow'},n),el('h2',{class:'v5-h2'},title),el('p',{},desc)),
        el('a',{href:src,target:'_blank',rel:'noopener','aria-label':`查看${title}原始操作截图`},
          el('img',{src,alt:`FORMA 本地工作区：${title}，净角红谱`,width:1440,height:1000,loading:'lazy',decoding:'async'}))))),
    el('p',{class:'v5-studio-demo-source'},'以上为净角红谱在本地 Studio 的操作实录。点击可看原图。本次手动调整材质，未调用外部 AI。'),
    el('section',{class:'v5-studio-capabilities','aria-label':'能力与边界'},
      el('div',{},el('h2',{class:'v5-h2'},'本地工作区'),el('p',{},'导入 GLB 或 glTF 后，可查看几何与贴图、在模型上选点取样，保存材质版本并同机位对比。支持导出 GLB 或含依赖的 glTF。')),
      el('div',{},el('h2',{class:'v5-h2'},'使用边界'),el('p',{},'OBJ 与 FBX 可尝试转换，复杂材质和多 UV 需另行核对。外部 AI 需要可用的模型服务与授权。'))),
    el('section',{id:'studio-local',class:'v5-studio-local',tabindex:'-1'},
      el('p',{class:'v5-eyebrow'},'LOCAL EDITION'),el('h2',{class:'v5-h2'},'在本地打开完整工作区'),
      el('p',{},'准备 Node.js 22.12 或更高版本，在完整源码目录执行：'),
      el('pre',{},el('code',{},'npm ci\nnpm start')),
      el('p',{},'按终端地址打开页面后进入 AI Studio。静态展示 ZIP 不包含资产处理后端，也不会读取你的私人工作区。'),
      el('a',{class:'v5-btn v5-btn-ghost',href:'https://github.com/haorongli09/FORMA-3D-Viewer-v3',target:'_blank',rel:'noopener'},'查看 FORMA 源码仓库 ↗')));
  // Keep an in-page action within hash routing rather than interpreting it as a new route.
  node.querySelector('#studioLocalAction').addEventListener('click',e=>{
    e.preventDefault();const target=node.querySelector('#studio-local');target.scrollIntoView({block:'start'});target.focus({preventScroll:true});
  });
  return {node};
}
