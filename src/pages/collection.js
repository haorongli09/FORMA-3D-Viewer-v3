import { el } from '../utils/dom.js';
import { createStudioInvite } from './studioInvite.js';

// 五件展品的真实分组语义（与 catalog 一致，非虚构）
const SERIES = [
  { id: 'sheng', role: '生角', line: '红袍乌纱 · 蓝白波纹' },
  { id: 'dan', role: '旦角', line: '蓝色花饰 · 珠串流苏' },
  { id: 'jing-red', role: '净角 · 红谱', line: '红色脸谱 · 蓝白戏服' },
  { id: 'jing-yellow', role: '净角 · 黄谱', line: '黄色脸谱 · 冠饰长髯' },
  { id: 'jing-white', role: '净角 · 白谱', line: '白色脸谱 · 黑线冠饰' },
];

export function createCollectionPage({ catalog = [] } = {}) {
  const figurines = catalog.filter(c => c.group === 'figurines');
  // ---- 展品索引 ----
  const cards = figurines.map((f) => {
    const meta = SERIES.find((s) => s.id === f.id);
    // One link per card; the detail page preserves this identity when entering Gallery.
    return el('a', { class: 'v5-series-card', href: `#/work/${f.id}` },
      el('div', { class: 'v5-series-head' },
        el('img', { class: 'v5-series-thumb', src:f.thumb, width:512, height:512, loading:'lazy', alt:f.name+'手办模型渲染' }),
      ),
      el('h3', { class: 'v5-series-name' }, f.name),
      el('p', { class: 'v5-series-line' }, meta?.line || ''),
      el('span', { class: 'v5-series-cta' }, '查看详情 →'),
    );
  });

  const seriesSection = el('section', { class: 'v5-section', id:'collection' },
    el('div', { class: 'v5-container' },
      el('div', { class: 'v5-section-head' },
        el('p', { class: 'v5-eyebrow' }, 'The Collection'),
        el('h1', { class: 'v5-h1' }, '作品'),
        el('p', { class: 'v5-lede' }, '五件数字手办，五种舞台神采。'),
      ),
      el('div', { class: 'v5-series-grid' }, ...cards),
    ),
  );

  return { node: el('div', { class: 'v5-collection' }, seriesSection, createStudioInvite()) };
}
