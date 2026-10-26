import { el } from '../utils/dom.js';
import { IS_SHOWCASE } from '../runtime.js';

export function createStudioInvite() {
  return el('section', { class:'v5-studio-invite v5-container' },
    el('div', {}, el('p',{class:'v5-eyebrow'},'AI Studio'),
      el('h2',{class:'v5-h2'},'从观察，到创作'),
      el('p',{class:'v5-lede'},'在本地工作区分析、编辑与处理三维资产，保留原始版本，比较并导出结果。')),
    el('a',{class:'v5-btn v5-btn-ghost',href:'#/studio'},IS_SHOWCASE ? '查看工作流实录 →' : '进入工作区 →'),
  );

}
