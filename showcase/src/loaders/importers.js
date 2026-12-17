// GLB / GLTF / OBJ+MTL+PNG / FBX importers.
//
// Every importer returns the same shape so the app can treat them identically:
//   { root: THREE.Object3D, animations: [], extras: {...} }
// Import failures NEVER damage whatever is currently on stage - the caller only
// swaps the model after a successful load.
import { fetchWithProgress } from './registry.js';
export { fetchWithProgress };
import * as THREE from 'three';
import { computeWeldedNormals, clearFlatShading } from './normals.js';
import { disposeObject } from '../utils/dispose.js';

// The picker and an evicted Gallery entry reopen the same local file bundle.
export async function loadLocalModel(file, resources, signal) {
  signal?.throwIfAborted();
  const model=/\.obj$/i.test(file.name)?await loadOBJ(file,[file,...resources],{signal,geometryPreview:true}):
    /\.fbx$/i.test(file.name)?await loadFBX(file,[file,...resources],{signal}):
    await loadGLTF(file,{files:resources,signal});
  if(signal?.aborted||model.extras.missingTextures?.length){
    releaseLocalModel(model);
    signal?.throwIfAborted();
    throw Error('贴图缺失或解码失败。请确认贴图可打开，并与模型一起选择。');
  }
  return model;
}

export function releaseLocalModel(model){
  disposeObject(model.root,{closeImages:model.ownsImages});
}

export const MAX_FILE_BYTES = 80 * 1024 * 1024;
export const MAX_VERTICES = 500000;

const CHUNK_JSON = 0x4e4f534a;

/** Cheap structural pre-flight so we can fail with a useful message, not a stack trace. */
export function preflightGLB(buffer,preview=false) {
  if (buffer.byteLength < 20) throw new Error('too small to be a GLB');
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const total = view.getUint32(8, true);
  if (magic !== 0x46546c67) throw new Error('not a glTF container (bad magic)');
  if (version !== 2) throw new Error('glTF version ' + version + ' is not supported (expected 2)');
  if (total > buffer.byteLength) throw new Error('truncated file: declared length exceeds actual size');

  let off = 12;
  while (off + 8 <= view.byteLength) {
    const len = view.getUint32(off, true);
    const type = view.getUint32(off + 4, true);
    const start = off + 8;
    if (start + len > view.byteLength) throw new Error('chunk overruns file');
    if (type === CHUNK_JSON) {
      const text = new TextDecoder('utf-8').decode(new Uint8Array(buffer, start, len));
      let json;
      try { json = JSON.parse(text); } catch { throw new Error('JSON chunk is not valid JSON'); }
      const req = json.extensionsRequired || [];
      const supported = new Set(['KHR_mesh_quantization','KHR_materials_unlit','KHR_texture_transform','KHR_materials_clearcoat','KHR_materials_transmission','KHR_materials_volume','KHR_materials_ior','KHR_materials_specular','KHR_materials_sheen','KHR_materials_iridescence','KHR_materials_emissive_strength','KHR_materials_anisotropy','EXT_texture_webp','EXT_mesh_gpu_instancing']);
      if(preview)supported.add('EXT_texture_avif');
      const unsupported = req.filter(x => !supported.has(x));
      if (unsupported.length) throw new Error('extensionsRequired: ' + unsupported.join(', '));
      const meshes = json.meshes || [];
      if (!meshes.length) throw new Error('no mesh found in this glTF');
      let verts = 0;
      for (const a of json.accessors || []) if (a.type === 'VEC3' && a.componentType === 5126) verts = Math.max(verts, a.count || 0);
      if (verts > MAX_VERTICES) throw new Error(`model too complex: ${verts} vertices (limit ${MAX_VERTICES})`);
      if(preview)return {json,offset:start+len+8};
      return { extensionsRequired: req, verts };
    }
    off = start + len + ((4 - (len % 4)) % 4);
    if (len === 0) break;
  }
  throw new Error('no JSON chunk found');
}

// Only called for the five digest-verified streams with the fixed scene
// contract checked in tools/build-stream. General imports keep GLTFLoader.
function catalogueGLB(source,buffer,image) {
  const {json:g,offset}=preflightGLB(buffer,true);
  const a=g.accessors[1],pbr=g.materials[0].pbrMetallicRoughness;
  function view(i,Type,width){
    const v=g.bufferViews[i];
    return new THREE.BufferAttribute(new Type(buffer,offset+v.byteOffset,g.accessors[i].count*width),width);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setIndex(view(0,Uint16Array,1));
  geometry.setAttribute('position',view(1,Float32Array,3));
  geometry.setAttribute('uv',view(2,Float32Array,2));
  geometry.setAttribute('normal',view(3,Float32Array,3));
  geometry.boundingBox=new THREE.Box3(new THREE.Vector3(...a.min),new THREE.Vector3(...a.max));
  geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new THREE.Sphere());

  const map=new THREE.Texture(image);
  map.flipY=false;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.colorSpace=THREE.SRGBColorSpace;
  map.userData.mimeType=g.images[0].mimeType;
  map.needsUpdate=true;
  const material=new THREE.MeshStandardMaterial({map,metalness:pbr.metallicFactor,roughness:pbr.roughnessFactor});
  material.userData.gltfMaterialIndex=0;
  const mesh=new THREE.Mesh(geometry,material),world=new THREE.Object3D();
  world.name=world.userData.name=g.nodes[0].name;
  mesh.name=mesh.userData.name=g.nodes[1].name;
  mesh.castShadow=mesh.receiveShadow=true;
  world.add(mesh);
  return {
    root:wrap(wrap(world)), animations:[],
    extras:{format:'gltf',name:String(source).split('/').pop(),normalsComputed:0,parserInfo:g.asset.generator},
  };
}

/** Wrapping every loaded scene in a Group keeps transforms predictable. */
function wrap(object) {
  const g = new THREE.Group();
  g.add(object);
  return g;
}

function enableShadows(root) {
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}

// Resolve a browser File bundle only against the selected companions.
// The loader creates blob URLs for embedded images. Missing companions must
// never turn into requests relative to the exhibition page.
function localBundle(files){
  const manager=new THREE.LoadingManager(),names=new Map(),urls=new Map(),missing=new Set();
  const key=name=>name.normalize('NFC').toLowerCase();
  for(const file of files){
    const id=key(file.name.split(/[\\/]/).pop());
    if(names.has(id))throw Error('存在同名配套文件，请只选择一组模型资源。');
    names.set(id,file);
  }
  manager.setURLModifier(url=>{
    if(/^(data|blob):/i.test(url))return url;
    const raw=String(url).split(/[?#]/)[0].split(/[\\/]/).pop();
    let name=raw;
    try{name=decodeURIComponent(raw);}catch{/* A literal percent is a valid file name. */}
    const file=names.get(key(name));
    if(!file){
      missing.add(name);
      throw Error(localMissing(name));
    }
    if(!urls.has(file))urls.set(file,URL.createObjectURL(file));
    return urls.get(file);
  });
  return {manager,missing,revoke(){for(const url of urls.values())URL.revokeObjectURL(url);}};
}

const localMissing=name=>'缺少配套文件「'+name+'」。请一起选择模型、贴图和关联文件。';

// ------------------------------------------------------------------ glTF ----

export async function loadGLTF(source, { files = [], onProgress, signal, idleMs, download, bytes, image, digest, resources } = {}) {
  signal?.throwIfAborted();
  if (bytes && image) return catalogueGLB(source,bytes,image);
  if(typeof source==='string'&&new URL(source,location.href).origin!==location.origin)
    throw Error('请使用当前展厅或工作区提供的模型文件');
  // Take ownership synchronously. Leaving while the parser is still in
  // flight must also cancel the original started by the Gallery shell.
  const [{ GLTFLoader },transfer]=await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    download?.take(onProgress,signal),
  ]).catch(error=>{download?.cancel();throw error;});
  signal?.throwIfAborted();
  let gltf, url, baseName = 'model.glb';
  const missing=new Set();
  // GLTFLoader can resolve with a null texture after a decoder failure.
  // Keep errors local to this parse, including extension-specific maps.
  const loaderFor=(manager=new THREE.LoadingManager())=>{
    manager.onError=()=>missing.add('glTF resource');
    return new GLTFLoader(manager);
  };

  if (source instanceof File) {
    baseName = source.name;
    if (source.size > MAX_FILE_BYTES) throw new Error(`too complex: ${source.size} bytes`);

    const binary=/\.glb$/i.test(source.name);
    const content=binary?await source.arrayBuffer():await source.text();
    signal?.throwIfAborted();
    if(binary)preflightGLB(content);
    const bundle=localBundle(files);
    try{
      const loader=loaderFor(bundle.manager);
      gltf=await new Promise((resolve,reject)=>loader.parse(content,'',resolve,reject));
      if(bundle.missing.size){
        disposeObject(gltf.scene,{closeImages:!THREE.Cache.enabled});
        throw Error(localMissing([...bundle.missing][0]));
      }
    }finally{bundle.revoke();}
  } else {
    url = source;
    baseName = String(source).split(/[\\/]/).pop() || 'model.glb';
    const buffer=bytes??transfer?.buffer??(await fetchWithProgress(url,onProgress,{signal,idleMs})).buffer;
    signal?.throwIfAborted();
    const isGLB = new DataView(buffer).getUint32(0, true) === 0x46546c67;
    if (isGLB) preflightGLB(buffer);
    if(digest){
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
      signal?.throwIfAborted();
      if([...hash].map(b=>b.toString(16).padStart(2,'0')).join('')!==digest)
        throw new Error('模型字节与所选版本不一致，请重新载入');
    }
    const base = new URL('.', new URL(url, location.href)).href;
    // The catalogue is self-contained. Workspace companions must belong
    // to this exact verified package, even for older imported GLBs.
    const allowed=new Set(resources?.map(path=>new URL(path,location.href).href));
    // A locally published .gltf lives in its own version directory. Older
    // publications expose that directory, not the Studio resource array.
    const library=!resources&&/^\/assets\/library\/[\w.-]+\/[^/]+\.gltf$/i.test(new URL(url,location.href).pathname);
    const manager=new THREE.LoadingManager();
    manager.setURLModifier(ref=>{
      if(/^(?:blob|data):/i.test(ref))return ref;
      const target=new URL(ref,base);
      const companion=library&&target.href.startsWith(base)&&!target.search&&!target.hash&&
        !/%(?:2f|5c)/i.test(target.pathname)&&/\.(?:bin|png|jpe?g|webp|ktx2|bmp)$/i.test(target.pathname);
      if(target.origin!==location.origin||(!allowed.has(target.href)&&!companion))
        throw Error('配套资源不在当前模型的文件清单中');
      return target.href;
    });
    const loader = loaderFor(manager);
    gltf = await new Promise((resolve, reject) => loader.parse(isGLB ? buffer : new TextDecoder().decode(buffer), base, resolve, reject));
  }

  const scene = gltf.scene || gltf.scenes?.[0];
  if (!scene) throw new Error('no mesh found in this glTF');

  scene.traverse(o => { for (const mat of (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean)) {
    const index = gltf.parser.associations.get(mat)?.materials;
    if (index === undefined)continue;
    mat.userData.gltfMaterialIndex = index;
    const source=gltf.parser.json.materials?.[index];
    if(!source)continue;
    const pbr=source.pbrMetallicRoughness;
    const requireMap=(binding,key)=>{
      if(binding?.index!=null&&!mat[key]?.image)missing.add(index+':'+key);
    };
    requireMap(pbr?.baseColorTexture,'map');
    if(mat.isMeshStandardMaterial){
      requireMap(pbr?.metallicRoughnessTexture,'roughnessMap');
      requireMap(pbr?.metallicRoughnessTexture,'metalnessMap');
      requireMap(source.normalTexture,'normalMap');
      requireMap(source.emissiveTexture,'emissiveMap');
      requireMap(source.occlusionTexture,'aoMap');
    }
  }});
  const root = wrap(scene);
  enableShadows(root);

  // Skinned / KHR_materials_unlit meshes occasionally arrive without normals or
  // with normals that were averaged across UV seams; recompute defensively.
  // clearFlatShading is mandatory here: GLTFLoader set flatShading=true because
  // the primitive lacked NORMAL, and leaving it on would undo the repair.
  let normalsComputed = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    if (!g.attributes.normal) { computeWeldedNormals(g); clearFlatShading(o); normalsComputed++; }
  });

  return {
    root,
    animations: gltf.animations || [],
    ownsImages:!THREE.Cache.enabled,
    extras: {
      missingTextures:[...missing],
      format: url ? 'gltf' : 'imported-gltf',
      name: baseName,
      normalsComputed,
      parserInfo: gltf.parser?.json?.asset?.generator || null,
    },
  };
}

// -------------------------------------------------------------------- OBJ ---

function mtlTextureNames(mtlText) {
  const names = [];
  const re = /^\s*map_\w+\s+(.+)$/gm;
  let m;
  while ((m = re.exec(mtlText))) {
    const raw = m[1].trim().split(/\s+/).pop();
    if (raw) names.push(raw.split(/[\\/]/).pop());
  }
  return names;
}

function awaitTextures(manager) {
  let count = 0; const failures = [];
  const start = manager.itemStart.bind(manager);
  manager.itemStart = url => { count++; start(url); };
  const promise = new Promise(resolve => { manager.onLoad = resolve; });
  manager.onError = url => failures.push(url);
  return async () => { if(count) await promise; return failures; };
}

export async function loadOBJ(file, files, { signal, geometryPreview=false } = {}) {
  const [{OBJLoader},{MTLLoader}]=await Promise.all([
    import('three/addons/loaders/OBJLoader.js'),import('three/addons/loaders/MTLLoader.js')
  ]);
  if (file.size > MAX_FILE_BYTES) throw new Error(`too complex: ${file.size} bytes`);

  // Map every dropped file name -> blob URL. Local File objects have no usable
  // path, so this is the only way the MTL and its textures can be resolved.
  const blobMap = new Map();
  const urls = [];
  for (const f of files) {
    const u = URL.createObjectURL(f);
    urls.push(u);
    const name=f.name.split(/[\\/]/).pop().toLowerCase();
    blobMap.set(name,u);
  }
  const manager = new THREE.LoadingManager();
  const waitTextures = awaitTextures(manager);
  manager.setURLModifier((u) => {
    const base = decodeURIComponent(String(u).split(/[\\/]/).pop() || '').toLowerCase();
    const owned=blobMap.get(base);
    if(!owned)throw Error('缺少材质贴图 '+base);
    return owned;
  });

  try {
    const objText = await file.text();
    signal?.throwIfAborted();
    const missing = [];
    let materialsCreator = null;

    const need=/^\s*mtllib[ \t]+(.+)$/im.exec(objText)?.[1].trim().split(/[\\/]/).pop().toLowerCase();
    const mtlFile = files.find(f => need ? f.name.split(/[\\/]/).pop().toLowerCase()===need : /\.mtl$/i.test(f.name));
    // Only Gallery offers a geometry-only preview. The local processing
    // workflow still requires a referenced MTL to be present.
    if(need&&!mtlFile&&!geometryPreview)throw Error('缺少材质文件 '+need);
    if (mtlFile) {
      const mtlText = await mtlFile.text();
      signal?.throwIfAborted();
      for (const need of mtlTextureNames(mtlText)) {
        if (!blobMap.has(need.toLowerCase())) missing.push(need);
      }
      materialsCreator = new MTLLoader(manager).parse(mtlText, '');
      materialsCreator.preload?.();
    }

    const objLoader = new OBJLoader(manager);
    if (materialsCreator) objLoader.setMaterials(materialsCreator);
    const obj = objLoader.parse(objText);
    const textureFailures = await waitTextures();

    const root = wrap(obj);
    enableShadows(root);

    let uvMissing = false, normalFixed = 0;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const g = o.geometry;
      if (!g.attributes.normal) { computeWeldedNormals(g); normalFixed++; }
      if (!g.attributes.uv) { uvMissing = true; g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
    });
    if (normalFixed) clearFlatShading(root);

    return {
      root, animations: [],
      extras: {
        format: 'obj', name: file.name,
        hasMtl: !!mtlFile, missingTextures: [...missing,...textureFailures], uvGenerated: uvMissing, normalsComputed: normalFixed,
      },
    };
  } finally {
    // Safe only after parsing finished.
    for(const u of urls)URL.revokeObjectURL(u);
  }
}

// -------------------------------------------------------------------- FBX ---

export async function loadFBX(file, files, { signal } = {}) {
  const {FBXLoader}=await import('three/addons/loaders/FBXLoader.js');
  if (file.size > MAX_FILE_BYTES) throw new Error(`too complex: ${file.size} bytes`);

  const {manager,revoke}=localBundle(files);
  const waitTextures=awaitTextures(manager);

  try {
    let buffer = await file.arrayBuffer();
    signal?.throwIfAborted();
    const bytes = new Uint8Array(buffer);
    // FBXLoader's ASCII header probe depends on byte offsets. Normalize Windows
    // line endings for text FBX while retaining the original File for reopening.
    if (!bytes.subarray(0, 256).includes(0) && bytes.includes(13)) {
      buffer = new TextEncoder().encode(new TextDecoder().decode(bytes).replace(/\r\n/g, '\n')).buffer;
    }
    const loader = new FBXLoader(manager);
    const obj = loader.parse(buffer, '');
    const textureFailures = await waitTextures();
    const root = wrap(obj);
    enableShadows(root);

    let verts = 0;
    root.traverse((o) => { if (o.isMesh && o.geometry?.attributes.position) verts += o.geometry.attributes.position.count; });
    if (verts > MAX_VERTICES) throw new Error(`model too complex: ${verts} vertices (limit ${MAX_VERTICES})`);

    return {
      root,
      animations: obj.animations || [],
      extras: { format: 'fbx', name: file.name, verts, missingTextures:textureFailures },
    };
  } finally {
    revoke();
  }
}
