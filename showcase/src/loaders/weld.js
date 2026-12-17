// Keep this array-only kernel usable by both the model importer and the preview worker.
export function weldedField(P,I){
  const vertCount=P.length/3, triCount=(I?I.length:vertCount)/3;
  const idxAt = (i) => (I ? I[i] : i);

  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertCount; i++) {
    for (let k = 0; k < 3; k++) {
      const v = P[i * 3 + k];
      if (!Number.isFinite(v)) return null;
      if (v < mn[k]) mn[k] = v;
      if (v > mx[k]) mx[k] = v;
    }
  }
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const q = 1e6 / diag;
  // The numeric hash is a lookup hint only. Match all three rounded
  // coordinates before sharing a normal, even for large imported models.
  const groups=new Map(),groupOf=new Int32Array(vertCount);
  for(let i=0;i<vertCount;i++){
    const x=Math.round(P[i*3]*q),y=Math.round(P[i*3+1]*q),z=Math.round(P[i*3+2]*q);
    const h=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791);
    const k=groups.get(h);
    if(k===undefined){
      groups.set(h,i);groupOf[i]=groups.size-1;
    }else if(Math.round(P[k*3]*q)===x&&Math.round(P[k*3+1]*q)===y&&Math.round(P[k*3+2]*q)===z){
      groupOf[i]=groupOf[k];
    }else{
      const key=x+','+y+','+z;
      if(!groups.has(key))groups.set(key,groups.size);
      groupOf[i]=groups.get(key);
    }
  }
  const groupCount=groups.size;

  const sums=new Float64Array(groupCount*3);
  const add=(g,nx,ny,nz)=>{
    sums[g*3]+=nx;sums[g*3+1]+=ny;sums[g*3+2]+=nz;
  };
  for (let f = 0; f < triCount; f++) {
    const ia = idxAt(f * 3), ib = idxAt(f * 3 + 1), ic = idxAt(f * 3 + 2);
    const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2];
    const e1x = P[ib * 3] - ax, e1y = P[ib * 3 + 1] - ay, e1z = P[ib * 3 + 2] - az;
    const e2x = P[ic * 3] - ax, e2y = P[ic * 3 + 1] - ay, e2z = P[ic * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const ga=groupOf[ia],gb=groupOf[ib],gc=groupOf[ic];
    if(ga===undefined||gb===undefined||gc===undefined)throw Error('Vertex index out of range');
    add(ga,nx,ny,nz);
    if(gb!==ga)add(gb,nx,ny,nz);
    if(gc!==ga&&gc!==gb)add(gc,nx,ny,nz);
  }

  const normals = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    const s=groupOf[i]*3;
    let sx=sums[s],sy=sums[s+1],sz=sums[s+2];
    let len = Math.hypot(sx, sy, sz);
    if (!(len > 0)) { sy = 1; sx = 0; sz = 0; len = 1; }
    normals[i * 3] = sx / len; normals[i * 3 + 1] = sy / len; normals[i * 3 + 2] = sz / len;
  }
  return {normals,groupCount,duplicates:vertCount-groupCount};
}
