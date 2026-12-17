// Normal generation shared by the import pipeline.
//
// Source OBJ exports carry no `vn`, and naive
// per-index averaging leaves dark seams along every UV island border - therefore
// we average over a *virtual* position weld.
import { BufferAttribute } from 'three';
import { weldedField } from './weld.js';

export function computeWeldedNormals(geometry) {
  const pos = geometry.attributes.position;
  if (!pos) return null;

  // glTF-Transform can interleave UVs and positions when rewriting a file
  // (even for dedup alone). Read the XYZ accessor, never the whole buffer.
  let xyz=pos.array;
  if(pos.isInterleavedBufferAttribute || pos.itemSize!==3 || pos.normalized || pos.isFloat16BufferAttribute){
    xyz=new Float32Array(pos.count*3);
    for(let i=0;i<pos.count;i++){
      xyz[i*3]=pos.getX(i);
      xyz[i*3+1]=pos.getY(i);
      xyz[i*3+2]=pos.getZ(i);
    }
  }
  const field=weldedField(xyz,geometry.index?.array);
  if(!field)return null;
  const {normals,groupCount,duplicates}=field;
  geometry.setAttribute('normal',new BufferAttribute(normals,3));
  return {groupCount,duplicates};
}

export function ensureNormals(root) {
  let fixed = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    if (g.attributes.normal) return;
    g.computeVertexNormals();
    if (!g.attributes.normal) return;
    fixed++;
  });
  return fixed;
}

/**
 * GLTFLoader marks a material flatShading=true when the source primitive has no
 * NORMAL accessor (that is the glTF 2.0 specified behaviour). If we then repair
 * the normals at runtime the flag survives, and the mesh keeps rendering
 * per-face through screen-space derivatives - exactly the defect the repair was
 * supposed to remove. Any loader that builds normals after parse must call this.
 */
export function clearFlatShading(root) {
  let cleared = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m && 'flatShading' in m && m.flatShading) { m.flatShading = false; m.needsUpdate = true; cleared++; }
    }
  });
  return cleared;
}
