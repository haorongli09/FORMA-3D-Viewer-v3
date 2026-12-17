// Keep calibration independent of WebGL. A returning visitor can validate
// a saved view before downloading the full renderer.
// Shared default for public detail and Gallery. User Gallery overrides remain local.
export const PUBLIC_RENDER_PROFILE=Object.freeze({toneMapping:'neutral',exposure:1,environmentIntensity:.62,lights:'gallery'});

export const LIGHT_PRESETS = {
  studio: {
    label: '影棚',
    key: { color: 0xffffff, intensity: 2.2, pos: [2.6, 3.4, 2.2] },
    fill: { color: 0xdfe9f2, intensity: 0.55, pos: [-3.0, 1.6, 1.4] },
    rim: { color: 0xffe9d0, intensity: 1.1, pos: [-1.4, 2.2, -3.0] },
    hemi: 0.25,
  },
  cool: {
    label: '冷调',
    key: { color: 0xf2f7ff, intensity: 2.4, pos: [2.4, 3.6, 1.8] },
    fill: { color: 0x9fc0e0, intensity: 0.7, pos: [-2.6, 1.4, 1.8] },
    rim: { color: 0xbcd8ff, intensity: 1.3, pos: [-1.2, 2.6, -2.8] },
    hemi: 0.28,
  },
  warm: {
    label: '暖调',
    key: { color: 0xffeed6, intensity: 2.3, pos: [2.2, 3.2, 2.6] },
    fill: { color: 0xe6cdae, intensity: 0.6, pos: [-2.8, 1.5, 1.2] },
    rim: { color: 0xffc98a, intensity: 1.2, pos: [-1.6, 2.0, -2.6] },
    hemi: 0.3,
  },
  // 美术馆布光：主光略高偏前（塑形），补光压低（保暗部层次），
  // 轮廓光用暖金（与香槟金品牌色同源）把主体从暗背景里剥离出来。
  gallery: {
    label: '展厅',
    key: { color: 0xfff2e2, intensity: 1.92, pos: [2.8, 3.4, 3.2] },
    fill: { color: 0xd9e7ff, intensity: 0.52, pos: [2.2, 1.2, -3.6] },
    rim: { color: 0xffdfaf, intensity: 2.05, pos: [-3.6, 2.6, -1.8] },
    hemi: 0.18,
  },
  dramatic: {
    label: '戏剧',
    key: { color: 0xffffff, intensity: 3.2, pos: [3.2, 2.6, 1.2] },
    fill: { color: 0x4a5a72, intensity: 0.22, pos: [-2.8, 1.2, 1.6] },
    rim: { color: 0xffd9a8, intensity: 1.9, pos: [-1.0, 3.0, -3.2] },
    hemi: 0.1,
  },
};

const DEG=Math.PI/180,RAD=180/Math.PI;
export const direction=(azimuth,elevation)=>{
  const a=azimuth*DEG,e=elevation*DEG;
  return [Math.cos(a)*Math.cos(e),Math.sin(e),-Math.sin(a)*Math.cos(e)];
};

export function lightingFor(mode,entry){
  const preset=LIGHT_PRESETS[mode] || LIGHT_PRESETS.studio;
  const profile=(entry?.study || entry)?.display;
  if(mode!=='gallery'||!profile)return preset;
  const {key,fill,rim,shade}=profile;
  const lamp=([a,e,intensity],color)=>({intensity,color,pos:direction(a,e)});
  return {label:preset.label,key:lamp(key,0xfff5ea),fill:lamp(fill,0xf2e5ce),
    rim:lamp(rim,0xd1e5ff),hemi:shade[0],shadowOpacity:shade[1],contactAO:shade[2]};
}

export const bearings=[['key','azimuth','elevation'],['fill','fillAzimuth','fillElevation'],['rim','rimAzimuth','rimElevation']];

export function anglesOf(preset){
  const aim={};
  for(const [lamp,a,e] of bearings){
    const [x,y,z]=preset[lamp].pos;
    aim[a]=Math.atan2(-z,x)*RAD;
    aim[e]=Math.atan2(y,Math.hypot(x,z))*RAD;
  }
  return aim;
}
