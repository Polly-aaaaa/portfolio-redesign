import {patchWaterBeads} from './rose_color.js?v=tender134';
// Water is created by an actual rain hit, not by a timed distribution.
export function createWaterBeads(T,root,surface,onDrip){
 const sphere=new T.SphereGeometry(1,16,10),batches=[];let elapsed=-1,serial=0,drainAt=-1;
 const topology=new WeakMap();
 function neighbors(host){if(topology.has(host.geometry))return topology.get(host.geometry);const g=host.geometry,idx=g.index?.array||Array.from({length:g.attributes.position.count},(_,i)=>i),edges=new Map(),faces=new Map(),p=g.attributes.position;
  const vertex=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join(',');
  for(let j=0;j<idx.length;j+=3){const ids=[idx[j],idx[j+1],idx[j+2]];faces.set(ids.join(','),ids);for(let k=0;k<3;k++){const edge=[vertex(ids[(k+1)%3]),vertex(ids[(k+2)%3])].sort().join('|');if(!edges.has(edge))edges.set(edge,[]);edges.get(edge).push({ids,k});}}
  const result={edges,vertex};topology.set(g,result);return result;
 }
 function clear(){for(const b of batches){b.host.remove(b.mesh);b.mesh.geometry.dispose();b.mesh.material.dispose();}batches.length=0;elapsed=-1;serial=0;drainAt=-1;}
 function play(){clear();elapsed=0;for(const host of surface.hosts){const petal=host.material.userData.rose.kind==='petal',count=petal?8:14,geometry=new T.InstancedBufferGeometry();geometry.index=sphere.index;for(const [key,a]of Object.entries(sphere.attributes))geometry.setAttribute(key,a);
  for(const [key,size]of Object.entries({iAnchor:3,iSurfaceNormal:3,iSurfaceUV:2,iRuffle:1,iRadius:1,iBirth:1,iSide:1})){const a=new T.InstancedBufferAttribute(new Float32Array(count*size),size);a.setUsage(T.DynamicDrawUsage);geometry.setAttribute(key,a);}geometry.instanceCount=count;
  const material=new T.MeshPhysicalMaterial({color:0xf3fbff,metalness:0,roughness:.045,transmission:1,thickness:.075,ior:1.333,envMapIntensity:1,clearcoat:.1,clearcoatRoughness:.04,transparent:true,depthWrite:false});
  const growth={value:0};patchWaterBeads(material,host.material,growth);const mesh=new T.Mesh(geometry,material);mesh.name='rose_water_surface_beads';mesh.frustumCulled=false;host.add(mesh);batches.push({host,mesh,growth,slots:Array(count).fill(null)});
 }}
 function impact(hit,size){const b=batches.find(b=>b.host===hit.host);if(!b)return;const nearby=b.slots.find(s=>s&&surface.sample(b.host,s.ids,s.weights).world.distanceTo(hit.point)<.09);if(nearby){nearby.radius=Math.min(.055,Math.cbrt(nearby.radius**3+size**3));return;}
  const index=b.slots.indexOf(null);if(index<0||batches.reduce((n,b)=>n+b.slots.filter(Boolean).length,0)>=240)return;const id=serial++;b.slots[index]={ids:hit.ids.slice(),weights:hit.weights.slice(),birth:elapsed,side:surface.normalAt(hit.host,hit.ids,hit.weights).dot(hit.n)<0?-1:1,radius:Math.min(.052,.024+size*1.1),moving:id%3===0,wait:.65+(id%7)*.13,edge:0};
 }
 function update(dt){if(elapsed<0)return;elapsed+=dt;if(elapsed>27||(drainAt>=0&&elapsed-drainAt>1.65)){clear();return;}
  for(const b of batches){b.growth.value=elapsed;const a=b.mesh.geometry.attributes;
   b.slots.forEach((s,j)=>{if(!s){a.iRadius.setX(j,0);return;}const draining=drainAt>=0&&elapsed-drainAt>s.wait*.35;const moving=draining||(s.moving&&elapsed-s.birth>s.wait&&elapsed<5.1);let sample=surface.sample(b.host,s.ids,s.weights,moving);
    if(moving){const pts=s.ids.map(i=>surface.sample(b.host,[i],[1]).world),n=new T.Vector3().crossVectors(pts[1].clone().sub(pts[0]),pts[2].clone().sub(pts[0])).normalize(),gravity=new T.Vector3(0,-1,0),tangent=gravity.addScaledVector(n,n.y),target=sample.world.clone().addScaledVector(tangent,dt*(draining?.42:.23));
     const weights=T.Triangle.getBarycoord(target,...pts,new T.Vector3());if(weights){const w=weights.toArray(),k=w.indexOf(Math.min(...w));if(w[k]>=0){s.weights=w;}else{const topo=neighbors(b.host),key=[topo.vertex(s.ids[(k+1)%3]),topo.vertex(s.ids[(k+2)%3])].sort().join('|'),next=topo.edges.get(key)?.find(q=>q.ids.join(',')!==s.ids.join(','));
       if(next){const np=next.ids.map(i=>surface.sample(b.host,[i],[1]).world),nw=T.Triangle.getBarycoord(target,...np,new T.Vector3());if(nw){s.ids=next.ids.slice();s.weights=nw.toArray().map(x=>Math.max(.0001,x));const sum=s.weights.reduce((a,b)=>a+b,0);s.weights=s.weights.map(x=>x/sum);}}
       else{s.edge+=dt;s.weights=w.map(x=>Math.max(0,x));const sum=s.weights.reduce((a,b)=>a+b,0);s.weights=s.weights.map(x=>x/sum);if(s.edge>.22){sample=surface.sample(b.host,s.ids,s.weights);onDrip(sample.world,s.radius,b.host);b.slots[j]=null;a.iRadius.setX(j,0);return;}}
     }}sample=surface.sample(b.host,s.ids,s.weights);
    }
    a.iAnchor.setXYZ(j,...sample.p.toArray());a.iSurfaceNormal.setXYZ(j,...sample.n.toArray());a.iSurfaceUV.setXY(j,sample.uv.x,sample.uv.y);a.iRuffle.setX(j,sample.ruf);a.iSide.setX(j,s.side);a.iBirth.setX(j,s.birth);const fade=drainAt<0?1:1-Math.min(1,Math.max(0,(elapsed-drainAt-.32-s.wait*.12)/1.12))**2;a.iRadius.setX(j,s.radius*fade);if(fade<=0)b.slots[j]=null;
   });for(const attr of Object.values(a))if(attr.isInstancedBufferAttribute)attr.needsUpdate=true;
  }
 }
 return {play,begin(){elapsed=0;},drain(){if(elapsed>=0&&drainAt<0)drainAt=elapsed;},update,clear,impact,batches};
}
