// Allocate the post-processing chain only while bloom is enabled.
//
// Rendering into a render target disables three's in-shader tone mapping, so when
// the composer is active the tone map happens in OutputPass instead. Result: the
// direct-render path (used on phones with bloom off) and the composer path look
// identical, with no double tone-mapping.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export class PostFX {
  constructor(renderer, scene, camera, caps) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.active = false;
    this.bloomEnabled = false;
    this.width = 1; this.height = 1;

    const canFloat = renderer.extensions.has('EXT_color_buffer_float')
      || renderer.extensions.has('EXT_color_buffer_half_float');
    this.rtType = canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.canFloat = canFloat;

    this.pixelRatio = renderer.getPixelRatio();
    this.samples = caps.antialias ? 4 : 0;
    // Two RGBA8 screen copies cost at most 24 MiB on phones, 64 MiB on desktop.
    this.differenceLimit=(caps.mobile ? 3 : 8)*1024*1024;
    this.gain=0;
  }

  _init() {
    const { renderer, scene, camera } = this;
    const rt = new THREE.WebGLRenderTarget(1, 1, {
      type: this.rtType,
      samples: this.samples,
      depthBuffer: true,
      stencilBuffer: false,
    });

    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.outputPass = new OutputPass();
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.4, 0.92);

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.setSize(this.width, this.height, this.pixelRatio);
  }

  setSize(width, height, pixelRatio) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = pixelRatio;
    if (!this.composer) return;
    if (this.composerRatio !== pixelRatio) {
      this.composer.setPixelRatio(pixelRatio);
      this.composerRatio = pixelRatio;
    }
    this.composer.setSize(this.width, this.height);
    this.bloomPass.setSize(this.width, this.height);
  }

  configure({ bloom, threshold, strength, radius }) {
    if (!bloom) return this.dispose();
    if (!this.composer) this._init();
    this.bloomEnabled = this.active = true;
    this.bloomPass.threshold = threshold;
    this.bloomPass.strength = strength;
    this.bloomPass.radius = radius;
  }

  render() {
    if (this.active) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  // Compare the two actual displayed sRGB buffers after shadows, tone
  // mapping and any bloom. No readback or intermediate HDR approximation.
  releaseDifference() {
    const pair=this.difference;
    if(!pair)return;
    pair.a.dispose();
    pair.b.dispose();
    pair.quad.geometry.dispose();
    pair.quad.material.dispose();
    this.difference=null;
  }

  setDifference(gain=0) {
    this.gain=gain;
    if(!gain)this.releaseDifference();
  }

  renderDifference(width,height,select) {
    const renderer=this.renderer;
    if(!this.difference || this.difference.a.image.width!==width || this.difference.a.image.height!==height) {
      this.releaseDifference();
      const a=new THREE.FramebufferTexture(width,height);
      const b=new THREE.FramebufferTexture(width,height);
      const material=new THREE.ShaderMaterial({
        uniforms:{ a:{value:a},b:{value:b},gain:{value:this.gain} },
        depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false,
        vertexShader:'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader:`
          uniform sampler2D a,b;
          uniform float gain;
          void main(){
            ivec2 pixel=ivec2(gl_FragCoord.xy);
            vec3 l=texelFetch(a,pixel,0).rgb, r=texelFetch(b,pixel,0).rgb;
            vec3 d=r-l, limits=abs(d);
            float peak=max(max(limits.r,limits.g),limits.b);
            vec3 weights=vec3(.2126,.7152,.0722);
            float signY=dot(d,weights);
            vec3 ink=signY>peak*.15?vec3(1.,.72,.23):
                     signY< -peak*.15?vec3(.18,.70,1.):vec3(.94,.39,.87);
            vec3 guide=vec3(.025+.22*dot(.5*(l+r),weights));
            gl_FragColor=vec4(mix(guide,ink,min(1.,peak*gain)),1.);
          }`
      });
      const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
      quad.frustumCulled=false;
      this.difference={a,b,quad,camera:new THREE.OrthographicCamera()};
    }
    const {a,b,quad,camera}=this.difference;
    renderer.setScissorTest(false);
    select(true);this.render();renderer.copyFramebufferToTexture(a);
    select(false);this.render();renderer.copyFramebufferToTexture(b);
    quad.material.uniforms.gain.value=this.gain;
    renderer.render(quad,camera);
  }

  // Each half has its own depth, shadow and bloom pass. Scissor only the
  // screen output, never the light's shadow map or the bloom intermediates.
  renderSplit(fraction, select) {
    const renderer = this.renderer;
    const { width, height } = renderer.domElement;
    const divider = Math.round(fraction * width);
    const dpr = renderer.getPixelRatio();
    const rect = renderer.getScissor(new THREE.Vector4());
    const enabled = renderer.getScissorTest();
    const auto = renderer.shadowMap.autoUpdate;
    const renderSide = (left, x, span) => {
      if (!span) return;
      select(left);
      // setScissor rounds, restoring the screen after a render target floors.
      // Keep the same physical cut for both paths even at fractional DPR.
      renderer.setScissor((x + .125) / dpr, 0, (span + .125) / dpr, (height + .125) / dpr);
      this.render();
    };
    try {
      renderer.shadowMap.autoUpdate = true;
      if(this.gain && width*height>this.differenceLimit){
        this.setDifference();
        this.onDifferenceLimit?.();
      }
      if(this.gain)return this.renderDifference(width,height,select);
      renderer.setScissorTest(true);
      renderSide(true, 0, divider);
      renderSide(false, divider, width - divider);
    } finally {
      renderer.setScissor(rect);
      renderer.setScissorTest(enabled);
      renderer.shadowMap.autoUpdate = auto;
    }
  }

  setCamera(camera) {
    this.camera = camera;
    if (this.renderPass) this.renderPass.camera = camera;
  }

  dispose() {
    this.bloomEnabled = this.active = false;
    if (!this.composer) return;
    this.composer.dispose();
    // r186's UnrealBloomPass.dispose() omits this material.
    this.bloomPass.materialHighPassFilter?.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer = this.bloomPass = this.outputPass = this.renderPass = null;
    this.composerRatio = null;
  }
}
