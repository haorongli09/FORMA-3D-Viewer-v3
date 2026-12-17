import{b as Q,c as $,d as ae}from"./part-5IU6CPNK.js";var ue=`#version 300 es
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
}`,fe=`#version 300 es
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
}`;function he(e,l){let x=e.createProgram(),U=e.createVertexArray(),B=e.createTexture();l.push(()=>{e.useProgram(null),e.bindVertexArray(null),e.bindBuffer(e.ARRAY_BUFFER,null),e.bindTexture(e.TEXTURE_2D,null),e.disable(e.DEPTH_TEST),e.disable(e.CULL_FACE),e.deleteProgram(x),e.deleteVertexArray(U),e.deleteTexture(B)});for(let[L,w]of[[e.VERTEX_SHADER,ue],[e.FRAGMENT_SHADER,fe]]){let n=e.createShader(L);e.shaderSource(n,w),e.compileShader(n),e.attachShader(x,n),e.deleteShader(n)}return e.linkProgram(x),e.flush(),{program:x,map:B,array:U}}function me(e,l,x,U,B,L,w,n){let b=1/0;for(let y=0;y<e.length;y+=3){let T=e[y]*3,_=e[y+1]*3,f=e[y+2]*3,p=l[T],a=l[T+1],c=l[T+2],g=l[_]-p,u=l[_+1]-a,R=l[_+2]-c,F=l[f]-p,s=l[f+1]-a,D=l[f+2]-c,A=w*D-n*s,M=n*F-L*D,S=L*s-w*F,m=g*A+u*M+R*S;if(m<=0)continue;let P=x-p,k=U-a,E=B-c,Y=P*A+k*M+E*S;if(Y<0||Y>m)continue;let O=k*R-E*u,q=E*g-P*R,X=P*u-k*g,o=L*O+w*q+n*X;if(o<0||Y+o>m)continue;let i=(F*O+s*q+D*X)/m;i>0&&i<b&&(b=i)}return b}function de(e,l,{glb:x,image:U},B,L,w){let n=new DataView(x).getUint32(12,!0),{accessors:b,bufferViews:y}=JSON.parse(new TextDecoder().decode(new Uint8Array(x,20,n))),{min:T,max:_}=b[1],f=_.map((t,r)=>t-T[r]),p=1.6/Math.max(...f),[a,c,g]=f.map(t=>t*p),u=l.display,[R,F]=u.pivot,{program:s,map:D,array:A}=L,M,S;if(!e.getProgramParameter(s,e.LINK_STATUS))throw Error(e.getProgramInfoLog(s));e.useProgram(s),e.bindVertexArray(A);for(let[t,r,h]of[[0,1,-1],[1,3,0],[2,2,2],[3,3,1]]){let v=t?e.ARRAY_BUFFER:e.ELEMENT_ARRAY_BUFFER,d=t?Float32Array:Uint16Array,z=new d(x,28+n+y[t].byteOffset,r*b[t].count);t===0&&(M=z),t===1&&(S=z);let I=e.createBuffer();B.push(()=>e.deleteBuffer(I)),e.bindBuffer(v,I),e.bufferData(v,z,e.STATIC_DRAW),t&&(e.enableVertexAttribArray(h),e.vertexAttribPointer(h,r,e.FLOAT,!1,0,0))}e.bindTexture(e.TEXTURE_2D,D),e.texImage2D(e.TEXTURE_2D,0,e.SRGB8_ALPHA8,e.RGBA,e.UNSIGNED_BYTE,U),e.generateMipmap(e.TEXTURE_2D),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR_MIPMAP_LINEAR);let m=t=>e.getUniformLocation(s,t),P=-(_[0]+T[0])*p/2-R,k=-T[1]*p,E=-(_[2]+T[2])*p/2-F;e.uniform4f(m("norm"),P,k,E,p),e.uniform3fv(m("shade"),u.shade),e.uniform1f(m("radius"),u.base),e.uniform1f(m("finish"),u.finish);for(let t of["key","fill","rim"]){let[r,h,v]=u[t],d=r*Math.PI/180,z=h*Math.PI/180;e.uniform4f(m(t+"Light"),Math.cos(d)*Math.cos(z),Math.sin(z),-Math.sin(d)*Math.cos(z),v)}let Y=m("eye"),O=m("axes"),q=m("lens"),X=m("room"),o=Math.max(.62,Math.hypot(a/2+Math.abs(R),g/2+Math.abs(F))),i=Math.tan(19*Math.PI/180);return(t,r,h)=>{w&&(Object.assign(t,$(Q(l,w),Math.max(a,g)/c,r/h)),w=null);let{pitch:v,yaw:d,targetYMul:z}=t,I=Math.sin(d),V=Math.cos(d),N=Math.sin(v),C=Math.cos(v),H=r/h,ee=Math.max(c*.725*u.full[2],o*1.15/H)/i;t.distMul=Math.min(1.55,Math.max(.32,Math.hypot(a,g)*.67/ee,t.distMul));let G=ee*t.distMul,ce=Math.min(.48,Math.max(.17,.82*G*i*H/1.6)),te=Math.min(1,ce/(Math.hypot(t.targetXMul,t.targetZMul)||1));t.targetXMul*=te,t.targetZMul*=te,t.targetYMul=Math.max(.01,Math.min(.99,z)),e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.uniformMatrix3fv(O,!1,[V,0,-I,-I*N,C,-V*N,I*C,N,V*C]),e.uniform2f(q,i*H,i);let W=I*G*C+1.6*t.targetXMul,Z=c*t.targetYMul+G*N,K=V*G*C+1.6*t.targetZMul;return e.uniform3f(Y,W,Z,K),e.clear(e.DEPTH_BUFFER_BIT),e.disable(e.DEPTH_TEST),e.uniform1i(X,1),e.drawArrays(e.TRIANGLES,0,3),e.enable(e.DEPTH_TEST),e.enable(e.CULL_FACE),e.uniform1i(X,0),e.drawElements(e.TRIANGLES,b[0].count,e.UNSIGNED_SHORT,0),{pixel:2*G*i/h,x:I,z:V,s:N,c:C,h:c,wide:Math.max(a,g)/c,aspect:H,pick(se,le){let oe=se*H*i,J=le*i,re=oe*V-I*(C+J*N),ne=J*C-N,ie=-oe*I-V*(C+J*N),j=p*me(M,S,(W-P)/p,(Z-k)/p,(K-E)/p,re,ne,ie);if(Number.isFinite(j))return{point:{x:W+j*re,y:Z+j*ne,z:K+j*ie},yaw:d,height:c}}}}}function ve(e,l,x,U,B,L,w){let n=e.getContext("webgl2"),b=e.parentElement,y=[],T=new AbortController,_=document.getElementById("loader"),f=new Map,p={...U,targetXMul:0,targetZMul:0,fov:38},a={...L||p},c=(o,i,t)=>o.addEventListener(i,t,{signal:T.signal,passive:!1}),g,u=!1,R,F,s,D,A=!1;function M(){if(!u){u=!0,cancelAnimationFrame(g),T.abort(),_.classList.remove("quick");for(let o of f.keys())e.hasPointerCapture(o)&&e.releasePointerCapture(o);for(let o of y)o();s&&!n.isContextLost()&&(n.clearColor(0,0,0,0),n.clear(n.COLOR_BUFFER_BIT|n.DEPTH_BUFFER_BIT)),R?.()}}function S(){if(g=null,u||n.isContextLost())return;let o=b.clientWidth,i=b.clientHeight;if(!o||!i)return;let t=Math.floor(o*l.dpr),r=Math.floor(i*l.dpr);e.width!==t&&(e.width=t),e.height!==r&&(e.height=r),A&&s&&s.aspect!==o/i&&Object.assign(a,ae(x,a,s.wide,s.aspect,o/i)),s=F(a,o,i)}function m(){!u&&!g&&(g=requestAnimationFrame(S))}function P(o,i){let{pixel:t,x:r,z:h,s:v,c:d,h:z}=s;a.targetXMul-=t*(o*h+i*r*v)/1.6,a.targetZMul+=t*(o*r-i*h*v)/1.6,a.targetYMul+=t*i*d/z}function k(){let[o,i]=f.values();return Math.hypot(o.clientX-i.clientX,o.clientY-i.clientY)}function E(o=!1){A=o,w?.(a),w=null,m()}function Y(o){let i=f.get(o.pointerId);if(!i)return;let t=o.clientX-i.clientX,r=o.clientY-i.clientY;if(f.size===2){let h=k();f.set(o.pointerId,o);let v=k();h>3&&v>3&&(a.distMul*=Math.pow(h/v,.9)),P(t/2,r/2)}else{if(o.buttons&6||o.shiftKey)P(t,r);else{let h=2*Math.PI*.85/Math.max(e.clientHeight,1);a.yaw-=t*h,a.pitch=Math.min(Math.PI/2-.36,Math.max(.02,a.pitch+r*h))}f.set(o.pointerId,o)}(t||r)&&E()}function O(){let o=r=>{f.delete(r.pointerId),f.size||R?.()};c(e,"pointerdown",r=>{f.size>=2||r.button>2||(f.set(r.pointerId,r),e.setPointerCapture(r.pointerId),r.pointerType==="mouse"&&e.focus({preventScroll:!0}),r.preventDefault())}),c(e,"pointermove",Y);for(let r of["lostpointercapture","pointerup","pointercancel"])c(e,r,o);c(e,"touchstart",r=>{r.targetTouches.length>1&&r.cancelable&&r.preventDefault()}),c(e,"touchmove",r=>{r.targetTouches.length===1&&r.cancelable&&r.preventDefault()}),c(e,"contextmenu",r=>r.preventDefault()),c(e,"wheel",r=>{r.ctrlKey||!r.deltaY||(r.preventDefault(),a.distMul*=Math.pow(.95,-Math.sign(r.deltaY)*.9),E())});let i=()=>{f.clear(),R?.()};c(window,"blur",i),c(document,"visibilitychange",()=>{document.hidden?i():m()});let t=new ResizeObserver(()=>{(e.width!==Math.floor(b.clientWidth*l.dpr)||e.height!==Math.floor(b.clientHeight*l.dpr))&&m()});t.observe(b),y.push(()=>t.disconnect())}async function q(){if(f.size&&!u&&await new Promise(t=>{R=t}),u||n.isContextLost())return{camera:a,fitOnResize:A,remove(){},retire(){}};let o=document.createElement("canvas");try{S(),o.width=e.width,o.height=e.height,o.className="gl-handoff",o.setAttribute("aria-hidden","true"),o.getContext("2d").drawImage(e,0,0),b.append(o)}catch{o.remove()}finally{M()}let i=()=>{o.remove(),o.width=o.height=1};return{camera:a,fitOnResize:A,remove:i,retire(){requestAnimationFrame(()=>requestAnimationFrame(()=>{o.classList.add("retire"),setTimeout(i,160)}))}}}function X(o,i){if(!(u||document.hidden||!e.getClientRects().length))try{if(A=!!i,F=de(n,x,o,y,D,i),S(),!s||n.isContextLost()||n.getError()!==n.NO_ERROR){M();return}O(),_.classList.add("quick");let t=document.createElement("span");t.className="exhibit-quality quick-status",t.setAttribute("role","status"),t.textContent=l.mobile?"速览 · 拖动或双指缩放":"速览 · 拖动或滚轮缩放",document.querySelector(".gl-caption").append(t);let r=e.getAttribute("aria-label"),h=e.tabIndex;e.setAttribute("aria-label",x.name+"，速览。拖动旋转，中键或双指平移，双击近看，加减键缩放，R 重置"),e.tabIndex=0,y.push(()=>{t.remove(),e.tabIndex=h,r?e.setAttribute("aria-label",r):e.removeAttribute("aria-label")});let v=["glIn","glOut","glReset","glFace","glRobe","glSide"].map(d=>document.getElementById(d)).filter(d=>d?.disabled);for(let d of v)d.disabled=!1;return y.push(()=>{for(let d of v)d.disabled=!0}),performance.mark("forma-first-orbit"),q}catch{M()}}try{D=he(n,y),c(B,"abort",M),c(e,"webglcontextlost",o=>{o.preventDefault(),M()})}catch{M()}return{release:M,show:X,get closed(){return u},get camera(){return s?{...a}:null},get fitOnResize(){return A},get active(){return!!s&&!u},prepareRenderer(o){if(!(!this.active||n.isContextLost())){n.bindVertexArray(null),n.bindBuffer(n.ARRAY_BUFFER,null),n.bindTexture(n.TEXTURE_2D,null),n.useProgram(null);try{return o()}finally{if(!n.isContextLost()){let{program:i,array:t,map:r}=D;n.useProgram(i),n.bindVertexArray(t),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,r),n.disable(n.BLEND),n.disable(n.SCISSOR_TEST),n.frontFace(n.CCW),n.cullFace(n.BACK),n.depthMask(!0),n.depthFunc(n.LESS)}}}},pick(o,i){if(!this.active||n.isContextLost())return;let t=e.getBoundingClientRect();if(t.width&&t.height)return s.pick(2*(o-t.left)/t.width-1,1-2*(i-t.top)/t.height)},inspect(o,i){if(!(!this.active||!["face","robe","side"].includes(o)))return Object.assign(a,p,$(Q(x,o),s.wide,s.aspect),i),E(!i),!0},nudge(o,i){this.active&&(a.yaw+=o,a.distMul*=i,E())},reset(){this.active&&(Object.assign(a,p),E())}}}export{ve as prepareLook};
