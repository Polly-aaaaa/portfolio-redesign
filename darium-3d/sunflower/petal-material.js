export function finishPetalMaterial(THREE,material,{softTissue=false,day1,row=.94,id=material.name,budShadow={value:0},glideFinish={value:0}}={}) {
  const charisma={value:0};
  const wine={value:new THREE.Color('#67102b')};
  const tissue=softTissue ? `
        float grainPhase=petalWidth*84.0+1.65*sin(petalLength*6.8+petalWidth*2.2);
        float grainVisibility=1.0-smoothstep(.45,2.9,fwidth(grainPhase));
        float strands=(.65*sin(grainPhase)+.35*sin(1.56*grainPhase+.8))*grainVisibility;
        float fiberEnvelope=sin(3.14159*petalLength);
        vec3 rootPigment=mix(vec3(.87,.67,.47),vec3(1.02,1.0,.96),smoothstep(.02,.49,petalLength));
        diffuseColor.rgb*=rootPigment*(1.0+.070*strands*fiberEnvelope+.024*sin(petalWidth*22.0+petalLength*2.0));
  ` : '';
  const satin=softTissue ? `
    #ifdef USE_CLEARCOAT
      float foldSheen=(1.0-smoothstep(.13,.57,petalEdge))*smoothstep(.13,.49,petalLength);
      material.clearcoat*=.35+.65*foldSheen;
    #endif
  ` : `
    #ifdef USE_CLEARCOAT
      float foldShoulder=smoothstep(.09,.32,petalEdge)*(1.0-smoothstep(.61,.97,petalEdge));
      float nearTip=smoothstep(.62,.96,petalLength);
      float sheen=foldShoulder*smoothstep(.20,.71,petalLength);
      material.clearcoat *= .27 + .67*sheen + .14*nearTip;
      material.clearcoatRoughness=clamp(material.clearcoatRoughness+.13*(1.0-sheen),.26,.53);
      float foldGlide=uSunGlide*sheen;
      material.clearcoat=mix(material.clearcoat,.46,foldGlide);
      material.clearcoatRoughness=mix(material.clearcoatRoughness,min(.34+geometryRoughness,1.0),foldGlide);
    #endif
  `;
  const colorize=day1?.petal(row,id);
  material.onBeforeCompile=shader=>{
    shader.uniforms.sunflowerCharisma=charisma;
    shader.uniforms.sunflowerWine=wine;
    shader.uniforms.sunflowerBudShadow=budShadow;
    shader.uniforms.uSunGlide=glideFinish;
    shader.vertexShader='varying vec2 vSunflowerPetalUv;\n'+shader.vertexShader.replace(
      '#include <uv_vertex>','#include <uv_vertex>\n vSunflowerPetalUv=uv;');
    shader.fragmentShader='varying vec2 vSunflowerPetalUv; uniform float sunflowerCharisma,sunflowerBudShadow,uSunGlide; uniform vec3 sunflowerWine;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float petalWidth=vSunflowerPetalUv.x*2.0-1.0;
        float petalEdge=abs(petalWidth);
        float petalLength=clamp(1.0-vSunflowerPetalUv.y,0.0,1.0);
        float petalTip=smoothstep(.20,.95,petalLength);
        float ribPhase=petalWidth*(25.0+7.0*petalLength)+.50*sin(petalLength*10.0);
        float ribVisibility=1.0-smoothstep(.65,2.3,fwidth(ribPhase));
        float rib=sin(ribPhase)*ribVisibility*sin(3.14159*petalLength);
        vec3 pigment=mix(vec3(.87,.68,.56),vec3(1.04,1.04,.98),petalTip);
        diffuseColor.rgb*=pigment*(.98+.032*rib+.035*smoothstep(.66,1.0,petalEdge)*petalTip);
        ${tissue}
        float charismaTip=1.07-.72*sunflowerCharisma;
        float tongue=.10*petalEdge+.04*sin(petalWidth*11.0);
        float sunflowerInk=smoothstep(charismaTip+tongue,charismaTip+tongue+.09,petalLength);
        float bronzeEdge=smoothstep(charismaTip+tongue-.045,charismaTip+tongue+.015,petalLength)*(1.0-sunflowerInk);
        float marked=step(.01,sunflowerCharisma);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.22,.046),bronzeEdge*.65*marked);
        diffuseColor.rgb=mix(diffuseColor.rgb,sunflowerWine,sunflowerInk*marked);
        vec3 packedTissue=mix(vec3(.62,.73,.56),vec3(.89,.90,.81),smoothstep(.68,.99,petalLength));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*packedTissue,sunflowerBudShadow);
      `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.11*(1.0-petalTip)+.025*rib,.30,.87);
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 petalDx=dFdx(-vViewPosition);
        vec3 petalDy=dFdy(-vViewPosition);
        vec3 petalR1=cross(petalDy,normal);
        vec3 petalR2=cross(normal,petalDx);
        float petalDet=dot(petalDx,petalR1);
        vec2 petalSlope=vec2(dFdx(rib),dFdy(rib))*.00065;
        vec3 petalGrad=sign(petalDet)*(petalSlope.x*petalR1+petalSlope.y*petalR2);
        normal=normalize(max(abs(petalDet),1e-7)*normal-petalGrad);
      `).replace('#include <clearcoat_normal_fragment_maps>',`#include <clearcoat_normal_fragment_maps>
        ${softTissue?'':`#ifdef USE_CLEARCOAT
          float foldHeight=.0025*petalTip*cos(3.14159*petalWidth);
          vec3 foldGrad=sign(petalDet)*(dFdx(foldHeight)*petalR1+dFdy(foldHeight)*petalR2);
          clearcoatNormal=normalize(max(abs(petalDet),1e-7)*clearcoatNormal-uSunGlide*foldGrad);
        #endif`}
      `).replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        ${satin}
      `);
    colorize?.(shader);
  };
  material.customProgramCacheKey=()=> softTissue ? 'sunflower-fallen-tissue-v2' : 'sunflower-petal-finish-v4';
  return charisma;
}

const floorShadowFragments={
  contact:`varying vec2 p;
    void main(){
      float r=dot(p,p);
      float shade=.12*exp(-r*3.8)*(1.0-smoothstep(.55,1.0,r));
      gl_FragColor=vec4(.009,.005,.004,shade);
    }`,
  footprint:`varying float lift;
    void main(){
      float gap=max(lift-.004,0.0);
      float touch=.24*(1.0-smoothstep(.0,.025,gap));
      float under=.11*exp(-gap/.056);
      gl_FragColor=vec4(.009,.004,.003,touch+under);
    }`,
};

export function createSunflowerFloorPetals(THREE, rays, supports, paletteMaterials, addPetalContact, day1) {
  const group=new THREE.Group();
  group.name='sunflower_fallen_petals';
  const materials=['#ce8a1d','#e3a832','#b8781b'].map(color=>{
    const material=new THREE.MeshPhysicalMaterial({
      color,roughness:.62,specularIntensity:.21,clearcoat:.048,clearcoatRoughness:.47,side:THREE.DoubleSide,
    });
    material.color.multiplyScalar(.74);
    finishPetalMaterial(THREE,material,{softTissue:true,day1,id:color});
    paletteMaterials.set(material,material.color.clone());
    return material;
  });
  // Follow the rose's floor composition, leaving the sunflower's socket and quartz clear.
  const poses=[
    [-.80,-.37,.82,.05,.06],[-.65,.21,.94,-.70,.11],[-.46,.43,.84,-.64,.10],
    [-.36,.94,.95,.56,.14],[-1.03,.47,.88,1.50,.11],[-.33,-.87,.80,-.65,.08],
    [.14,-1.05,.69,1.70,.07],[.40,1.03,.75,-.60,.075,0],[.85,.82,.66,.35,.09],
    [.01,.74,.79,1.20,.11],
    [-.82,.86,.69,-.91,.085,0],[-.12,1.24,.65,1.39,.07,1],
    [.40,1.19,.56,1.05,.075,0],[-1.10,-.11,.58,.94,.08,0],
    [-.18,-.47,.62,1.36,.09,0],
  ];
  for(const [i,[x,z,size,angle,tipLift,variant=i%rays.length]] of poses.entries()) {
    const ray=rays[variant];
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(ray.position,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(ray.uv,2));
    geometry.setIndex(ray.index);
    const {position,uv}=geometry.attributes;
    for(let j=0;j<position.count;j++) {
      const t=1-uv.getY(j);
      const u=uv.getX(j);
      const edge=Math.abs(2*u-1)**1.65;
      const wave=.018*edge*Math.sin(Math.PI*t)*Math.sin(Math.PI*2*((1.8+.16*(i%3))*t+.19*i+.22*u));
      const height=position.getY(j)*size*.58+.71*tipLift*t**3+.030*(1-t)**3+wave;
      position.setXYZ(j,position.getX(j)*size,height,position.getZ(j)*size);
    }
    geometry.computeBoundingBox();
    geometry.translate(0,-geometry.boundingBox.min.y,0);
    geometry.computeVertexNormals();
    const petal=new THREE.Mesh(geometry,materials[i%materials.length]);
    petal.name='sunflower_fallen_petal_'+i;
    petal.position.set(x,.004,z);
    petal.rotation.y=angle;
    petal.castShadow=true;
    petal.receiveShadow=true;
    const support=supports[i];
    if(support) {
      petal.position.fromArray(support.position);
      petal.quaternion.fromArray(support.rotation);
      petal.scale.setScalar(support.scale??1);
    }
    group.add(petal);
    petal.layers.enable(30);
    addPetalContact(THREE,group,petal);
    for(const [prefix,fragmentShader] of Object.entries(floorShadowFragments)) {
      const shadow=group.getObjectByName(prefix+'_'+petal.name);
      if(shadow) shadow.material.fragmentShader=fragmentShader;
    }
  }
  return group;
}
