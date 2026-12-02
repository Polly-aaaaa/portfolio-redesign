import { FLOOR_PETALS } from './rose_floor_petals_artist.js?v=tissue108';
import {createPetalMaster} from './rose_petal_master.js?v=108';
import { PETAL_SHAPES } from './rose_petal_shapes.js?v=qa70';
import {createSmokyCut} from './rose_crystal_shape.js?v=109';
import {installCrystalOptics} from './rose_crystal_optics.js?v=amber2';

export function createDomeFloor(THREE, y, petalMaterial, flowerMaterial = null, { Reflector = null, lights = [], environment = null, useBaked = true, petalData = FLOOR_PETALS, omittedPetal = null, crystalInclusions = false, amberQuartz = false, waterfallFloor = false, darkBronze = false } = {}) {
  const group = new THREE.Group();
  group.name = 'rose_dome_floor';
  group.position.y = y;
  group.visible = false;

  // The flight texture and all of its optical parameters are inherited.
  // At rest, the alpha cutout writes depth and has no flight fade or flex.
  const time = { value: 0 };
  const bloomLight = { value: 0 };
  const bloomColor = { value: new THREE.Color() };
  group.userData.time = time;
  group.userData.bloomLight = bloomLight;
  group.userData.bloomColor = bloomColor;
  const patina = {color: {value: new THREE.Color()}, strength: {value: 0}};
  group.userData.surfacePatina = patina;
  const surface = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uBloomLight: bloomLight, uBloomColor: bloomColor, tDiffuse: { value: null },
      textureMatrix: { value: new THREE.Matrix4() }, uReflect: { value: 0 }, uWaterfallFloor: { value: waterfallFloor ? 1 : 0 },
      uPatinaColor: patina.color, uPatinaStrength: patina.strength,
      uBronzeGain: { value: darkBronze ? .48 : 1 } },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 reflectedUv;
      varying vec2 p;
      varying vec3 world;
      void main() {
        p = position.xy;
        reflectedUv = textureMatrix*vec4(position,1.);
        world = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform float uTime, uBloomLight;
      uniform vec3 uBloomColor;
      uniform sampler2D tDiffuse;
      uniform float uReflect, uWaterfallFloor, uBronzeGain;
      uniform vec3 uPatinaColor;
      uniform float uPatinaStrength;
      varying vec4 reflectedUv;
      varying vec2 p;
      varying vec3 world;
      void main() {
        vec2 q = p - vec2(.56,-.22);
        float r = length(q*vec2(1.,.88));
        float phase = 39.*r - uTime*1.7 + .78*sin(q.x*9. + q.y*8.) + .38*sin(q.x*18. - q.y*10.);
        float envelope = smoothstep(.06,.17,r)*(1.-smoothstep(.36,.87,r));
        vec3 N = normalize(vec3(.043*sin(phase)*envelope*q.x/max(r,.01), 1.,
                                -.043*sin(phase)*envelope*q.y/max(r,.01)));
        vec3 V = normalize(cameraPosition-world);
        vec3 R = reflect(-V,N);
        float rear = smoothstep(.15,1.38,p.y);
        float contact = smoothstep(1.40,1.67,length(p));
        float grain = sin(190.*p.y+1.4*sin(16.*p.x+9.*p.y)) * sin(131.*p.y+3.*p.x);
        vec3 bronze = mix(vec3(.032,.014,.008),vec3(.005,.007,.009),rear)*(1.-.28*uWaterfallFloor);
        float warm = exp(-pow(abs(p.x-.28)*2.7,2.)-pow(abs(p.y+.28)*1.35,2.));
        float satin = exp(-pow(abs(R.x+.12)*5.5,2.)-pow(abs(R.y-.28)*3.8,2.));
        bronze += vec3(.18,.085,.039)*(warm*.39*(1.-.68*uWaterfallFloor)
                  + satin*(.12+.003*grain)*(1.-rear)*(1.-.45*uWaterfallFloor));
        // Colour the body of the bronze before adding the rim glint and the reflected scene.
        const vec3 luma = vec3(.2126,.7152,.0722);
        vec3 oxideHue = uPatinaColor / max(dot(uPatinaColor,luma),.001);
        float bodyLight = dot(bronze,luma) + .048*(.76+.24*warm);
        float coverage = uPatinaStrength*(1.-.19*contact)*(.97+.016*grain);
        bronze = mix(bronze,oxideHue*bodyLight,coverage);
        float glint = exp(-pow(abs(R.x+.20)*7.,2.)-pow(abs(R.y-.26)*6.,2.));
        float arcs = smoothstep(.69,.97,cos(phase))*envelope
                   * smoothstep(-.30,.53,dot(q,vec2(.69,-.73))/max(r,.01))
                   * (.55+.45*sin(q.x*12.-q.y*7.+r*13.));
        bronze += vec3(.43,.29,.17)*arcs*glint*.28;
        bronze += vec3(.046,.062,.075)*exp(-pow((R.x-.47)*5.,2.)-pow((R.z+.36)*4.,2.));
        bronze *= .96+.025*sin(p.x*7.+sin(p.y*5.))+.002*grain;
        vec2 mirrorUv = reflectedUv.xy/max(reflectedUv.w,.0001);
        vec2 blur = vec2(.004,.006);
        vec3 reflected = texture2D(tDiffuse,mirrorUv).rgb*.36;
        reflected += texture2D(tDiffuse,mirrorUv+vec2(blur.x,0.)).rgb*.16;
        reflected += texture2D(tDiffuse,mirrorUv-vec2(blur.x,0.)).rgb*.16;
        reflected += texture2D(tDiffuse,mirrorUv+vec2(0.,blur.y)).rgb*.16;
        reflected += texture2D(tDiffuse,mirrorUv-vec2(0.,blur.y)).rgb*.16;
        bronze += reflected*vec3(.18,.14,.12)*uReflect;
        bronze *= 1.-contact*.55;
        bronze += vec3(.058,.031,.015)*contact*(1.-rear)*glint*(1.-.40*uWaterfallFloor);
        if (uWaterfallFloor > .5) {
          // The backdrop stays in screen space, while the amber reflection
          // follows the two largest stones as the camera orbits.
          vec2 floorXZ = vec2(p.x,-p.y);
          float across = dot(floorXZ,vec2(viewMatrix[0][0],viewMatrix[2][0]));
          float depth = dot(floorXZ,vec2(viewMatrix[0][2],viewMatrix[2][2]));
          float cool = smoothstep(.28,1.42,across)*(1.-.45*smoothstep(.02,1.20,depth));
          bronze = mix(bronze,bronze*vec3(.75,.94,1.)+vec3(.017,.034,.060),cool);
          vec2 amberUV = (p-vec2(.92,.57))*vec2(3.1,4.0);
          bronze += vec3(.065,.034,.013)*exp(-dot(amberUV,amberUV));
        }
        // The opening light lives on the bronze surface, beneath the objects.
        float pool = exp(-dot(p,p)*7.5);
        bronze = bronze*uBronzeGain + uBloomColor*uBloomLight*pool*(.36+.22*arcs);
        gl_FragColor = vec4(bronze, 1.);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
  const floorGeometry = new THREE.CircleGeometry(1.67, 96);
  const floor = Reflector
    ? new Reflector(floorGeometry, {textureWidth: 256, textureHeight: 256, multisample: 0, clipBias: .001})
    : new THREE.Mesh(floorGeometry, surface);
  if (Reflector) {
    const originalMaterial = floor.material;
    surface.uniforms.tDiffuse = originalMaterial.uniforms.tDiffuse;
    surface.uniforms.textureMatrix = originalMaterial.uniforms.textureMatrix;
    surface.uniforms.uReflect.value = 1;
    floor.material = surface;
    originalMaterial.dispose();
    // Only floor objects enter this capture; other reflectors never recurse.
    floor.camera.layers.set(30);
    for (const light of lights) light.layers.enable(30);
    const capture = floor.onBeforeRender;
    floor.onBeforeRender = function(renderer, scene, camera) {
      const clearColor = renderer.getClearColor(new THREE.Color());
      const clearAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      try { capture.call(this, renderer, scene, camera); }
      finally { renderer.setClearColor(clearColor, clearAlpha); }
    };
  }
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  // A real continuous lip connects the floor to the glass at every viewing angle.
  const goldLip = new THREE.Mesh(
    new THREE.TorusGeometry(1.65, .014, 12, 128),
    new THREE.MeshPhysicalMaterial({
      color: '#c38a47', metalness: 1, roughness: .24,
      clearcoat: .3, clearcoatRoughness: .18, envMapIntensity: 1.1,
    }),
  );
  goldLip.name = 'continuous_gold_floor_lip';
  goldLip.rotation.x = -Math.PI / 2;
  goldLip.position.y = .016;
  group.add(goldLip);
  const lipContact = new THREE.Mesh(
    new THREE.RingGeometry(1.60, 1.65, 128),
    new THREE.MeshBasicMaterial({color: '#25170c', transparent: true, opacity: .45, depthWrite: false}),
  );
  lipContact.rotation.x = -Math.PI / 2;
  lipContact.position.y = .0008;
  lipContact.name = 'gold_lip_contact';
  group.add(lipContact);

  const floorCenter = { value: new THREE.Vector3() };
  const sourceMaterial = flowerMaterial || petalMaterial;
  const resting = sourceMaterial.clone();
  resting.roughness = .48;
  resting.clearcoat = .005;
  resting.clearcoatRoughness = .40;
  resting.specularIntensity = .38;
  resting.transmission *= .25;
  resting.sheen = .20;
  const paletteSheen=new THREE.Color();
  const updatePalette=()=>{
    const U=flowerMaterial?.userData.roseU;
    if(!U)return;
    const type=U.uType?.value,outer=U.uOuter?.value;
    if(type){
      resting.sheenColor.fromArray(type);
      if(U.uHasPal?.value>.5&&outer)resting.sheenColor.lerp(paletteSheen.fromArray(outer),THREE.MathUtils.clamp(U.uStep.value,0,1));
    }
  };
  updatePalette();
  resting.sheenRoughness = .52;
  resting.anisotropy = .15;
  resting.anisotropyRotation = Math.PI*.5;
  resting.normalMap = null;
  resting.bumpMap = null;
  resting.bumpScale = 0;
  // An explicit environment allows per-material intensity. Three.js uses
  // scene.environmentIntensity instead when the material envMap is null.
  resting.envMap = environment || sourceMaterial.envMap;
  resting.envMapIntensity = .50;
  resting.emissive.set(0x000000);
  resting.emissiveMap = null;
  const surfaceUniforms = {uClearK: {value: 0}, uEdgePow: {value: 0}, uPetalGloss: {value: 1}, uRoseWakeStart: {value: -1}, uArtistTone: {value:.58}, uArtistRoughness: {value:.30}, uArtistMicro: {value:1.2},uArtistRelief: {value:.00012}};
  resting.userData = {};
  resting.transparent = false;
  resting.depthWrite = true;
  if (flowerMaterial) {
    // Reuse the flower's fragment shading and live palette uniforms.
    // Ground petals keep their own shape and do not follow bud or wind deformation.
    resting.onBeforeCompile = (shader, renderer) => {
      flowerMaterial.onBeforeCompile(shader, renderer);
      shader.vertexShader = 'attribute vec2 flightUV, tissueUV; varying vec2 vFlightUV, vTissueUV;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vFlightUV = flightUV; vTissueUV = tissueUV;\n #ifdef USE_BUMPMAP\n vBumpMapUv = flightUV;\n #endif').replace(
        /vec3 rP0 = transformed;[\s\S]*?#include <project_vertex>/,
        'rReflTip = 0.; rSensUV = uv;\n#include <project_vertex>',
      ).replace(
        /#ifndef FLAT_SHADED\s+if \(roseBloomOn\(\)\) \{[\s\S]*?\}\s*#endif/,
        '',
      );
      Object.assign(shader.uniforms, surfaceUniforms);
      // Palette stays live; bud deformation and decorative glow do not belong on detached petals.
      for (const key of ['uRuf','uLipH','uPointA','uPassionFold']) shader.uniforms[key] = {value:0};
      shader.uniforms.uPetBumpH = {value:0};
      shader.uniforms.uFloorCenter = floorCenter;
      shader.uniforms.uFlightTexture = { value: petalMaterial.map };
      shader.fragmentShader = 'uniform sampler2D uFlightTexture; uniform vec3 uFloorCenter; varying vec2 vFlightUV, vTissueUV; uniform float uArtistTone, uArtistRoughness, uArtistMicro, uArtistRelief;\n' + shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n if(length(vRoseW.xz-uFloorCenter.xz)<.045) discard;',
      ).replace(
        '#include <lights_physical_fragment>',
        `vec3 flightTexture = texture2D(uFlightTexture, vFlightUV).rgb;
        float flightLuma = dot(flightTexture, vec3(.299,.587,.114));
        vec3 palette = rosePetalColor(vRoseUV.x, 1.0-vRoseUV.y);
        // Both albedo and channel balance come from the live Day 1 palette.
        // The flight photograph contributes luminance, never a red dye.
        // Remove the photograph's baked lighting. Retain local tissue detail
        // so a white photographic hotspot never masquerades as a 3D highlight.
        vec2 photoDelta=vec2(.013,0.);
        float photoMean=(texture2D(uFlightTexture,vFlightUV+photoDelta).r+texture2D(uFlightTexture,vFlightUV-photoDelta).r+texture2D(uFlightTexture,vFlightUV+photoDelta.yx).r+texture2D(uFlightTexture,vFlightUV-photoDelta.yx).r)*.25;
        float photoDetail=clamp(flightTexture.r/max(photoMean,.02),.90,1.10);
        diffuseColor.rgb = palette*uDarken*.58*photoDetail*(uArtistTone/.34);
        totalEmissiveRadiance = vec3(0.0);
        // Uneven cuticle ridges branch and broaden away from the detached base.
        vec2 tissue=vTissueUV;
        float radius=max(length(tissue),.025), angle=atan(tissue.x,tissue.y);
        float drift=rFbm(vec2(angle*18.0,radius*7.0));
        float wrinkles=rFbm(vec2(angle*65.0+3.0*drift,radius*18.0));
        float grain=rFbm(vRoseObj.xz*290.0+vRoseObj.y*73.0);
        float detailAA=1.0-smoothstep(.60,1.80,max(fwidth(angle*65.0),fwidth(radius*18.0)));
        float cuticle=0.;
        if(uPetTexOn>.5){
          vec2 q=vRoseUV,delta=vec2(.008,0.);
          float center=texture2D(uPetTex,q).g;
          float mean=(texture2D(uPetTex,q+delta).g+texture2D(uPetTex,q-delta).g+texture2D(uPetTex,q+delta.yx).g+texture2D(uPetTex,q-delta.yx).g)*.25;
          cuticle=(center-mean)*(1.-smoothstep(.002,.015,max(fwidth(q.x),fwidth(q.y))));
        }
        // Fine radial cuticle follows the detached base instead of the
        // atlas seams. Packed flower veins remain only a subtle tissue cue.
        float fibers=sin(angle*320.0+1.8*sin(radius*11.0+angle*9.0)+drift*.8);
        float fiberAA=1.-smoothstep(.7,2.5,fwidth(angle*320.0));
        float height=uArtistMicro*(fibers*.00007*fiberAA+cuticle*uArtistRelief+(grain-.5)*.00001)*smoothstep(.04,.18,radius);
        float scale=(length(dFdx(vViewPosition))+length(dFdy(vViewPosition)))/max(length(dFdx(vRoseObj))+length(dFdy(vRoseObj)),1e-7);
        normal=roseBumpN(normal,height*scale,faceDirection,-vViewPosition);
        diffuseColor.rgb*=1.0+.025*(grain-.5);
        roughnessFactor=clamp(uArtistRoughness+.035*(grain-.5)+.015*fibers*fiberAA,.16,.65);
        #include <lights_physical_fragment>`,
      );
      shader.uniforms.uPointA = { value: 0 };
      shader.uniforms.uWaterRotation = { value: new THREE.Vector3() };
    };
    resting.customProgramCacheKey = () => flowerMaterial.customProgramCacheKey() + '-grounded-live-palette108';
  }
  // B: six petals gathered left of the stem, four trailing to the right.
  const petals = [
    [-1.02,-.38,.90,.05,.02], [-.78,.20,.94,-.70,.03],
    [-.10,.08,.86,-.70,.14], [-.40,.86,.91,.72,-.02],
    [-1.08,.52,.78,1.24,.03], [-.40,-.90,.82,-.65,.09],
    [.10,-1.03,.58,1.70,.02], [.50,1.00,.56,-.60,.08],
    [1.35,.75,.56,.35,.10], [.03,.77,.65,1.20,.09],
  ];
  const laidPetals=[];
  if (useBaked && petalData.length===10) {
    for(const data of petalData){
      if (data.name === omittedPetal) continue;
      const geometry=new THREE.BufferGeometry();
      for(const [name,itemSize] of [['position',3],['uv',2],['flightUV',2],['zones',2],['tissueUV',2]]) geometry.setAttribute(name,new THREE.Float32BufferAttribute(data[name],itemSize));
      geometry.setIndex(data.index);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
      const petal=new THREE.Mesh(geometry,resting);petal.name=data.name;petal.castShadow=true;petal.receiveShadow=true;
      petal.position.fromArray(data.offset);petal.rotation.fromArray(data.rotation);petal.layers.enable(30);
      petal.onBeforeRender=()=>{group.getWorldPosition(floorCenter.value);updatePalette();surfaceUniforms.uClearK.value=0;surfaceUniforms.uEdgePow.value=0;};
      group.add(petal);
    }
  } else {
  petals.forEach(([x, z, baseSize, angle, pitch], i) => {
    const name = 'resting_petal_' + i;
    if (name === omittedPetal) return;
    const size = baseSize * (i < 2 ? 1.27 : 1.35);
    // Reuse the volume-checked master; vary its contour and fold gently.
    // This branch runs only during the offline support bake.
    const geometry=createPetalMaster(THREE,{rings:16,sectors:64,size,variant:i});
    const vertices=geometry.attributes.position;
    geometry.rotateX(pitch);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const petal = new THREE.Mesh(geometry, resting);
    petal.name = name;
    petal.castShadow=true;petal.receiveShadow=true;
    petal.position.set(x * .78, 0.004 - geometry.boundingBox.min.y, z);
    petal.rotation.y = angle;
    // These petals rest over the socket cap, then fall towards the floor.
    if ([2, 7, 9].includes(i)) {
      const local = new THREE.Vector3();
      const inverse = petal.quaternion.clone().invert();
      petal.updateMatrix();
      const supportHeight = .166;
      const shellHalf = vertices.count / 2;
      const supportDelta = new Float32Array(shellHalf);
      for (let j = 0; j < vertices.count; j++) {
        local.fromBufferAttribute(vertices,j).applyQuaternion(petal.quaternion).add(petal.position);
        const radius = Math.hypot(local.x,local.z);
        const support = supportHeight*(1-THREE.MathUtils.smoothstep(radius,.25,.46));
        if (j < shellHalf) supportDelta[j] = Math.max(0,support-local.y);
        local.y += supportDelta[j % shellHalf];
        local.sub(petal.position).applyQuaternion(inverse);
        vertices.setXYZ(j,local.x,local.y,local.z);
      }
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
    }
    petal.onBeforeRender = () => {
      group.getWorldPosition(floorCenter.value);
      updatePalette();
      const uniforms = flowerMaterial?.userData.roseU;
      surfaceUniforms.uClearK.value = 0;
      surfaceUniforms.uEdgePow.value = 0;
    };
    petal.layers.enable(30);
    group.add(petal);
    // Pull a blade inward rather than shrinking its approved large silhouette.
    for(let attempt=0;attempt<8;attempt++){
      petal.updateMatrix();let radius=0;
      for(let j=0;j<vertices.count;j++){
        const v=new THREE.Vector3().fromBufferAttribute(vertices,j).applyMatrix4(petal.matrix);
        radius=Math.max(radius,Math.hypot(v.x,v.z));
      }
      if(radius<=1.59)break;petal.position.x*=.93;petal.position.z*=.93;
    }
    group.updateMatrixWorld(true);
    if(laidPetals.length){
      const count=vertices.count/2, delta=new Float32Array(count);
      const neighbors=Array.from({length:count},()=>new Set());
      for(let j=0;j<geometry.index.count;j+=3){const ids=[0,1,2].map(k=>geometry.index.getX(j+k)%count);for(let k=0;k<3;k++)if(ids[k]!==ids[(k+1)%3]){neighbors[ids[k]].add(ids[(k+1)%3]);neighbors[ids[(k+1)%3]].add(ids[k]);}}
      const ray=new THREE.Raycaster();ray.ray.direction.set(0,-1,0);
      for(let j=0;j<count;j++){
        const a=new THREE.Vector3().fromBufferAttribute(vertices,j).applyMatrix4(petal.matrixWorld);
        const b=new THREE.Vector3().fromBufferAttribute(vertices,j+count).applyMatrix4(petal.matrixWorld);
        ray.ray.origin.set((a.x+b.x)*.5,group.position.y+2,(a.z+b.z)*.5);
        const hit=ray.intersectObjects(laidPetals,false)[0];
        if(hit)delta[j]=Math.max(0,hit.point.y+.006-Math.min(a.y,b.y));
      }
      // A smooth support envelope keeps the shell off lower petals without sharp clamps.
      for(let pass=0;pass<18;pass++){
        const next=delta.slice();for(let j=0;j<count;j++){let sum=0;for(const k of neighbors[j])sum+=delta[k];if(neighbors[j].size)next[j]=Math.max(delta[j],sum/neighbors[j].size*.965);}delta.set(next);
      }
      for(let j=0;j<count;j++){vertices.setY(j,vertices.getY(j)+delta[j]);vertices.setY(j+count,vertices.getY(j+count)+delta[j]);}
      vertices.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
    }
    laidPetals.push(petal);
  });

  }

  // Physical refraction shares the rose lighting and scene environment.
  const crystal = new THREE.MeshPhysicalMaterial({
    color: '#fff8ee', metalness: 0, roughness: .04,
    transmission: 1, thickness: .36, ior: 1.54,
    attenuationColor: new THREE.Color(amberQuartz ? '#ecc697' : '#efd9b5'), attenuationDistance: amberQuartz ? .60 : .70,
    side: THREE.FrontSide, clearcoat: 1, clearcoatRoughness: .035, envMapIntensity: amberQuartz ? 2.04 : 1.8,
    envMap: environment || petalMaterial.envMap,
  });
  const crystalMaterials=[];
  const stones = [
    [.64, -.76, .34, .32, 1.00, 1.05], [1.20, -.38, .29, 1.10, 1.06, 1.12],
    [1.15, .10, .23, -.55, .98, .90], [.66, .05, .22, .80, 1.05, 1.25],
  ];
  stones.forEach(([x, z, size, angle, width, height], i) => {
    const hull=createSmokyCut(THREE,i),crystalGeo=hull.geometry;
    const material=crystal.clone();crystalMaterials.push(material);
    const updateOptics=installCrystalOptics(THREE,material,hull.planes,{inclusions:crystalInclusions && i===0, amberQuartz});
    const mesh = new THREE.Mesh(crystalGeo, material);
    mesh.name = 'smoky_crystal_' + i;
    mesh.position.set(x, 0.003, z);
    mesh.scale.set(size * width, size * height, size);
    // Rest on the actual lower facet. Rotating a bounding box can put
    // an imaginary corner below the mesh and lift the stone into the air.
    mesh.rotation.set(0,angle,0);
    mesh.updateMatrix();
    const P=crystalGeo.attributes.position;
    let lowest=Infinity;
    for(let j=0;j<P.count;j++)lowest=Math.min(lowest,new THREE.Vector3().fromBufferAttribute(P,j).applyMatrix4(mesh.matrix).y);
    mesh.position.y += .002-lowest;
    mesh.layers.enable(30);
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
      material.ior=crystal.ior;material.attenuationColor.copy(crystal.attenuationColor);material.attenuationDistance=crystal.attenuationDistance;
      material.envMapIntensity=crystal.envMapIntensity;updateOptics(mesh,camera);
    };
    group.add(mesh);
  });

  const shadow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'varying vec2 p; void main(){p=uv*2.0-1.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 p; void main(){
      float r=dot(p,p);
      float alpha=.29*exp(-r*3.2)+.26*exp(-r*18.);
      alpha*=1.-smoothstep(.65,1.,r);
      gl_FragColor=vec4(.009,.006,.004,alpha);
    }`,
  });
  const shadowGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const footprintMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`varying float lift;void main(){lift=position.y;vec3 p=position;p.y=.0018;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying float lift;void main(){gl_FragColor=vec4(.008,.004,.002,.28*exp(-max(lift,0.)*16.));}`,
  });
  const grounded = group.children.filter(o => o.name.startsWith('resting_petal_') ||
    o.name.startsWith('smoky_crystal_'));
  for (const object of grounded) {
    object.geometry.computeBoundingBox();
    object.updateMatrix();
    const box=object.geometry.boundingBox.clone().applyMatrix4(object.matrix);
    const center=box.getCenter(new THREE.Vector3()), size=box.getSize(new THREE.Vector3());
    const contact=new THREE.Mesh(shadowGeo,shadow);
    contact.position.set(center.x,.001,center.z);
    contact.scale.set(size.x*.56,1,size.z*.56);
    const contacts=new THREE.Group();contacts.name='contact_'+object.name;contacts.add(contact);
    if(object.name.startsWith('resting_petal_')){
      // Project the actual shell onto the base; density falls off as the
      // petal lifts, so a curled edge does not get a painted opaque shadow.
      const g=object.geometry,P=g.attributes.position,positions=[];
      for(let j=0;j<g.index.count;j+=3){
        const v=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(P,g.index.getX(j+k)).applyMatrix4(object.matrix));
        const n=new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]),v[2].clone().sub(v[0]));
        if(n.y>1e-10)for(const p of v)positions.push(p.x,p.y,p.z);
      }
      const footprintGeo=new THREE.BufferGeometry();footprintGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      const footprint=new THREE.Mesh(footprintGeo,footprintMaterial);contacts.add(footprint);
    }
    group.add(contacts);
  }
  const fittingShadow = new THREE.Mesh(shadowGeo, shadow);
  fittingShadow.name = 'contact_stem_fitting';
  fittingShadow.position.y = .001;
  fittingShadow.scale.set(.15, 1, .12);
  group.add(fittingShadow);
  group.userData.artist = {petal:resting, crystal, crystalMaterials, uniforms:surfaceUniforms};
  return group;
}

// Shared by the main page and the material study. Configure the gemstone
// environment before shader warm-up, using the already-loaded studio backdrop.
export async function prepareCrystalEnvironment(THREE,domeFloor,studio){
 const A=domeFloor.userData.artist;
 const backdrop=studio.bg?.material?.uniforms?.uMap?.value || await new THREE.TextureLoader().loadAsync('./waterfall_bg.jpg');
 backdrop.colorSpace=THREE.SRGBColorSpace;
 domeFloor.userData.gemBackdrop=backdrop;
 const center=new THREE.Vector3();domeFloor.getWorldPosition(center);
 for(const material of A.crystalMaterials){
  const U=material.userData.gemOptics;U.uGemBackdrop.value=backdrop;U.uGemFloor.value.copy(center);
  Object.values(studio.lights).forEach((light,i)=>{
   const p=new THREE.Vector3();light.getWorldPosition(p);U.uGemLights.value[i].set(p.x,p.y,p.z,Math.min(5,1+light.intensity/90));
   U.uGemLightColors.value[i].set(light.color.r,light.color.g,light.color.b);
  });
  U.uGemReady.value=1;
 }
}
