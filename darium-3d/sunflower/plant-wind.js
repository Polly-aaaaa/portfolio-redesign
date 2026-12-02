function straightenAdventureStem(THREE, specimen, stem, leaves, mounts) {
  const corrected={...mounts};
  specimen.updateWorldMatrix(true,true);
  const specimenFromWorld=specimen.matrixWorld.clone().invert();
  const stemToSpecimen=specimenFromWorld.clone().multiply(stem.matrixWorld);
  const position=stem.geometry.attributes.position;
  const base=new THREE.Vector3(),posed=new THREE.Vector3(),shift=new THREE.Vector3();
  // Restore the reference stem and carry each leaf assembly to its new joint.
  for(const [tag,heights] of Object.entries(mounts)) {
    if(!tag.startsWith('adventure-')) continue;
    const index=stem.morphTargetDictionary[tag];
    const morph=stem.geometry.morphAttributes.position[index];
    const offsets=heights.map(()=>new THREE.Vector3());
    const counts=heights.map(()=>0);
    for(let i=0;i<position.count;i++) {
      base.fromBufferAttribute(position,i);
      posed.fromBufferAttribute(morph,i).add(base).applyMatrix4(stemToSpecimen);
      base.applyMatrix4(stemToSpecimen).sub(posed);
      for(const [slot,y] of heights.entries()) {
        if(Math.abs(posed.y-y)>.07) continue;
        offsets[slot].add(base);
        counts[slot]++;
      }
    }
    corrected[tag]=heights.map((y,slot)=>{
      const offset=offsets[slot].divideScalar(counts[slot]||1);
      const shifted=new Set();
      for(const {node} of leaves[slot].parts) node.traverse(mesh=>{
        if(!mesh.isMesh) return;
        const leafIndex=mesh.morphTargetDictionary?.[tag];
        if(leafIndex===undefined) throw Error('Не найдена форма листьев для «Авантюрности»');
        const target=mesh.geometry.morphAttributes.position[leafIndex];
        if(shifted.has(target)) return;
        shifted.add(target);
        const fromSpecimen=new THREE.Matrix3().setFromMatrix4(
          specimenFromWorld.clone().multiply(mesh.matrixWorld).invert());
        shift.copy(offset).applyMatrix3(fromSpecimen);
        for(let i=0;i<target.count;i++) {
          target.setXYZ(i,target.getX(i)+shift.x,target.getY(i)+shift.y,target.getZ(i)+shift.z);
        }
      });
      return y+offset.y;
    });
    for(let i=0;i<morph.count;i++) morph.setXYZ(i,0,0,0);
    const normal=stem.geometry.morphAttributes.normal?.[index];
    if(normal) for(let i=0;i<normal.count;i++) normal.setXYZ(i,0,0,0);
  }
  return corrected;
}

// Blend the depth offset along the upper petiole, with a fixed base and a
// rigid tip where it meets the blade. The blade itself only translates.
function upperPetioleOffset(THREE,mesh) {
  const {position,normal}=mesh.geometry.attributes;
  const restPosition=position.clone(),restNormal=normal.clone();
  const point=new THREE.Vector3(),n=new THREE.Vector3(),morphN=new THREE.Vector3();
  const delta=new THREE.Vector3(),along=new THREE.Vector3(),inverse=new THREE.Matrix3();
  let active=false;
  return (posed,tag,shift)=>{
    if(!active && !shift) return;
    position.copyArray(restPosition.array);
    normal.copyArray(restNormal.array);
    active=Boolean(shift);
    if(shift) {
      delta.copy(shift).applyMatrix3(inverse.setFromMatrix4(posed).invert());
      const target=mesh.morphTargetDictionary[tag];
      const morphNormal=mesh.geometry.morphAttributes.normal?.[target];
      morphN.set(0,0,0);
      // Measure along the stalk, perpendicular to the offset, so its cross
      // sections slide in parallel without folding back on each other.
      along.set(1,0,0).addScaledVector(delta,-delta.x/delta.lengthSq()).normalize();
      let lo=Infinity,hi=-Infinity;
      for(let i=0;i<position.count;i++) {
        const u=mesh.getVertexPosition(i,point).dot(along);
        lo=Math.min(lo,u);hi=Math.max(hi,u);
      }
      const start=lo+.06*(hi-lo),length=.69*(hi-lo);
      for(let i=0;i<position.count;i++) {
        const u=mesh.getVertexPosition(i,point).dot(along);
        const t=THREE.MathUtils.clamp((u-start)/length,0,1);
        const weight=t*t*(3-2*t),slope=6*t*(1-t)/length;
        point.fromBufferAttribute(restPosition,i).addScaledVector(delta,weight);
        position.setXYZ(i,point.x,point.y,point.z);
        if(slope===0) continue;
        if(morphNormal) morphN.fromBufferAttribute(morphNormal,i);
        n.fromBufferAttribute(restNormal,i).add(morphN);
        // Inverse transpose of the bend for the authored morphed normal.
        n.addScaledVector(along,-slope*n.dot(delta));
        n.normalize().sub(morphN);
        normal.setXYZ(i,n.x,n.y,n.z);
      }
    }
    position.needsUpdate=normal.needsUpdate=true;
    mesh.geometry.computeBoundingSphere();
  };
}

export function createPlantWind(THREE, specimen, stem, mounts) {
  const attribute=stem.geometry.attributes.position;
  attribute.setUsage(THREE.DynamicDrawUsage);
  const restStem=attribute.array.slice();
  const phases=[.61,2.82,4.69,1.74,3.92];
  const leaves=Array.from({length:5},()=>({parts:[],surfaces:[]}));
  for(const node of specimen.children) {
    const match=/^Leaf[_ ]([1-5])/.exec(node.name);
    if(!match) continue;
    node.updateMatrix();
    node.matrixAutoUpdate=false;
    const leaf=leaves[Number(match[1])-1];
    leaf.parts.push({node,rest:node.matrix.clone(),posed:node.matrix.clone()});
    if(!/serrated[_ ]blade|branching[_ ]veins/.test(node.name)) continue;
    node.traverse(mesh=>{
      if(!mesh.isMesh) return;
      const toSpecimen=new THREE.Matrix4();
      for(let part=mesh;part!==specimen;part=part.parent) {
        part.updateMatrix();
        toSpecimen.premultiply(part.matrix);
      }
      const fromSpecimen=new THREE.Matrix3().setFromMatrix4(toSpecimen.clone().invert());
      const position=mesh.geometry.attributes.position;
      position.setUsage(THREE.DynamicDrawUsage);
      const up=new THREE.Vector3(0,1,0).applyMatrix3(fromSpecimen);
      const toLocalGradient=new THREE.Matrix3().setFromMatrix4(toSpecimen).transpose();
      let slope;
      if(mesh.geometry.hasAttribute('uv')) {
        slope=new THREE.Float32BufferAttribute(new Float32Array(position.count*3),3);
        slope.setUsage(THREE.DynamicDrawUsage);
        mesh.geometry.setAttribute('leafWindSlope',slope);
        mesh.material.userData.leafWindUp=up;
      }
      leaf.surfaces.push({mesh,toSpecimen,toLocalGradient,position,rest:position.array.slice(),up,slope});
    });
  }
  const mountHeights=straightenAdventureStem(THREE,specimen,stem,leaves,mounts);
  const upperPetiole=leaves[4].parts.find(({node})=>/arched[_ ]petiole/.test(node.name)).node;
  const setPetioleOffset=upperPetioleOffset(THREE,upperPetiole);
  const rearOffset=new THREE.Vector3(-.93,0,-1.74);
  const poses=new Map();
  const section=new THREE.Matrix4(),offset=new THREE.Matrix4(),leafTurn=new THREE.Matrix4();
  const humorClearance=[
    {index:3,drop:.09,yaw:0,pitch:-.05},
    {index:4,drop:.43,yaw:-.26,pitch:-.12},
  ];
  const rotation=new THREE.Euler();
  const point=new THREE.Vector3(),displacement=new THREE.Vector3();
  const bottom=stem.geometry.boundingBox.min.y;
  const height=stem.geometry.boundingBox.max.y-bottom;
  const tip=new THREE.Vector3();
  const headTurn=new THREE.Matrix4();
  const gustAt=t=>.65+.21*Math.sin(t*.43)+.14*Math.sin(t*.83+1.3);
  const bendX=t=>.084*gustAt(t)*(.82*Math.sin(t*1.24)+.13*Math.sin(t*2.17+.35)+.05*Math.sin(t*3.62));
  const bendZ=t=>.037*gustAt(t)*(.85*Math.sin(t*.91+.57)+.15*Math.sin(t*1.87));
  const delayedTurn=(bend,t)=>.56*bend(t-.16)+.29*bend(t-.37)+.15*bend(t-.61);
  const weight=y=>THREE.MathUtils.clamp((y-bottom)/height,0,1)**2;
  let moving=false;
  let appliedPose='rest';
  let appliedVariation=null;

  function reset() {
    tip.set(0,0,0);
    headTurn.identity();
    if(!moving) return;
    attribute.array.set(restStem);
    attribute.needsUpdate=true;
    for(const {parts,surfaces} of leaves) {
      for(const {node,posed} of parts) {
        node.matrix.copy(posed);
        node.matrixWorldNeedsUpdate=true;
      }
      for(const {position,rest,slope} of surfaces) {
        position.array.set(rest);
        position.needsUpdate=true;
        if(slope) {
          slope.array.fill(0);
          slope.needsUpdate=true;
        }
      }
    }
    moving=false;
  }

  function stemJoint(y) {
    const joint=new THREE.Vector3();
    let count=0;
    for(let i=0;i<attribute.count;i++) {
      stem.getVertexPosition(i,point).applyMatrix4(stem.matrix);
      if(Math.abs(point.y-y)>.07) continue;
      joint.add(point);
      count++;
    }
    return joint.divideScalar(count||1).setY(y);
  }

  function leafPose(tag) {
    if(poses.has(tag)) return poses.get(tag);
    const result=mountHeights[tag||'reference'].map((y,index)=>{
      const leaf=leaves[index];
      const anchor=stemJoint(y);
      // Establish one long axis per leaf pose, shared by the blade and its veins.
      const forward=new THREE.Vector3();
      let radius=0;
      const planes=leaf.surfaces.map(({mesh,toSpecimen,position})=>{
        const coordinates=new Float32Array(position.count*2);
        for(let i=0,j=0;i<position.count;i++,j+=2) {
          mesh.getVertexPosition(i,point).applyMatrix4(toSpecimen).sub(anchor);
          radius=Math.max(radius,point.lengthSq());
          point.y=0;
          forward.addScaledVector(point,point.lengthSq());
          coordinates[j]=point.x;
          coordinates[j+1]=point.z;
        }
        return coordinates;
      });
      forward.normalize();
      const across=new THREE.Vector3(-forward.z,0,forward.x);
      let reach=0;
      for(const plane of planes) for(let i=0;i<plane.length;i+=2) {
        const x=plane[i],z=plane[i+1];
        plane[i]=x*forward.x+z*forward.z;
        plane[i+1]=x*across.x+z*across.z;
        reach=Math.max(reach,plane[i]);
      }
      const fields=planes.map((plane,index)=>{
        const coordinates=new Float32Array(plane.length/2*3);
        const {toLocalGradient}=leaf.surfaces[index];
        for(let i=0,j=0;i<plane.length;i+=2,j+=3) {
          const u=THREE.MathUtils.clamp((plane[i]/reach-.22)/.78,0,1);
          coordinates[j]=u*u*(3-2*u);
          coordinates[j+1]=6*u*(1-u)/(.78*reach);
          coordinates[j+2]=plane[i+1];
        }
        return {coordinates,
          forward:forward.clone().applyMatrix3(toLocalGradient),
          across:across.clone().applyMatrix3(toLocalGradient)};
      });
      return {anchor,across,fields,radius:Math.sqrt(radius)};
    });
    poses.set(tag,result);
    return result;
  }

  function setLeafPose(tag,variation,domeRadius) {
    const needsClearance=tag==='humor-1';
    const optimism=tag.startsWith('optimism-');
    const humor=tag.startsWith('humor-');
    const needsJoints=variation || humor || optimism;
    const key=needsJoints ? tag : 'rest';
    if(key===appliedPose && variation===appliedVariation) return;
    const joints=needsJoints ? leafPose(tag) : null;
    for(const [index,leaf] of leaves.entries()) {
      leaf.posedJoint=null;
      if(joints) {
        const {anchor,across,radius}=joints[index];
        const clearance=needsClearance && humorClearance.find(rule=>rule.index===index);
        if(clearance) leaf.posedJoint=stemJoint(anchor.y-clearance.drop);
        const joint=leaf.posedJoint??anchor;
        section.identity().setPosition(joint);
        if(optimism && index===4) {
          // Turn the upper right leaf and its petiole behind the rays at their stem joint.
          section.multiply(leafTurn.makeRotationY(THREE.MathUtils.degToRad(75)));
        }
        if(variation) {
          // Reserve clearance for wind and shear before widening a long blade.
          const room=.94*domeRadius-Math.hypot(joint.x,joint.z);
          const maxSpan=Math.max(1,room/radius);
          const trim=Math.min(1,maxSpan/variation.span);
          section.multiply(leafTurn.makeScale(trim,1,trim)).multiply(variation.leafFrame);
        }
        if(clearance) {
          section.multiply(leafTurn.makeRotationY(clearance.yaw))
            .multiply(leafTurn.makeRotationAxis(across,clearance.pitch));
        } else if(optimism && variation?.leaf===index) {
          const degrees=[-4,-9,-15][Number(tag.slice(-1))-1];
          section.multiply(leafTurn.makeRotationAxis(across,THREE.MathUtils.degToRad(degrees)));
        }
        section.multiply(offset.makeTranslation(-anchor.x,-anchor.y,-anchor.z));
      }
      for(const {node,rest,posed} of leaf.parts) {
        posed.copy(rest);
        if(joints) posed.premultiply(section);
        if(node===upperPetiole) {
          setPetioleOffset(posed,tag,humor ? rearOffset : null);
        } else if(humor && index===4) {
          posed.premultiply(offset.makeTranslation(rearOffset.x,rearOffset.y,rearOffset.z));
        }
        node.matrix.copy(posed);
        node.matrixWorldNeedsUpdate=true;
      }
    }
    appliedPose=key;
    appliedVariation=variation;
  }

  function update(time,tag,enabled,tipY) {
    if(!enabled) {reset();return;}
    const pose=leafPose(tag);
    const gust=gustAt(time);
    // The compact humor poses need less stem motion to keep the joints clear.
    const tightFoliage=tag==='humor-2'||tag==='humor-3';
    const stemFlex=tightFoliage ? .25 : 1;
    const x=stemFlex*bendX(time);
    const z=stemFlex*bendZ(time);
    for(let i=0;i<attribute.count;i++) {
      const j=i*3,k=weight(restStem[j+1]);
      attribute.array[j]=restStem[j]+x*k;
      attribute.array[j+2]=restStem[j+2]+z*k;
    }
    attribute.needsUpdate=true;
    for(const [i,{parts,surfaces,posedJoint}] of leaves.entries()) {
      const {anchor,fields}=pose[i];
      const joint=posedJoint??anchor;
      const k=weight(joint.y);
      const phase=phases[i],lag=.11+.26*(1-Math.sqrt(k))+.04*i;
      const response=time-lag;
      // Only the three neighboring blades need extra restraint on step 2.
      const leafFlex=tag==='humor-2' && i<3 ? .58 : tag==='humor-3' ? .88 : 1;
      const breeze=leafFlex*(.48*gust+.52*gustAt(response));
      const pitch=breeze*(.015*Math.sin(response*1.41+phase)+.005*Math.sin(response*3.4+phase));
      const roll=breeze*(.012*Math.sin(response*1.19+.61*phase)+.005*Math.sin(response*2.53+.8*phase));
      rotation.set(pitch,0,roll);
      displacement.set(x*k,0,z*k).add(joint);
      section.makeRotationFromEuler(rotation).setPosition(displacement)
        .multiply(offset.makeTranslation(-joint.x,-joint.y,-joint.z));
      for(const {node,posed} of parts) {
        node.matrix.multiplyMatrices(section,posed);
        node.matrixWorldNeedsUpdate=true;
      }
      const leafTime=response-.19;
      const lift=breeze*(.027*Math.sin(leafTime*1.74+.66*phase)+.008*Math.sin(leafTime*3.7+phase));
      const twist=breeze*(.061*Math.sin(leafTime*2.63+phase)+.021*Math.sin(leafTime*4.41+.73*phase));
      for(const [j,{position,rest,up,slope}] of surfaces.entries()) {
        const {coordinates,forward,across}=fields[j],array=position.array;
        const gradient=slope?.array;
        for(let p=0;p<array.length;p+=3) {
          const envelope=coordinates[p];
          const bend=lift+coordinates[p+2]*twist;
          const offset=envelope*bend;
          array[p]=rest[p]+up.x*offset;
          array[p+1]=rest[p+1]+up.y*offset;
          array[p+2]=rest[p+2]+up.z*offset;
          if(gradient) {
            // Inverse transpose of the vertical shear, applied to morphed normals.
            const alongSlope=coordinates[p+1]*bend,acrossSlope=envelope*twist;
            gradient[p]=forward.x*alongSlope+across.x*acrossSlope;
            gradient[p+1]=forward.y*alongSlope+across.y*acrossSlope;
            gradient[p+2]=forward.z*alongSlope+across.z*acrossSlope;
          }
        }
        position.needsUpdate=true;
        if(slope) slope.needsUpdate=true;
      }
    }
    tip.set(x,0,z).multiplyScalar(weight(tipY));
    const leanX=stemFlex*delayedTurn(bendX,time);
    const leanZ=stemFlex*delayedTurn(bendZ,time);
    headTurn.makeRotationFromEuler(rotation.set(1.92*leanZ/height,0,-1.92*leanX/height));
    moving=true;
  }

  return {reset,setLeafPose,update,tip,headTurn};
}
