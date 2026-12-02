import * as THREE from 'three';

const referenceDirection=new THREE.Vector3(.48,.045,.876).normalize();
const viewerDirection=new THREE.Vector3(.31,-.055,.951).normalize();

export function portraitOrientation(headParts,stem,stemBottom,displayHeight) {
  const axes=new THREE.Matrix4().extractRotation(headParts[0].matrix);
  const forward=new THREE.Vector3(0,1,0).transformDirection(axes);
  const turn=new THREE.Matrix4().makeRotationFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(forward,referenceDirection));

  const pivot=new THREE.Vector3(),point=new THREE.Vector3();
  const positions=stem.geometry.attributes.position;
  const tipHeight=stem.geometry.boundingBox.max.y-.053;
  let count=0;
  for(let i=0;i<positions.count;i++) {
    if(positions.getY(i)<=tipHeight) continue;
    pivot.add(point.fromBufferAttribute(positions,i).applyMatrix4(stem.matrix));
    count++;
  }
  pivot.divideScalar(count);

  let top=stemBottom;
  const toSpecimen=new THREE.Matrix4();
  for(const part of headParts) part.traverse(mesh=>{
    if(!mesh.isMesh) return;
    toSpecimen.copy(part.matrix);
    if(mesh!==part) toSpecimen.multiply(mesh.matrix);
    const vertices=mesh.geometry.attributes.position;
    for(let i=0;i<vertices.count;i++) {
      point.fromBufferAttribute(vertices,i).applyMatrix4(toSpecimen).sub(pivot).applyMatrix4(turn).add(pivot);
      top=Math.max(top,point.y);
    }
  });
  // Use the reference fit for scale and aim at the default viewing position.
  turn.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(forward,viewerDirection));
  return {scale:displayHeight/(top-stemBottom),turn};
}

export function captureDomeFit(specimen,meshes,foot,shape) {
  specimen.updateWorldMatrix(true,true);
  const inverse=specimen.matrixWorld.clone().invert();
  return {foot:foot.clone(),shape,entries:Array.from(meshes,mesh=>({
    mesh,transform:new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),
  }))};
}

export function scaleDomeFit({foot,entries,shape},{radius,height,cap,mountingHeight},desiredScale) {
  const point=new THREE.Vector3();
  const sampleHeight=.02;
  const envelope=new Map();

  for(const {mesh,transform} of entries) {
    const positions=mesh.geometry.attributes.position;
    for(let i=0;i<positions.count;i++) {
      mesh.getVertexPosition(i,point).applyMatrix4(transform).sub(foot);
      if(shape) point.applyMatrix4(shape);
      const radial=Math.hypot(point.x,point.z);
      // Reserve the full rigid wind sway around the socket in both axes.
      const r=radial+.018*Math.max(0,point.y);
      const row=Math.ceil((point.y+.018*radial)/sampleHeight);
      if(r>(envelope.get(row)??-1)) envelope.set(row,r);
    }
  }

  const shoulder=height-cap;
  const clearance=.055;
  const rows=[...envelope];
  function fits(scale) {
    return rows.every(([row,r])=>{
      const y=row*sampleHeight*scale+mountingHeight+clearance;
      return Math.hypot((r*scale+clearance)/radius,Math.max(0,y-shoulder)/cap)<=1;
    });
  }
  if(fits(desiredScale)) return desiredScale;
  let low=0,high=desiredScale;
  for(let i=0;i<20;i++) {
    const middle=(low+high)/2;
    if(fits(middle)) low=middle;
    else high=middle;
  }
  return low;
}

export function scaleInsideDome(specimen,meshes,foot,space,desiredScale,shape) {
  return scaleDomeFit(captureDomeFit(specimen,meshes,foot,shape),space,desiredScale);
}
