import { ShaderChunk } from 'three';

const tintByLeaf=[.99,1.03,.97,1.01,.95];
const upperTint=[.244,.367,.352];
const lowerTint=[.32,.427,.407];
const baseTissue=[.75,.84,.83];
const tipTissue=[1.02,1.04,1.01];

// Keep the body's diffuse skylight steady. The curved shoulders carry the moving reflection.
const leafEnvironmentShader='float leafReflectionTravel = 0.0;\n'+ShaderChunk.envmap_physical_pars_fragment
  .replace('envMapRotation * worldNormal','worldNormal')
  .replace('envMapRotation * reflectVec','normalize(mix(reflectVec,envMapRotation*reflectVec,leafReflectionTravel))');

const leafTransmission=ShaderChunk.transmission_fragment
  .replace('material.transmission = transmission;',`
    float leafClear=clamp(.74+.26*leafMargin+.09*leafSatin+.16*leafPatch-.29*leafPrimary,0.0,1.0);
    material.transmission=transmission*leafClear*(1.0-uLeafTissue*(.38+.16*leafMatteVein));`)
  .replace('material.thickness = thickness;',`
    material.thickness=thickness*(1.25-.68*leafMargin+.17*leafPrimary);`)
  .replace('vec3 n = inverseTransformDirection( normal, viewMatrix );',
    'vec3 n = inverseTransformDirection( leafOpticalNormal, viewMatrix );');

function setLeafOptics(material,underside,environment) {
  material.roughness=underside ? .77 : .60;
  material.specularIntensity=underside ? .14 : .26;
  material.specularColor.set(underside ? '#e7e9df' : '#d9ebf2');
  material.envMap=environment;
  material.envMapIntensity=underside ? .36 : .53;
  material.clearcoat=underside ? .034 : .19;
  material.clearcoatRoughness=underside ? .45 : .25;
}

export function createBudLeafMaterial(THREE,specimen,leafTissue,environment,glideFinish) {
  const pigment=new THREE.Color(0,0,0);
  let samples=0;
  // Sample expanded, upper blade tissue, leaving the pale rim and the midrib out.
  specimen.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.material?.name?.startsWith('Leaves · smoky')) return;
    const {color,uv}=mesh.geometry.attributes;
    if(!color||!uv) return;
    const slot=/Leaf[_ ]([1-5])/.exec(mesh.name+' '+mesh.parent?.name)?.[1];
    const brightness=tintByLeaf[Number(slot)-1]??1;
    for(let i=0;i<color.count;i++) {
      const side=Math.abs(uv.getX(i)-.5),along=1-uv.getY(i);
      if(side<.055||side>.29||along<.28||along>.70) continue;
      const t=THREE.MathUtils.smoothstep(along,.04,.60);
      pigment.r+=color.getX(i)*upperTint[0]*brightness*THREE.MathUtils.lerp(baseTissue[0],tipTissue[0],t);
      pigment.g+=color.getY(i)*upperTint[1]*brightness*THREE.MathUtils.lerp(baseTissue[1],tipTissue[1],t);
      pigment.b+=color.getZ(i)*upperTint[2]*brightness*THREE.MathUtils.lerp(baseTissue[2],tipTissue[2],t);
      samples++;
    }
  });
  if(!samples) throw Error('Не найден оттенок основной листвы');
  pigment.multiplyScalar(1/samples);
  const material=new THREE.MeshPhysicalMaterial({
    name:'Sunflower bud foliage',color:pigment,side:THREE.DoubleSide,
  });
  setLeafOptics(material,false,environment);
  material.customProgramCacheKey=()=> 'sunflower-bud-leaf-tissue';
  material.onBeforeCompile=shader=>{
    shader.uniforms.uBudLeafTissue=leafTissue;
    shader.uniforms.uSunGlide=glideFinish;
    shader.fragmentShader='uniform float uBudLeafTissue,uSunGlide;\n'+
      shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',leafEnvironmentShader)
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        leafReflectionTravel=.80;
        material.roughness=min(1.0,material.roughness+.049*uBudLeafTissue);
        #ifdef USE_CLEARCOAT
          material.clearcoat *= .77*(1.0-.32*uBudLeafTissue);
          material.clearcoatRoughness=min(1.0,material.clearcoatRoughness+.044+.06*uBudLeafTissue);
          material.clearcoat+=.14*uSunGlide;
          material.clearcoatRoughness=mix(material.clearcoatRoughness,min(.36+geometryRoughness,1.0),uSunGlide);
        #endif
      `);
  };
  return material;
}

export function finishSunflowerLeaf(material,{underside,slot,leafTissue,detail,veins,optimismVeins,environment,leafLights}) {
  const index=Number(slot)-1;
  const tone=tintByLeaf[index]??1;
  material.color.setRGB(...(underside?lowerTint:upperTint)).multiplyScalar(tone);
  setLeafOptics(material,underside,environment);
  material.transmission=underside ? .57 : .71;
  material.thickness=underside ? .046 : .060;
  material.ior=1.5;
  material.attenuationColor.set('#527e80');
  material.attenuationDistance=.42;
  material.roughness=underside ? .40 : .30;
  material.specularIntensity=underside ? .36 : .49;
  material.clearcoat=underside ? .037 : .080;
  material.clearcoatRoughness=underside ? .36 : .268;
  const before=material.onBeforeCompile.bind(material);
  const face=underside?'underside':'upper';
  material.customProgramCacheKey=()=>`sunflower-leaf-organic-venation-${face}`;
  material.onBeforeCompile=(shader,renderer)=>{
    before(shader,renderer);
    shader.uniforms.uLeafWindUp={value:material.userData.leafWindUp};
    shader.uniforms.uLeafTissue=leafTissue;
    Object.assign(shader.uniforms,leafLights);
    shader.uniforms.uLeafSeed={value:index*23.41};
    shader.uniforms.uLeafDetail={value:detail};
    shader.uniforms.uLeafVeins={value:veins};
    shader.uniforms.uLeafOptimismVeins={value:optimismVeins};
    shader.uniforms.uLeafVeinTile={value:new Float32Array([index%3,1-Math.floor(index/3)])};
    shader.vertexShader='varying vec2 vDariumLeafUV; attribute vec3 leafWindSlope; uniform vec3 uLeafWindUp;\n'+
      shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n vDariumLeafUV=uv;')
        .replace('#include <morphnormal_vertex>',`#include <morphnormal_vertex>
          objectNormal -= leafWindSlope*dot(uLeafWindUp,objectNormal);
        `);
    shader.fragmentShader=`varying vec2 vDariumLeafUV;
      uniform float uLeafTissue,uLeafSeed,uSunGlide,uLeafGlidePhase,uLeafGlideAmount;
      uniform sampler2D uLeafDetail,uLeafVeins,uLeafOptimismVeins;
      uniform vec2 uLeafVeinTile;
      uniform vec2 uLeafLightPower;
      uniform vec3 uLeafRimPosition,uLeafFillPosition;
      float sunflowerLeafGrain(vec2 p){
        vec2 cell=floor(p),f=fract(p);
        f=f*f*(3.0-2.0*f);
        vec4 phase=dot(cell,vec2(127.1,311.7))+vec4(0.0,127.1,311.7,438.8)+uLeafSeed;
        vec4 n=fract(sin(phase)*43758.5453);
        return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y)-.5;
      }
    `+shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',leafEnvironmentShader).replace(
      '#include <color_fragment>',`#include <color_fragment>
        vec2 leafUV=vec2(vDariumLeafUV.x,1.0-vDariumLeafUV.y);
        float leafSide=leafUV.x*2.0-1.0;
        float leafAcross=abs(leafSide);
        float leafAlong=clamp(leafUV.y,0.0,1.0);
        float leafTissue=sin(3.14159*leafAlong);
        float leafMargin=smoothstep(.77,1.0,leafAcross);
        float leafShoulder=smoothstep(.14,.40,leafAcross)*(1.0-smoothstep(.58,.92,leafAcross));
        float leafSatin=leafShoulder*smoothstep(.13,.38,leafAlong)*(1.0-.32*smoothstep(.76,.98,leafAlong));
        ${underside?'':`
          // Keep the sharper reflection on the shoulder of the curved blade.
          float leafGlintPath=.46+.052*sin(6.283185*leafAlong+uLeafSeed)+.024*leafSide;
          float leafGlint=(1.0-smoothstep(.07,.26,abs(leafAcross-leafGlintPath)))
            *smoothstep(.12,.36,leafAlong)*(1.0-smoothstep(.76,.96,leafAlong));
        `}
        // The baked ribs follow each modeled leaf. The photo channels add finer veins and relief.
        vec2 ribUV=vDariumLeafUV;
        float ribBend=smoothstep(.08,.63,leafAcross)*leafTissue;
        ribUV.y+=ribBend*(.025*sin(leafSide*4.8+leafAlong*13.0+uLeafSeed)+.012*leafSide);
        // Five tiles, each with a five-texel gutter to keep the mip levels separate.
        vec2 veinUV=(uLeafVeinTile+(5.0+246.0*clamp(ribUV,0.0,1.0))/256.0)/vec2(3.0,2.0);
        vec3 leafRibMap=texture2D(uLeafVeins,veinUV).rgb;
        if(uLeafTissue>0.0) {
          vec2 optimismUV=(uLeafVeinTile+(5.0+246.0*clamp(vDariumLeafUV,0.0,1.0))/256.0)/vec2(3.0,2.0);
          leafRibMap=texture2D(uLeafOptimismVeins,optimismUV).rgb;
        }
        float leafRibEnds=smoothstep(.018,.082,leafAlong)*(1.0-smoothstep(.92,.99,leafAlong));
        float leafRibs=smoothstep(.025,mix(.70,.43,uLeafTissue),leafRibMap.r)*leafRibEnds;
        float leafPrimary=smoothstep(mix(.095,.044,uLeafTissue),mix(.79,.45,uLeafTissue),leafRibMap.g);
        float leafRibShadow=leafRibMap.b*(1.0-leafPrimary);
        vec2 photoUV=vec2(.09,.16)+leafUV*vec2(.66,.64)
          +fract(uLeafSeed*vec2(.041,.057))*vec2(.15,.13);
        vec3 leafDetail=texture2D(uLeafDetail,photoUV).rgb;
        vec2 leafFootprint=fwidth(photoUV);
        float leafClose=1.0-smoothstep(.004,.023,max(leafFootprint.x,leafFootprint.y));
        float leafSecondary=leafRibs*(1.0-.90*leafPrimary)*mix(.58,1.0,1.0-smoothstep(.50,.89,leafAlong));
        float leafVein=max(leafPrimary,.64*leafSecondary);
        float leafFine=leafDetail.r*leafClose*leafTissue*(1.0-.65*leafMargin)*(1.0-.64*leafVein);
        float leafMatteBranch=uLeafTissue*leafSecondary;
        float leafMatteVein=max(uLeafTissue*leafPrimary,leafMatteBranch);
        float leafRelief=(leafDetail.g-.5)*leafClose;
        float leafPatch=.65*sunflowerLeafGrain(vec2(leafSide*3.4,leafAlong*4.6))+.7*(leafDetail.b-.5);
        vec3 leafBody=mix(vec3(${baseTissue.join(',')}),vec3(${tipTissue.join(',')}),smoothstep(.04,.60,leafAlong));
        float leafClearEdge=smoothstep(.29,.97,leafAcross);
        diffuseColor.rgb*=leafBody*mix(vec3(.83,.92,.94),vec3(1.09,1.23,1.31),leafClearEdge);
        diffuseColor.rgb*=1.0+leafPatch*vec3(.16,.13,.14)+.16*leafFine
          +mix(.38,.29,uLeafTissue)*leafSecondary-.11*leafRibShadow;
        float leafRibBase=1.0-smoothstep(.11,.79,leafAlong);
        vec3 leafRibTint=mix(vec3(1.73,1.48,1.03),vec3(2.17,1.79,.95),leafRibBase);
        diffuseColor.rgb*=mix(vec3(1.0),leafRibTint,leafPrimary*(1.0-.39*uLeafTissue));
        diffuseColor.rgb*=1.0+vec3(.45,.50,.30)*leafMatteBranch
          -.19*uLeafTissue*leafRibShadow;
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor-.064*leafSatin+.052*leafMargin
          +.052*leafPatch+.025*leafFine+uLeafTissue*.15+.08*leafMatteVein,.185,.84);
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 leafDx=dFdx(-vViewPosition),leafDy=dFdy(-vViewPosition);
        vec3 leafR1=cross(leafDy,normal),leafR2=cross(normal,leafDx);
        float leafDet=dot(leafDx,leafR1);
        // Shallow folds between ribs break the reflecting surface into curved sections.
        float leafFoldSpan=smoothstep(.10,.29,leafAlong)*(1.0-smoothstep(.76,.97,leafAlong));
        float leafFoldWidth=smoothstep(.10,.31,leafAcross)*(1.0-smoothstep(.72,.96,leafAcross));
        float leafFoldPhase=6.283185*(2.82*leafAlong-.29*leafAcross+.05*sin(4.1*leafSide+uLeafSeed));
        float leafFold=.0087*sin(leafFoldPhase)*leafFoldSpan*leafFoldWidth*(1.0-.30*uLeafTissue);
        float leafFoldBand=pow(.5+.5*cos(leafFoldPhase+.42),2.0)*leafFoldSpan*leafFoldWidth*(1.0-.53*uLeafTissue);
        // The glass follows the broad folds; minute phototexture stays at the surface.
        float leafShapeHeight=leafFold+.00054*leafPrimary+.00023*leafSecondary;
        float leafDetailHeight=.00054*leafPrimary+.00030*leafSecondary+.00030*leafFine
          +.00059*leafRelief+${underside?'.00048':'.00025'}*leafMatteBranch;
        vec3 leafShapeGrad=sign(leafDet)*(dFdx(leafShapeHeight)*leafR1+dFdy(leafShapeHeight)*leafR2);
        vec3 leafDetailGrad=sign(leafDet)*(dFdx(leafDetailHeight)*leafR1+dFdy(leafDetailHeight)*leafR2);
        vec3 leafBaseNormal=max(abs(leafDet),1e-8)*normal;
        vec3 leafOpticalNormal=normalize(leafBaseNormal-leafShapeGrad);
        normal=normalize(leafBaseNormal-leafShapeGrad-leafDetailGrad);
      `).replace('#include <clearcoat_normal_fragment_maps>',`#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
          clearcoatNormal=normalize(mix(clearcoatNormal,leafOpticalNormal,.57));
        #endif
      `).replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        leafReflectionTravel=(.08+.88*leafSatin)*(1.0-.55*leafPrimary);
        #ifdef USE_CLEARCOAT
          material.clearcoat *= (.24+.76*leafSatin)*(1.0-.50*uLeafTissue);
          material.clearcoatRoughness=clamp(material.clearcoatRoughness+.10*(1.0-leafSatin)
            +.035*leafFine+.12*uLeafTissue,.23,.68);
        #endif
        ${underside?'':`
          float leafGlintStrength=leafGlint*(1.0-.52*uLeafTissue);
          material.roughness=mix(material.roughness,min(.24+geometryRoughness,1.0),.55*leafGlintStrength);
          float leafSpecular=mix(.65,1.0,max(leafGlintStrength,.78*leafClearEdge));
          material.specularColor*=leafSpecular;
          material.specularF90*=leafSpecular;
          #ifdef USE_CLEARCOAT
            material.clearcoat*=mix(.31,1.28,leafGlintStrength);
            material.clearcoatRoughness=mix(material.clearcoatRoughness,
              min(.23+.05*leafFine+geometryRoughness,1.0),.74*leafGlintStrength);
          #endif
        `}
        // The thicker ribs scatter light and retain their outline inside the highlight.
        float leafRibSpecular=1.0-.46*leafPrimary-.12*leafSecondary-.19*leafMatteBranch;
        float leafSatinSpecular=leafRibSpecular*(1.0-.13*uLeafTissue);
        material.specularColor*=leafSatinSpecular;
        material.specularF90*=leafSatinSpecular;
        // Keep the stationary finish satin so it cannot read as a frozen glide.
        float stationaryFinish=1.0-uLeafGlideAmount;
        material.roughness=min(1.0,material.roughness+.24*stationaryFinish);
        material.specularColor*=1.0-.52*stationaryFinish;
        material.specularF90*=1.0-.52*stationaryFinish;
        #ifdef USE_CLEARCOAT
          material.clearcoat*=1.0-.50*leafPrimary-.18*leafMatteBranch;
          material.clearcoat*=1.0+.72*leafFoldBand;
          material.clearcoatRoughness=mix(material.clearcoatRoughness,
            min(.25+geometryRoughness,1.0),.47*leafFoldBand);
          float bladeGlide=uSunGlide*leafRibSpecular*(.22+.78*leafSatin);
          material.clearcoat+=${underside?'.15':'.32'}*bladeGlide;
          material.clearcoatRoughness=mix(material.clearcoatRoughness,min(.34+geometryRoughness,1.0),bladeGlide);
          material.clearcoat*=1.0-.52*stationaryFinish;
          material.clearcoatRoughness=min(1.0,material.clearcoatRoughness+.14*stationaryFinish);
        #endif
      `).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 leafView=normalize(vViewPosition);
        vec3 leafRimRay=(viewMatrix*vec4(uLeafRimPosition,1.0)).xyz+vViewPosition;
        vec3 leafRimDir=normalize(leafRimRay);
        float leafBack=smoothstep(-.13,.68,-dot(nonPerturbedNormal,leafRimDir));
        float leafGrazing=pow(1.0-clamp(abs(dot(normal,leafView)),0.0,1.0),1.8);
        float leafTip=smoothstep(.77,.98,leafAlong);
        float leafThin=max(leafMargin,.46*leafTip)*smoothstep(.045,.20,leafAlong)*(1.0-.62*leafVein);
        float leafRimFalloff=min(1.26,25.0/max(dot(leafRimRay,leafRimRay),1.0));
        float leafScatter=.46*uLeafLightPower.x*leafRimFalloff*leafBack*leafThin*(.68+1.36*leafGrazing);
        vec3 leafTransmitted=diffuseColor.rgb*vec3(.42,1.22,1.72)+vec3(.008,.022,.037);
        totalEmissiveRadiance+=leafTransmitted*leafScatter;
        // Confine the silver-blue glint to lit sections of the thin silhouette.
        float leafEdge=smoothstep(.81,.991,leafAcross)*smoothstep(.10,.28,leafAlong);
        vec3 leafHalf=leafRimDir+leafView;
        leafHalf*=inversesqrt(max(dot(leafHalf,leafHalf),.00001));
        float leafEdgeCatch=smoothstep(-.07,.82,dot(normal,leafHalf));
        totalEmissiveRadiance+=uLeafLightPower.x*leafRimFalloff*leafEdge*leafEdgeCatch*
          (.37+.86*leafGrazing)*vec3(.035,.082,.134);

        vec3 leafFillRay=(viewMatrix*vec4(uLeafFillPosition,1.0)).xyz+vViewPosition;
        vec3 leafFillDir=normalize(leafFillRay);
        float leafAmberFacing=smoothstep(-.10,.70,dot(normal,leafFillDir));
        float leafAmber=uLeafLightPower.y*leafAmberFacing*min(1.22,23.0/max(dot(leafFillRay,leafFillRay),1.0));
        vec3 leafFillHalf=leafFillDir+leafView;
        leafFillHalf*=inversesqrt(max(dot(leafFillHalf,leafFillHalf),.00001));
        float leafFillAlignment=max(0.0,dot(normal,leafFillHalf));
        // A broad reflected strip crosses the curved blade as the light moves.
        // The base material still catches the stationary studio lights when glide is off.
        float sweepCenter=.50+.26*sin(uLeafGlidePhase+.043*uLeafSeed)
          +.15*leafSide+.055*leafSide*leafSide+.06*(leafFillAlignment-.5);
        float sweepOffset=(leafAlong-sweepCenter)/.125;
        float leafStrip=exp(-sweepOffset*sweepOffset)*(.50+.50*leafTissue)
          *(1.0-.60*leafPrimary-.23*leafSecondary)*(1.0-.32*leafMargin);
        float stripLight=min(1.25,.65*uLeafLightPower.x*leafRimFalloff+.35*uLeafLightPower.y);
        float stripFacing=.40+.60*abs(dot(leafOpticalNormal,leafView));
        vec3 leafGlideReflection=vec3(.36,.47,.50)*${underside?'.60':'1.0'}*stripLight
          *stripFacing*leafStrip*uLeafGlideAmount;
        float leafAmberGlint=.29*smoothstep(.36,.80,leafFillAlignment)+.71*pow(leafFillAlignment,11.0);
        // A narrow amber reflection follows the existing rib mask and the warm light.
        vec3 leafGold=mix(vec3(.81,.49,.16),vec3(.98,.53,.11),leafRibBase);
        float leafGoldCore=pow(leafPrimary,1.35);
        float leafGoldBody=(.022+.021*leafRibBase)*leafPrimary;
        float leafGoldFlash=leafAmber*(.045+.17*leafAmberGlint)*leafGoldCore*(.62+.38*leafRibBase);
        float leafGoldBranches=(.010+.022*leafAmber*(.28+.72*leafAmberGlint))*leafSecondary;
        totalEmissiveRadiance+=leafGold*((leafGoldBody+leafGoldFlash)*(1.0-.40*uLeafTissue)
          +leafGoldBranches*(1.0-.71*uLeafTissue));
        totalEmissiveRadiance+=vec3(.31,.42,.23)*leafMatteVein*(.018+.021*leafAmber);
      `).replace('#include <transmission_fragment>',leafTransmission)
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',`
        totalSpecular+=leafGlideReflection;
        vec3 leafReflection=totalSpecular;
        #ifdef USE_CLEARCOAT
          leafReflection+=(clearcoatSpecularDirect+clearcoatSpecularIndirect)*material.clearcoat;
        #endif
        float leafReflectionPeak=max(max(leafReflection.r,leafReflection.g),leafReflection.b);
        float leafReflectionGain=1.0/(1.0+1.85*max(0.0,leafReflectionPeak-.40));
        totalSpecular*=leafReflectionGain;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect*=leafReflectionGain;
          clearcoatSpecularIndirect*=leafReflectionGain;
        #endif
        vec3 outgoingLight=totalDiffuse+totalSpecular+totalEmissiveRadiance;
      `);
  };
}

export function installSunflowerFoliage(specimen, update) {
  const surfaces=scene=>new Map(scene.children.flatMap(node=>{
    const surface=/^Leaf[_ ]([1-5]).*(serrated[_ ]blade|branching[_ ]veins)/.exec(node.name);
    return surface ? [[surface[1]+':'+surface[2].replaceAll(' ','_'),node]] : [];
  }));
  const previous=surfaces(specimen),revised=surfaces(update);
  if(previous.size!==10 || revised.size!==10 ||
      [...revised.keys()].some(key=>!previous.has(key))) {
    throw Error('Не найдены пластинки и прожилки пяти листьев подсолнуха');
  }
  for(const [key,surface] of revised) {
    specimen.remove(previous.get(key));
    specimen.add(surface);
  }
}
