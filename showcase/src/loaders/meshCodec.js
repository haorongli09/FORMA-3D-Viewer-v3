// A vertex across a shared edge is usually in the same UV chart. Unfold
// onto the preceding triangle and use its barycentric weights to predict UVs.
// Only the integer residual is sent. Seams and flat triangles remain exact.
export function uvWeights(P,guide){
  const out=new Float32Array(guide.length/3*2);
  for(let j=0;j<P.length;j+=3){
    const a=3*guide[j],b=3*guide[j+1],c=3*guide[j+2];
    const x=P[b]-P[a],y=P[b+1]-P[a+1],z=P[b+2]-P[a+2];
    const len=x*x+y*y+z*z;
    if(len<1e-14)continue;
    const u=P[c]-P[a],v=P[c+1]-P[a+1],w=P[c+2]-P[a+2];
    const i=P[j]-P[a],k=P[j+1]-P[a+1],l=P[j+2]-P[a+2];
    const prior=x*u+y*v+z*w,dist=x*i+y*k+z*l;
    const base=len*(u*u+v*v+w*w)-prior*prior;
    const next=len*(i*i+k*k+l*l)-dist*dist;
    if(base<=0||next<=0||next>base*16)continue;
    const scale=Math.sqrt(next/base);
    out[j/3*2]=(dist+scale*prior)/len;
    out[j/3*2+1]=-scale;
  }
  return out;
}

// Self-contained for the decoding worker. Inputs are verified before decoding.
// All original triangles, same winding, height-scaled position and 15-bit UV preview. The correction contains
// original vertex/face order and exact float residuals, never another texture.
export function readMesh(buffer,correction,weld,predict=uvWeights){
  const header=new DataView(buffer),length=header.getUint32(12,true);
  if(header.getUint32(0,true)!==0x46546c67||buffer.byteLength!==header.getUint32(8,true)||length>65536)
    throw Error('Invalid preview header');
  const {bufferViews,accessors}=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)));
  const field=(i,T,w)=>{
    const v=bufferViews[i],a=accessors[i];
    if(a.bufferView!==i||!a.count||v.byteLength!==a.count*T.BYTES_PER_ELEMENT*w)
      throw Error('Invalid preview layout');
    return new T(buffer,28+length+v.byteOffset,a.count*w);
  };
  const idx=field(0,Uint16Array,1),pos=field(1,Float32Array,3),uv=field(2,Float32Array,2),normal=field(3,Float32Array,3);
  const n=idx.length,m=pos.length/3,f=n/3;
  if(m>32768||n%3||uv.length!==m*2||normal.length!==pos.length||f>65535)throw Error('Invalid preview dimensions');
  // A new vertex may refer to an earlier position across a UV seam.
  // Position references are delta coded in two unused position byte planes.
  const shared=new Uint16Array(m);
  const refs=new Uint8Array(buffer,pos.byteOffset+pos.byteLength/2,m*2);
  let ref=0,last=0;
  const words=header.getUint32(idx.byteOffset,true)-0x80000000;
  if(words<f+2||4+2*words>idx.byteLength)throw Error('Invalid preview topology');
  const tokens=new Uint8Array(buffer,idx.byteOffset+4,2*words).slice();
  let count=0,p=0,top=0;
  const stack=new Uint32Array(n),guide=new Uint16Array(3*m);
  function vertex(a,b,c){
    if(p>=words)throw Error('Missing vertex reference');
    const z=(tokens[p]|tokens[p+words]<<8)-3;
    p++;
    if(z>=0){
      const d=Math.min(a,b)+((z>>>1)^-(z&1));
      if(d<0||d>=count)throw Error('Invalid vertex reference');
      return d;
    }
    if(z< -2||count>=m)throw Error('Excess vertices');
    if(z===-1){
      const u=refs[ref]|refs[m+ref++]<<8;
      last+=(u>>>1)^-(u&1);
      if(last<0||last>=count)throw Error('Invalid shared position');
      shared[count]=last+1;
    }
    const j=count++;
    guide[j*3]=a;
    guide[j*3+1]=b;
    guide[j*3+2]=c;
    return j;
  }
  for(let i=0;i<n;i+=3){
    while(top&&p<words&&!(tokens[p]|tokens[p+words])){top--;p++;}
    if(!top){
      for(let k=0;k<3;k++){
        const prev=Math.max(0,count-1);
        idx[i+k]=vertex(prev,prev,prev);
        stack[top++]=i+k;
      }
    }else{
      const u=stack[--top],base=u-u%3;
      idx[i]=idx[base+(u+1)%3];
      idx[i+1]=idx[u];
      idx[i+2]=vertex(idx[i],idx[i+1],idx[base+(u+2)%3]);
      stack[top++]=i+1;
      stack[top++]=i+2;
    }
  }
  if(count!==m||p+top!==words)throw Error('Incomplete mesh');
  for(;p<words;p++)if(tokens[p]|tokens[p+words])throw Error('Unexpected trailing face');
  // Predict each first-seen vertex from the known triangle across its edge.
  // Two byte planes carry signed residuals. The input download stays immutable.
  for(const [t,values] of [[1,pos],[2,uv]]){
    const {min,max}=accessors[t],w=values.length/m;
    const codes=new Uint8Array(buffer,values.byteOffset,values.length*2).slice();
    const weights=t===2?predict(pos,guide):null;
    for(let k=0;k<w;k++){
      // Same subpixel error budget relative to the height of each exhibit.
      const levels=t===1?Math.max(1,Math.ceil(38000*(max[k]-min[k])/(max[1]-min[1]))):32767;
      const step=(max[k]-min[k])/levels;
      const codesByVertex=new Uint16Array(m);
      let x=k*m;
      for(let j=0;j<m;j++){
        if(t===1&&shared[j]){
          const q=codesByVertex[shared[j]-1];
          codesByVertex[j]=q;
          values[j*w+k]=min[k]+q*step;
          continue;
        }
        const z=codes[x]|codes[x+values.length]<<8;
        x++;
        const a=codesByVertex[guide[j*3]],b=codesByVertex[guide[j*3+1]],c=codesByVertex[guide[j*3+2]];
        const guess=t===1?((7*(a+b)-6*c)>>3):weights[2*j+1]?Math.round(a+weights[j*2]*(b-a)+weights[j*2+1]*(c-a)):(3*(a+b)-2*c)>>2;
        const q=(guess+((z>>>1)^-(z&1)))&65535;
        if(q>levels)throw Error('Invalid coordinate');
        codesByVertex[j]=q;
        values[j*w+k]=min[k]+q*step;
      }
    }
  }
  // Rebuild original triangle order and exact IEEE-754 words before welding.
  if(correction){
    const bytes=new Uint8Array(correction);
    if(bytes.length!==m*22+f*2+Math.ceil(f/4))throw Error('Invalid correction size');
    const order=new Uint16Array(correction,0,m);
    let offset=m*2,face=0;
    const old=idx.slice();
    for(let j=0;j<f;j++){
      const u=bytes[offset+j]|bytes[offset+j+f]<<8;
      face=(face+((u>>>1)^-(u&1)))&65535;
      const rotation=(bytes[offset+2*f+(j>>2)]>>((j&3)*2))&3;
      if(rotation>=3||face>=f)throw Error('Invalid original triangle');
      for(let k=0;k<3;k++)idx[face*3+(rotation+k)%3]=order[old[j*3+k]];
    }
    offset+=2*f+Math.ceil(f/4);
    for(const v of [pos,uv]){
      const ints=new Int32Array(buffer,v.byteOffset,v.length),base=ints.slice();
      const w=v.length/m,size=v.length;
      for(let k=0;k<w;k++){
        for(let j=0;j<m;j++){
          const x=offset+j+k*m;
          const u=bytes[x]|bytes[x+size]<<8|bytes[x+size*2]<<16|bytes[x+size*3]<<24;
          ints[order[j]*w+k]=base[j*w+k]+((u>>>1)^-(u&1));
        }
      }
      offset+=size*4;
    }
  }
  // Unused normal space carries sparse fixes for sensitive triangles and seams.
  const thin=correction?0:normal[0],repair=correction?0:normal[1];
  if((thin+repair)*4+2>normal.length)throw Error('Invalid preview exceptions');
  let cursor=2;
  function restore(array,count){
    for(let i=0;i<count;i++){
      const j=normal[cursor++]*3;
      for(let k=0;k<3;k++)array[j+k]=normal[cursor++];
    }
  }
  restore(pos,thin);
  const fieldNormals=weld(pos,idx).normals;
  restore(fieldNormals,repair);
  normal.set(fieldNormals);
  return buffer;
}
