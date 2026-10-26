// Home retains the live Hero; the collection has its own route.
import { el } from '../utils/dom.js';
import { createHero3D } from './home3d.js';
import { createStudioInvite } from './studioInvite.js';
import { IS_SHOWCASE } from '../runtime.js';


export function createHomePage({ catalog = [], quality = 'high' } = {}) {

  // ---- Hero（3D 主体铺满右侧，文字层在左）----
  const heroStage = el('div', { class: 'v5-hero-3d', 'aria-hidden': 'true' });
  const hero = el('section', { class: 'v5-hero' },
    heroStage,
    el('div', { class: 'v5-container v5-hero-inner' },
      el('p', { class: 'v5-eyebrow' }, 'FORMA · Digital Art & 3D Creation'),
      el('h1', { class: 'v5-display v5-hero-title' },
        el('span', { class: 'v5-hero-line' }, '琼剧'),
        el('span', { class: 'v5-hero-line v5-hero-line-accent' }, '五相'),
      ),
      el('p', { class: 'v5-lede v5-hero-lede' },
        '五件数字手办，五种舞台神采。近距离观察冠饰、衣纹与脸谱，探索琼剧角色的形与色。'),
      el('div', { class: 'v5-hero-actions' },
        el('a', {class:'v5-btn v5-btn-gold',href:'#/gallery'}, '进入数字展厅 →'),
        el('a', {class:'v5-btn v5-btn-ghost',href:'#/studio'}, IS_SHOWCASE ? '了解 AI Studio' : '打开 AI Studio'),
      ),
    ),
  );

  const node = el('div', { class: 'v5-home' }, hero, createStudioInvite());

  // 3D 主体：挂载后启动；unmount 完整释放（renderer/geo/textures/composer）
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const q = quality === 'auto'
    ? (navigator.hardwareConcurrency >= 6 ? 'high' : 'low')
    : quality;
  const hero3d = createHero3D({ container: heroStage, quality: q, reducedMotion: reduced });

  return {
    node,
    enter({query}={}) { if(query?.section==='contact')requestAnimationFrame(()=>{const contact=document.getElementById('contactBlock');if(contact){contact.open=true;contact.scrollIntoView({block:'center'});}}); },
    unmount() {
      try { hero3d.dispose(); } catch (e) { console.warn('[home] hero3d dispose:', e); }
    },
    hero3d,
  };
}
