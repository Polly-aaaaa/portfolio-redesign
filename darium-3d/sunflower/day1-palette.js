import { colorDisp, ROSE_GLOW } from './shared/rose/rose_color.js?v=tender134';
import { h01 } from './shared/rose/rose_runtime.js';

const ramp=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const reachAt=(step,reach)=>step>=1 ? 1 : ramp(1-1.05*step,1.35-1.05*step,reach);
export const sunflowerRayExposure=.60;

export function sunflowerPetalRow(mesh) {
  const name=(mesh.name+' '+mesh.parent?.name).toLowerCase();
  if(name.includes('golden_fringe')) return .19;
  if(name.includes('ruffled_collar')) return .43;
  if(name.includes('irregular_middle')) return .68;
  return .94;
}

const petalGLSL=`
varying vec4 vSunflowerDay1;
uniform vec3 uSunCore,uSunBody,uSunOuter,uSunOuter2,uSunRim,uSunRim2;
uniform float uSunUseRim2,uSunCoreSpan,uSunDayStep,uSunRow,uSunRimWidth,uSunAsym,uSunEdgeShift,uSunDirection;
uniform float uSunHue;
vec3 sunDayHue(vec3 c,float shift) {
  vec4 K=vec4(0.,-1./3.,2./3.,-1.);
  vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
  vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
  float spread=q.x-min(q.w,q.y);
  vec3 hsv=vec3(abs(q.z+(q.w-q.y)/(6.*spread+1e-8)),spread/(q.x+1e-8),q.x);
  hsv.x=fract(hsv.x+shift);
  vec3 band=abs(fract(hsv.xxx+vec3(1.,2./3.,1./3.))*6.-3.);
  return hsv.z*mix(vec3(1.),clamp(band-1.,0.,1.),hsv.y);
}
float sunDayReach(float reach) {
  return uSunDayStep>=1. ? 1. : smoothstep(1.-1.05*uSunDayStep,1.35-1.05*uSunDayStep,reach);
}
vec3 sunDayPetal(vec3 base) {
  if(uSunDayStep<=0.) return base;
  float vv=vSunflowerDay1.y, au=vSunflowerDay1.x;
  vec2 radial=vSunflowerDay1.zw;
  float side=dot(radial,vec2(cos(uSunDirection),sin(uSunDirection)))/max(length(radial),1e-6);
  float rho=clamp(uSunRow*(.62+.38*vv)+.12*vv+uSunAsym*side+uSunEdgeShift,0.,1.);
  vec3 outer=mix(uSunOuter,uSunOuter2,smoothstep(.3,1.,au));
  vec3 color=rho<uSunCoreSpan ? mix(uSunCore,uSunBody,smoothstep(0.,uSunCoreSpan,rho))
    : mix(uSunBody,outer,smoothstep(uSunCoreSpan,.95,rho));
  float edge=max(smoothstep(1.-.22*uSunRimWidth,1.,au),smoothstep(1.-.14*uSunRimWidth,1.,vv))*smoothstep(.15,.6,uSunRow);
  color=mix(color,mix(uSunRim,uSunRim2,uSunUseRim2),.85*edge);
  // Keep the rose's pigment response and the sunflower's authored amber-to-light relief.
  float tissueValue=max(base.r,max(base.g,base.b))/${sunflowerRayExposure};
  vec3 pigment=sunDayHue(color,uSunHue)*vec3(${ROSE_GLOW.petal.darken.join(',')})*tissueValue;
  return mix(base,pigment,sunDayReach(max(rho,edge)));
}
`;

export function createSunflowerDay1(THREE, definitions) {
  const number=value=>({value}), vector=()=>({value:new THREE.Color()});
  const uniforms={
    uSunCore:vector(),uSunBody:vector(),uSunOuter:vector(),uSunOuter2:vector(),uSunRim:vector(),uSunRim2:vector(),
    uSunCoreSpan:number(.45),uSunDayStep:number(0),
    uSunRimWidth:number(1),uSunAsym:number(0),uSunEdgeShift:number(0),uSunDirection:number(0),
  };
  const leaf={uSunLeaf:vector(),uSunLeafStrength:number(0)};
  const petals=[];
  function update(key,step,seed,dormant) {
    const palette=definitions[key];
    const strength=palette ? [.3,.65,1][step-1]*(dormant ? .25 : 1) : 0;
    uniforms.uSunDayStep.value=strength;
    leaf.uSunLeafStrength.value=.56*strength;
    if(!palette) return;
    for(const [suffix,name] of Object.entries({Core:'core',Body:'body',Outer:'outer',Outer2:'outer2',Rim:'rim',Rim2:'rim2'})) {
      uniforms['uSun'+suffix].value.set(palette[name]||palette.rim);
    }
    uniforms.uSunCoreSpan.value=palette.core_span??.45;
    leaf.uSunLeaf.value.set(palette.leaf);
    const dispersion=colorDisp(seed||null);
    uniforms.uSunRimWidth.value=dispersion.rim_w;
    uniforms.uSunEdgeShift.value=dispersion.edge_shift;
    uniforms.uSunAsym.value=dispersion.asym;
    uniforms.uSunDirection.value=dispersion.cold_dir;
    for(const {uSunHue,uSunUseRim2,id} of petals) {
      uSunHue.value=(-14+28*h01(seed||null,'hue:'+id))/360;
      uSunUseRim2.value=Number(Boolean(palette.rim2)&&h01(seed||null,'rim:'+id)<.5);
    }
  }

  function petal(row,id) {
    const uSunHue=number(0),uSunUseRim2=number(0);
    petals.push({uSunHue,uSunUseRim2,id});
    const uSunRow=number(row);
    return shader=>{
      Object.assign(shader.uniforms,uniforms,{uSunHue,uSunRow,uSunUseRim2});
      shader.vertexShader='varying vec4 vSunflowerDay1;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vSunflowerDay1=vec4(abs(uv.x-.5)*2.,1.-uv.y,position.x,-position.z);`);
      shader.fragmentShader=petalGLSL+shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb=sunDayPetal(diffuseColor.rgb);');
    };
  }

  function tissue(material,disk=false) {
    const before=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+(disk?'-day1-disk':'-day1-leaf');
    material.onBeforeCompile=(shader,renderer)=>{
      before(shader,renderer);
      if(disk) {
        Object.assign(shader.uniforms,{uSunCore:uniforms.uSunCore,uSunDayStep:uniforms.uSunDayStep});
        shader.fragmentShader='uniform vec3 uSunCore; uniform float uSunDayStep;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          // The disk has baked vertex tones for individual florets, including very dark seeds.
          float floretTone=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
          float coreT=uSunDayStep>=1. ? 1. : smoothstep(1.-1.05*uSunDayStep,1.35-1.05*uSunDayStep,.18);
          vec3 coreTint=uSunCore/max(max(uSunCore.r,uSunCore.g),max(uSunCore.b,1e-6));
          diffuseColor.rgb=mix(diffuseColor.rgb,coreTint*floretTone,coreT);`);
      } else {
        Object.assign(shader.uniforms,leaf);
        shader.fragmentShader='uniform vec3 uSunLeaf; uniform float uSunLeafStrength;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          float leafV=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));
          float tintV=max(uSunLeaf.r,max(uSunLeaf.g,uSunLeaf.b));
          vec3 tinted=tintV>0. ? uSunLeaf*(leafV/tintV) : diffuseColor.rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,tinted,uSunLeafStrength);`);
      }
    };
  }

  return {update,petal,tissue,definitions, review:()=>({
    step:uniforms.uSunDayStep.value,
    zones:['Core','Body','Outer','Outer2','Rim'].map(name=>uniforms['uSun'+name].value.getHexString()),
    reach:[.16,.50,.95].map(r=>uniforms.uSunDayStep.value ? reachAt(uniforms.uSunDayStep.value,r) : 0),
    leaf:leaf.uSunLeafStrength.value
  })};
}
