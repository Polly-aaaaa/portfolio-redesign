import {rosePairCupProfile,rosePassionFold,roseRuffleH} from './rose_color.js?v=140';
const clamp=x=>Math.max(0,Math.min(1,x));
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
// CPU counterpart of the rose's vertex deformation, used only by rain collision.
// The rendered rose and its materials are never replaced by this collider.
export function surfacePoint(T,host,p,uv,normal,ruffle=0,headOnly=false){
 const U=host.material.userData.roseU, v=k=>{const x=U[k]?.value??0;return Array.isArray(x)?(x.length===4?new T.Vector4(...x):x.length===3?new T.Vector3(...x):new T.Vector2(...x)):x;},kind=host.material.userData.rose.kind;
 if(kind==='petal'){
  p.addScaledVector(normal,ruffle*roseRuffleH(uv.x,uv.y,{ruf:v('uRuf'),k:v('uRufK'),depth:v('uRufDepth'),v0:v('uRufV0'),v1:v('uRufV1'),asp:v('uRufAsp'),n0:v('uRufN0'),n1:v('uRufN1'),ph:v('uRufPh'),cr:v('uRufCr')}));
  p.applyMatrix4(v('uO2H'));
  let rh=Math.hypot(p.x,p.z),az=Math.atan2(p.z,p.x),yy=1-uv.y,au=Math.abs(uv.x-.5)*2;
  if(v('uSensW')>0&&rh>1e-6){let dd=az-v('uPhiC');dd-=2*Math.PI*Math.floor((dd+Math.PI)/(2*Math.PI));az=v('uPhiC')+dd*(1+v('uSensW')*sm(.12,.85,yy));p.x=Math.cos(az)*rh;p.z=Math.sin(az)*rh;}
  let e=1-sm(0,.34,Math.min(1-au,(1-yy)*2.2));
  let tip=v('uRefl')*sm(.78,1,v('uReflTi'))*sm(.42,.85,yy)*e*e+v('uChaRoll')*sm(.45,1,au)**2*sm(.4,.95,yy)+v('uSensRoll')*sm(.55,1,yy)**2*(.6+.4*(1-au));
  tip*=1-v('uClose');if(tip>0){rh=Math.max(Math.hypot(p.x,p.z),1e-6);p.x+=p.x/rh*tip;p.z+=p.z/rh*tip;p.y-=.5*tip;}
  rh=Math.hypot(p.x,p.z);const teaKeep=1-.45*v('uSoftBud')*v('uClose'),squeeze=1/(1+v('uTeaA')*teaKeep*rh);p.x*=squeeze;p.z*=squeeze;p.y=p.y*mix(1,v('uTeaY'),teaKeep)+v('uTeaB')*teaKeep*rh*rh;
  const belly=1+v('uTeaBelly')*teaKeep*sm(0,v('uTeaBY'),p.y)*(1-.66*sm(v('uTeaBY'),v('uTeaBY')+v('uTeaBW'),p.y));p.x*=belly;p.z*=belly;
  let rr=p.length();rh=Math.hypot(p.x,p.z);
  if(rr>1e-6&&rh>1e-7){const ph=Math.atan2(rh,p.y),so=clamp((ph-.87)/.7),rigid=v('uBloomRigid');let ph2=ph+v('uBloom')*mix(Math.sin(2*Math.min(ph,1.5708)),sm(.05,.7,ph)*(1-.85*sm(1.25,2.1,ph)),rigid)+v('uBloomO')*mix(so*so*(3-2*so),sm(.5,1,ph)*(1-.85*sm(1.25,2.1,ph)),rigid);
   ph2-=v('uLiftO')*sm(1.3,2.3,ph2);ph2*=1-(.72-.025*v('uSoftBud'))*v('uClose')+.055*4*v('uClose')*(1-v('uClose'))*sm(.20,.95,yy);rr*=1-.06*v('uClose');p.set(p.x/rh*Math.sin(ph2)*rr,Math.cos(ph2)*rr*(1+(.06-.11*v('uSoftBud'))*v('uClose')),p.z/rh*Math.sin(ph2)*rr);
   if(v('uClose')>0){const yn=clamp(p.y/Math.max(v('uCloseL'),.001)),ss=Math.max(0,Math.sin(3.14159*clamp(.16+.78*yn))),softProf=v('uCloseB')*ss**.60*(1-.45*sm(.56,1,yn))+.13,prof=mix(1,mix(v('uCloseB')*Math.max(0,Math.sin(3.14159*clamp(.16+.78*yn)))**.65*(1-.55*sm(.48,1,yn))+.12,softProf,v('uSoftBud')),v('uClose')),a=v('uClose')*v('uCloseTw')*sm(.1,.95,yn),x=p.x,z=p.z;p.x=(Math.cos(a)*x-Math.sin(a)*z)*prof;p.z=(Math.sin(a)*x+Math.cos(a)*z)*prof;const softC=v('uSoftBud')*v('uClose')**2,az=Math.atan2(p.z,p.x),scale=1+.025*softC*Math.sin(az+.7)*sm(.10,.65,yn);p.x*=scale;p.z*=scale;p.y-=.025*softC*v('uCloseL')*sm(.55,1,yn)*(.5+.5*Math.sin(az*2+.4));}
   const open=v('uPairCupOpen'),cupStrength=v('uPairCup')*open,curl=v('uLowerCurl')*open,handover=v('uCupHandover')*sm(.60,1,open);
   if(cupStrength>0||curl>0||handover>0){
    const [cupScale,cupHeight]=rosePairCupProfile(Math.hypot(p.x,p.z),p.y,cupStrength,curl,handover);
    p.set(p.x*cupScale,cupHeight,p.z*cupScale);
   }
   const fold = rosePassionFold(uv.x, yy, v('uPassionFold'), open);
   if (fold > 0) {
    p.x *= 1 + 0.045 * fold;
    p.z *= 1 + 0.045 * fold;
    p.y -= 0.28 * fold;
   }
  }if(headOnly)return p;p.applyMatrix4(v('uH2O'));
 }
 const water=new T.Vector3().crossVectors(v('uWaterRotation'),p.clone().sub(v('uWaterPivot')));
 const toRose=new T.Matrix4().multiplyMatrices(v('uRoseInv'),host.matrixWorld),R=new T.Matrix3().setFromMatrix4(toRose);
 const pr=p.clone().applyMatrix4(toRose),anc=v('uAnc').clone().applyMatrix4(toRose),wind=v('uWind'),t=v('uTime')*wind.z,ph=v('uWindSeed')*6.2832;
 const gust=.78+.14*Math.sin(t*.29)+.08*Math.sin(t*.71+1.7);
 const osc=(t,ph)=>.55*Math.sin(t*2.1+ph)+.3*Math.sin(t*3.4+1.3*ph+.7)+.15*Math.sin(t*5.6+2.1*ph+1.9);
 const sway=y=>{const h=clamp((y+2.6)/3.9),k=wind.x*gust*h*h;return new T.Vector3(k*(.25+osc(t,0)),0,.6*k*osc(t*.93,2.4));};
 const mode=v('uWindMode');let d;
 if(mode<.5)d=sway(pr.y);else{const piv=mode<1.5?v('uHeadPivot'):anc,k=wind.x*gust*2*clamp((piv.y+2.6)/3.9)/3.9,w=new T.Vector3(.6*k*osc(t*.93,2.4),0,-k*(.25+osc(t,0)));
  if(mode>1.5){const ax=new T.Vector3(1,0,0).applyMatrix3(R).normalize(),side=new T.Vector3().crossVectors(ax,new T.Vector3(0,1,0)).addScalar(.0001).normalize();let tw=.6*Math.sin(t*5.3+ph)+.4*Math.sin(t*8.9+2.3*ph),nod=.6*Math.sin(t*4.1+1.7*ph)+.4*Math.sin(t*7.4+.7*ph),gain=1;
   if(v('uVerWind')>.5){const rate=.94+.12*v('uWindSeed');gain=1.38;tw=.68*Math.sin(t*3.8*rate+ph)+.22*Math.sin(t*6.2*rate+2.3*ph)+.10*Math.sin(t*1.15+ph);nod=.70*Math.sin(t*2.9*rate+1.7*ph)+.20*Math.sin(t*5.1*rate+.7*ph)+.10*Math.sin(t*.92+ph);}
   w.addScaledVector(ax,gain*wind.y*gust*tw).addScaledVector(side,gain*wind.y*gust*.7*nod);
  }d=sway(piv.y).add(new T.Vector3().crossVectors(w,pr.clone().sub(piv)));
  if(mode<1.5)d.add(new T.Vector3().crossVectors(new T.Vector3(Math.sin(t*6.1+ph),0,Math.sin(t*7.7+1.9*ph)).multiplyScalar(wind.y*.025*gust),pr.clone().sub(anc)));
 }
 const bend=v('uBend'),h=clamp(((mode>1.5?anc:pr).y-bend.y)/(bend.z-bend.y));d.multiplyScalar(wind.w);d.x+=bend.x*Math.sin(Math.PI*h)+v('uBendS').x*Math.sin(2*Math.PI*h)*(1-.45*h);
 return p.add(d.applyMatrix3(R.clone().invert())).add(water).applyMatrix4(host.matrixWorld);
}
export function createRainSurface(T,root){
 const hosts=[],triangles=[],cell=.16;
 const key=(x,z)=>`${x},${z}`;
 const normal=(o,i)=>{const n=new T.Vector3().fromBufferAttribute(o.geometry.attributes.normal,i),base=n.clone();(o.geometry.morphAttributes.normal||[]).forEach((a,k)=>{const w=o.morphTargetInfluences?.[k]||0;if(w){const d=new T.Vector3().fromBufferAttribute(a,i);if(!o.geometry.morphTargetsRelative)d.sub(base);n.addScaledVector(d,w);}});return n.normalize();};
 function sample(o,ids,weights,world=true){const p=new T.Vector3(),n=new T.Vector3(),uv=new T.Vector2();let ruf=0;ids.forEach((i,k)=>{p.addScaledVector(o.getVertexPosition(i,new T.Vector3()),weights[k]);n.addScaledVector(normal(o,i),weights[k]);uv.x+=o.geometry.attributes.uv.getX(i)*weights[k];uv.y+=o.geometry.attributes.uv.getY(i)*weights[k];ruf+=(o.geometry.attributes.rufS?.getX(i)||0)*weights[k];});n.normalize();return {p,n,uv,ruf,world:world?surfacePoint(T,o,p.clone(),uv,n,ruf):null};}
 const records=[];
 const frame=points=>{const [o,x,y,z]=points;return new T.Matrix4().makeBasis(x.clone().sub(o),y.clone().sub(o),z.clone().sub(o)).setPosition(o);};
 function probes(host){const uv=new T.Vector2(.5,.5),n=new T.Vector3(0,1,0);return [new T.Vector3(),new T.Vector3(1,0,0),new T.Vector3(0,1,0),new T.Vector3(0,0,1)].map(p=>surfacePoint(T,host,p,uv,n,0));}
 function* buildSteps(){hosts.length=0;records.length=0;triangles.length=0;root.updateMatrixWorld(true);root.traverse(o=>{let visible=true;for(let q=o;q;q=q.parent)visible&&=q.visible;const U=o.material?.userData?.roseU,k=o.material?.userData?.rose?.kind;if(visible&&U&&(k==='petal'||k==='leaf'&&U.uWindMode.value===2))hosts.push(o);});
  for(const host of hosts){const grid=new Map(),g=host.geometry,points=[],idx=g.index?.array||Array.from({length:g.attributes.position.count},(_,i)=>i);
   const time=host.material.userData.roseU.uTime,stamp=time.value;
   for(let i=0;i<g.attributes.position.count;i++){const live=time.value;time.value=stamp;points.push(sample(host,[i],[1]).world);time.value=live;if(i%128===127)yield;}
   const liveTime=time.value;time.value=stamp;const baseInverse=frame(probes(host)).invert();time.value=liveTime;
   const rec={host,grid,box:new T.Box3().setFromPoints(points),baseInverse,delta:new T.Matrix4(),inverse:new T.Matrix4()};records.push(rec);
   for(let j=0;j<idx.length;j+=3){if(j%768===0)yield;const ids=[idx[j],idx[j+1],idx[j+2]],a=points[ids[0]],b=points[ids[1]],c=points[ids[2]],n=new T.Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a)).normalize();if(Math.abs(n.y)<.04)continue;if(n.y<0)n.negate();const tr={host,ids,a,b,c,n};triangles.push(tr);
    for(let x=Math.floor(Math.min(a.x,b.x,c.x)/cell);x<=Math.floor(Math.max(a.x,b.x,c.x)/cell);x++)for(let z=Math.floor(Math.min(a.z,b.z,c.z)/cell);z<=Math.floor(Math.max(a.z,b.z,c.z)/cell);z++){const k=key(x,z);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(tr);}
   }
  }refresh(1);
 }
 // Morph/bloom state is fixed for a watering run. Reuse its tessellation;
 // update the host motion each frame instead of rebuilding every vertex.
 function build(){for(const _ of buildSteps()){} }
 async function prepare(valid=()=>true){const it=buildSteps();let done=false;while(!done&&valid()){const start=performance.now();do{done=it.next().done;}while(!done&&performance.now()-start<4);if(!done)await new Promise(resolve=>setTimeout(resolve,0));}if(!valid())it.return();return done&&valid();}
 function refresh(dt){root.updateMatrixWorld(true);for(const r of records){r.delta.multiplyMatrices(frame(probes(r.host)),r.baseInverse);r.inverse.copy(r.delta).invert();}}
 function hit(from,to,exclude=0){let best=null,worldDistance=from.distanceTo(to)+.00001;
  for(const rec of records){if(rec.host.id===exclude)continue;const start=from.clone().applyMatrix4(rec.inverse),end=to.clone().applyMatrix4(rec.inverse),dir=end.clone().sub(start),length=dir.length();if(length<1e-8)continue;const ray=new T.Ray(start,dir.divideScalar(length)),seen=new Set();const entry=ray.intersectBox(rec.box,new T.Vector3());if(!entry||(!rec.box.containsPoint(start)&&entry.distanceTo(start)>length))continue;
   for(let x=Math.floor(Math.min(start.x,end.x)/cell);x<=Math.floor(Math.max(start.x,end.x)/cell);x++)for(let z=Math.floor(Math.min(start.z,end.z)/cell);z<=Math.floor(Math.max(start.z,end.z)/cell);z++)for(const tr of rec.grid.get(key(x,z))||[]){if(seen.has(tr))continue;seen.add(tr);const p=ray.intersectTriangle(tr.a,tr.b,tr.c,false,new T.Vector3());if(p){const world=p.clone().applyMatrix4(rec.delta),d=world.distanceTo(from);if(d<worldDistance){worldDistance=d;const b=T.Triangle.getBarycoord(p,tr.a,tr.b,tr.c,new T.Vector3());best={...tr,point:world,n:tr.n.clone().transformDirection(rec.delta),weights:b.toArray()};}}}
  }return best;
 }
 function normalAt(host,ids,weights){const s=sample(host,ids,weights),a=new T.Vector3().crossVectors(s.n,Math.abs(s.n.x)<.9?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize(),b=new T.Vector3().crossVectors(s.n,a);const p1=surfacePoint(T,host,s.p.clone().addScaledVector(a,.001),s.uv,s.n,s.ruf).sub(s.world),p2=surfacePoint(T,host,s.p.clone().addScaledVector(b,.001),s.uv,s.n,s.ruf).sub(s.world);return p1.cross(p2).normalize();}
 return {build,prepare,refresh,hit,sample,normalAt,hosts,triangles};
}
