import { createContactBlock } from './contact.js';
// FORMA V5 — 品牌外壳：顶栏 / 导航 / 页脚 / 路由出口
import { el } from '../utils/dom.js';

import { createBrand, installBrandIcon } from './brand.js';
import { createBrandPresentation } from './brandMotion.js';

// 仅列出当前阶段已实装的路由；新页面完工后再追加，避免死链。
export const NAV_ITEMS = [
  { to: '/', label: '首页', match: '/' },
  { to: '/gallery', label: '数字展厅', match: '/gallery' },
  { to: '/works', label: '作品', match: '/work' },
  { to: '/studio', label: 'AI Studio', match: '/studio' },
];

const studioReport='Studio 实录';
export function navigationFrame(showcase=false){
  // ---- 顶栏 ----
  installBrandIcon();
  const brand = createBrand({href:'#/'});

  const nav = el('nav', { class: 'v5-nav', id: 'v5Nav', 'aria-label': '主导航' });
  for (const item of NAV_ITEMS) {
    nav.append(el('a', {
      class: 'v5-nav-link',
      href: '#' + item.to,
      'data-match': item.match,
      onclick: () => setMenu(false),
    }, showcase&&item.to==='/studio'?studioReport:item.label));
  }

  const toggle = el('button', {
    class: 'v5-nav-toggle', type: 'button', 'aria-label': '切换导航', 'aria-expanded': 'false',
    html: '<svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 4.5h13M2 8.5h13M2 12.5h13"/></svg>',
    onclick: () => setMenu(!isOpen()),
  });
  const topbar = el('header', { class: 'v5-topbar' }, brand, toggle, nav);
  const compact = matchMedia('(max-width: 900px)');
  const isOpen = () => nav.dataset.open === 'true';
  function setMenu(open) {
    nav.dataset.open = String(open);
    toggle.setAttribute('aria-expanded', String(open));
    // A transparent, pointer-disabled menu can still take keyboard focus.
    nav.inert = compact.matches && !open;
  }
  setMenu(false);
  compact.addEventListener('change', () => setMenu(false));
  window.addEventListener('hashchange', () => setMenu(false));
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !isOpen() || event.defaultPrevented) return;
    event.preventDefault();
    setMenu(false);
    toggle.focus({preventScroll:true});
  });
  function dismiss(event) {
    if (isOpen() && !nav.contains(event.target) && !toggle.contains(event.target)) setMenu(false);
  }
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('focusin', dismiss);

  let lastY=window.scrollY,direction=0,travel=0;
  window.addEventListener('scroll',()=>{
    const y=Math.max(0,Math.min(window.scrollY,document.documentElement.scrollHeight-innerHeight));
    const delta=y-lastY;lastY=y;
    if(!topbar.classList.contains('is-scroll-nav')||y<=topbar.offsetHeight){
      topbar.classList.remove('is-nav-hidden');direction=0;travel=0;return;
    }
    if(!delta)return;
    const nextDirection=Math.sign(delta);
    travel=nextDirection===direction?travel+Math.abs(delta):Math.abs(delta);direction=nextDirection;
    if(travel<10)return;
    const keepOpen=nav.getAttribute('data-open')==='true'||!!topbar.querySelector(':focus-visible');
    topbar.classList.toggle('is-nav-hidden',direction>0&&!keepOpen);
  },{passive:true});
  topbar.addEventListener('focusin',()=>topbar.classList.remove('is-nav-hidden'));
  // The exhibition home is long: its own nav/brand link returns to the opening.
  topbar.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (event.target.closest('a')?.getAttribute('href') === '#/' && /^#\/(?:\?|$)/.test(location.hash)) {
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  });

  // ---- 路由出口 ----
  const outlet = el('main', { class: 'v5-page', id: 'v5Outlet' });

  return {shell:el('div',{class:'v5-shell'},topbar,outlet),outlet,nav,topbar};
}

export function buildV5Shell(initial,showcase=false) {
  const {shell,topbar,outlet,nav}=initial||navigationFrame(showcase);
  // ---- 页脚 ----
  const footer = el('footer', { class: 'v5-footer' },
    el('div', { class: 'v5-footer-grid' },
      el('div', { class: 'v5-footer-brand' },
        createBrand(),
        el('p', { class: 'v5-footer-tag' },
          showcase?'在 FORMA 数字展厅，转动五件琼剧手办，细看生、旦、净的冠饰、脸谱与衣纹。':
          'FORMA 是一个面向数字文化遗产的三维创作平台：以琼剧手办为对象，贯通展示、分析、修复、优化与导出的完整资产生产链路。'),
      ),
      el('div', { class: 'v5-footer-cols' },
        el('div', { class: 'v5-footer-col' },
          el('h4', {}, '浏览'),
          el('a', { href: '#/gallery' }, '数字展厅'),
          el('a', { href: '#/works' }, '五件作品'),
        ),
        el('div', { class: 'v5-footer-col' },
          el('h4', {}, showcase?'创作':'工具'),
          el('a', { href: '#/studio' }, showcase?studioReport:'AI Studio'),
        ),
        createContactBlock(),
        createBrandPresentation(),
      ),
    ),
    el('div', { class: 'v5-footer-legal' },
      el('span', {}, '模型与贴图版权归原作者所有'),
      el('span', { class: 'v5-footer-scope' },showcase?
        '网站可观展、保存画面和查看实录。编辑模型与 AI 处理需本地完整版。':
        '观展功能无需后端；分析 / 处理 / AI / 导出需本地完整版'),
    ),
  );

  shell.append(footer);
  return { shell, outlet, nav, topbar, footer };
}

// 依据当前路由路径更新导航高亮
export function syncNavActive(nav, pattern) {
  const topbar=nav.closest('.v5-topbar');
  const isIndexPage=pattern==='/'||pattern==='/works';
  topbar.classList.toggle('is-scroll-nav',isIndexPage);
  topbar.parentElement.querySelector('.v5-footer')?.classList.toggle('v5-footer-wide',isIndexPage);
  topbar.classList.remove('is-nav-hidden');
  const links = [...nav.querySelectorAll('.v5-nav-link')];
  for (const a of links) {
    const m = a.getAttribute('data-match');
    const on = pattern && (m === pattern || (m !== '/' && pattern.startsWith(m)));
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}
