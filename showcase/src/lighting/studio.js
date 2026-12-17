// Studio three-point lighting plus natural ground contact shadow.
//
// Key light uses a DirectionalLight rather than a SpotLight on purpose: its
// orthographic shadow camera can be fit tightly around the subject, so the whole
// 2048^2 shadow texel budget lands on the figurine instead of being wasted on
// empty space. That is what makes the contact shadow read convincingly.
import * as THREE from 'three';

import { LIGHT_PRESETS, lightingFor, bearings, direction, anglesOf } from './profile.js';
export { LIGHT_PRESETS, lightingFor, anglesOf };

export const TONE_MAP = {
  neutral: THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  none: THREE.NoToneMapping,
};

function makeLight(color, intensity, pos, shadow, mapSize) {
  const l = new THREE.DirectionalLight(color, intensity);
  l.position.set(...pos);
  if (shadow) {
    l.castShadow = true;
    l.shadow.mapSize.width = mapSize;
    l.shadow.mapSize.height = mapSize;
    l.shadow.camera.near = 0.05;
    l.shadow.camera.far = 24;
    l.shadow.bias = -0.0002;
    l.shadow.normalBias = 0.02;
    // VSM-only knob: with PCF this is ignored. Kept modest so thin headdress
    // parts do not bleed light into each other.
    l.shadow.radius = 3;
    l.shadow.blurSamples = 12;
  }
  return l;
}

export class Lighting {
  constructor(scene, mapSize = 2048) {
    this.scene = scene;
    this.mode = 'studio';
    this.preset = LIGHT_PRESETS.studio;
    this.aim = anglesOf(this.preset);

    this.key = makeLight(0xffffff, 2.2, [2.6, 3.4, 2.2], true, mapSize);
    this.fill = makeLight(0xdfe9f2, 0.55, [-3.0, 1.6, 1.4], false, mapSize);
    this.rim = makeLight(0xffe9d0, 1.1, [-1.4, 2.2, -3.0], false, mapSize);
    this.hemi = new THREE.HemisphereLight(0xdfe8f0, 0x12151a, 0.25);

    this.group = new THREE.Group();
    this.group.name = 'studio-lights';
    this.group.add(this.key, this.key.target, this.fill, this.fill.target, this.rim, this.rim.target, this.hemi);
    this.group.userData.shared = true;
    scene.add(this.group);
    this.group.userData.shared = true;

    this._subjectBox = new THREE.Box3(new THREE.Vector3(-0.6, 0, -0.6), new THREE.Vector3(0.6, 1.6, 0.6));
  }

  setShadowMapSize(n) {
    if (this.key.shadow.mapSize.width === n) return;
    this.key.shadow.mapSize.width = n;
    this.key.shadow.mapSize.height = n;
    if (this.key.shadow.map) { this.key.shadow.map.dispose(); this.key.shadow.map = null; }
  }

  /** Fit the key light's shadow frustum tightly around the current subject. */
  fitTo(box) {
    if (!box || box.isEmpty()) return;
    this._subjectBox.copy(box);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.72 + 0.15;

    this.distance=Math.max(4,radius*4);
    for(const name of ['key','fill','rim']){
      const light=this[name];
      light.target.position.copy(center);
      light.target.updateMatrixWorld();
      light.position.copy(center).addScaledVector(new THREE.Vector3(...this.preset[name].pos).normalize(),this.distance);
    }
    this.pointLights(this.aim);
    const cam = this.key.shadow.camera;
    cam.left = -radius; cam.right = radius;
    cam.top = radius; cam.bottom = -radius;
    cam.near = 0.05;
    cam.far = Math.max(8, radius * 10);
    cam.updateProjectionMatrix();

  }

  pointLights(state){
    for(const [name,a,e] of bearings){
      if(!Number.isFinite(state[a])||!Number.isFinite(state[e]))continue;
      this.aim[a]=state[a];
      this.aim[e]=state[e];
      const lamp=this[name],dir=new THREE.Vector3(...direction(state[a],state[e]));
      lamp.position.copy(lamp.target.position).addScaledVector(dir,this.distance||5);
    }
  }

  setMode(mode,entry) {
    const p = lightingFor(mode,entry);
    this.preset=p;
    this.aim=anglesOf(p);
    this.mode = mode;
    this.key.color.setHex(p.key.color);
    this.fill.color.setHex(p.fill.color);
    this.rim.color.setHex(p.rim.color);
    this.key.intensity = p.key.intensity;
    this.fill.intensity = p.fill.intensity;
    this.rim.intensity = p.rim.intensity;
    this.hemi.intensity = p.hemi;
    this.fitTo(this._subjectBox);
    return p;
  }

  /** Called every frame the UI touched something - cheap setter bundle. */
  apply(state) {
    this.pointLights(state);
    this.key.intensity = state.key;
    this.fill.intensity = state.fill;
    this.rim.intensity = state.rim;
    this.hemi.intensity = state.hemi;
    this.key.castShadow = !!state.shadow;
  }

  get sliders() {
    return { key: this.key.intensity, fill: this.fill.intensity, rim: this.rim.intensity, hemi: this.hemi.intensity };
  }
}
