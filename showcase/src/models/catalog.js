// Exhibit catalogue.
//
// Only hard facts are stated here: role names taken from the source folder names,
// file paths, and geometry statistics measured straight out of the GLBs.
// No invented design story, no invented cultural background, no invented results.
//
// Five original OBJ bundles, each with material.mtl and a colour texture.
// Converted to GLB by trimesh and repaired by tools/fix-glb.mjs.

// Display is a non-destructive installation of each original. Views are
// [azimuth, elevation, fitted distance, relative target height] in radians.
// Lights are [degrees from +X, elevation in degrees, intensity]. Shade gives
// hemisphere, cast shadow opacity and contact. Pivot is the measured XZ
// support centre at 1.6 units. Keep the independent authored best views.
export const FIGURINES = [
  {
    id: 'sheng',
    display: {
      full:[1.81,.122,.972,.426], face:[1.62,.059,.509,.658], robe:[1.7,.073,.418,.214],
      side:[2.62,.07,.569,.689], label:'乌纱帽翼',
      key:[-52,41,2.16], fill:[56,16,.55], rim:[138,21,2.36], shade:[.17,.19,.67],
      finish:.52, base:.606, pivot:[-.005,-.011],
    },
    detail: { labels: ['乌纱与眉眼', '红袍与水纹'] },
    group: 'figurines',
    file: './assets/portfolio-v1/sheng.glb',
    thumb: './assets/thumbs/sheng.png',
    name: '生角',
    sub: 'SHENG',
    glyph: '生',
    tone: 't-sheng',
    kind: 'gltf',
    verts: 26951,
    tris: 47512,
    source: '01_生角 / 01_生角.obj',
    best: { yaw: 1.62, pitch: 0.16, distMul: 1.0, targetYMul: 0.5 },
  },
  {
    id: 'dan',
    display: {
      full:[1.32,.11,.969,.425], face:[1.67,.052,.521,.66], robe:[1.68,.053,.425,.209],
      side:[.38,.07,.795,.494], label:'发髻与长串',
      key:[44,36,1.96], fill:[-52,13,.61], rim:[-126,21,2.2], shade:[.19,.17,.7],
      finish:.54, base:.625, pivot:[.018,.03],
    },
    detail: { labels: ['花饰与珠帘', '流苏与衣纹'] },
    group: 'figurines',
    file: './assets/portfolio-v1/dan.glb',
    thumb: './assets/thumbs/dan.png',
    name: '旦角 · 完整头饰',
    sub: 'DAN · FULL HEADDRESS',
    glyph: '旦',
    tone: 't-dan',
    kind: 'gltf',
    verts: 28662,
    tris: 46828,
    source: '02_旦角_完整头饰 / 02_旦角_完整头饰.obj',
    best: { yaw: 1.72, pitch: 0.15, distMul: 1.0, targetYMul: 0.5 },
  },
  {
    id: 'jing-red',
    display: {
      full:[1.435,.112,.972,.43], face:[1.615,.057,.505,.685], robe:[1.525,.065,.431,.23],
      side:[2.51,.102,.553,.686], label:'蓝冠侧饰',
      key:[-48,38,1.91], fill:[54,15,.62], rim:[128,19,2.15], shade:[.16,.18,.72],
      finish:.56, base:.558, pivot:[.004,-.014],
    },
    detail: { labels: ['冠饰与脸谱', '蓝白戏服'] },
    group: 'figurines',
    file: './assets/portfolio-v1/jing-red.glb',
    thumb: './assets/thumbs/jing-red.png',
    name: '净角 · 红谱',
    sub: 'JING · RED',
    glyph: '净',
    tone: 't-jing-red',
    kind: 'gltf',
    verts: 28472,
    tris: 49178,
    source: '03_净角红谱 / 03_净角红谱.obj',
    best: { yaw: 1.62, pitch: 0.16, distMul: 1.0, targetYMul: 0.5 },
  },
  {
    id: 'jing-yellow',
    display: {
      full:[1.236,.125,.972,.426], face:[1.493,.05,.497,.7], robe:[1.363,.048,.406,.199],
      side:[.59,.092,.714,.589], label:'长髯侧影',
      key:[-62,29,2.32], fill:[62,12,.66], rim:[115,16,2.58], shade:[.18,.19,.74],
      finish:.46, base:.543, pivot:[-.055,.005],
    },
    detail: { labels: ['额纹与冠饰', '长髯与水纹'] },
    group: 'figurines',
    file: './assets/portfolio-v1/jing-yellow.glb',
    thumb: './assets/thumbs/jing-yellow.png',
    name: '净角 · 黄谱',
    sub: 'JING · YELLOW',
    glyph: '净',
    tone: 't-jing-yellow',
    kind: 'gltf',
    verts: 27361,
    tris: 47852,
    source: '04_净角黄谱 / 04_净角黄谱.obj',
    best: { yaw: 1.48, pitch: 0.16, distMul: 1.0, targetYMul: 0.5 },
  },
  {
    id: 'jing-white',
    display: {
      full:[1.866,.112,.968,.426], face:[1.451,.057,.492,.684], robe:[1.606,.055,.416,.214],
      side:[2.46,.11,.579,.688], label:'乌冠卷沿',
      key:[55,36,2.25], fill:[-56,11,.53], rim:[-132,15,2.44], shade:[.2,.2,.7],
      finish:.49, base:.564, pivot:[-.043,.009],
    },
    detail: { labels: ['乌冠与脸谱', '髯口与袍纹'] },
    group: 'figurines',
    file: './assets/portfolio-v1/jing-white.glb',
    thumb: './assets/thumbs/jing-white.png',
    name: '净角 · 白谱',
    sub: 'JING · WHITE',
    glyph: '净',
    tone: 't-jing-white',
    kind: 'gltf',
    verts: 26720,
    tris: 46939,
    source: '05_净角白谱 / 05_净角白谱.obj',
    best: { yaw: 1.45, pitch: 0.16, distMul: 1.0, targetYMul: 0.5 },
  },
];

export function galleryView(entry, part = 'full', viewer) {
  const [yaw,pitch,distMul,targetYMul] = entry.display[part];
  // A distance of one always means this object's whole view, also on reset.
  const view={yaw,pitch,distMul:distMul/entry.display.full[2],targetYMul};
  if (viewer && part !== 'full') {
    // Allow room for lateral ornaments on phones, even for the widest headdress.
    const size = viewer.box.getSize(viewer.camera.position.clone());
    const wide = Math.max(size.x,size.z) / viewer.modelHeight;
    return fitDetail(view,wide,viewer.camera.aspect);
  }
  return view;
}

// Keep the first interactive view and the full renderer on the same lens.
export function fitDetail(view,wide,aspect) {
  return {...view,distMul:Math.max(view.distMul,Math.min(.75,(wide+.105)/(aspect*1.45)))};
}

// Match an untouched detail before the viewport changes. The view may
// have arrived from the quick renderer. Preserve any orbit, pan or zoom.
export function refitDetail(entry,pose,wide,from,to){
  if(!entry?.detail||from===to||pose.targetXMul||pose.targetZMul)return pose;
  for(const part of ['face','robe','side']){
    const base=galleryView(entry,part);
    if(Math.abs(base.yaw-pose.yaw)>1e-5||Math.abs(base.pitch-pose.pitch)>1e-5||
       Math.abs(base.targetYMul-pose.targetYMul)>1e-5)continue;
    if(Math.abs(fitDetail(base,wide,from).distMul-pose.distMul)<1e-5){
      return {...pose,distMul:fitDetail(base,wide,to).distMul};
    }
  }
  return pose;
}

// Procedural geometry demos. Generated live from three.js primitives; these exist
// so the material / lighting / post-processing pipeline can be shown on something
// with broad specular range. They are explicitly NOT presented as modelling work.
export const DEMOS = [
  {
    id: 'aether',
    group: 'demos',
    procedural: 'aether',
    name: 'Aether Core',
    sub: 'PROCEDURAL',
    glyph: 'A',
    tone: 't-sheng',
    kind: 'procedural',
    note: 'Three.js primitives',
    best: { yaw: 0.5, pitch: 0.3, distMul: 1.0, targetYMul: 0.5 },
    defaultPost: { bloom: true, threshold: 0.85, strength: 0.32, radius: 0.5 },
    defaultMaterial: { mode: 'metal' },
  },
  {
    id: 'flux',
    group: 'demos',
    procedural: 'flux',
    name: 'Flux Sculpture',
    sub: 'PROCEDURAL',
    glyph: 'F',
    tone: 't-dan',
    kind: 'procedural',
    note: 'Three.js primitives',
    best: { yaw: 0.7, pitch: 0.24, distMul: 1.0, targetYMul: 0.5 },
    defaultPost: { bloom: true, threshold: 0.9, strength: 0.2, radius: 0.4 },
    defaultMaterial: { mode: 'ceramic' },
  },
  {
    id: 'prism',
    group: 'demos',
    procedural: 'prism',
    name: 'Prism Array',
    sub: 'PROCEDURAL',
    glyph: 'P',
    tone: 't-jing-white',
    kind: 'procedural',
    note: 'Three.js primitives',
    best: { yaw: 0.4, pitch: 0.26, distMul: 1.0, targetYMul: 0.5 },
    defaultPost: { bloom: true, threshold: 0.88, strength: 0.26, radius: 0.45 },
    defaultMaterial: { mode: 'metal' },
  },
];

export const CATALOG = [...FIGURINES, ...DEMOS];
export const BY_ID = new Map(CATALOG.map(c => [c.id, c]));

export const GROUP_LABEL = { figurines: '琼剧数字手办系列', demos: '程序化几何演示' };

export function indexOf(id) { return CATALOG.findIndex(c => c.id === id); }
export function figurineOrdinal(id) {
  const i = FIGURINES.findIndex(f => f.id === id);
  return i < 0 ? null : { index: i, total: FIGURINES.length };
}
