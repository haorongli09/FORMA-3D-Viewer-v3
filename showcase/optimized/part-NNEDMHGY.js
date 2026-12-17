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
vec3 gallery(){
  float d=length(coord-vec2(.5,.54))/.62;
  vec3 col=mix(vec3(82.,80.,81.),vec3(14.,16.,20.),min(d,1.));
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
      // Approximate the broad studio panel and the exhibit's rim light
      // in reflection space until the full PMREM is available.
      vec3 reflection=normalize(vec3(ray.x,-ray.y,ray.z));
      float panel=smoothstep(.02,.50,reflection.z);
      float rim=pow(max(0.,dot(reflection,rimLight.xyz)),12.)*rimLight.w;
      vec3 satin=vec3(45.,45.,50.)+17.*panel+vec3(18.,20.,22.)*rim;
      vec3 top=mix(vec3(9.,9.,11.),satin,smoothstep(.04,.49,r));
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
vec3 lamp(vec3 n,vec3 v,vec4 light,vec3 base,float nv,float a){
  vec3 h=normalize(light.xyz+v);
  float nl=max(0.,dot(n,light.xyz)),nh=max(0.,dot(n,h)),vh=max(0.,dot(v,h));
  float t=nh*nh*(a-1.)+1.;
  float vis=.5/max(1e-6,nl*sqrt(a+(1.-a)*nv*nv)+nv*sqrt(a+(1.-a)*nl*nl));
  float F=.04+.96*exp2((-5.555*vh-6.983)*vh);
  return ((1.-F)*base+F*vis*a/(t*t))*nl*light.w*.31831;
}
void main(){
  if(room){frag=vec4(gallery()/255.,1.);return;}
  vec3 n=normalize(N),v=normalize(V);
  vec3 base=texture(pigment,coord).rgb;
  vec3 rate=max(abs(dFdx(n)),abs(dFdy(n)));
  float rough=min(1.,finish+max(rate.x,max(rate.y,rate.z))),a=rough*rough*rough*rough;
  float nv=clamp(dot(n,v),0.,1.);
  vec3 refl=normalize(mix(reflect(-v,n),n,a));
  // Fit of r186's dielectric DFG response over roughness [.46, 1].
  float h=1.-rough,f=1.-nv;
  float gain=.081-.090*rough+.018*rough*rough+f*(.074+f*(-.22+.22*f)+h*(-.254+f*(.821-.632*f)))+
    h*h*f*f*f*f*(.315+.55*h*f);
  float diffuse=diffuseRoom(n);
  vec3 sky=mix(vec3(.006,.007,.010),vec3(.738,.807,.871),n.y*.5+.5);
  vec3 col=base*sky*.0573+.62*((1.-gain)*base*diffuse+gain*satinRoom(refl,rough));
  col+=vec3(1.,.913,.823)*lamp(n,v,keyLight,base,nv,a);
  col+=vec3(.888,.784,.617)*lamp(n,v,fillLight,base,nv,a);
  col+=vec3(.638,.784,1.)*lamp(n,v,rimLight,base,nv,a);
  float low=min(col.r,min(col.g,col.b));
  col-=low<.08?low-6.25*low*low:.04;
  float peak=max(col.r,max(col.g,col.b));
  if(peak>.76){
    float limit=1.-.0576/(peak-.52);
    col=mix(col*(limit/peak),vec3(limit),1.-1./(1.+.15*(peak-limit)));
  }
  frag=vec4(mix(12.92*col,1.055*pow(max(col,vec3(0.)),vec3(.416667))-.055,step(.0031308,col)),1.);
}`;function ue(e,s){let x=e.createProgram(),N=e.createVertexArray(),B=e.createTexture();s.push(()=>{e.useProgram(null),e.bindVertexArray(null),e.bindBuffer(e.ARRAY_BUFFER,null),e.bindTexture(e.TEXTURE_2D,null),e.disable(e.DEPTH_TEST),e.disable(e.CULL_FACE),e.deleteProgram(x),e.deleteVertexArray(N),e.deleteTexture(B)});for(let[L,M]of[[e.VERTEX_SHADER,le],[e.FRAGMENT_SHADER,fe]]){let a=e.createShader(L);e.shaderSource(a,M),e.compileShader(a),e.attachShader(x,a),e.deleteShader(a)}return e.linkProgram(x),e.flush(),{program:x,map:B,array:N}}function he(e,s,x,N,B,L,M,a){let b=1/0;for(let y=0;y<e.length;y+=3){let T=e[y]*3,A=e[y+1]*3,f=e[y+2]*3,m=s[T],i=s[T+1],c=s[T+2],g=s[A]-m,u=s[A+1]-i,R=s[A+2]-c,_=s[f]-m,h=s[f+1]-i,C=s[f+2]-c,w=M*C-a*h,D=a*_-L*C,F=L*h-M*_,v=g*w+u*D+R*F;if(v<=0)continue;let P=x-m,E=N-i,U=B-c,V=P*w+E*D+U*F;if(V<0||V>v)continue;let q=E*R-U*u,H=U*g-P*R,o=P*u-E*g,n=L*q+M*H+a*o;if(n<0||V+n>v)continue;let r=(_*q+h*H+C*o)/v;r>0&&r<b&&(b=r)}return b}function me(e,s,{glb:x,image:N},B,L,M){let a=new DataView(x).getUint32(12,!0),{accessors:b,bufferViews:y}=JSON.parse(new TextDecoder().decode(new Uint8Array(x,20,a))),{min:T,max:A}=b[1],f=A.map((t,l)=>t-T[l]),m=1.6/Math.max(...f),[i,c,g]=f.map(t=>t*m),u=s.display,[R,_]=u.pivot,{program:h,map:C,array:w}=L,D,F;if(!e.getProgramParameter(h,e.LINK_STATUS))throw Error(e.getProgramInfoLog(h));e.useProgram(h),e.bindVertexArray(w);for(let[t,l,d]of[[0,1,-1],[1,3,0],[2,2,2],[3,3,1]]){let p=t?e.ARRAY_BUFFER:e.ELEMENT_ARRAY_BUFFER,z=t?Float32Array:Uint16Array,k=new z(x,28+a+y[t].byteOffset,l*b[t].count);t===0&&(D=k),t===1&&(F=k);let I=e.createBuffer();B.push(()=>e.deleteBuffer(I)),e.bindBuffer(p,I),e.bufferData(p,k,e.STATIC_DRAW),t&&(e.enableVertexAttribArray(d),e.vertexAttribPointer(d,l,e.FLOAT,!1,0,0))}e.bindTexture(e.TEXTURE_2D,C),e.texImage2D(e.TEXTURE_2D,0,e.SRGB8_ALPHA8,e.RGBA,e.UNSIGNED_BYTE,N),e.generateMipmap(e.TEXTURE_2D),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR_MIPMAP_LINEAR);let v=t=>e.getUniformLocation(h,t),P=-(A[0]+T[0])*m/2-R,E=-T[1]*m,U=-(A[2]+T[2])*m/2-_;e.uniform4f(v("norm"),P,E,U,m),e.uniform1f(v("radius"),u.base),e.uniform1f(v("finish"),u.finish);for(let t of["key","fill","rim"]){let[l,d,p]=u[t],z=l*Math.PI/180,k=d*Math.PI/180;e.uniform4f(v(t+"Light"),Math.cos(z)*Math.cos(k),Math.sin(k),-Math.sin(z)*Math.cos(k),p)}let V=v("eye"),q=v("axes"),H=v("lens"),o=v("room"),n=Math.max(.62,Math.hypot(i/2+Math.abs(R),g/2+Math.abs(_))),r=Math.tan(19*Math.PI/180);return(t,l,d)=>{M&&(Object.assign(t,$(Q(s,M),Math.max(i,g)/c,l/d)),M=null);let{pitch:p,yaw:z,targetYMul:k}=t,I=Math.sin(z),X=Math.cos(z),Y=Math.sin(p),S=Math.cos(p),O=l/d,ee=Math.max(c*.725*u.full[2],n*1.15/O)/r;t.distMul=Math.min(1.55,Math.max(.32,Math.hypot(i,g)*.67/ee,t.distMul));let G=ee*t.distMul,ae=Math.min(.48,Math.max(.17,.82*G*r*O/1.6)),te=Math.min(1,ae/(Math.hypot(t.targetXMul,t.targetZMul)||1));t.targetXMul*=te,t.targetZMul*=te,t.targetYMul=Math.max(.01,Math.min(.99,k)),e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.uniformMatrix3fv(q,!1,[X,0,-I,-I*Y,S,-X*Y,I*S,Y,X*S]),e.uniform2f(H,r*O,r);let j=I*G*S+1.6*t.targetXMul,W=c*t.targetYMul+G*Y,K=X*G*S+1.6*t.targetZMul;return e.uniform3f(V,j,W,K),e.clear(e.DEPTH_BUFFER_BIT),e.disable(e.DEPTH_TEST),e.uniform1i(o,1),e.drawArrays(e.TRIANGLES,0,3),e.enable(e.DEPTH_TEST),e.enable(e.CULL_FACE),e.uniform1i(o,0),e.drawElements(e.TRIANGLES,b[0].count,e.UNSIGNED_SHORT,0),{pixel:2*G*r/d,x:I,z:X,s:Y,c:S,h:c,wide:Math.max(i,g)/c,aspect:O,pick(ce,se){let oe=ce*O*r,J=se*r,re=oe*X-I*(S+J*Y),ne=J*S-Y,ie=-oe*I-X*(S+J*Y),Z=m*he(D,F,(j-P)/m,(W-E)/m,(K-U)/m,re,ne,ie);if(Number.isFinite(Z))return{point:{x:j+Z*re,y:W+Z*ne,z:K+Z*ie},yaw:z,height:c}}}}}function pe(e,s,x,N,B,L,M){let a=e.getContext("webgl2"),b=e.parentElement,y=[],T=new AbortController,A=document.getElementById("loader"),f=new Map,m={...N,targetXMul:0,targetZMul:0,fov:38},i={...L||m},c=(o,n,r)=>o.addEventListener(n,r,{signal:T.signal,passive:!1}),g,u=!1,R,_,h,C;function w(){if(!u){u=!0,cancelAnimationFrame(g),T.abort(),A.classList.remove("quick");for(let o of f.keys())e.hasPointerCapture(o)&&e.releasePointerCapture(o);for(let o of y)o();h&&!a.isContextLost()&&(a.clearColor(0,0,0,0),a.clear(a.COLOR_BUFFER_BIT|a.DEPTH_BUFFER_BIT)),R?.()}}function D(){if(g=null,u||a.isContextLost())return;let o=b.clientWidth,n=b.clientHeight;if(!o||!n)return;let r=Math.floor(o*s.dpr),t=Math.floor(n*s.dpr);e.width!==r&&(e.width=r),e.height!==t&&(e.height=t),h=_(i,o,n)}function F(){!u&&!g&&(g=requestAnimationFrame(D))}function v(o,n){let{pixel:r,x:t,z:l,s:d,c:p,h:z}=h;i.targetXMul-=r*(o*l+n*t*d)/1.6,i.targetZMul+=r*(o*t-n*l*d)/1.6,i.targetYMul+=r*n*p/z}function P(){let[o,n]=f.values();return Math.hypot(o.clientX-n.clientX,o.clientY-n.clientY)}function E(){M?.(i),M=null,F()}function U(o){let n=f.get(o.pointerId);if(!n)return;let r=o.clientX-n.clientX,t=o.clientY-n.clientY;if(f.size===2){let l=P();f.set(o.pointerId,o);let d=P();l>3&&d>3&&(i.distMul*=Math.pow(l/d,.9)),v(r/2,t/2)}else{if(o.buttons&6||o.shiftKey)v(r,t);else{let l=2*Math.PI*.85/Math.max(e.clientHeight,1);i.yaw-=r*l,i.pitch=Math.min(Math.PI/2-.36,Math.max(.02,i.pitch+t*l))}f.set(o.pointerId,o)}(r||t)&&E()}function V(){let o=t=>{f.delete(t.pointerId),f.size||R?.()};c(e,"pointerdown",t=>{f.size>=2||t.button>2||(f.set(t.pointerId,t),e.setPointerCapture(t.pointerId),t.pointerType==="mouse"&&e.focus({preventScroll:!0}),t.preventDefault())}),c(e,"pointermove",U);for(let t of["lostpointercapture","pointerup","pointercancel"])c(e,t,o);c(e,"touchstart",t=>{t.targetTouches.length>1&&t.cancelable&&t.preventDefault()}),c(e,"touchmove",t=>{t.targetTouches.length===1&&t.cancelable&&t.preventDefault()}),c(e,"contextmenu",t=>t.preventDefault()),c(e,"wheel",t=>{t.ctrlKey||!t.deltaY||(t.preventDefault(),i.distMul*=Math.pow(.95,-Math.sign(t.deltaY)*.9),E())});let n=()=>{f.clear(),R?.()};c(window,"blur",n),c(document,"visibilitychange",()=>{document.hidden?n():F()});let r=new ResizeObserver(()=>{(e.width!==Math.floor(b.clientWidth*s.dpr)||e.height!==Math.floor(b.clientHeight*s.dpr))&&F()});r.observe(b),y.push(()=>r.disconnect())}async function q(){if(f.size&&!u&&await new Promise(r=>{R=r}),u||a.isContextLost())return{camera:i,remove(){},retire(){}};let o=document.createElement("canvas");try{D(),o.width=e.width,o.height=e.height,o.className="gl-handoff",o.setAttribute("aria-hidden","true"),o.getContext("2d").drawImage(e,0,0),b.append(o)}catch{o.remove()}finally{w()}let n=()=>{o.remove(),o.width=o.height=1};return{camera:i,remove:n,retire(){requestAnimationFrame(()=>requestAnimationFrame(()=>{o.classList.add("retire"),setTimeout(n,160)}))}}}function H(o,n){if(!(u||document.hidden||!e.getClientRects().length))try{if(_=me(a,x,o,y,C,n),D(),!h||a.isContextLost()||a.getError()!==a.NO_ERROR){w();return}V(),A.classList.add("quick");let r=document.createElement("span");r.className="exhibit-quality quick-status",r.setAttribute("role","status"),r.textContent=s.mobile?"速览 · 拖动或双指缩放":"速览 · 拖动或滚轮缩放",document.querySelector(".gl-caption").append(r);let t=e.getAttribute("aria-label"),l=e.tabIndex;e.setAttribute("aria-label",x.name+"，速览。拖动旋转，中键或双指平移，双击近看，加减键缩放，R 重置"),e.tabIndex=0,y.push(()=>{r.remove(),e.tabIndex=l,t?e.setAttribute("aria-label",t):e.removeAttribute("aria-label")});let d=["glIn","glOut","glReset","glFace","glRobe","glSide"].map(p=>document.getElementById(p)).filter(p=>p?.disabled);for(let p of d)p.disabled=!1;return y.push(()=>{for(let p of d)p.disabled=!0}),performance.mark("forma-first-orbit"),q}catch{w()}}try{C=ue(a,y),c(B,"abort",w),c(e,"webglcontextlost",o=>{o.preventDefault(),w()})}catch{w()}return{release:w,show:H,get closed(){return u},get camera(){return h?{...i}:null},get active(){return!!h&&!u},pick(o,n){if(!this.active||a.isContextLost())return;let r=e.getBoundingClientRect();if(r.width&&r.height)return h.pick(2*(o-r.left)/r.width-1,1-2*(n-r.top)/r.height)},inspect(o,n){if(!(!this.active||!["face","robe","side"].includes(o)))return Object.assign(i,m,$(Q(x,o),h.wide,h.aspect),n),E(),!0},nudge(o,n){this.active&&(i.yaw+=o,i.distMul*=n,E())},reset(){this.active&&(Object.assign(i,m),E())}}}export{pe as prepareLook};
