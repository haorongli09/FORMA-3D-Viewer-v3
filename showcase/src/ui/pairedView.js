import {el,bindDivider} from '../utils/dom.js';

// One native-resolution photograph and one interactive WebGL surface.
// Both the screen and export use the same normalized rectangles. Trimming
// empty sides in the full view keeps the figures tall without stretching.
export function pairedView({canvas,photo,entry,subject,scale,preview,close}){
  const viewport=canvas.parentElement;
  const label=e=>e.name.startsWith('净角')?e.name.slice(-2):e.name.slice(0,2);
  const fixed=el('span',{class:'gl-fixed'});
  const live=el('span',{class:'gl-live','aria-live':'polite'});
  const toggle=el('button',{type:'button',id:'pairMode'});
  const slider=el('input',{type:'range',id:'pairSplit',min:0,max:100,step:1,value:50,'aria-label':'拖动比较定格与实物'});
  const line=el('div',{class:'st-seam',id:'pairSeam','aria-hidden':true});
  const end=el('button',{type:'button',id:'pairClose',onclick:()=>close()},'结束并看');
  const bar=el('div',{class:'look-bar gl-pair-bar',id:'pairBar',role:'group','aria-label':'定格并看'},fixed,slider,live,toggle,end);
  let split=.5,side=scale>=.78||canvas.clientWidth>canvas.clientHeight*1.2;
  let liveScale=scale;
  const view={id:entry.id,preview,subject,compose,dispose,show,align,replace,
    get liveFraction(){return side&&right ? Math.min(1,(canvas.width-divider)/right.width) : 1;},
    get mode(){return side?'pair':'wipe'+slider.value;},
    focus(){(side?toggle:slider).focus({preventScroll:true});},
    isLive(x,y){
      const r=viewport.getBoundingClientRect(),b=canvas.getBoundingClientRect();
      return x>r.left+r.width*(side ? .5 : split)&&x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom;
    }};
  let left,right,divider;
  function align(part,distance){
    view.subject=part;
    liveScale=distance;
    layout();
  }
  function layout(){
    // Round once in backing pixels. Identical source rectangles and crop on
    // the live DOM pair and its native-size PNG, including fractional DPR.
    const W=canvas.width,H=canvas.height,w=viewport.clientWidth,h=viewport.clientHeight;
    if(!W||!H||!w||!h)return;
    const cut=side ? .5 : split;
    divider=Math.round(cut*W);
    function place(image,aspect,distance,frozen){
      const field=Math.min(1.08,.645/Math.max(.5,distance));
      const size=side?Math.min(1,W/(2*H*field)):1;
      const height=Math.round(Math.min(H*size,W/aspect));
      const width=Math.round(aspect*height);
      const center=side?(frozen ? .25 : .75):.5;
      const x=Math.round(center*W-width/2),y=Math.round((H-height)/2);
      const trim=Math.max(0,frozen?x+width-divider:divider-x)*w/W+'px';
      Object.assign(image.style,{left:x*w/W+'px',top:y*h/H+'px',width:width*w/W+'px',height:height*h/H+'px',
        clipPath:frozen?'inset(0 '+trim+' 0 0)':'inset(0 0 0 '+trim+')'});
      return {x,y,width,height};
    }
    left=place(photo,photo.width/photo.height,scale,true);
    right=place(canvas,W/H,liveScale,false);
    line.hidden=!side&&(cut===0||cut===1);
    line.style.left=cut*100+'%';
    line.classList.toggle('paired',side);
    slider.hidden=side;
    bar.classList.toggle('is-paired',side);
    slider.setAttribute('aria-valuetext',fixed.textContent+' '+slider.value+'%，'+live.textContent+' '+(100-slider.valueAsNumber)+'%');
    toggle.textContent=side?'叠看':'并排';
    toggle.title=side?'改为拖动分界查看两张完整构图':'左右并排看轮廓和纹样';
  }
  function compose(){
    const out=document.createElement('canvas'),W=out.width=canvas.width,H=out.height=canvas.height;
    const ctx=out.getContext('2d',{alpha:false});
    ctx.fillStyle='#0a0c0e';
    ctx.fillRect(0,0,W,H);
    layout();
    function draw(image,rect,x,width){
      if(width<=0)return;
      ctx.save();
      ctx.beginPath();ctx.rect(x,0,width,H);ctx.clip();
      ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height);
      ctx.restore();
    }
    draw(photo,left,0,divider);
    draw(canvas,right,divider,W-divider);
    return out;
  }
  function labelReference(){
    const quality=preview?'预览定格':'定格';
    fixed.title=entry.name+' · '+quality;
    fixed.textContent=label(entry)+' '+quality;
  }
  function replace(next){
    next.photo.className=photo.className;
    next.photo.setAttribute('aria-hidden','true');
    photo.replaceWith(next.photo);
    photo.width=photo.height=0;
    ({photo,entry,scale,preview}=next);
    view.id=entry.id;
    view.preview=preview;
    labelReference();
    align(next.subject,scale);
  }
  function show(work){
    live.textContent=label(work)+' 实时';
    live.title=work.name+' · 可旋转、缩放或切换';
    layout();
  }
  function dispose(){
    resize.disconnect();
    for(const key of ['left','top','width','height','clip-path'])canvas.style.removeProperty(key);
    viewport.classList.remove('has-pair');
    bar.remove();line.remove();photo.remove();
    photo.width=photo.height=0;
  }
  toggle.addEventListener('click',()=>{
    side=!side;
    layout();
    (side?toggle:slider).focus({preventScroll:true});
  });
  slider.addEventListener('input',()=>{split=slider.valueAsNumber/100;layout();});
  bindDivider(viewport,line,t=>{split=t;slider.value=String(t*100);layout();});
  document.querySelector('#workspace .topbar').prepend(bar);
  photo.className='gl-photo';
  photo.setAttribute('aria-hidden','true');
  viewport.append(photo,line);
  viewport.classList.add('has-pair');
  const resize=new ResizeObserver(layout);
  resize.observe(viewport);
  labelReference();
  show(entry);
  return view;
}
