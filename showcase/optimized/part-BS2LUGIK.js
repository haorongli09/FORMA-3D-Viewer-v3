import{b as Q,c as $}from"./part-5BBPYO67.js";var le=`#version 300 es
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
}`,ue=`#version 300 es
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
}`;function fe(e,s){let x=e.createProgram(),U=e.createVertexArray(),B=e.createTexture();s.push(()=>{e.useProgram(null),e.bindVertexArray(null),e.bindBuffer(e.ARRAY_BUFFER,null),e.bindTexture(e.TEXTURE_2D,null),e.disable(e.DEPTH_TEST),e.disable(e.CULL_FACE),e.deleteProgram(x),e.deleteVertexArray(U),e.deleteTexture(B)});for(let[I,M]of[[e.VERTEX_SHADER,le],[e.FRAGMENT_SHADER,ue]]){let r=e.createShader(I);e.shaderSource(r,M),e.compileShader(r),e.attachShader(x,r),e.deleteShader(r)}return e.linkProgram(x),e.flush(),{program:x,map:B,array:U}}function he(e,s,x,U,B,I,M,r){let b=1/0;for(let y=0;y<e.length;y+=3){let T=e[y]*3,A=e[y+1]*3,f=e[y+2]*3,m=s[T],a=s[T+1],c=s[T+2],g=s[A]-m,l=s[A+1]-a,R=s[A+2]-c,L=s[f]-m,h=s[f+1]-a,F=s[f+2]-c,E=M*F-r*h,D=r*L-I*F,S=I*h-M*L,d=g*E+l*D+R*S;if(d<=0)continue;let P=x-m,w=U-a,N=B-c,X=P*E+w*D+N*S;if(X<0||X>d)continue;let q=w*R-N*l,O=N*g-P*R,o=P*l-w*g,i=I*q+M*O+r*o;if(i<0||X+i>d)continue;let n=(L*q+h*O+F*o)/d;n>0&&n<b&&(b=n)}return b}function me(e,s,{glb:x,image:U},B,I,M){let r=new DataView(x).getUint32(12,!0),{accessors:b,bufferViews:y}=JSON.parse(new TextDecoder().decode(new Uint8Array(x,20,r))),{min:T,max:A}=b[1],f=A.map((t,u)=>t-T[u]),m=1.6/Math.max(...f),[a,c,g]=f.map(t=>t*m),l=s.display,[R,L]=l.pivot,{program:h,map:F,array:E}=I,D,S;if(!e.getProgramParameter(h,e.LINK_STATUS))throw Error(e.getProgramInfoLog(h));e.useProgram(h),e.bindVertexArray(E);for(let[t,u,p]of[[0,1,-1],[1,3,0],[2,2,2],[3,3,1]]){let v=t?e.ARRAY_BUFFER:e.ELEMENT_ARRAY_BUFFER,z=t?Float32Array:Uint16Array,k=new z(x,28+r+y[t].byteOffset,u*b[t].count);t===0&&(D=k),t===1&&(S=k);let _=e.createBuffer();B.push(()=>e.deleteBuffer(_)),e.bindBuffer(v,_),e.bufferData(v,k,e.STATIC_DRAW),t&&(e.enableVertexAttribArray(p),e.vertexAttribPointer(p,u,e.FLOAT,!1,0,0))}e.bindTexture(e.TEXTURE_2D,F),e.texImage2D(e.TEXTURE_2D,0,e.SRGB8_ALPHA8,e.RGBA,e.UNSIGNED_BYTE,U),e.generateMipmap(e.TEXTURE_2D),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR_MIPMAP_LINEAR);let d=t=>e.getUniformLocation(h,t),P=-(A[0]+T[0])*m/2-R,w=-T[1]*m,N=-(A[2]+T[2])*m/2-L;e.uniform4f(d("norm"),P,w,N,m),e.uniform3fv(d("shade"),l.shade),e.uniform1f(d("radius"),l.base),e.uniform1f(d("finish"),l.finish);for(let t of["key","fill","rim"]){let[u,p,v]=l[t],z=u*Math.PI/180,k=p*Math.PI/180;e.uniform4f(d(t+"Light"),Math.cos(z)*Math.cos(k),Math.sin(k),-Math.sin(z)*Math.cos(k),v)}let X=d("eye"),q=d("axes"),O=d("lens"),o=d("room"),i=Math.max(.62,Math.hypot(a/2+Math.abs(R),g/2+Math.abs(L))),n=Math.tan(19*Math.PI/180);return(t,u,p)=>{M&&(Object.assign(t,$(Q(s,M),Math.max(a,g)/c,u/p)),M=null);let{pitch:v,yaw:z,targetYMul:k}=t,_=Math.sin(z),V=Math.cos(z),Y=Math.sin(v),C=Math.cos(v),H=u/p,ee=Math.max(c*.725*l.full[2],i*1.15/H)/n;t.distMul=Math.min(1.55,Math.max(.32,Math.hypot(a,g)*.67/ee,t.distMul));let G=ee*t.distMul,ae=Math.min(.48,Math.max(.17,.82*G*n*H/1.6)),te=Math.min(1,ae/(Math.hypot(t.targetXMul,t.targetZMul)||1));t.targetXMul*=te,t.targetZMul*=te,t.targetYMul=Math.max(.01,Math.min(.99,k)),e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.uniformMatrix3fv(q,!1,[V,0,-_,-_*Y,C,-V*Y,_*C,Y,V*C]),e.uniform2f(O,n*H,n);let Z=_*G*C+1.6*t.targetXMul,j=c*t.targetYMul+G*Y,K=V*G*C+1.6*t.targetZMul;return e.uniform3f(X,Z,j,K),e.clear(e.DEPTH_BUFFER_BIT),e.disable(e.DEPTH_TEST),e.uniform1i(o,1),e.drawArrays(e.TRIANGLES,0,3),e.enable(e.DEPTH_TEST),e.enable(e.CULL_FACE),e.uniform1i(o,0),e.drawElements(e.TRIANGLES,b[0].count,e.UNSIGNED_SHORT,0),{pixel:2*G*n/p,x:_,z:V,s:Y,c:C,h:c,wide:Math.max(a,g)/c,aspect:H,pick(ce,se){let oe=ce*H*n,J=se*n,re=oe*V-_*(C+J*Y),ne=J*C-Y,ie=-oe*_-V*(C+J*Y),W=m*he(D,S,(Z-P)/m,(j-w)/m,(K-N)/m,re,ne,ie);if(Number.isFinite(W))return{point:{x:Z+W*re,y:j+W*ne,z:K+W*ie},yaw:z,height:c}}}}}function pe(e,s,x,U,B,I,M){let r=e.getContext("webgl2"),b=e.parentElement,y=[],T=new AbortController,A=document.getElementById("loader"),f=new Map,m={...U,targetXMul:0,targetZMul:0,fov:38},a={...I||m},c=(o,i,n)=>o.addEventListener(i,n,{signal:T.signal,passive:!1}),g,l=!1,R,L,h,F;function E(){if(!l){l=!0,cancelAnimationFrame(g),T.abort(),A.classList.remove("quick");for(let o of f.keys())e.hasPointerCapture(o)&&e.releasePointerCapture(o);for(let o of y)o();h&&!r.isContextLost()&&(r.clearColor(0,0,0,0),r.clear(r.COLOR_BUFFER_BIT|r.DEPTH_BUFFER_BIT)),R?.()}}function D(){if(g=null,l||r.isContextLost())return;let o=b.clientWidth,i=b.clientHeight;if(!o||!i)return;let n=Math.floor(o*s.dpr),t=Math.floor(i*s.dpr);e.width!==n&&(e.width=n),e.height!==t&&(e.height=t),h=L(a,o,i)}function S(){!l&&!g&&(g=requestAnimationFrame(D))}function d(o,i){let{pixel:n,x:t,z:u,s:p,c:v,h:z}=h;a.targetXMul-=n*(o*u+i*t*p)/1.6,a.targetZMul+=n*(o*t-i*u*p)/1.6,a.targetYMul+=n*i*v/z}function P(){let[o,i]=f.values();return Math.hypot(o.clientX-i.clientX,o.clientY-i.clientY)}function w(){M?.(a),M=null,S()}function N(o){let i=f.get(o.pointerId);if(!i)return;let n=o.clientX-i.clientX,t=o.clientY-i.clientY;if(f.size===2){let u=P();f.set(o.pointerId,o);let p=P();u>3&&p>3&&(a.distMul*=Math.pow(u/p,.9)),d(n/2,t/2)}else{if(o.buttons&6||o.shiftKey)d(n,t);else{let u=2*Math.PI*.85/Math.max(e.clientHeight,1);a.yaw-=n*u,a.pitch=Math.min(Math.PI/2-.36,Math.max(.02,a.pitch+t*u))}f.set(o.pointerId,o)}(n||t)&&w()}function X(){let o=t=>{f.delete(t.pointerId),f.size||R?.()};c(e,"pointerdown",t=>{f.size>=2||t.button>2||(f.set(t.pointerId,t),e.setPointerCapture(t.pointerId),t.pointerType==="mouse"&&e.focus({preventScroll:!0}),t.preventDefault())}),c(e,"pointermove",N);for(let t of["lostpointercapture","pointerup","pointercancel"])c(e,t,o);c(e,"touchstart",t=>{t.targetTouches.length>1&&t.cancelable&&t.preventDefault()}),c(e,"touchmove",t=>{t.targetTouches.length===1&&t.cancelable&&t.preventDefault()}),c(e,"contextmenu",t=>t.preventDefault()),c(e,"wheel",t=>{t.ctrlKey||!t.deltaY||(t.preventDefault(),a.distMul*=Math.pow(.95,-Math.sign(t.deltaY)*.9),w())});let i=()=>{f.clear(),R?.()};c(window,"blur",i),c(document,"visibilitychange",()=>{document.hidden?i():S()});let n=new ResizeObserver(()=>{(e.width!==Math.floor(b.clientWidth*s.dpr)||e.height!==Math.floor(b.clientHeight*s.dpr))&&S()});n.observe(b),y.push(()=>n.disconnect())}async function q(){if(f.size&&!l&&await new Promise(n=>{R=n}),l||r.isContextLost())return{camera:a,remove(){},retire(){}};let o=document.createElement("canvas");try{D(),o.width=e.width,o.height=e.height,o.className="gl-handoff",o.setAttribute("aria-hidden","true"),o.getContext("2d").drawImage(e,0,0),b.append(o)}catch{o.remove()}finally{E()}let i=()=>{o.remove(),o.width=o.height=1};return{camera:a,remove:i,retire(){requestAnimationFrame(()=>requestAnimationFrame(()=>{o.classList.add("retire"),setTimeout(i,160)}))}}}function O(o,i){if(!(l||document.hidden||!e.getClientRects().length))try{if(L=me(r,x,o,y,F,i),D(),!h||r.isContextLost()||r.getError()!==r.NO_ERROR){E();return}X(),A.classList.add("quick");let n=document.createElement("span");n.className="exhibit-quality quick-status",n.setAttribute("role","status"),n.textContent=s.mobile?"速览 · 拖动或双指缩放":"速览 · 拖动或滚轮缩放",document.querySelector(".gl-caption").append(n);let t=e.getAttribute("aria-label"),u=e.tabIndex;e.setAttribute("aria-label",x.name+"，速览。拖动旋转，中键或双指平移，双击近看，加减键缩放，R 重置"),e.tabIndex=0,y.push(()=>{n.remove(),e.tabIndex=u,t?e.setAttribute("aria-label",t):e.removeAttribute("aria-label")});let p=["glIn","glOut","glReset","glFace","glRobe","glSide"].map(v=>document.getElementById(v)).filter(v=>v?.disabled);for(let v of p)v.disabled=!1;return y.push(()=>{for(let v of p)v.disabled=!0}),performance.mark("forma-first-orbit"),q}catch{E()}}try{F=fe(r,y),c(B,"abort",E),c(e,"webglcontextlost",o=>{o.preventDefault(),E()})}catch{E()}return{release:E,show:O,get closed(){return l},get camera(){return h?{...a}:null},get active(){return!!h&&!l},prepareRenderer(o){if(!(!this.active||r.isContextLost())){r.bindVertexArray(null),r.bindBuffer(r.ARRAY_BUFFER,null),r.bindTexture(r.TEXTURE_2D,null),r.useProgram(null);try{return o()}finally{if(!r.isContextLost()){let{program:i,array:n,map:t}=F;r.useProgram(i),r.bindVertexArray(n),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,t),r.disable(r.BLEND),r.disable(r.SCISSOR_TEST),r.frontFace(r.CCW),r.cullFace(r.BACK),r.depthMask(!0),r.depthFunc(r.LESS)}}}},pick(o,i){if(!this.active||r.isContextLost())return;let n=e.getBoundingClientRect();if(n.width&&n.height)return h.pick(2*(o-n.left)/n.width-1,1-2*(i-n.top)/n.height)},inspect(o,i){if(!(!this.active||!["face","robe","side"].includes(o)))return Object.assign(a,m,$(Q(x,o),h.wide,h.aspect),i),w(),!0},nudge(o,i){this.active&&(a.yaw+=o,a.distMul*=i,w())},reset(){this.active&&(Object.assign(a,m),w())}}}export{pe as prepareLook};
