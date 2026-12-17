import {fitDetail,galleryView,refitDetail} from '../models/catalog.js';

// One short-lived pass for a fresh visit on a slow connection. Same canvas,
// digest-checked vertex data and bitmap as the full exhibit. Never user files.
// All GPU state is relinquished before WebGLRenderer takes over the context.
const VERTEX=`#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform vec3 eye;
uniform mat3 axes;
uniform vec2 lens;
uniform vec4 norm;
uniform bool room;
out vec3 N, V;
out vec2 coord;
void main() {
  if(room){
    coord=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
    gl_Position=vec4(coord*2.-1.,.99999,1.);
  }else{
    coord=uv;
    N=normal;
    V=eye-(position*norm.w+norm.xyz);
    vec3 c=-V*axes;
    gl_Position=vec4(c.xy/lens,-c.z-.04,-c.z);
  }
}`;
const FRAGMENT=`#version 300 es
precision highp float;
uniform bool room;
uniform sampler2D pigment;
uniform vec3 eye;
uniform mat3 axes;
uniform vec2 lens;
uniform float radius;
uniform vec4 keyLight,fillLight,rimLight;
uniform float finish;
in vec3 N,V;
in vec2 coord;
out vec4 frag;
uniform vec3 shade;
// response = dielectric F0, environment specular scale, direct specular scale.
vec3 illuminate(vec3 n,vec3 v,vec3 base,float rough,vec3 response,float hemi);
vec3 gallery(){
  float d=length(coord-vec2(.5,.54))/.62;
  vec3 col=mix(vec3(82.,80.,81.),vec3(38.,38.,41.),min(d/.66,1.));
  col=mix(col,vec3(14.,16.,20.),clamp((d-.66)/.34,0.,1.));
  float glow=clamp(1.-length((coord-vec2(.5,.20))/vec2(.54,.211)),0.,1.);
  col=mix(col,mix(vec3(98.,87.,81.),vec3(158.,131.,101.),glow),.43*glow);
  vec3 ray=axes*vec3((coord*2.-1.)*lens,-1.);
  // Project the same tier heights as Stage.dais. Screen-space coverage
  // keeps the thin brass edge continuous on a moving, high-DPI canvas.
  vec2 stepY=ray.xz/(max(-ray.y,.0001)*radius);
  vec2 p=eye.xz/radius+stepY*eye.y;
  float r=length(p);
  float aa=clamp(.6*fwidth(r),.0001,.065);
  if(ray.y<-.0001){
    vec4 rings=vec4(length(p+.012*stepY),length(p+.033*stepY),
                    length(p+.039*stepY),length(p+.063*stepY));
    vec4 cover=1.-smoothstep(vec4(-aa),vec4(aa),rings-vec4(1.,1.,1.,.962));
    float key=max(0.,dot(p,keyLight.xz));
    col*=.67+.33*smoothstep(.82,1.8,rings.w);
    col=mix(col,vec3(5.,4.,7.),cover.w);
    col=mix(col,vec3(110.,88.,45.)*(.94+.28*key),cover.z);
    col=mix(col,vec3(6.,5.,7.),cover.y);
    col=mix(col,vec3(23.,22.,25.)*(.76+1.22*key),cover.x);
    if(r<.994+aa){
      // The satin top is the same 0x202024 tier as Stage.dais. Use the
      // actual three lights and grazing reflection at each visible pixel.
      vec3 top=255.*illuminate(vec3(0.,1.,0.),normalize(-ray),
        vec3(.011845,.011845,.01446),.565,vec3(.0354,.94,.925),shade.x*.31831);
      float edge=1.-smoothstep(.14,.975,r);
      float occlusion=1.-smoothstep(-.32,.25,dot(p,keyLight.xz));
      float contact=pow(max(0.,1.-length(p/vec2(.775,1.35))),2.4);
      top*=(1.-shade.z*contact)*(1.-shade.y*edge*occlusion);
      col=mix(col,top,1.-smoothstep(.994-aa,.994+aa,r));
    }
  }
  return col;
}
// Second-order diffuse and six specular lobes fitted to the bundled
// r186 RoomEnvironment (09389a94). Recheck all views if the room changes.
// No atlas or extra sampler has to compete with the very first mesh.
float diffuseRoom(vec3 n){
  return .943+dot(n,vec3(.077,.521,.484))+
    dot(n.xyz*n.yzx,vec3(.050,.289,-.093))-.082*(n.x*n.x-n.y*n.y)+.299*n.z*n.z;
}
float satinRoom(vec3 r,float rough){
  float w=clamp(5.6/(rough*rough)-5.3,5.,22.);
  vec3 a=vec3(dot(r,vec3(-.046,.365,.930)),dot(r,vec3(.846,.528,-.070)),dot(r,vec3(-.780,.510,.360)));
  vec3 b=vec3(dot(r,vec3(-.690,.630,-.350)),dot(r,vec3(.160,.510,-.850)),r.y);
  return .45+dot(r,vec3(.084,-.08,.079))+w*(
    dot(exp((a-1.)*w),vec3(.58,.204,.102))+dot(exp((b-1.)*w),vec3(.09,.09,.128)));
}
vec3 lamp(vec3 n,vec3 v,vec4 light,vec3 base,float nv,float a,vec3 response){
  vec3 h=normalize(light.xyz+v);
  float nl=max(0.,dot(n,light.xyz)),nh=max(0.,dot(n,h)),vh=max(0.,dot(v,h));
  float t=nh*nh*(a-1.)+1.;
  float vis=.5/max(1e-6,nl*sqrt(a+(1.-a)*nv*nv)+nv*sqrt(a+(1.-a)*nl*nl));
  float F=response.x+(1.-response.x)*exp2((-5.555*vh-6.983)*vh);
  return ((1.-F)*base+F*vis*a/(t*t)*response.z)*nl*light.w*.31831;
}
vec3 illuminate(vec3 n,vec3 v,vec3 base,float rough,vec3 response,float hemi){
  float a=rough*rough*rough*rough;
  float nv=clamp(dot(n,v),0.,1.);
  vec3 refl=normalize(mix(reflect(-v,n),n,a));
  // Fit of r186's dielectric DFG response over roughness [.46, 1].
  float h=1.-rough,f=1.-nv;
  float gain=.081-.090*rough+.018*rough*rough+f*(.074+f*(-.22+.22*f)+h*(-.254+f*(.821-.632*f)))+
    h*h*f*f*f*f*(.315+.55*h*f);
  float diffuse=diffuseRoom(n);
  vec3 sky=mix(vec3(.006,.007,.010),vec3(.738,.807,.871),n.y*.5+.5);
  vec3 col=base*sky*hemi+.62*((1.-gain)*base*diffuse+gain*satinRoom(refl,rough)*response.y);
  col+=vec3(1.,.913,.823)*lamp(n,v,keyLight,base,nv,a,response);
  col+=vec3(.888,.784,.617)*lamp(n,v,fillLight,base,nv,a,response);
  col+=vec3(.638,.784,1.)*lamp(n,v,rimLight,base,nv,a,response);
  float low=min(col.r,min(col.g,col.b));
  col-=low<.08?low-6.25*low*low:.04;
  float peak=max(col.r,max(col.g,col.b));
  if(peak>.76){
    float limit=1.-.0576/(peak-.52);
    col=mix(col*(limit/peak),vec3(limit),1.-1./(1.+.15*(peak-limit)));
  }
  return mix(12.92*col,1.055*pow(max(col,vec3(0.)),vec3(.416667))-.055,step(.0031308,col));
}
void main(){
  if(room){frag=vec4(gallery()/255.,1.);return;}
  vec3 n=normalize(N),v=normalize(V);
  vec3 base=texture(pigment,coord).rgb;
  vec3 rate=max(abs(dFdx(n)),abs(dFdy(n)));
  float rough=min(1.,finish+max(rate.x,max(rate.y,rate.z)));
  frag=vec4(illuminate(n,v,base,rough,vec3(.04,1.,1.),.0573),1.);
}`;

function prepare(gl,cleanup){
  const program=gl.createProgram(),array=gl.createVertexArray(),map=gl.createTexture();
  cleanup.push(()=>{
    gl.useProgram(null);gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
    gl.deleteProgram(program);gl.deleteVertexArray(array);gl.deleteTexture(map);
  });
  for(const [type,src] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  // No draw yet to flush this offscreen batch. Start linking before the
  // preview bytes arrive, without forcing a synchronous status read.
  gl.flush();
  return {program,map,array};
}

// Resolve only a deliberate double tap. Test the same front-facing indexed
// triangles as the canvas without compiling a picking pass or reading the GPU.
function hitDistance(index,vertices,ox,oy,oz,dx,dy,dz){
  let best=Infinity;
  for(let i=0;i<index.length;i+=3){
    const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3;
    const x=vertices[a],y=vertices[a+1],z=vertices[a+2];
    const ux=vertices[b]-x,uy=vertices[b+1]-y,uz=vertices[b+2]-z;
    const vx=vertices[c]-x,vy=vertices[c+1]-y,vz=vertices[c+2]-z;
    const px=dy*vz-dz*vy,py=dz*vx-dx*vz,pz=dx*vy-dy*vx;
    const det=ux*px+uy*py+uz*pz;
    if(det<=0)continue;
    const tx=ox-x,ty=oy-y,tz=oz-z;
    const u=tx*px+ty*py+tz*pz;
    if(u<0||u>det)continue;
    const qx=ty*uz-tz*uy,qy=tz*ux-tx*uz,qz=tx*uy-ty*ux;
    const v=dx*qx+dy*qy+dz*qz;
    if(v<0||u+v>det)continue;
    const depth=(vx*qx+vy*qy+vz*qz)/det;
    if(depth>0&&depth<best)best=depth;
  }
  return best;
}

function surface(gl,entry,{glb,image},cleanup,prepared,openingPart){
  const n=new DataView(glb).getUint32(12,true);
  const {accessors,bufferViews}=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,n)));
  const {min,max}=accessors[1];
  const size=max.map((x,i)=>x-min[i]),scale=1.6/Math.max(...size);
  const [w,h,d]=size.map(x=>x*scale);
  const profile=entry.display,[px,pz]=profile.pivot;
  const {program,map,array}=prepared;
  let indices,positions;
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.bindVertexArray(array);
  for(const [i,count,slot] of [[0,1,-1],[1,3,0],[2,2,2],[3,3,1]]){
    const target=i?gl.ARRAY_BUFFER:gl.ELEMENT_ARRAY_BUFFER;
    const T=i?Float32Array:Uint16Array;
    const data=new T(glb,28+n+bufferViews[i].byteOffset,count*accessors[i].count);
    if(i===0)indices=data;
    if(i===1)positions=data;
    const buf=gl.createBuffer();cleanup.push(()=>gl.deleteBuffer(buf));
    gl.bindBuffer(target,buf);gl.bufferData(target,data,gl.STATIC_DRAW);
    if(i){gl.enableVertexAttribArray(slot);gl.vertexAttribPointer(slot,count,gl.FLOAT,false,0,0);}
  }
  gl.bindTexture(gl.TEXTURE_2D,map);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,image);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const loc=k=>gl.getUniformLocation(program,k);
  const ox=-(max[0]+min[0])*scale/2-px,oy=-min[1]*scale,oz=-(max[2]+min[2])*scale/2-pz;
  gl.uniform4f(loc('norm'),ox,oy,oz,scale);
  gl.uniform3fv(loc('shade'),profile.shade);
  gl.uniform1f(loc('radius'),profile.base);gl.uniform1f(loc('finish'),profile.finish);
  for(const k of ['key','fill','rim']){
    const [az,el,power]=profile[k],a=az*Math.PI/180,e=el*Math.PI/180;
    gl.uniform4f(loc(k+'Light'),Math.cos(a)*Math.cos(e),Math.sin(e),-Math.sin(a)*Math.cos(e),power);
  }
  const camera=loc('eye'),basis=loc('axes'),lens=loc('lens'),room=loc('room');
  const extent=Math.max(.62,Math.hypot(w/2+Math.abs(px),d/2+Math.abs(pz)));
  const tangent=Math.tan(19*Math.PI/180);
  return (pose,width,height)=>{
    if(openingPart){
      Object.assign(pose,fitDetail(galleryView(entry,openingPart),Math.max(w,d)/h,width/height));
      openingPart=null;
    }
    const {pitch,yaw,targetYMul}=pose;
    const x=Math.sin(yaw),z=Math.cos(yaw),s=Math.sin(pitch),c=Math.cos(pitch);
    const aspect=width/height;
    const fit=Math.max(h*.725*profile.full[2],extent*1.15/aspect)/tangent;
    pose.distMul=Math.min(1.55,Math.max(.32,Math.hypot(w,d)*.67/fit,pose.distMul));
    const r=fit*pose.distMul;
    const bound=Math.min(.48,Math.max(.17,.82*r*tangent*aspect/1.6));
    const panScale=Math.min(1,bound/(Math.hypot(pose.targetXMul,pose.targetZMul)||1));
    pose.targetXMul*=panScale;pose.targetZMul*=panScale;
    pose.targetYMul=Math.max(.01,Math.min(.99,targetYMul));
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.uniformMatrix3fv(basis,false,[z,0,-x,-x*s,c,-z*s,x*c,s,z*c]);
    gl.uniform2f(lens,tangent*aspect,tangent);
    const ex=x*r*c+1.6*pose.targetXMul,ey=h*pose.targetYMul+r*s,ez=z*r*c+1.6*pose.targetZMul;
    gl.uniform3f(camera,ex,ey,ez);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);gl.uniform1i(room,1);gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.uniform1i(room,0);
    gl.drawElements(gl.TRIANGLES,accessors[0].count,gl.UNSIGNED_SHORT,0);
    return {pixel:2*r*tangent/height,x,z,s,c,h,wide:Math.max(w,d)/h,aspect,
      pick(u,v){
        // Unproject through this frame's lens, then invert the display pivot.
        const a=u*aspect*tangent,b=v*tangent;
        const dx=a*z-x*(c+b*s),dy=b*c-s,dz=-a*x-z*(c+b*s);
        const t=scale*hitDistance(indices,positions,(ex-ox)/scale,(ey-oy)/scale,(ez-oz)/scale,dx,dy,dz);
        if(Number.isFinite(t))return {point:{x:ex+t*dx,y:ey+t*dy,z:ez+t*dz},yaw,height:h};
      }
    };
  };
}

// Start compilation during the download. Let the active gesture finish
// before the main renderer binds this context. Never wait for an abandoned tab.
export function prepareLook(canvas,caps,entry,initial,signal,saved,remember){
  const gl=canvas.getContext('webgl2'),host=canvas.parentElement;
  const cleanup=[],events=new AbortController();
  const loader=document.getElementById('loader'),points=new Map();
  const original={...initial,targetXMul:0,targetZMul:0,fov:38};
  const pose={...(saved||original)};
  const watch=(target,event,fn)=>target.addEventListener(event,fn,{signal:events.signal,passive:false});
  let frame,closed=false,done,paint,axes,program,fitOnResize=false;
  function release(){
    if(closed)return;
    closed=true;
    cancelAnimationFrame(frame);
    events.abort();
    loader.classList.remove('quick');
    for(const id of points.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
    for(const fn of cleanup)fn();
    if(axes&&!gl.isContextLost()){
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    }
    done?.();
  }
  function draw(){
    frame=null;
    if(closed||gl.isContextLost())return;
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    const width=Math.floor(w*caps.dpr),height=Math.floor(h*caps.dpr);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    if(fitOnResize&&axes&&axes.aspect!==w/h)Object.assign(pose,refitDetail(entry,pose,axes.wide,axes.aspect,w/h));
    axes=paint(pose,w,h);
  }
  function request(){
    if(!closed&&!frame)frame=requestAnimationFrame(draw);
  }
  function pan(dx,dy){
    const {pixel,x,z,s,c,h}=axes;
    pose.targetXMul-=pixel*(dx*z+dy*x*s)/1.6;
    pose.targetZMul+=pixel*(dx*x-dy*z*s)/1.6;
    pose.targetYMul+=pixel*dy*c/h;
  }
  function span(){
    const [a,b]=points.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  }
  function change(detail=false){
    fitOnResize=detail;
    // Keep just the live pose once the visitor actually moves it. Resizes
    // and automatic redraws must not replace an untouched personal view.
    remember?.(pose);
    remember=null;
    request();
  }
  function move(e){
    const prev=points.get(e.pointerId);
    if(!prev)return;
    const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
    if(points.size===2){
      const before=span();
      points.set(e.pointerId,e);
      const after=span();
      if(before>3&&after>3)pose.distMul*=Math.pow(before/after,.9);
      pan(dx/2,dy/2);
    }else{
      if(e.buttons&6||e.shiftKey)pan(dx,dy);
      else{
        const step=2*Math.PI*.85/Math.max(canvas.clientHeight,1);
        pose.yaw-=dx*step;
        pose.pitch=Math.min(Math.PI/2-.36,Math.max(.02,pose.pitch+dy*step));
      }
      points.set(e.pointerId,e);
    }
    if(dx||dy)change();
  }
  function listen(){
    const stop=e=>{points.delete(e.pointerId);if(!points.size)done?.();};
    watch(canvas,'pointerdown',e=>{
      if(points.size>=2||e.button>2)return;
      points.set(e.pointerId,e);
      canvas.setPointerCapture(e.pointerId);
      if(e.pointerType==='mouse')canvas.focus({preventScroll:true});
      e.preventDefault();
    });
    watch(canvas,'pointermove',move);
    for(const name of ['lostpointercapture','pointerup','pointercancel'])watch(canvas,name,stop);
    watch(canvas,'touchstart',e=>{if(e.targetTouches.length>1&&e.cancelable)e.preventDefault()});
    // The canvas owns a drag. A native fling can swallow the next toolbar tap.
    watch(canvas,'touchmove',e=>{if(e.targetTouches.length===1&&e.cancelable)e.preventDefault()});
    watch(canvas,'contextmenu',e=>e.preventDefault());
    watch(canvas,'wheel',e=>{
      if(e.ctrlKey||!e.deltaY)return;
      e.preventDefault();
      pose.distMul*=Math.pow(.95,-Math.sign(e.deltaY)*.9);
      change();
    });
    const stopAll=()=>{points.clear();done?.()};
    watch(window,'blur',stopAll);
    watch(document,'visibilitychange',()=>{if(document.hidden)stopAll();else request()});
    const observer=new ResizeObserver(()=>{
      if(canvas.width!==Math.floor(host.clientWidth*caps.dpr)||canvas.height!==Math.floor(host.clientHeight*caps.dpr))request();
    });
    observer.observe(host);
    cleanup.push(()=>observer.disconnect());
  }

  async function handoff(){
    if(points.size&&!closed)await new Promise(r=>{done=r;});
    // A lost drawing buffer has no frame to copy. A completed interaction
    // still owns its camera while the viewer waits for the restore event.
    if(closed||gl.isContextLost())return {camera:pose,fitOnResize,remove(){},retire(){}};
    // The renderer resets its drawing buffer at construction. Keep exactly
    // the last frame over that gap. This 2D copy never owns input or a second WebGL context.
    const still=document.createElement('canvas');
    try{
      draw();
      still.width=canvas.width;still.height=canvas.height;still.className='gl-handoff';
      still.setAttribute('aria-hidden','true');
      still.getContext('2d').drawImage(canvas,0,0);
      host.append(still);
    }catch{still.remove();}
    finally{release();}
    const remove=()=>{still.remove();still.width=still.height=1;};
    return {camera:pose,fitOnResize,remove,retire(){
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        still.classList.add('retire');
        setTimeout(remove,160);
      }));
    }};
  }

  function show(decoded,part){
    if(closed||document.hidden||!canvas.getClientRects().length)return;
    try{
      fitOnResize=!!part;
      paint=surface(gl,entry,decoded,cleanup,program,part);
      draw();
      if(!axes||gl.isContextLost()||gl.getError()!==gl.NO_ERROR){release();return;}
      listen();
      loader.classList.add('quick');
      const hint=document.createElement('span');
      hint.className='exhibit-quality quick-status';
      hint.setAttribute('role','status');
      hint.textContent=caps.mobile?'速览 · 拖动或双指缩放':'速览 · 拖动或滚轮缩放';
      document.querySelector('.gl-caption').append(hint);
      const label=canvas.getAttribute('aria-label'),index=canvas.tabIndex;
      canvas.setAttribute('aria-label',entry.name+'，速览。拖动旋转，中键或双指平移，双击近看，加减键缩放，R 重置');
      canvas.tabIndex=0;
      cleanup.push(()=>{
        hint.remove();
        canvas.tabIndex=index;
        if(label)canvas.setAttribute('aria-label',label);
        else canvas.removeAttribute('aria-label');
      });
      // The navigation rail owns these controls outside the quick pass.
      // Only expose the actions that really work on the first rendered mesh.
      const buttons=['glIn','glOut','glReset','glFace','glRobe','glSide'].map(id=>document.getElementById(id)).filter(b=>b?.disabled);
      for(const b of buttons)b.disabled=false;
      cleanup.push(()=>{for(const b of buttons)b.disabled=true;});
      performance.mark('forma-first-orbit');
      return handoff;
    }catch{release();}
  }
  try{
    program=prepare(gl,cleanup);
    watch(signal,'abort',release);
    watch(canvas,'webglcontextlost',e=>{e.preventDefault();release()});
  }catch{release();}
  return {release,show,
    get closed(){return closed;},
    get camera(){return axes?{...pose}:null;},
    get fitOnResize(){return fitOnResize;},
    get active(){return !!axes&&!closed;},
    // Synchronous only. Loan the existing context for shader compilation,
    // never a render or a resize. Resume this exact image before yielding.
    prepareRenderer(compile){
      if(!this.active||gl.isContextLost())return;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.useProgram(null);
      try{return compile();}
      finally{
        if(!gl.isContextLost()){
          const {program:shader,array,map}=program;
          gl.useProgram(shader);
          gl.bindVertexArray(array);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D,map);
          gl.disable(gl.BLEND);
          gl.disable(gl.SCISSOR_TEST);
          gl.frontFace(gl.CCW);
          gl.cullFace(gl.BACK);
          gl.depthMask(true);
          gl.depthFunc(gl.LESS);
        }
      }
    },
    pick(clientX,clientY){
      if(!this.active||gl.isContextLost())return;
      const b=canvas.getBoundingClientRect();
      if(b.width&&b.height)return axes.pick(2*(clientX-b.left)/b.width-1,1-2*(clientY-b.top)/b.height);
    },
    inspect(part,focus){
      if(!this.active||!['face','robe','side'].includes(part))return;
      Object.assign(pose,original,fitDetail(galleryView(entry,part),axes.wide,axes.aspect),focus);
      change(!focus);
      return true;
    },
    nudge(yaw,zoom){
      if(!this.active)return;
      pose.yaw+=yaw;pose.distMul*=zoom;
      change();
    },
    reset(){
      if(!this.active)return;
      Object.assign(pose,original);
      change();
    }
  };
}
