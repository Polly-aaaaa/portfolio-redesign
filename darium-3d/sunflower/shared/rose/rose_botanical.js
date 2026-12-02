// Small geometry refinements in the existing asset's local coordinates.
export function blendRightLeafRoot(THREE,root){
 const mesh=root.getObjectByName('v2leaf_R1'),stem=root.getObjectByName('stem');if(!mesh?.visible||!stem?.visible)return;
 let cache=mesh.userData.rootBlend;
 if(!cache){const g=mesh.geometry.clone();for(const name of ['position','normal']){const a=g.attributes[name],values=new Float32Array(a.count*3);for(let i=0;i<a.count;i++){values[i*3]=a.getX(i);values[i*3+1]=a.getY(i);values[i*3+2]=a.getZ(i);}g.setAttribute(name,new THREE.BufferAttribute(values,3));}mesh.geometry=g;cache=mesh.userData.rootBlend={positions:g.attributes.position.array.slice(),normals:g.attributes.normal.array.slice()};}
 const g=mesh.geometry,P=g.attributes.position,V=g.attributes.uv;P.array.set(cache.positions);root.updateMatrixWorld(true);
 const base=mesh.getVertexPosition(0,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld),p=new THREE.Vector3();
 if(!cache.tip){const near=[];for(let i=0;i<stem.geometry.attributes.position.count;i++){stem.getVertexPosition(i,p).applyMatrix4(stem.matrixWorld);near.push([p.distanceToSquared(base),i]);}cache.tip=near.sort((a,b)=>a[0]-b[0]).slice(0,8).map(v=>v[1]);}
 const target=new THREE.Vector3();for(const i of cache.tip)target.add(stem.getVertexPosition(i,p).applyMatrix4(stem.matrixWorld));target.multiplyScalar(1/cache.tip.length);
 const inv=new THREE.Matrix4().copy(mesh.matrixWorld).invert(),delta=target.applyMatrix4(inv).sub(base.applyMatrix4(inv));
 for(let i=0;i<P.count;i++){const t=Math.max(0,Math.min(1,(V.getY(i)-.88)/.12)),w=t*t*(3-2*t);P.setXYZ(i,P.getX(i)+delta.x*w,P.getY(i)+delta.y*w,P.getZ(i)+delta.z*w);}
 P.needsUpdate=true;g.computeVertexNormals();const N=g.attributes.normal;for(let i=0;i<N.count;i++)if(V.getY(i)<=.88)N.setXYZ(i,cache.normals[i*3],cache.normals[i*3+1],cache.normals[i*3+2]);g.computeBoundingSphere();
}
export function refineFidelityEdge(THREE,mesh){
  if(mesh.userData.botanicalTeeth)return;
  const g=mesh.geometry.clone(),p=g.attributes.position,uv=g.attributes.uv,grid=g.attributes.uv3;if(!uv||!grid)return;
  let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;
  const center=new THREE.Vector3();
  for(let i=0;i<p.count;i++){u0=Math.min(u0,uv.getX(i));u1=Math.max(u1,uv.getX(i));v0=Math.min(v0,uv.getY(i));v1=Math.max(v1,uv.getY(i));center.add(new THREE.Vector3().fromBufferAttribute(p,i));}center.divideScalar(p.count);
  const uc=(u0+u1)/2,vc=(v0+v1)/2,bins=180,outline=new Float32Array(bins),polar=[];
  for(let i=0;i<p.count;i++){
    const x=(uv.getX(i)-uc)/(u1-u0),y=(uv.getY(i)-vc)/(v1-v0),a=Math.atan2(y,x),r=Math.hypot(x,y),bin=Math.floor((a+Math.PI)/(2*Math.PI)*bins)%bins;
    polar.push({a,r,bin});outline[bin]=Math.max(outline[bin],r);
  }
  for(let i=0;i<p.count;i++){
    const {a,r,bin}=polar[i];let edge=0;for(let j=-2;j<=2;j++)edge=Math.max(edge,outline[(bin+j+bins)%bins]);
    const band=THREE.MathUtils.smoothstep(r/Math.max(edge,1e-6),.88,.98);
    const protect=THREE.MathUtils.smoothstep(grid.getY(i),.08,.18);
    // Fine asymmetric teeth: tips remain on the approved outline, valleys inset.
    const wave=((a+Math.PI)/(2*Math.PI)*58)%1;
    const notch=1-Math.pow(Math.max(0,1-Math.abs(wave-.42)/.42),2);
    const scale=1-.022*band*protect*notch;
    const v=new THREE.Vector3().fromBufferAttribute(p,i).sub(center).multiplyScalar(scale).add(center);p.setXYZ(i,v.x,v.y,v.z);
    for(const m of g.morphAttributes.position||[]){if(g.morphTargetsRelative)m.setXYZ(i,m.getX(i)*scale,m.getY(i)*scale,m.getZ(i)*scale);else {const q=new THREE.Vector3().fromBufferAttribute(m,i).sub(center).multiplyScalar(scale).add(center);m.setXYZ(i,q.x,q.y,q.z);}}
  }
  g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();mesh.geometry=g;mesh.userData.botanicalTeeth=true;
}

// Variant A: retain blade width, bend, attachment and thickness; shorten free
// length by 15%. Apply once to a clone of each existing five-blade export.
export function shortenSepals(THREE, mesh) {
  if(mesh.userData.sepalShortA)return;
  const g=mesh.geometry.clone(),p=g.attributes.position,uv=g.attributes.uv;
  const stride=p.count/5;
  const anchors=new Float32Array(p.count*3),tips=new Float32Array(p.count*3),blades=new Float32Array(p.count);
  if(!uv || !Number.isInteger(stride))throw new Error('Unexpected sepal topology');
  for(let blade=0;blade<5;blade++){
    const start=blade*stride,end=start+stride,root=new THREE.Vector3();let count=0;
    for(let i=start;i<end;i++)if(uv.getY(i)>.999&&Math.abs(uv.getX(i)-.5)<.001){root.add(new THREE.Vector3().fromBufferAttribute(p,i));count++;}
    if(!count)throw new Error('Sepal base missing');root.divideScalar(count);
    // Average each cross-section to preserve its original width and thickness.
    const rows=new Map();
    for(let i=start;i<end;i++){const key=Math.round(uv.getY(i)*100000);let row=rows.get(key);if(!row){row={sum:new THREE.Vector3(),n:0};rows.set(key,row);}row.sum.add(new THREE.Vector3().fromBufferAttribute(p,i));row.n++;}
    for(const row of rows.values())row.sum.divideScalar(row.n);
    const tip=rows.get(Math.min(...rows.keys())).sum;
    for(let i=start;i<end;i++){root.toArray(anchors,i*3);tip.toArray(tips,i*3);blades[i]=blade;}
    for(let i=start;i<end;i++){
      const t=1-uv.getY(i),row=rows.get(Math.round(uv.getY(i)*100000));
      const offset=row.sum.clone().sub(root).multiplyScalar(-.15*THREE.MathUtils.smoothstep(t,0,.18));
      p.setXYZ(i,p.getX(i)+offset.x,p.getY(i)+offset.y,p.getZ(i)+offset.z);
    }
  }
  g.setAttribute('aSepalBlade',new THREE.BufferAttribute(blades,1));g.setAttribute('aSepalRoot',new THREE.BufferAttribute(anchors,3));g.setAttribute('aSepalTip',new THREE.BufferAttribute(tips,3));
  g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();mesh.geometry=g;mesh.userData.sepalShortA=true;
}


// Fold each existing blade about its own attachment, never about the bud centre.
export const SEPAL_CLOSE_GLSL = /* glsl */`
uniform float uCloseS, uSepL, uSepB, uSepGrow; uniform mat4 uO2H, uH2O;
attribute vec3 aSepalRoot, aSepalTip; attribute float aSepalBlade;
uniform float uSepFit,uSepLift; uniform vec2 uSepCurve[45];
vec3 roseSepalShape(vec3 p,float fit){
  if(uCloseS<=0.0)return p;
  vec3 attachment=(uO2H*vec4(aSepalRoot,1.0)).xyz;vec3 base=attachment+vec3(0.,uSepLift,0.);
  vec3 tip=(uO2H*vec4(aSepalTip,1.0)).xyz;
  vec3 q=(uO2H*vec4(p,1.0)).xyz-attachment;
  vec2 axis=normalize(tip.xz-base.xz),side=vec2(-axis.y,axis.x);
  float along=dot(q.xz,axis),across=dot(q.xz,side);
  float t=clamp(1.0-uv.y,0.0,1.0);
  // The free blade draws closer while its tip curls upward; the attachment stays fixed.
  float reach=1.0-0.26*uCloseS*smoothstep(0.04,0.55,t);
  along*=reach;
  float rise=q.y*reach;
  float angle=uCloseS*(1.12+0.28*smoothstep(0.20,1.0,t))*smoothstep(0.04,0.30,t);
  float ca=cos(angle),sa=sin(angle);
  vec3 outP=base+vec3(axis.x*(along*ca-rise*sa)+side.x*across,along*sa+rise*ca,axis.y*(along*ca-rise*sa)+side.y*across);
  int row=int(floor(t*8.0)),offset=int(aSepalBlade)*9;
  vec2 curve=mix(uSepCurve[offset+row],uSepCurve[offset+min(row+1,8)],fract(t*8.0));
  vec3 fitted=vec3(base.x+axis.x*curve.x+side.x*across,curve.y+base.y-uSepCurve[offset].y,base.z+axis.y*curve.x+side.y*across);
  outP=mix(outP,fitted,fit*smoothstep(0.04,0.20,t));
  return (uH2O*vec4(outP,1.0)).xyz;
}
vec3 roseSepalClose(vec3 p){return roseSepalShape(p,uSepFit);}
vec3 roseSepalNormal(vec3 p,vec3 n){
  vec3 a=abs(n.x)<0.9?vec3(1.,0.,0.):vec3(0.,1.,0.);
  vec3 t1=normalize(cross(n,a)),t2=cross(n,t1),p0=roseSepalShape(p,0.0);
  vec3 m=cross(roseSepalShape(p+t1*.002,0.0)-p0,roseSepalShape(p+t2*.002,0.0)-p0);
  vec3 folded=dot(m,n)<0.0?-normalize(m):normalize(m);
  float t=clamp(1.0-uv.y,0.0,1.0),weight=uSepFit*smoothstep(0.04,0.20,t);
  if(weight<=0.0)return folded;
  vec3 base=(uO2H*vec4(aSepalRoot,1.0)).xyz,tip=(uO2H*vec4(aSepalTip,1.0)).xyz;
  vec2 axis=normalize(tip.xz-base.xz);int row=min(int(floor(t*8.0)),7),offset=int(aSepalBlade)*9;
  vec2 tangent=uSepCurve[offset+row+1]-uSepCurve[offset+row];
  vec3 fitted=normalize(mat3(uH2O)*vec3(axis.x*tangent.y,-tangent.x,axis.y*tangent.y));
  if(dot(fitted,folded)<0.0)fitted=-fitted;
  return normalize(mix(folded,fitted,weight));
}

`;
// CPU counterpart for geometric validation; returns the original local point when open.
export function sepalPoint(T,host,p,uv,index){
  const U=host.material.userData.roseU,c=U?.uCloseS?.value||0;
  if(!c||!U.uO2H)return p;
  const g=host.geometry;
  const base=new T.Vector3().fromBufferAttribute(g.attributes.aSepalRoot,index).applyMatrix4(U.uO2H.value);
  const tip=new T.Vector3().fromBufferAttribute(g.attributes.aSepalTip,index).applyMatrix4(U.uO2H.value);
  const q=p.applyMatrix4(U.uO2H.value).sub(base),dx=tip.x-base.x,dz=tip.z-base.z,len=Math.hypot(dx,dz),ax=dx/len,az=dz/len;
  const free=Math.max(0,Math.min(1,1-uv.y)),blend=T.MathUtils.smoothstep(free,.04,.30),reach=1-.26*c*T.MathUtils.smoothstep(free,.04,.55);
  const along=(q.x*ax+q.z*az)*reach,across=-q.x*az+q.z*ax,rise=q.y*reach,angle=c*(1.12+.28*T.MathUtils.smoothstep(free,.20,1))*blend,ca=Math.cos(angle),sa=Math.sin(angle),r=along*ca-rise*sa,y=along*sa+rise*ca;
  base.y+=U.uSepLift?.value||0;
  let x=base.x+ax*r-az*across,yy=base.y+y,z=base.z+az*r+ax*across;
  const curve=U.uSepCurve?.value,w=(U.uSepFit?.value||0)*T.MathUtils.smoothstep(free,.04,.20);
  if(w&&curve){const blade=g.attributes.aSepalBlade.getX(index),row=Math.floor(free*8),f=free*8-row,k=(blade*9+row)*2,n=(blade*9+Math.min(row+1,8))*2,d=curve[k]+(curve[n]-curve[k])*f,h=curve[k+1]+(curve[n+1]-curve[k+1])*f+base.y-curve[blade*18+1];x+=(base.x+ax*d-az*across-x)*w;yy+=(h-yy)*w;z+=(base.z+az*d+ax*across-z)*w;}
  return p.set(x,yy,z).applyMatrix4(U.uH2O.value);
}
