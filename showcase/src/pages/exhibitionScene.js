// One coherent exhibition scene, also used to render the responsive stills.
// Stills use the catalog masters. The homepage uses the same geometry with smaller color maps.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { prepareFirstFrame, prepareRoom } from '../lighting/environment.js';
import { FIGURINES } from '../models/catalog.js';
import { disposeObject } from '../utils/dispose.js';

export async function createExhibitionScene(renderer, { signal, previewFile } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090c0e');
  scene.fog = new THREE.Fog('#090c0e', 12, 26);
  const camera = new THREE.PerspectiveCamera(32, 1, .1, 50);
  let env;
  const pendingRoom=previewFile&&signal ? prepareRoom({signal,sigma:.06}) : null;
  scene.environmentIntensity = .42;
  const ambient = new THREE.HemisphereLight(0xdce4ee, 0x17150f, .7);
  const key = new THREE.DirectionalLight(0xffebd0, 1.7);
  key.position.set(-3, 6, 5); key.castShadow = true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera, {left:-5,right:5,top:5,bottom:-5,near:.1,far:18});
  key.shadow.normalBias = .035;
  const rim = new THREE.DirectionalLight(0xc6d9ed, 1.7);rim.position.set(3,4,-4);
  const fill = new THREE.DirectionalLight(0xfff4e0, .45);fill.position.set(2,1,4);
  const spot = new THREE.SpotLight(0xffe7c5,40,12,.62,.8,2);
  spot.position.set(-.3,5,3);spot.target.position.set(0,.9,.5);
  scene.add(ambient,key,rim,fill,spot,spot.target);
  const architecture = new THREE.Group(); scene.add(architecture);
  function block(w,h,d,x,y,z,color=0x11181b) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.85,metalness:.12}));
    mesh.position.set(x,y+h/2,z);mesh.receiveShadow=true;mesh.castShadow=true;architecture.add(mesh);return mesh;
  }
  block(30,.1,30,0,-.22,0,0x0b1012);
  block(6.2,.16,3.5,0,-.12,-.3);
  block(1.8,.28,1.55,-1.95,.04,-.8,0x1b2225);
  block(1.8,.43,1.55,1.95,.04,-.85,0x1b2225);
  // Architectural joints, not a repeated product pedestal.
  const edgeMaterial = new THREE.MeshBasicMaterial({color:0xa68b60,transparent:true,opacity:.32});
  const edge = new THREE.Mesh(new THREE.BoxGeometry(6.2,.008,.008),edgeMaterial);
  edge.position.set(0,.04,1.45);architecture.add(edge);
  const layout = [
    {id:'dan',x:-2.05,z:-.78,y:.32,height:1.62,angle:.13},
    {id:'sheng',x:-1.12,z:.48,y:.04,height:1.72,angle:.10},
    {id:'jing-red',x:.03,z:.72,y:.04,height:1.92,angle:0},
    {id:'jing-yellow',x:1.22,z:.1,y:.04,height:1.7,angle:-.12},
    {id:'jing-white',x:2.18,z:-.85,y:.47,height:1.5,angle:-.2},
  ];
  const figures = new Map();
  const loader = new GLTFLoader();
  function place(p, root) {
    const entry = FIGURINES.find(f=>f.id===p.id);
    const box = new THREE.Box3().setFromObject(root),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    const scale=p.height/size.y;
    root.scale.setScalar(scale);
    root.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);
    root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    const group=new THREE.Group();group.add(root);group.position.set(p.x,p.y,p.z);group.rotation.y=-entry.best.yaw+p.angle;
    group.userData.height=p.height;group.userData.id=p.id;figures.set(p.id,group);scene.add(group);
  }
  function dispose(){
    disposeObject(scene,{closeImages:true});
    if(env)env.dispose();
    // A cancelled model can finish after the environment worker.
    else pendingRoom?.then(texture=>texture?.dispose());
    key.shadow.map?.dispose();
  }
  try {
    if (previewFile) {
      const response = await fetch(previewFile, {signal});
      if (!response.ok) throw new Error('Exhibition preview HTTP ' + response.status);
      let bytes = new Uint8Array(await response.arrayBuffer());
      // Some static hosts already decode gzip on the wire.
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        if (typeof DecompressionStream === 'function') {
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'), {signal});
          bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        } else {
          const {gunzipSync} = await import('three/addons/libs/fflate.module.js');
          bytes = gunzipSync(bytes);
        }
      }
      signal?.throwIfAborted();
      const gltf = await loader.parseAsync(bytes.buffer, '');
      const roots = new Map(gltf.scene.children.map(node => [node.userData.figurineId, node]));
      if (signal?.aborted || layout.some(p => !roots.has(p.id))) {
        disposeObject(gltf.scene,{closeImages:true});
        throw new Error('Exhibition preview cancelled or incomplete');
      }
      for (const p of layout) place(p, roots.get(p.id));
    } else {
      const results = await Promise.allSettled(layout.map(async p => {
        const gltf = await loader.loadAsync(FIGURINES.find(f=>f.id===p.id).file);
        if (signal?.aborted) disposeObject(gltf.scene,{closeImages:true}); else place(p, gltf.scene);
      }));
      if (signal?.aborted || results.some(r=>r.status==='rejected')) throw new Error('Exhibition model load cancelled or failed');
    }
    env=await pendingRoom;
    signal?.throwIfAborted();
    if(env)scene.environment=env;
    else {
      const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
      try {env=pmrem.fromScene(room,.06);scene.environment=env.texture;}
      finally {room.dispose();pmrem.dispose();}
    }
    // Keep the poster and navigation usable until the first lit frame.
    if(previewFile&&signal&&renderer.extensions.has('KHR_parallel_shader_compile')){
      try{await prepareFirstFrame(renderer,scene,camera,scene,signal);}
      catch{ /* First render can compile on demand. */ }
      signal.throwIfAborted();
    }
  } catch (error) { dispose(); throw error; }
  function frame(aspect, detail=null) {
    camera.aspect=aspect;
    if(detail){
      architecture.visible=false;scene.fog=null;
      for(const [id,g] of figures)g.visible=id===detail.id;
      const g=figures.get(detail.id);g.position.set(0,0,0);g.rotation.y=-FIGURINES.find(f=>f.id===detail.id).best.yaw+(detail.angle||0);
      camera.position.set(detail.x||0,detail.y,detail.distance);camera.lookAt(0,detail.targetY,0);camera.fov=detail.fov||32;
    }else{
      camera.fov=32;
      const distance=Math.max(7.7,3.2/Math.tan(THREE.MathUtils.degToRad(16))/aspect);
      camera.position.set(.5,3.6,distance);camera.lookAt(0,.84,0);
    }
    camera.updateProjectionMatrix();
  }
  return {scene,camera,figures,frame,dispose};
}
