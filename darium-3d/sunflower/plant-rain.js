const dropletLimit=28;
const wetLimit=10;

export function createPlantRainSurface(THREE,specimen,meshes,scene,floorY) {
  const cellSize=.085;
  const grid=new Map(),layers=new Map();
  const droplets=[],wet=[];
  const inverse=new THREE.Matrix4(),localMatrix=new THREE.Matrix4(),matrix=new THREE.Matrix4();
  const point=new THREE.Vector3(),start=new THREE.Vector3(),end=new THREE.Vector3();
  const a=new THREE.Vector3(),b=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
  const size=new THREE.Vector3(),orientation=new THREE.Quaternion();
  const up=new THREE.Vector3(0,1,0);
  const wetUniform={value:Array.from({length:wetLimit},()=>new THREE.Vector4())};
  const wetActive={value:0};
  let transfers=0,landed=0,leafContacts=0;
  const key=(x,z)=>`${x},${z}`;
  const bin=x=>Math.floor(x/cellSize);
  const beads=new THREE.InstancedMesh(new THREE.SphereGeometry(1,16,10),
    new THREE.MeshPhysicalMaterial({color:'#f3fbff',roughness:.045,metalness:0,
      transmission:1,thickness:.065,ior:1.333,clearcoat:.10,clearcoatRoughness:.04,
      envMapIntensity:1,transparent:true,depthWrite:false}),
    dropletLimit);
  beads.name='sunflower_surface_drops';
  beads.count=0;
  beads.frustumCulled=false;
  beads.renderOrder=18;
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(beads);

  const affected=new Set();
  for(const mesh of meshes) {
    const material=mesh.material;
    if(!['leaf','petal'].includes(material.userData.rose?.kind) || affected.has(material)) continue;
    affected.add(material);
    const before=material.onBeforeCompile.bind(material);
    const cacheKey=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>cacheKey+'-wet-spots';
    material.onBeforeCompile=(shader,renderer)=>{
      before(shader,renderer);
      shader.uniforms.sunflowerWet=wetUniform;
      shader.uniforms.sunflowerWetActive=wetActive;
      shader.vertexShader='varying vec3 vPlantRainWorld;\n'+shader.vertexShader.replace(
        '#include <project_vertex>','#include <project_vertex>\n vPlantRainWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader=`varying vec3 vPlantRainWorld; uniform vec4 sunflowerWet[${wetLimit}]; uniform float sunflowerWetActive;\n`+
        shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          float wetTissue=0.0;
          if(sunflowerWetActive>0.0) for(int wetIndex=0;wetIndex<${wetLimit};wetIndex++){
            vec4 spot=sunflowerWet[wetIndex];
            wetTissue=max(wetTissue,spot.w*(1.0-smoothstep(.025,.12,distance(spot.xyz,vPlantRainWorld))));
          }
          roughnessFactor=mix(roughnessFactor,.20,.72*wetTissue);
          diffuseColor.rgb*=1.0-.08*wetTissue;
        `);
    };
  }

  function refresh() {
    specimen.updateWorldMatrix(true,true);
    inverse.copy(specimen.matrixWorld).invert();
  }

  function* samples() {
    grid.clear();
    layers.clear();
    transfers=landed=leafContacts=0;
    refresh();
    for(const mesh of meshes) {
      if(!['leaf','petal'].includes(mesh.material.userData.rose?.kind)) continue;
      const group=mesh.parent===specimen?mesh:mesh.parent;
      if(!layers.has(group)) layers.set(group,new Map());
      const layer=layers.get(group);
      localMatrix.multiplyMatrices(inverse,mesh.matrixWorld);
      const vertices=mesh.geometry.attributes.position;
      const stride=Math.max(1,Math.floor(vertices.count/9000));
      for(let i=0;i<vertices.count;i+=stride) {
        mesh.getVertexPosition(i,point).applyMatrix4(localMatrix);
        const x=bin(point.x),z=bin(point.z),cell=key(x,z);
        if(point.y>(layer.get(cell)?.y??-Infinity)) {
          const record={host:mesh,group,y:point.y,index:i,x,z};
          layer.set(cell,record);
          if(point.y>(grid.get(cell)?.y??-Infinity)) grid.set(cell,record);
        }
        if((i/stride)%640===639) yield;
      }
    }
  }

  function build() {for(const _ of samples()){} }

  async function prepare(valid) {
    const work=samples();
    while(valid()) {
      const until=performance.now()+5;
      do {if(work.next().done) return valid();} while(performance.now()<until);
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    work.return();
    return false;
  }

  function position(record,out) {
    record.host.getVertexPosition(record.index,out).applyMatrix4(record.host.matrixWorld);
    return out;
  }

  function recordNormal(record,out) {
    out.fromBufferAttribute(record.host.geometry.attributes.normal,record.index)
      .applyNormalMatrix(normalMatrix.getNormalMatrix(record.host.matrixWorld));
    if(out.y<0) out.negate();
    return out;
  }

  function splash(record,impactRadius) {
    if(record.host.material.userData.rose?.kind==='leaf') leafContacts++;
    const spot=wet.find(p=>p.record.group===record.group && Math.abs(p.record.x-record.x)<2 && Math.abs(p.record.z-record.z)<2);
    if(spot) spot.level=1;
    else {
      if(wet.length===wetLimit) wet.shift();
      wet.push({record,level:1});
    }
    const incoming=Math.min(.045,.013+.72*impactRadius);
    const existing=droplets.find(p=>!p.falling && p.drainAge===undefined && p.record===record);
    if(existing) {
      existing.target=Math.min(.052,Math.cbrt(existing.target**3+incoming**3));
      existing.lifetime=0;
      return;
    }
    if(droplets.length>=dropletLimit)return;
    const wait=.65+.13*(record.index%7);
    droplets.push({record,next:null,age:0,lifetime:0,wait,rest:wait,travel:0,
      falling:null,radius:incoming*.22,target:incoming});
  }

  function crossing(record,top,bottom) {
    return record && top>=record.y && bottom<=record.y;
  }

  function hit(from,to,exclude,impactRadius=.025) {
    start.copy(from).applyMatrix4(inverse);
    end.copy(to).applyMatrix4(inverse);
    if(start.y<=end.y) return null;
    const cell=grid.get(key(bin(end.x),bin(end.z)));
    if(!crossing(cell,start.y,end.y) || cell.host.id===exclude) return null;
    splash(cell,impactRadius);
    const n=recordNormal(cell,new THREE.Vector3());
    n.y+=.38;
    n.normalize();
    const fraction=(start.y-cell.y)/(start.y-end.y);
    return {host:cell.host,n,point:new THREE.Vector3().lerpVectors(from,to,fraction)};
  }

  function downhill(record) {
    const layer=layers.get(record.group);
    if(!layer) return null;
    let next;
    for(let x=-1;x<=1;x++) for(let z=-1;z<=1;z++) {
      const neighbor=layer.get(key(record.x+x,record.z+z));
      if(!neighbor) continue;
      const drop=record.y-neighbor.y;
      if(drop>.009 && drop<.22 && (!next || neighbor.y<next.y)) next=neighbor;
    }
    return next;
  }

  function lowerLayer(from,to,group) {
    start.copy(from).applyMatrix4(inverse);
    end.copy(to).applyMatrix4(inverse);
    const cell=key(bin(end.x),bin(end.z));
    let next;
    for(const [candidate,layer] of layers) {
      if(candidate===group) continue;
      const record=layer.get(cell);
      if(crossing(record,start.y,end.y) && (!next || record.y>next.y)) next=record;
    }
    return next;
  }

  function advanceDroplet(drop,dt) {
    drop.age+=dt;
    drop.lifetime+=dt;
    drop.radius+=(drop.target-drop.radius)*(1-Math.exp(-dt*5.5));
    if(drop.falling) {
      const fall=drop.falling;
      point.copy(fall.at).addScaledVector(fall.drift,drop.age);
      point.y-=4.9*drop.age*drop.age;
      const next=lowerLayer(fall.previous,point,drop.record.group);
      fall.previous.copy(point);
      if(next) {
        transfers++;
        drop.record=next;
        drop.falling=null;
        drop.age=0;
        drop.rest=drop.wait*.6;
      } else if(point.y<=floorY) {landed++;return false;}
      else {
        orientation.identity();
        const stretch=1+.42*Math.min(1,drop.age*3.5);
        size.set(drop.radius/Math.sqrt(stretch),drop.radius*stretch,drop.radius/Math.sqrt(stretch));
        return true;
      }
    }
    position(drop.record,point);
    recordNormal(drop.record,a);
    if(drop.age>=drop.rest && drop.next===null) {
      drop.next=downhill(drop.record);
      if(drop.next) {
        const dest=position(drop.next,b);
        const distance=point.distanceTo(dest);
        const slope=Math.max(0,(point.y-dest.y)/Math.max(distance,.001));
        drop.travel=Math.max(.19,distance/(.12+.24*slope));
        drop.age=0;
      }
    }
    if(drop.next) {
      const k=Math.min(1,drop.age/drop.travel);
      point.lerp(position(drop.next,b),k);
      a.lerp(recordNormal(drop.next,b),k).normalize();
      if(k===1) {
        drop.record=drop.next;
        drop.next=null;
        drop.age=0;
        drop.rest=0;
      }
    } else if(drop.age>drop.rest+.50) {
      const {group,x,z}=drop.record,layer=layers.get(group);
      const atEdge=!layer||!layer.has(key(x+1,z))||!layer.has(key(x-1,z))||
        !layer.has(key(x,z+1))||!layer.has(key(x,z-1));
      if(atEdge) {
        const drift=new THREE.Vector3(a.x,0,a.z).multiplyScalar(.13);
        const at=point.clone().addScaledVector(a,drop.radius*.48);
        drop.falling={at,previous:at.clone(),drift};
        drop.age=0;
      } else if(drop.lifetime>6) {
        drop.target*=Math.exp(-dt*.85);
        if(drop.radius<.004)return false;
      }
    }
    orientation.setFromUnitVectors(up,a);
    point.addScaledVector(a,drop.radius*.48);
    size.set(drop.radius,drop.radius*.60,drop.radius);
    return true;
  }

  function updateWetness(dt) {
    if(!droplets.length && !wet.length && beads.count===0) return;
    refresh();
    let shown=0;
    for(let i=droplets.length-1;i>=0;i--) {
      const drop=droplets[i];
      if(!advanceDroplet(drop,dt)) {droplets.splice(i,1);continue;}
      if(drop.drainAge!==undefined) {
        drop.drainAge+=dt;
        if(drop.drainAge>=1.65) {droplets.splice(i,1);continue;}
        const fade=THREE.MathUtils.clamp((drop.drainAge-.32-drop.wait*.12)/1.12,0,1);
        size.multiplyScalar(1-fade*fade);
      }
      beads.setMatrixAt(shown++,matrix.compose(point,orientation,size));
    }
    beads.count=shown;
    beads.instanceMatrix.needsUpdate=true;
    for(let i=wet.length-1;i>=0;i--) {
      wet[i].level*=Math.exp(-dt*.44);
      if(wet[i].level<.025) wet.splice(i,1);
    }
    for(const [i,value] of wetUniform.value.entries()) {
      if(!wet[i]) {value.set(0,0,0,0);continue;}
      position(wet[i].record,point);
      value.set(point.x,point.y,point.z,wet[i].level);
    }
    wetActive.value=wet.length;
  }

  function clearWetness() {
    droplets.length=0;
    wet.length=0;
    beads.count=0;
    wetActive.value=0;
    for(const value of wetUniform.value) value.set(0,0,0,0);
  }

  function drain() {
    for(const drop of droplets)drop.drainAge??=0;
  }

  return {hosts:[],build,prepare,refresh,hit,updateWetness,drain,clearWetness,
    get stats(){return {droplets:droplets.length,wet:wet.length,transfers,landed,leafContacts};}};
}
