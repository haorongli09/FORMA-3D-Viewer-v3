// Small DOM helpers shared by every UI module.
export const $ = (id) => document.getElementById(id);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'style') Object.assign(n.style, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') n.innerHTML = v;
    else if (['disabled', 'hidden', 'checked', 'selected', 'multiple', 'required', 'open'].includes(k)) n[k] = Boolean(v);
    else if (v !== undefined && v !== null) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}

let toastWrap = null;
const TIMERS = new Map();
export function clearToasts(){for(const timer of TIMERS.values())clearTimeout(timer);TIMERS.clear();$('toastWrap')?.replaceChildren();}

export function toast(message, kind = '', ms = 4200) {
  if (!toastWrap) toastWrap = $('toastWrap');
  if (!toastWrap) { console.warn('[toast]', message); return; }
  const t = el('div', { class: 'toast' + (kind ? ' ' + kind : '') }, message);
  toastWrap.append(t);
  const id = Symbol();
  TIMERS.set(id, setTimeout(() => {
    t.style.transition = 'opacity .3s'; t.style.opacity = '0';
    setTimeout(() => t.remove(), 320);
    TIMERS.delete(id);
  }, ms));
  // never let the stack grow unbounded
  while (toastWrap.children.length > 4) toastWrap.firstChild.remove();
}

export function setProgress(pct, text) {
  const loader = $('loader'), fill = $('loaderFill'), label = $('loaderText');
  if (!loader) return;
  if (pct === null) { loader.hidden = true; loader.querySelector('#loadingPreview')?.remove(); return; }
  loader.hidden = false;
  if (fill) {
    const percent=Math.max(0,Math.min(100,pct));
    const bar=fill.parentElement;
    if(fill.style.width!==percent+'%')fill.style.width=percent+'%';
    if(!percent)bar.removeAttribute('aria-valuenow');
    else if(bar.getAttribute('aria-valuenow')!==String(percent))bar.setAttribute('aria-valuenow',String(percent));
  }
  if (text !== undefined && label && label.textContent!==text) label.textContent = text;
}

export function bindRange(id, valueId, onChange, fmt = (v) => v.toFixed(2)) {
  const input = $(id), out = $(valueId);
  if (!input) return null;
  if (out) out.setAttribute('aria-hidden', 'true');
  const field=input.closest('label.field');
  let number,row,reset,reference;
  if(field&&out&&field.closest('.sect')){
    const title=field.querySelector('span').textContent;
    number=el('input',{type:'number',id:id+'Number',min:input.min,max:input.max,step:input.step,
      inputmode:Number(input.min)<0?'text':'decimal','aria-label':title+'数值'});
    row=el('div',{class:'numeric-field'});
    field.before(row);
    row.append(field,number);
    out.hidden=true;
    const revert=()=>{number.value=input.value;};
    number.addEventListener('keydown',e=>{
      if(e.key!=='Escape'&&e.key!=='Enter')return;
      e.preventDefault();e.stopPropagation();
      if(e.key==='Escape')revert();
      number.blur();
    });
    number.addEventListener('change',()=>{
      if(!Number.isFinite(number.valueAsNumber)||!number.validity.valid){
        revert();
        toast(title+'请输入 '+input.min+' 到 '+input.max+'，步长 '+input.step,'warn',2400);
        return;
      }
      input.value=number.value;
      handler();
    });
    number.addEventListener('blur',revert);
  }
  // Never insert a new column during a drag. Only the label of a changed
  // field becomes a reset target. Keep the range's accessible name intact.
  function mark(v){
    if(!row)return;
    const changed=Number.isFinite(reference)&&Math.abs(v-reference)>Number(input.step)/2+1e-8;
    if(!changed){
      if(reset)reset.hidden=true;
      return;
    }
    const title=field.querySelector('span').textContent;
    if(!reset){
      reset=el('button',{class:'field-reset',id:id+'Reset',type:'button'},
        title,el('span',{'aria-hidden':true},'↺'));
      reset.addEventListener('click',()=>{
        if(input.disabled||reset.hidden)return;
        input.value=String(reference);
        display(input.valueAsNumber);
        // The calibrated lamp angle can be more precise than the visible tick.
        onChange(reference);
        input.focus({preventScroll:true});
      });
      row.append(reset);
    }
    reset.hidden=false;
    reset.title='仅还原'+title.replace(/\s*[°×]$/,'')+'至 '+fmt(reference);
    reset.setAttribute('aria-label',reset.title);
  }
  const display = (v) => {
    mark(v);
    if(number)number.value=String(v);
    const text = fmt(v);
    if (out) out.textContent = text;
    input.setAttribute('aria-valuetext', text);
  };
  display(parseFloat(input.value));
  const handler = () => {
    const v = parseFloat(input.value);
    display(v);
    onChange(v);
  };
  input.addEventListener('input', handler);
  return {
    input,
    reference(v){reference=v;mark(input.valueAsNumber);},
    get changed(){return !!reset&&!reset.hidden&&!row.hidden;},
    visible(on){if(row)row.hidden=!on;},
    set(v, silent = true) {
      input.value = String(v);
      display(parseFloat(input.value));
      if (!silent) onChange(parseFloat(input.value));
    },
    get() { return parseFloat(input.value); },
    fire() { handler(); },
  };
}

export function bindCheck(id, onChange) {
  const input = $(id);
  if (!input) return null;
  input.addEventListener('change', () => onChange(input.checked));
  return {
    input,
    set(v, silent = true) { input.checked = !!v; if (!silent) onChange(input.checked); },
    get() { return input.checked; },
  };
}

export function setSegActive(container, value) {
  if (!container) return;
  $$('button', container).forEach(b => {
    const selected = b.dataset.mode === String(value);
    b.classList.toggle('active', selected);
    b.setAttribute('aria-pressed', String(selected));
  });
}

export function onSeg(container, handler) {
  if (!container) return;
  container.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    handler(b.dataset.mode, b);
  });
}

export function fatal(title, message) {
  const box = $('fatal');
  if (!box) { console.error(title, message); return; }
  $('bootStatus').hidden = true;
  $('fatalTitle').textContent = title;
  $('fatalMsg').textContent = message;
  box.hidden = false;
}

export function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
  return (n / 1048576).toFixed(1) + ' MB';
}

export function formatNumber(n) {
  // Catalogue counts are non-negative integers. Group their decimal digits
  // without spinning up locale data on the first interaction.
  if(Number.isSafeInteger(n)&&n>0)return String(n).replace(/\B(?=(?:\d{3})+$)/g,',');
  return n.toLocaleString('en-US');
}

// Keep a single physical divider and the range control in sync. Touch users
// can use the range without losing a pinch that begins above the model.
export function bindDivider(canvas, line, commit) {
  const move = e => {
    const {left,width} = canvas.getBoundingClientRect();
    if(width)commit(Math.max(0, Math.min(1, Math.round((e.clientX-left)*100/width)/100)));
  };
  line.addEventListener('pointerdown', e => {
    if(!e.isPrimary || e.button!==0 || e.pointerType==='touch')return;
    line.setPointerCapture(e.pointerId);
    move(e);
  });
  line.addEventListener('pointermove', e => {if(line.hasPointerCapture(e.pointerId))move(e);});
}
