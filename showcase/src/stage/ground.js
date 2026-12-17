// Everything on the floor: pedestal, shadow catcher, contact AO and reference grid.
import * as THREE from 'three';

function radialAlphaTexture(size = 256, power = 2.2) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  // The contact mask is symmetric. Mirror the byte value, keeping the
  // original falloff and transparent black RGB at every texel.
  const alpha=img.data;
  for (let y = 0; y < size/2; y++) {
    for (let x = 0; x < size/2; x++) {
      const dx = (x + 0.5) / size - 0.5, dy = (y + 0.5) / size - 0.5;
      const r = Math.min(1, Math.hypot(dx, dy) * 2);
      const a = Math.pow(Math.max(0, 1 - r), power);
      const top=y*size,bottom=(size-1-y)*size,right=size-1-x;
      const value=Math.round(a*255);
      alpha[(top+x)*4+3]=alpha[(top+right)*4+3]=value;
      alpha[(bottom+x)*4+3]=alpha[(bottom+right)*4+3]=value;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.userData.shared = true;
  return tex;
}

const GRID_VERT = `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GRID_FRAG = `
precision highp float;
varying vec2 vPos;
uniform float uCell;
uniform float uExtent;
uniform float uOpacity;
uniform vec3 uColor;
uniform vec3 uMajorColor;

float gridLine(vec2 p, float step) {
  vec2 c = p / step;
  vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
  return 1.0 - min(min(g.x, g.y), 1.0);
}

void main() {
  float minor = gridLine(vPos, uCell);
  float major = gridLine(vPos, uCell * 5.0);
  float r = length(vPos);
  float fade = 1.0 - smoothstep(uExtent * 0.18, uExtent * 0.5, r);
  vec3 col = mix(uColor, uMajorColor, major * 0.85);
  float a = max(minor * 0.5, major) * fade * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
}`;

export class Stage {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'stage';
    this.group.userData.shared = true;
    scene.add(this.group);

    // ---- shadow catcher ------------------------------------------------
    this.catcher = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.ShadowMaterial({ opacity: 0.34, depthWrite: false, transparent: true })
    );
    this.catcher.rotation.x = -Math.PI / 2;
    this.catcher.position.y = 0.001;
    this.catcher.receiveShadow = true;
    this.catcher.name = 'shadow-catcher';
    this.catcher.userData.shared = true;
    this.group.add(this.catcher);
    this.flatFloor = this.catcher.geometry;
    this.roundFloor = new THREE.CircleGeometry(1,160);
    // r186 ShadowMaterial does not sample alphaMap. Fade the projected
    // shadow in local disk coordinates without another texture or blur pass.
    this.floorShadow = this.catcher.material;
    this.diskShadow = this.floorShadow.clone();
    this.diskShadow.onBeforeCompile = shader => {
      const varying = 'varying vec2 vDisk;\n';
      shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvDisk = position.xy;');
      shader.fragmentShader = varying + shader.fragmentShader.replace('#include <tonemapping_fragment>',
        'gl_FragColor.a *= 1.0 - smoothstep(.14, .98, length(vDisk));\n#include <tonemapping_fragment>');
    };

    // ---- soft contact AO ------------------------------------------------
    this.aoTex = radialAlphaTexture(256, 2.4);
    this.ao = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.aoTex, transparent: true, opacity: 0.35,
        depthWrite: false, color: 0x000000, toneMapped: false,
      })
    );
    this.ao.rotation.x = -Math.PI / 2;
    this.ao.position.y = 0.002;
    this.ao.renderOrder = 1;
    this.ao.userData.shared = true;
    this.group.add(this.ao);

    // ---- pedestal -------------------------------------------------------
    this.plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1.04, 0.08, 96, 1, false),
      new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.62, metalness: 0.08 })
    );
    this.plinth.position.y = -0.04;
    this.plinth.receiveShadow = true;
    this.plinth.castShadow = false;
    this.plinth.userData.shared = true;
    this.group.add(this.plinth);

    // One reusable gallery base. The satin top receives only the attenuated
    // catcher above it, not another full-strength shadow underneath.
    this.dais = new THREE.Group();
    this.dais.visible = false;
    const tier = (top, bottom, height, y, color, roughness, metalness) => {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(top,bottom,height,160),
        new THREE.MeshStandardMaterial({color,roughness,metalness}));
      ring.position.y = y;
      this.dais.add(ring);
    };
    tier(.994,1,.012,-.006,0x202024,.59,.18);
    tier(1,1,.021,-.0225,0x161618,.4,.35);
    tier(1,1,.006,-.036,0xc9a973,.32,.78);
    tier(.965,.96,.024,-.051,0x111115,.52,.28);
    this.plinth.add(this.dais);
    this.dais.position.y = .04;
    this.foot = this.ao.clone();
    this.foot.material = this.ao.material.clone();
    this.foot.material.opacity = .96;
    this.foot.position.y = -.025;
    this.foot.visible = false;
    this.plinth.add(this.foot);

    // ---- reference grid -------------------------------------------------
    this.gridMat = new THREE.ShaderMaterial({
      vertexShader: GRID_VERT,
      fragmentShader: GRID_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCell: { value: 0.25 },
        uExtent: { value: 6 },
        uOpacity: { value: 0.5 },
        uColor: { value: new THREE.Color(0x6d7b88) },
        uMajorColor: { value: new THREE.Color(0x9fb0bd) },
      },
    });
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), this.gridMat);
    this.grid.rotation.x = -Math.PI / 2;
    this.grid.position.y = -0.082;
    this.grid.userData.shared = true;
    this.group.add(this.grid);

    this._box = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 1.6, 0.4));
  }

  /** Resize floor props to match the current exhibit footprint. */
  fitTo(box, exhibit = false, base) {
    if (!box || box.isEmpty()) return;
    this._box.copy(box);
    const size = box.getSize(new THREE.Vector3());
    const width = Math.max(size.x, size.z);
    const r = exhibit ? base ?? Math.max(.565, width*.535) : Math.max(.62, width*.62);
    this.plinth.scale.set(r, 1, r);
    this.plinth.material.visible = !exhibit;
    this.dais.visible = this.foot.visible = exhibit;
    this.foot.scale.set(4.8,4.8,1);
    this.catcher.geometry = exhibit ? this.roundFloor : this.flatFloor;
    this.catcher.material = exhibit ? this.diskShadow : this.floorShadow;
    this.catcher.scale.setScalar(exhibit ? r*.994 : 1);
    // Keep the AO blob circular: uniform X/Z scale, never (>1, <1).
    this.ao.scale.set(r * 2.7, r * (exhibit ? 1.55 : 2.7), 1);
    this.ao.rotation.z = exhibit ? Math.PI/2 : 0;
  }

  setPlinth(v) {
    this.plinth.visible = v;
    this.grid.position.y = v ? -0.082 : 0.0;
  }
  setGrid(v) { this.grid.visible = v; }
  setCatcher(v) { this.catcher.visible = v; this.catcher.receiveShadow = v; }
  setShadowOpacity(v) { this.catcher.material.opacity = v; }
  setContactAO(v) { this.ao.material.opacity = v; }
}
