import { createPetalFlights, samplePetalFlight } from './shared/rose/rose_petal_motion.js?v=qa70';
import { finishPetalMaterial } from './petal-material.js?v=grounded-petals-1';

const flightEnd=7.25;
const tipTravel=.084;
const foreground=[
  {
    path:{t0:.28,lift:.12,side:-.96,depth:.35,vt:2.71,tau:.65,travel:-.99,sway:.25},
    width:1.46,faceYaw:.09,turnAt:1.16,turnDuration:1.17,turnAngle:.57,
  },
  {
    path:{t0:1.28,lift:.39,side:.99,depth:.392,vt:2.38,tau:.71,travel:.55,sway:.17},
    width:1.38,faceYaw:-.11,turnAt:1.26,turnDuration:1.08,turnAngle:-.81,
  },
];
const sideDrifts=[
  {height:-.42,depth:.30,speed:1.06},
  {height:.14,depth:-.49,speed:.95},
  {height:-.27,depth:-.14,speed:1.0},
  {height:.22,depth:-.28,speed:.91},
];

function addTipFlex(THREE,geometry) {
  const bent=geometry.clone();
  const {position,uv}=bent.attributes;
  const {normal}=geometry.attributes;
  const offsets=new Float32Array(position.array.length);
  const normalOffsets=new Float32Array(normal.array.length);
  for(let i=0;i<position.count;i++) {
    const tip=THREE.MathUtils.smoothstep(1-uv.getY(i),.24,1);
    const offset=tipTravel*tip*tip*(.88+.24*uv.getX(i));
    offsets[3*i+2]=offset;
    position.setZ(i,position.getZ(i)+offset);
  }
  bent.computeVertexNormals();
  const bentNormals=bent.attributes.normal.array;
  for(let i=0;i<normalOffsets.length;i++) normalOffsets[i]=bentNormals[i]-normal.array[i];
  bent.dispose();
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=[new THREE.BufferAttribute(offsets,3)];
  geometry.morphAttributes.normal=[new THREE.BufferAttribute(normalOffsets,3)];
}

function addFlightGlint(THREE,material) {
  const glint=new THREE.Vector2();
  const finish=material.onBeforeCompile;
  const cacheKey=material.customProgramCacheKey();
  material.clearcoat=.10;
  material.clearcoatRoughness=.39;
  material.userData.flightGlint=glint;
  material.onBeforeCompile=shader=>{
    finish(shader);
    shader.uniforms.sunflowerFlightGlint={value:glint};
    shader.fragmentShader='uniform vec2 sunflowerFlightGlint;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>', `
        float sweep=1.0-vSunflowerPetalUv.y+.20*(vSunflowerPetalUv.x-.5);
        float stripe=(sweep-sunflowerFlightGlint.x)/.16;
        float facing=smoothstep(.15,.78,dot(normal,normalize(vViewPosition)));
        float shoulder=1.0-smoothstep(.25,.53,abs(vSunflowerPetalUv.x-.5));
        float shine=exp(-stripe*stripe)*shoulder*facing*sunflowerFlightGlint.y;
        outgoingLight+=diffuseColor.rgb*vec3(.62,.42,.15)*shine;
        #include <opaque_fragment>
      `);
  };
  material.customProgramCacheKey=()=>cacheKey+'-flight-glint-1';
  return glint;
}

export function createSunflowerPetalFall(THREE,{scene,camera,stage,dome,domeRadius,fallenPetals,paletteMaterials,day1}) {
  const group=new THREE.Group();
  group.name='sunflower_petal_fall';
  scene.add(group);
  const sources=fallenPetals.children.filter(item=>item.name.startsWith('sunflower_fallen_petal_'));
  const shapes=[0,7,9,11,12].map(index=>{
    const source=sources[index];
    const geometry=source.geometry.clone().rotateX(Math.PI/2).center();
    const size=geometry.boundingBox.getSize(new THREE.Vector3());
    const unit=1/Math.max(size.x,size.y);
    geometry.scale(unit,unit,unit);
    geometry.computeBoundingSphere();
    const radius=geometry.boundingSphere.radius+tipTravel*1.12;
    addTipFlex(THREE,geometry);
    return {geometry,source:source.material,radius};
  });
  const flights=createPetalFlights({count:12,on:[.72,2.26],near:1/6,size:[.56,.79]});
  const petals=flights.map((flight,index)=>{
    const near=foreground[index];
    if(near) {
      Object.assign(flight,near.path);
      flight.size*=1.092;
    } else {
      const drift=sideDrifts[(index-foreground.length)%sideDrifts.length];
      flight.lift+=drift.height;
      flight.zStart+=drift.depth;
      flight.vt*=drift.speed;
    }
    const {geometry,source,radius}=shapes[flight.variant];
    const material=source.clone();
    material.transparent=true;
    material.depthWrite=false;
    material.opacity=0;
    finishPetalMaterial(THREE,material,{softTissue:true,day1,id:'flight-'+index});
    const glint=near ? addFlightGlint(THREE,material) : null;
    paletteMaterials.set(material,source.color.clone());
    const mesh=new THREE.Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.name='sunflower_flight_'+index;
    mesh.renderOrder=flight.near ? 40 : 32;
    group.add(mesh);
    const turnAt=near?.turnAt??(.23+.14*(index%4));
    const turnDuration=near?.turnDuration??(.64+.17*(index%3));
    const turnAngle=near?.turnAngle??(index%2===0 ? .71 : -.71);
    const pitchGain=index===1 ? .73 : .85;
    const width=flight.aspect*(near?.width??1);
    return {flight,mesh,radius,near,glint,width,turnAt,turnDuration,turnAngle,pitchGain};
  });

  const top=new THREE.Vector3(),forward=new THREE.Vector3(),right=new THREE.Vector3();
  const viewRotation=new THREE.Quaternion(),rotation=new THREE.Quaternion();
  const tilt=new THREE.Euler(0,0,0,'YXZ');
  const cameraPoint=new THREE.Vector3(),screenPoint=new THREE.Vector3();
  const sample={};
  let start,cameraDistance;

  function play() {
    start=null;
    group.visible=true;
    for(const {mesh} of petals) mesh.visible=false;
  }

  function stop() {
    start=undefined;
    group.visible=false;
  }

  function exitOpacity(position,radius) {
    cameraPoint.copy(position).applyMatrix4(camera.matrixWorldInverse);
    const {x,y,z}=cameraPoint;
    const upperNear=screenPoint.set(x,y+radius,Math.min(-camera.near,z+radius))
      .applyMatrix4(camera.projectionMatrix).y;
    const upperFar=screenPoint.set(x,y+radius,Math.min(-camera.near,z-radius))
      .applyMatrix4(camera.projectionMatrix).y;
    // The rounded bound includes the bent tip. Fade only at the lower edge.
    return THREE.MathUtils.smoothstep(Math.max(upperNear,upperFar),-1.12,-1);
  }

  function update(time) {
    if(start===undefined) return;
    if(start===null) {
      start=time;
      dome.flare.getWorldPosition(top);
      top.set(stage.target.x,top.y-.38,stage.target.z);
      forward.copy(camera.position).sub(stage.target).setY(0);
      cameraDistance=forward.length();
      forward.normalize();
      right.set(forward.z,0,-forward.x);
      viewRotation.copy(camera.quaternion);
    }
    const elapsed=time-start;
    if(elapsed>=flightEnd) {
      stop();
      return;
    }
    camera.updateMatrixWorld();
    const tail=1-THREE.MathUtils.smoothstep(elapsed,6.75,flightEnd);
    for(const {flight,mesh,radius:petalRadius,near,glint,width,turnAt,turnDuration,turnAngle,pitchGain} of petals) {
      const f=samplePetalFlight(flight,elapsed,cameraDistance,sample);
      const height=top.y+f.y;
      if(f.opacity<=.001) {
        mesh.visible=false;
        continue;
      }
      const radius=Math.hypot(f.x,f.z);
      const clearance=domeRadius+.43;
      // Ease the widest turns around the glass, keeping room for the petal itself.
      const approach=.28;
      const distance=radius-clearance;
      const safeRadius=distance>=approach ? radius :
        clearance+Math.max(0,distance+approach)**2/(4*approach);
      const outside=safeRadius/radius;
      mesh.position.copy(top).addScaledVector(right,f.x*outside).addScaledVector(forward,f.z*outside).setY(height);
      const age=elapsed-flight.t0;
      const turn=THREE.MathUtils.smoothstep(age,turnAt,turnAt+turnDuration);
      const phase=flight.phase+age*(flight.frequency+.67);
      const settle=THREE.MathUtils.smoothstep(age,.09,.48);
      const rock=(flight.near ? .11 : .15)*Math.sin(phase)*settle;
      const flutter=.67*Math.sin(phase-.73)+.19*Math.sin(phase*1.8+flight.phase*.7)
        +.14*Math.sin(Math.PI*turn)*Math.sign(turnAngle);
      mesh.morphTargetInfluences[0]=flutter*settle*(flight.near ? 1 : .65);
      const hold=near ? THREE.MathUtils.smoothstep(age,.07,.41)*
        (1-THREE.MathUtils.smoothstep(age,turnAt-.08,turnAt+.60)) : 0;
      const yaw=THREE.MathUtils.lerp(.84*f.yaw,near?.faceYaw??0,.86*hold);
      const pitch=(pitchGain*f.pitch+rock)*(1-.46*hold);
      tilt.set(pitch,yaw+turnAngle*turn,f.roll+.58*rock,'YXZ');
      mesh.quaternion.copy(viewRotation).multiply(rotation.setFromEuler(tilt));
      mesh.scale.set(f.scale*width,f.scale,f.scale);
      if(glint) {
        const sweep=THREE.MathUtils.clamp((age-turnAt+.11)/.72,0,1);
        glint.set(-.10+1.27*sweep,.92*Math.sin(Math.PI*sweep)**2);
      }
      const opacity=f.opacity*tail*exitOpacity(mesh.position,petalRadius*f.scale*Math.max(1,width));
      mesh.material.opacity=opacity;
      mesh.visible=opacity>.001;
    }
  }

  return {group,play,update,stop};
}
