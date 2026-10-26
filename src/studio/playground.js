import {Group, Mesh} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

export const PLAYGROUND_LIMITS = '保留几何、层级、变换和当前 PBR 材质。灯光、环境反射、辉光、网格、台座与自动旋转仅用于实时预览，不烘焙进 GLB。';

// Copy only model nodes. Viewer userData contains circular references to helper
// objects; neither those helpers nor their disposal ownership belong in a file.
export async function exportPlayground(root, entry) {
  const geometries = new Map(), materials = new Map();
  const copyMaterial = source => {
    if (!source.isMeshStandardMaterial) throw Error('该材质不支持无损 PBR 转换：' + source.type);
    if (!materials.has(source)) {
      const material = source.clone();
      material.userData = {};
      material.envMap = null; // Scene environment is deliberately not baked.
      materials.set(source, material);
    }
    return materials.get(source);
  };
  function copy(source) {
    let node;
    if (source.isMesh) {
      if (!geometries.has(source.geometry)) geometries.set(source.geometry, source.geometry.clone());
      node = new Mesh(geometries.get(source.geometry), Array.isArray(source.material)
        ? source.material.map(copyMaterial) : copyMaterial(source.material));
    } else {
      node = new Group();
    }
    node.name = source.name;
    node.position.copy(source.position);
    node.quaternion.copy(source.quaternion);
    node.scale.copy(source.scale);
    for (const child of source.children) node.add(copy(child));
    return node;
  }
  try {
    const snapshot = copy(root);
    snapshot.userData = {formaSource: {type:'technical-playground', id:entry.id, name:entry.name}, previewOnly:PLAYGROUND_LIMITS};
    return await new GLTFExporter().parseAsync(snapshot, {binary:true, onlyVisible:false});
  } finally {
    for (const g of geometries.values()) g.dispose();
    for (const m of materials.values()) m.dispose();
  }
}
