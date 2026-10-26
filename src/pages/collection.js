import { el } from '../utils/dom.js';
import { IS_SHOWCASE } from '../runtime.js';

// Dedicated catalogue renders: original models and textures, unchanged.
const SERIES = [
  { id: 'sheng', line: '红袍乌纱 · 蓝白波纹', image: './assets/collection-v2/sheng.webp' },
  { id: 'dan', line: '蓝色花饰 · 珠串流苏', image: './assets/collection-v2/dan.webp' },
  { id: 'jing-red', line: '红色脸谱 · 蓝白戏服', image: './assets/collection-v2/jing-red.webp' },
  { id: 'jing-yellow', line: '黄色脸谱 · 冠饰长髯', image: './assets/collection-v2/jing-yellow.webp' },
  { id: 'jing-white', line: '白色脸谱 · 黑线冠饰', image: './assets/collection-v2/jing-white.webp' },
];

export function createCollectionPage({ catalog = [] } = {}) {
  const figurines = catalog.filter(c => c.group === 'figurines');
  const cards = figurines.map((f, i) => {
    const meta = SERIES.find(s => s.id === f.id);
    return el('a', { class: 'v5-series-card cat-work', href: `#/work/${f.id}`, 'data-work': f.id, 'aria-label': `${f.name}，查看作品详情` },
      el('div', { class: 'cat-image' },
        el('img', { class: 'v5-series-thumb', src: meta.image, width: 800, height: 1000, loading: i < 2 ? 'eager' : 'lazy', decoding: 'async', alt: f.name + '真实模型全身渲染，包含完整冠饰与展台' })),
      el('div', { class: 'cat-label' },
        el('p', { class: 'cat-number' }, 'EXHIBIT ' + String(i + 1).padStart(2, '0'), el('span', { 'aria-hidden': 'true' }, '／ 05')),
        el('h2', { class: 'cat-name' }, f.name),
        el('p', { class: 'cat-role' }, f.sub),
        el('p', { class: 'cat-feature' }, meta.line),
        el('span', { class: 'cat-link' }, '查看作品', el('span', { 'aria-hidden': 'true' }, '↗'))));
  });
  const heading = el('header', { class: 'cat-heading' },
    el('div', {},
      el('p', { class: 'cat-eyebrow' }, 'FORMA / COLLECTION 001'),
      el('h1', {}, '五相图录'),
      el('p', { class: 'cat-subtitle' }, 'QIONG OPERA · DIGITAL COLLECTION')),
    el('div', { class: 'cat-intro' },
      el('p', {}, '以五件琼剧角色手办为线索，', el('br'), '呈现戏曲人物的冠饰、脸谱与服饰之美。'),
      el('p', { class: 'cat-count' }, el('strong', {}, '05'), ' WORKS / 五件作品')));
  const studio = el('section', { class: 'cat-studio', 'aria-labelledby': 'catStudioTitle' },
    el('p', { class: 'cat-eyebrow' }, 'BEYOND THE COLLECTION / 02'),
    el('div', { class: 'cat-studio-copy' },
      el('h2', { id: 'catStudioTitle' }, '从数字展陈，到三维创作'),
      el('p', {}, '在 AI Studio 中探索资产分析、材质编辑、版本比较与导出。')),
    el('a', { class: 'cat-studio-link', href: '#/studio' }, IS_SHOWCASE ? '了解 AI Studio' : '探索 AI Studio', el('span', { 'aria-hidden': 'true' }, '→')));
  return { node: el('div', { class: 'v5-collection cat-page' },
    el('div', { class: 'cat-container' }, heading,
      el('section', { class: 'cat-grid', id: 'collection', 'aria-label': '五件琼剧作品图录' }, ...cards), studio)) };
}
