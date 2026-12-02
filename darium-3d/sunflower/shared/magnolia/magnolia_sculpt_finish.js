import {ROSE_VEIN_GLSL} from './magnolia_petal_veins.js?v=blender135';
import {h01,seedVariation,petalVariation} from './magnolia_variation.js?v=blender135';
// A continuous dye gradient replaces the baked triangular gold mask.
// The five source palettes and their three strengths remain the color inputs.
// Deliberately graded pigment, independent of specular light and gene masks.
export const PETAL_PALETTES={"1":{"name":"Уверенность","root":"#FF7A3D","mid":"#E8476A","tip":"#2C6FE0","outer2":"#27C3C9","rim":"#E2309A","rim2":"#E2309A","coreSpan":0.45},"2":{"name":"Дружелюбие","root":"#FFC23F","mid":"#FF9466","tip":"#E8476A","outer2":"#F2607E","rim":"#FF6A55","rim2":"#FF6A55","coreSpan":0.45},"3":{"name":"Естественность","root":"#E8476A","mid":"#F59AB0","tip":"#8ED68C","outer2":"#B9E07A","rim":"#F0628F","rim2":"#F0628F","coreSpan":0.45},"4":{"name":"Живость","root":"#FFC233","mid":"#E8476A","tip":"#3550E0","outer2":"#4B7BF0","rim":"#FFC233","rim2":"#3550E0","coreSpan":0.45},"5":{"name":"Интерес к людям","root":"#9B6BFF","mid":"#BE95FF","tip":"#5FA6F2","outer2":"#86C8F8","rim":"#E8476A","rim2":"#E8476A","coreSpan":0.62}};
export const PETAL_TYPE_BASE={root:'#480f29',mid:'#a42f61',tip:'#d37d9e'};
export const DAY1_UNIFORM_KEYS=['uTypeRoot','uTypeMid','uTypeTip','uPetalOuter2','uPetalRim','uPaletteCoreSpan','uColorDistribution'];
export const PETAL_SURFACE_UNIFORM_KEYS=[...DAY1_UNIFORM_KEYS,'uPetalTissue','uPetalTissueStrength','uPetalVeinGold','uPetalVeinStrength'];
export function createDay1Uniforms(T){return {uPetalVeinGold:{value:new T.Color('#FFD24A')},uPetalVeinStrength:{value:1},uPetalTissue:{value:null},uPetalTissueStrength:{value:0},uTypeRoot:{value:new T.Color(PETAL_TYPE_BASE.root)},uTypeMid:{value:new T.Color(PETAL_TYPE_BASE.mid)},uTypeTip:{value:new T.Color(PETAL_TYPE_BASE.tip)},uPetalOuter2:{value:new T.Color()},uPetalRim:{value:new T.Color()},uPaletteCoreSpan:{value:.45},uColorDistribution:{value:new T.Vector4(0,0,.12,1)}};}
export function petalColorAngle(part){let x=0,z=0,n=0;for(let i=0;i<part.v.length/3;i++)if(part.uv[i*2+1]>.85*10000&&Math.abs(part.uv[i*2]/10000-.5)<.12){x+=part.v[i*3];z+=part.v[i*3+2];n++;}return n?Math.atan2(z,x):0;}
export function setDay1Palette(T,U,{palette,seed,name,angle=0,depth=1,tint='#ffffff'}){
 const P=PETAL_PALETTES[palette||2],s=seedVariation(seed),p=petalVariation(seed,name),colorTint=new T.Color(tint);
 const colors={uPetalRoot:P.root,uPetalMid:P.mid,uPetalTip:P.tip,uPetalOuter2:P.outer2,uPetalRim:h01(seed,'rim:'+name)<.5?P.rim2:P.rim,uTypeRoot:PETAL_TYPE_BASE.root,uTypeMid:PETAL_TYPE_BASE.mid,uTypeTip:PETAL_TYPE_BASE.tip};
 for(const [key,color] of Object.entries(colors))U[key].value.set(color).multiply(colorTint).offsetHSL((s.hue+p.hue)/360,s.saturation,0).multiplyScalar(s.pigment*p.pigment);
 U.uPetalRoot.value.multiplyScalar(1/depth);U.uTypeRoot.value.multiplyScalar(1/depth);U.uPaletteCoreSpan.value=P.coreSpan;
 U.uColorDistribution.value.set(Math.cos(angle+s.headTurn-2*Math.PI*h01(seed,'cold')), -.16+.32*h01(seed,'edge'), .04+.24*h01(seed,'asym'), .675+.70*h01(seed,'rimw'));
}
const smooth=(a,b,x)=>{const k=Math.max(0,Math.min(1,(x-a)/(b-a)));return k*k*(3-2*k);};
export function day1Coverage({row,u,v,side=0,shift=0,asym=.12,rimWidth=1,step}){const w=Math.abs(u-.5)*2,rho=Math.max(0,Math.min(1,row*(.62+.38*v)+.12*v+asym*side+shift)),edge=Math.max(smooth(1-.22*rimWidth,1,w),smooth(1-.14*rimWidth,1,v))*smooth(.15,.6,row),reach=Math.max(rho,edge);return step>=1?1:smooth(1-step*1.05,1-step*1.05+.35,reach);}
export const SCULPT_PIGMENT_GLSL=ROSE_VEIN_GLSL+`
uniform vec3 uPetalRoot,uPetalMid,uPetalTip,uPetalOuter2,uPetalRim,uTypeRoot,uTypeMid,uTypeTip;
uniform float uPaletteCoreSpan;
uniform vec4 uColorDistribution;
// Rose packed tissue: R fan veins, G relief, B mottling, A branching veins.
// Data texture only: it modulates pigment, never replaces the day-1 palette.
uniform sampler2D uPetalTissue;
uniform float uPetalTissueStrength,uPetalVeinStrength;
uniform vec3 uPetalVeinGold;
float magnoliaVeinMask=0.;
float magnoliaWarmVeins(vec2 uv){return magnoliaRoseVeins(uv,uColorDistribution.x*.15+uColorDistribution.y*.7)*uPetalVeinStrength;}
vec4 magnoliaPetalTissue(vec2 uv){return texture2D(uPetalTissue,clamp(vec2(uv.x,1.-uv.y),vec2(.001),vec2(.999)));}
vec3 sculptPetalPigment(vec2 uv,float strength,float row){
 float v=clamp(uv.y,0.,1.),w=abs(uv.x-.5)*2.;
 vec3 typeBody=mix(uTypeRoot,uTypeMid,smoothstep(.06,.86,v));
 typeBody=mix(typeBody,uTypeTip,smoothstep(.80,1.,v)*.48);
 // Rose day-1 logic: core/body/outer/rim, then spatial reach by step.
 float rho=clamp(row*(.62+.38*v)+.12*v+uColorDistribution.z*uColorDistribution.x+uColorDistribution.y,0.,1.);
 vec3 outer=mix(uPetalTip,uPetalOuter2,smoothstep(.3,1.,w));
 vec3 paletteBody=rho<uPaletteCoreSpan?mix(uPetalRoot,uPetalMid,smoothstep(0.,uPaletteCoreSpan,rho)):mix(uPetalMid,outer,smoothstep(uPaletteCoreSpan,.95,rho));
 float edge=max(smoothstep(1.-.22*uColorDistribution.w,1.,w),smoothstep(1.-.14*uColorDistribution.w,1.,v))*smoothstep(.15,.6,row);
 paletteBody=mix(paletteBody,uPetalRim,.85*edge);
 float reach=max(rho,edge),coverage=strength>=1.?1.:smoothstep(1.-strength*1.05,1.-strength*1.05+.35,reach);
 vec3 body=mix(typeBody,paletteBody,coverage);
 float fold=sin(v*3.14159265);
 body*=1.-.26*smoothstep(.48,1.,w)*fold;
 body*=1.-.055*fold*(.5+.5*sin(uv.x*19.+v*4.));
 body*=.90*(1.+.022*sin(v*7.+uv.x*9.));
 vec4 tissue=magnoliaPetalTissue(uv);
 vec2 footprint=fwidth(uv),spread=max(vec2(.002),footprint*.55);
 // Broaden the existing vein data by about one screen pixel, keeping it
 // legible on a phone rather than fading it at a 70–150 px petal width.
 vec4 wider=max(max(magnoliaPetalTissue(uv+vec2(spread.x,0.)),magnoliaPetalTissue(uv-vec2(spread.x,0.))),max(magnoliaPetalTissue(uv+vec2(0.,spread.y)),magnoliaPetalTissue(uv-vec2(0.,spread.y))));
 float branches=smoothstep(.012,.32,clamp((max(tissue.a,wider.a)-.5)*2.,0.,1.));
 float fan=smoothstep(.035,.50,max(tissue.r,wider.r));
 float mottling=clamp((tissue.b-.55)*1.05,-.12,.12);
 float detail=1.-smoothstep(.02,.05,max(footprint.x,footprint.y));
 float vein=(.025*fan+.10*branches)*detail*smoothstep(.025,.18,v);
 body*=1.+uPetalTissueStrength*(mottling-vein);
 // Same gold as Rose, only within its irregular vein network.
 magnoliaVeinMask=magnoliaWarmVeins(uv);
 float warmVein=magnoliaVeinMask*mix(.60,1.,row);
 float pigmentLight=max(.18,max(body.r,max(body.g,body.b)));
 body=mix(body,uPetalVeinGold*pigmentLight,warmVein*.26);
 return clamp(body,vec3(.001),vec3(1.));
}`;
export const SCULPT_MAP_FRAGMENT=`#ifdef USE_MAP
 vec4 petalSource=texture2D(map,vMapUv);
 vec3 pigment=sculptPetalPigment(vMapUv,uPaletteMix,uPetalRow);
 diffuseColor.rgb*=pigment*mix(.76,1.,uPetalRow);
 float coverage=texture2D(uProfessionalMask,vMapUv).r*uProfessionalOn;
 diffuseColor.rgb*=1.-.22*coverage;
 diffuseColor.a*=petalSource.a;
 #endif`;
export const SCULPT_VEIN_LIGHT_FRAGMENT=`
#ifdef USE_MAP
 float warmVeinLight=magnoliaVeinMask*mix(.60,1.,uPetalRow);
 // Static restrained glow as in Rose; no temporal twinkle or full-petal tint.
 totalEmissiveRadiance+=uPetalVeinGold*warmVeinLight*.045;
#endif
`;
export const SCULPT_ROUGHNESS_FRAGMENT=`
roughnessFactor=clamp(.23+.10*roughnessFactor,.27,.33);
#ifdef USE_MAP
 vec4 satinTissue=magnoliaPetalTissue(vMapUv);
 // Broad, bounded roughness variation: no noisy normal or emissive sparkle.
 float satinRelief=clamp((satinTissue.g-.37)*.18,-.035,.035);
 roughnessFactor=clamp(roughnessFactor+uPetalTissueStrength*satinRelief+.014*(.5+.5*sin(vMapUv.x*9.+vMapUv.y*4.)),.27,.36);
#endif
`;

// Thin free edges transmit more light than the thicker attachment and folds.
export const SCULPT_SURFACE_NORMAL_FRAGMENT=`
#ifdef USE_MAP
 vec2 tissueUV=vMapUv,tissueStep=max(vec2(.003),fwidth(tissueUV));
 float hx=magnoliaPetalTissue(tissueUV+vec2(tissueStep.x,0.)).g-magnoliaPetalTissue(tissueUV-vec2(tissueStep.x,0.)).g;
 float hy=magnoliaPetalTissue(tissueUV+vec2(0.,tissueStep.y)).g-magnoliaPetalTissue(tissueUV-vec2(0.,tissueStep.y)).g;
 vec2 du=dFdx(tissueUV),dv=dFdy(tissueUV);
 vec3 dp=dFdx(-vViewPosition),dq=dFdy(-vViewPosition);
 float uvDet=du.x*dv.y-du.y*dv.x;
 if(abs(uvDet)>1.e-10){
  vec3 tu=(dp*dv.y-dq*du.y)*sign(uvDet),tv=(dq*du.x-dp*dv.x)*sign(uvDet);
  tu-=normal*dot(normal,tu);tv-=normal*dot(normal,tv);
  vec2 relief=clamp(vec2(hx,hy)*.15,vec2(-.035),vec2(.035))*uPetalTissueStrength;
  vec3 offset=tu/max(length(tu),1.e-8)*relief.x+tv/max(length(tv),1.e-8)*relief.y;
  // At most ~3 degrees: preserves the broad travelling highlight.
  offset*=min(1.,.045/max(length(offset),1.e-8));
  normal=normalize(normal-offset);
  #ifdef USE_CLEARCOAT
   clearcoatNormal=normalize(clearcoatNormal-offset*.5);
  #endif
 }
#endif
`;

export const SCULPT_THICKNESS_FRAGMENT=`
#ifdef USE_TRANSMISSION
 #ifdef USE_MAP
 float tissueEdge=smoothstep(.35,1.,vMapUv.y);
 float tissueSide=smoothstep(.55,1.,abs(2.*vMapUv.x-1.));
 material.thickness*=mix(1.05,.38,max(tissueEdge,tissueSide*.75));
 #endif
#endif
`;

export function prepareSmoothNormals(g){
 const a=g.attributes.position,groups=new Map();
 for(let i=0;i<a.count;i++){const k=[a.getX(i),a.getY(i),a.getZ(i)].map(v=>Math.round(v*100000)).join(',');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);}
 const welded=[...groups.values()].filter(x=>x.length>1),original=g.computeVertexNormals;
 g.computeVertexNormals=function(){original.call(this);const N=this.attributes.normal;
  for(const ids of welded){let x=0,y=0,z=0;for(const i of ids){x+=N.getX(i);y+=N.getY(i);z+=N.getZ(i);}const length=Math.hypot(x,y,z)||1;for(const i of ids)N.setXYZ(i,x/length,y/length,z/length);}
  N.needsUpdate=true;return this;
 };return g;
}

export function applySculptLighting(T,renderer,scene,studio){
 renderer.shadowMap.type=T.VSMShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 const {key,rim,fill,front}=studio.lights,origin=studio.target;
 key.color.set('#e6f0ff');key.intensity=310;key.position.copy(origin).add(new T.Vector3(-3.8,7.2,3.8));key.target.position.copy(origin).add(new T.Vector3(0,2.8,0));key.angle=.50;
 key.shadow.mapSize.set(1024,1024);key.shadow.radius=5.5;key.shadow.blurSamples=12;key.shadow.bias=-.0005;key.shadow.normalBias=.018;
 rim.intensity=275;rim.color.set('#9ebfe0');studio.config.light.rim.intensity=275;
 fill.intensity=24;fill.color.set('#e2c4a6');front.intensity=28;front.color.set('#dfe8ff');scene.environmentIntensity=.75;studio.config.light.env=.75;
 const ambient=new T.HemisphereLight('#c5d4df','#41313e',.075);ambient.name='magnolia_soft_fill';scene.add(ambient);
}

export function sculptDomeOptions(base){return {
 rim:{...base.rim,k:.32},streak:{...base.streak,k:.13},glow:{...base.glow,k:1.35},reflect:{...base.reflect,k:.18},
 sparks:{...base.sparks,k:0},flare:{...base.flare,k:0},base:{...base.base,color:'#94602f',glintK:0,glowK:.28,sparkK:0}
};}

export function addPetalContact(T,floor,mesh){
 mesh.updateMatrix();const g=mesh.geometry,P=g.attributes.position;g.computeBoundingBox();const box=g.boundingBox.clone().applyMatrix4(mesh.matrix),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
 const gaussian=new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  vertexShader:'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 p;void main(){float r=dot(p,p);gl_FragColor=vec4(.009,.005,.004,.30*exp(-r*4.)*(1.-smoothstep(.6,1.,r)));}'
 });
 const shadow=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),gaussian);shadow.position.set(center.x,.0012,center.z);shadow.scale.set(size.x*.58,1,size.z*.58);shadow.name='contact_'+mesh.name;floor.add(shadow);
 const positions=[];
 for(let j=0;j<g.index.count;j+=3){const v=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(P,g.index.getX(j+k)).applyMatrix4(mesh.matrix));const n=new T.Vector3().crossVectors(v[1].clone().sub(v[0]),v[2].clone().sub(v[0]));if(n.y>1e-9)for(const p of v)positions.push(p.x,p.y,p.z);}
 const projected=new T.BufferGeometry();projected.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 const footprint=new T.Mesh(projected,new T.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
  vertexShader:'varying float lift;void main(){lift=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,.0018,position.z,1.);}',
  fragmentShader:'varying float lift;void main(){gl_FragColor=vec4(.009,.004,.003,.16*exp(-max(lift,0.)*18.));}'
 }));footprint.name='footprint_'+mesh.name;floor.add(footprint);
}

export function finishSceneComposition(T,floor){
 const artist=floor.userData.artist;
 if(artist){artist.crystal.envMapIntensity=.85;artist.crystal.roughness=.13;artist.crystal.clearcoat=.32;}
 floor.traverse(o=>{
  if(o.name.startsWith('smoky_crystal_')&&o.isMesh){
   o.material.roughness=.13;o.material.clearcoat=.32;o.material.clearcoatRoughness=.20;
   o.scale.y*=.9;o.updateMatrix();let low=Infinity;const P=o.geometry.attributes.position,p=new T.Vector3();for(let i=0;i<P.count;i++){p.fromBufferAttribute(P,i).applyMatrix4(o.matrix);low=Math.min(low,p.y);}o.position.y+=.002-low;o.updateMatrix();
  }
  if(o.name==='stem_metal_socket'&&o.material?.fragmentShader){o.scale.set(.76,.58,.76);o.material.fragmentShader=o.material.fragmentShader.replace('gl_FragColor = vec4(steel,1.);','gl_FragColor = vec4(steel*.78,1.);');o.material.needsUpdate=true;}
 });
}

export function matchingDetachedMaterial(T,source){
 const m=new T.MeshPhysicalMaterial({map:source.map,normalMap:source.normalMap,roughnessMap:source.roughnessMap,roughness:1,metalness:0,clearcoat:.26,clearcoatRoughness:.28,specularIntensity:.48,envMapIntensity:1.0,transmission:.07,thickness:.06,ior:1.44,attenuationColor:new T.Color('#edb0c2'),attenuationDistance:.45,anisotropy:0,anisotropyRotation:Math.PI*.5,sheen:.05,sheenColor:new T.Color('#f8cedc'),sheenRoughness:.52,side:T.DoubleSide});
 m.normalScale.copy(source.normalScale);const U=source.userData.roseU;
 m.onBeforeCompile=sh=>{
  for(const key of PETAL_SURFACE_UNIFORM_KEYS)sh.uniforms[key]=U[key];
  Object.assign(sh.uniforms,{uStyleRough:U.uStyleRough,uPetalRoot:U.uPetalRoot,uPetalMid:U.uPetalMid,uPetalTip:U.uPetalTip,uMagnoliaColorStep:U.uMagnoliaColorStep,uPaletteBase:U.uPaletteBase,uPaletteMix:U.uPaletteMix,uPeachBalance:U.uPeachBalance,uPetalRow:U.uPetalRow,uProfessionalMask:U.uProfessionalMask,uProfessionalOn:U.uProfessionalOn});
  sh.fragmentShader=SCULPT_PIGMENT_GLSL+'uniform sampler2D uPaletteBase,uProfessionalMask;uniform float uStyleRough,uPaletteMix,uPeachBalance,uPetalRow,uProfessionalOn,uMagnoliaColorStep;\n'+sh.fragmentShader;
  sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',SCULPT_MAP_FRAGMENT);
  sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+SCULPT_VEIN_LIGHT_FRAGMENT);
  sh.fragmentShader=sh.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>','#include <clearcoat_normal_fragment_maps>\n'+SCULPT_SURFACE_NORMAL_FRAGMENT);
  sh.fragmentShader=sh.fragmentShader.replace('#include <transmission_fragment>',T.ShaderChunk.transmission_fragment.replace('material.thickness = thickness;','material.thickness = thickness;\n'+SCULPT_THICKNESS_FRAGMENT));
  sh.fragmentShader=sh.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.indirectSpecular*=mix(vec3(.88),sqrt(max(diffuseColor.rgb,vec3(.001))),.12);reflectedLight.directSpecular*=.95;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=1.0;clearcoatSpecularDirect*=.95;\n#endif');
  sh.fragmentShader=sh.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+SCULPT_ROUGHNESS_FRAGMENT+'roughnessFactor*=uStyleRough;');
 };m.customProgramCacheKey=()=> 'magnolia-resting-blender135';return m;
}

export function settlePetalOnPile(T,mesh,placed){
 const grid=new Map(),cell=.055,key=(x,z)=>x+','+z;
 for(const other of placed){other.updateMatrix();const g=other.geometry,P=g.attributes.position;
  for(let j=0;j<g.index.count;j+=3){const tri=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(P,g.index.getX(j+k)).applyMatrix4(other.matrix));
   const [a,b,c]=tri,area=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);if(Math.abs(area)<1e-10)continue;
   const rec={a,b,c,area};for(let x=Math.floor(Math.min(a.x,b.x,c.x)/cell);x<=Math.floor(Math.max(a.x,b.x,c.x)/cell);x++)for(let z=Math.floor(Math.min(a.z,b.z,c.z)/cell);z<=Math.floor(Math.max(a.z,b.z,c.z)/cell);z++){const k=key(x,z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(rec);}
  }
 }
 mesh.updateMatrix();const P=mesh.geometry.attributes.position,p=new T.Vector3(),field=new Map(),step=.09;
 for(let i=0;i<P.count;i++){p.fromBufferAttribute(P,i).applyMatrix4(mesh.matrix);let lift=0;
  for(const {a,b,c,area} of grid.get(key(Math.floor(p.x/cell),Math.floor(p.z/cell)))||[]){
   const u=((p.x-a.x)*(c.z-a.z)-(p.z-a.z)*(c.x-a.x))/area,v=((b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x))/area;
   if(u>=0&&v>=0&&u+v<=1)lift=Math.max(lift,a.y+u*(b.y-a.y)+v*(c.y-a.y)+.003-p.y);
  }
  const k=key(Math.floor(p.x/step),Math.floor(p.z/step));field.set(k,Math.max(field.get(k)||0,lift));
 }
 let peak=0;
 // Support only the overlapping part; free ends keep resting on the base.
 // A shared horizontal displacement field retains the shell's tissue thickness.
 for(let i=0;i<P.count;i++){p.fromBufferAttribute(P,i).applyMatrix4(mesh.matrix);const gx=p.x/step,gz=p.z/step,x=Math.floor(gx),z=Math.floor(gz);let energy=0,weight=0;
  for(let dx=-3;dx<=3;dx++)for(let dz=-3;dz<=3;dz++){const qx=x+dx+.5-gx,qz=z+dz+.5-gz,w=Math.exp(-(qx*qx+qz*qz)*.45),height=field.get(key(x+dx,z+dz))||0;energy+=Math.pow(height,4)*w;weight+=w;}
  const lift=1.45*Math.pow(energy/Math.max(weight,1e-9),.25);
  P.setY(i,P.getY(i)+lift);peak=Math.max(peak,lift);
 }
 P.needsUpdate=true;mesh.geometry.computeVertexNormals();mesh.geometry.computeBoundingSphere();mesh.userData.settledLift=peak;mesh.updateMatrix();
}
