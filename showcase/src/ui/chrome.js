// Window chrome: top bar, bottom bar, help modal, mobile inspector drawer,
// fullscreen, drag & drop surface and the immersive overlay controls.
//
// Every control here calls into main through the `actions` bag; nothing reaches
// into the renderer directly, so the whole action set is one place to audit.
import { $, toast } from '../utils/dom.js';

function toggleFullscreen() {
  const target = document.getElementById('app');
  if (!document.fullscreenElement) {
    const req = target.requestFullscreen || target.webkitRequestFullscreen;
    if (req) { Promise.resolve(req.call(target)).catch(() => toast('浏览器拒绝了全屏请求', 'warn')); return true; }
    toast('当前浏览器不支持全屏', 'warn');
    return false;
  }
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (exit) Promise.resolve(exit.call(document)).catch(() => {});
  return false;
}

// The URL changes before route factories finish. Both the destination and
// the currently visible workspace must agree before accepting a file.
export function importTarget() {
  if($('helpModal')?.hidden===false)return null;
  const path=location.hash.split('?')[0];
  if(path==='#/gallery'&&document.body.classList.contains('mode-gallery'))return 'gallery';
  if(path==='#/studio'&&document.body.classList.contains('mode-studio'))return 'studio';
  return null;
}

export function setupChrome(actions) {
  const on = (id, fn, ev = 'click') => { const n = $(id); if (n) n.addEventListener(ev, fn); };

  const inspectorEl = $('inspector');
  const shade = $('shade');

  function setInspector(open) {
    const narrow = window.matchMedia('(max-width: 980px)').matches;
    if (!narrow) return;
    const wasOpen = inspectorEl.classList.contains('open');
    inspectorEl.classList.toggle('open', open);
    shade.hidden = !open;
    if (document.body.classList.contains('mode-studio')) {
      const trigger = $('stToolsToggle');
      trigger?.setAttribute('aria-expanded', String(open));
      if (wasOpen && !open) trigger?.focus({ preventScroll: true });
    }
  }

  on('openInspector', () => setInspector(!inspectorEl.classList.contains('open')));
  on('closeInspector', () => setInspector(false));
  on('shade', () => setInspector(false));

  // ------------------------------------------------------------ help modal --
  const help=$('helpModal'),close=$('helpClose');
  function hideHelp(){
    if(!help.open)return;
    help.close();
    help.hidden=true;
    $('helpBtn').focus({preventScroll:true});
  }
  on('helpBtn',()=>{
    if(help.open||!$('helpBtn').getClientRects().length)return;
    endDrop();
    $('helpKeys').open=matchMedia('(min-width:740px) and (min-height:730px)').matches;
    help.hidden=false;
    help.showModal();
    $('helpBody').scrollTop=0;
    close.focus({preventScroll:true});
  });
  on('helpClose',hideHelp);
  on('helpModal',e=>{if(e.target===help)hideHelp();});
  on('helpModal',e=>{e.preventDefault();hideHelp();},'cancel');
  const keys=$('helpKeys').querySelector('summary');
  on('helpModal',e=>{
    if(e.key!=='Tab')return;
    const next=e.shiftKey&&e.target===close?keys:!e.shiftKey&&e.target===keys?close:null;
    if(next){e.preventDefault();next.focus();}
  },'keydown');
  window.addEventListener('hashchange',hideHelp);

  // ------------------------------------------------------------- viewport --
  on('resetCamera', () => actions.resetView());
  on('resetChip', () => actions.resetView());
  on('captureTop', () => actions.capture());

  // ------------------------------------------------------------ bottom bar --
  on('captureBtn', () => actions.capture());
  on('wireframeQuick', () => actions.toggle('wireframe'));
  on('gridQuick', () => actions.toggle('grid'));
  on('plinthQuick', () => actions.toggle('plinth'));
  on('autoRotateBtn', () => actions.toggle('autoRotate'));

  // -------------------------------------------------------------- immersive --
  on('modeBtn', () => actions.toggleImmersive());
  on('immPrev', () => actions.step(-1));
  on('immNext', () => actions.step(1));
  on('immRotate', () => actions.toggle('autoRotate'));
  on('immShot', () => actions.capture());
  let fullscreenFromDock=false;
  on('immFull', () => { fullscreenFromDock=toggleFullscreen(); });
  on('immExit', () => actions.setImmersive(false));

  // Immersive chrome fades while the pointer rests, and comes straight back when
  // it moves - the model should never be competing with UI for attention.
  let idleTimer = null;
  const wake = () => {
    if (!document.body.classList.contains('mode-immersive')) return;
    document.body.classList.add('interacting');
    document.body.classList.remove('idle-chrome');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      document.body.classList.remove('interacting');
      document.body.classList.add('idle-chrome');
    }, 2400);
  };
  window.addEventListener('pointermove', wake, { passive: true });
  window.addEventListener('pointerdown', wake, { passive: true });

  // ------------------------------------------------------- import + dragdrop --
  const fileInput = $('fileInput');
  const openDialog = () => fileInput?.click();
  on('importZone', openDialog);
  on('importZone',e=>{
    if(e.key!=='Enter'&&e.key!==' ')return;
    e.preventDefault();
    if(!e.repeat)openDialog();
  },'keydown');
  // Gallery and Studio have separate pickers. A late selection here must
  // never be redirected into the editor's persistent asset library.
  on('fileInput', (e) => {
    const files=[...(e.target.files||[])];
    e.target.value='';
    if(files.length&&importTarget()==='gallery')actions.importFiles(files,'gallery');
  }, 'change');

  const overlay=$('dropOverlay'),hint=overlay.querySelector('.drop-inner');
  const hasFiles=e=>e.dataTransfer&&[...(e.dataTransfer.types||[])].includes('Files');
  let depth=0,owner;
  function display(target) {
    overlay.classList.toggle('on',!!target);
    overlay.hidden=!target;
    if(target)hint.textContent=target==='gallery'?'松开以在本页预览，文件不会上传':'松开以导入 Studio 工作区并分析';
  }
  function cancelDrop(){
    owner=null;
    display(null);
  }
  function endDrop(){depth=0;cancelDrop();}
  const accepts=()=>owner&&owner===importTarget();
  window.addEventListener('dragenter',e=>{
    if(!hasFiles(e))return;
    if(!depth)owner=importTarget();
    depth++;
    display(accepts()?owner:null);
  });
  window.addEventListener('dragover',e=>{
    if(!hasFiles(e))return;
    e.preventDefault();
    e.dataTransfer.dropEffect=accepts()?'copy':'none';
  });
  window.addEventListener('dragleave',e=>{
    if(!hasFiles(e)||!depth)return;
    depth--;
    if(!depth)cancelDrop();
  });
  window.addEventListener('drop',e=>{
    if(!hasFiles(e))return;
    e.preventDefault();
    const target=accepts()&&owner;
    endDrop();
    if(target&&e.dataTransfer.files?.length)actions.importFiles([...e.dataTransfer.files],target);
  });
  window.addEventListener('hashchange',cancelDrop);
  window.addEventListener('dragend',endDrop);
  window.addEventListener('pagehide',endDrop);

  // ------------------------------------------------------------- feedback ----
  function syncView(state) {
    const v = state.view;
    for (const [id, pressed] of [
      ['wireframeQuick', v.wireframe], ['gridQuick', v.grid], ['plinthQuick', v.plinth],
      ['autoRotateBtn', v.autoRotate], ['immRotate', v.autoRotate],
    ]) {
      const button = $(id);
      button?.classList.toggle(id === 'immRotate' ? 'on' : 'active', !!pressed);
      button?.setAttribute('aria-pressed', String(!!pressed));
    }
  }

  function setImmersiveUI(isOn) {
    const tools = [$('immDock'), $('immStrip')];
    const focusInTools = tools.some(node => node.contains(document.activeElement));
    if (!isOn && (focusInTools || $('modeBtn').getAttribute('aria-pressed')==='true'))
      $('modeBtn').focus({preventScroll:true});
    for (const node of tools) {
      node.inert = !isOn;
      node.setAttribute('aria-hidden', String(!isOn));
    }
    if (isOn) { setInspector(false); wake(); $('immExit').focus({ preventScroll: true }); }
    else {
      if(fullscreenFromDock && document.fullscreenElement===$('app'))toggleFullscreen();
      fullscreenFromDock=false;
      clearTimeout(idleTimer);
      document.body.classList.remove('interacting', 'idle-chrome');
    }
    $('modeBtn')?.classList.toggle('active', isOn);
    $('modeBtn')?.setAttribute('aria-pressed', String(isOn));
  }

  setImmersiveUI(document.body.classList.contains('mode-immersive'));

  document.addEventListener('fullscreenchange', () => {
    const active = !!document.fullscreenElement;
    if(!active)fullscreenFromDock=false;
    document.body.classList.toggle('is-fullscreen', active);
  });

  window.addEventListener('resize', () => {
    if (!window.matchMedia('(max-width: 980px)').matches) { inspectorEl.classList.remove('open'); shade.hidden = true; }
  });

  return { syncView, setImmersiveUI, toggleFullscreen, openImportDialog: openDialog };
}
