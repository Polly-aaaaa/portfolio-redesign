import {surfacePoint} from './rose_water_surface.js?v=tender134';

// Fit the closed calyx to the real morphed petal shell, once per gene change.
// The animation only blends this cached contour; it does not rebuild triangles per frame.
export function fitClosedSepals(root,close){
 const T=root.userData.roseThree;if(!T)return;
 const sepals=[],petals=[],cups=[];root.traverse(o=>{if(!o.isMesh||!o.material.userData.roseU)return;let shown=true;for(let p=o;p;p=p.parent)shown&&=p.visible;if(!shown)return;const r=o.material.userData.rose;if(o.material.userData.roseU.uCalyxLift)cups.push(o);if(r?.sepal)sepals.push(o);else if(r?.kind==='petal')petals.push(o);});
 if(close<=0){for(const o of sepals){o.material.userData.roseU.uSepFit.value=0;o.material.userData.roseU.uSepLift.value=0;}for(const o of cups)o.material.userData.roseU.uCalyxLift.value=0;return;}
 if(!root.userData.sepalContourReady){
  const started=performance.now(),points=[],saved=[],anchors=[];let budBase=Infinity;
  for(const o of petals){const U=o.material.userData.roseU;saved.push([U,U.uClose.value,U.uPairCupOpen?.value]);U.uClose.value=1;if(U.uPairCupOpen)U.uPairCupOpen.value=0;}
  try{
   for(const o of petals){const meta=o.material.userData.rose;if(meta.pomp?!/^pg/.test(meta.key||''):(meta.ti||0)<.65)continue;const g=o.geometry,P=g.attributes.position,uv=g.attributes.uv,N=g.attributes.normal,out=new Float64Array(P.count*3),p=new T.Vector3(),n=new T.Vector3(),v=new T.Vector2();
    for(let i=0;i<P.count;i++){o.getVertexPosition(i,p);n.fromBufferAttribute(N,i);v.fromBufferAttribute(uv,i);surfacePoint(T,o,p,v,n,g.attributes.rufS?.getX(i)||0,true);p.toArray(out,i*3);budBase=Math.min(budBase,p.y);}
    points.push({out,index:g.index.array});
    const lowest=Array.from({length:P.count},(_,i)=>i).sort((a,b)=>out[a*3+1]-out[b*3+1]).slice(0,32);
    for(const i of lowest)anchors.push({host:o,p:o.getVertexPosition(i,new T.Vector3()),uv:new T.Vector2().fromBufferAttribute(uv,i),n:new T.Vector3().fromBufferAttribute(N,i),ruffle:g.attributes.rufS?.getX(i)||0});
   }
  }finally{for(const [U,c,open] of saved){U.uClose.value=c;if(U.uPairCupOpen)U.uPairCupOpen.value=open;}}
  const L=root.userData.closeL||1,planes=new Map();
  let rootY=0,rootR=0,rootCount=0;for(const o of sepals){const g=o.geometry,U=o.material.userData.roseU,stride=g.attributes.position.count/5;for(let blade=0;blade<5;blade++){const anchor=new T.Vector3().fromBufferAttribute(g.attributes.aSepalRoot,blade*stride).applyMatrix4(U.uO2H.value);rootY+=anchor.y;rootR+=Math.hypot(anchor.x,anchor.z);rootCount++;}}
  root.userData.sepalRootBaseY=rootY/rootCount;root.userData.sepalRootRadius=rootR/rootCount;root.userData.sepalContourAnchors=anchors;
  const lift=budBase-.012*L-rootY/rootCount;root.userData.sepalContourLift=lift;root.userData.sepalBudBase=budBase;
  const slice=y=>{const key=Math.round(y/(.002*L));if(planes.has(key))return planes.get(key);const segments=[];
   for(const {out,index} of points)for(let j=0;j<index.length;j+=3){const ids=[index[j]*3,index[j+1]*3,index[j+2]*3];if(y<Math.min(out[ids[0]+1],out[ids[1]+1],out[ids[2]+1])||y>Math.max(out[ids[0]+1],out[ids[1]+1],out[ids[2]+1]))continue;const hits=[];
    for(let e=0;e<3;e++){const a=ids[e],b=ids[(e+1)%3],dy=out[b+1]-out[a+1];if(Math.abs(dy)<1e-10)continue;const t=(y-out[a+1])/dy;if(t>=0&&t<=1)hits.push([out[a]+(out[b]-out[a])*t,out[a+2]+(out[b+2]-out[a+2])*t]);}
    if(hits.length>=2)segments.push([hits[0][0],hits[0][1],hits[1][0],hits[1][1]]);
   }planes.set(key,segments);return segments;
  };
  for(const o of sepals){const U=o.material.userData.roseU,g=o.geometry,stride=g.attributes.position.count/5,curve=U.uSepCurve.value;
   for(let blade=0;blade<5;blade++){const i=blade*stride,base=new T.Vector3().fromBufferAttribute(g.attributes.aSepalRoot,i).applyMatrix4(U.uO2H.value),tip=new T.Vector3().fromBufferAttribute(g.attributes.aSepalTip,i).applyMatrix4(U.uO2H.value),dx=tip.x-base.x,dz=tip.z-base.z,len=Math.hypot(dx,dz),ax=dx/len,az=dz/len;
    base.y+=lift;
    for(let row=0;row<9;row++){const t=row/8,y=base.y+(budBase+.38*L-base.y)*t;let reach=0;
     if(row)for(const s of slice(y)){const da=(s[0]-base.x)*ax+(s[1]-base.z)*az,db=(s[2]-base.x)*ax+(s[3]-base.z)*az,sa=-(s[0]-base.x)*az+(s[1]-base.z)*ax,sb=-(s[2]-base.x)*az+(s[3]-base.z)*ax;
      for(const offset of [-.045,-.0225,0,.0225,.045]){const side=offset*L;if((sa-side)*(sb-side)>0||Math.abs(sb-sa)<1e-10)continue;const f=(side-sa)/(sb-sa),distance=da+(db-da)*f;if(distance>reach)reach=distance;}
     }
     curve[(blade*9+row)*2]=row?Math.max(0,reach)+.016*L:0;curve[(blade*9+row)*2+1]=y;
    }
   }
  }
  root.userData.sepalContourReady=true;root.userData.sepalFitMs=performance.now()-started;
 }
 const sample=new T.Vector3();let liveBase=Infinity;
 for(const a of root.userData.sepalContourAnchors||[]){sample.copy(a.p);surfacePoint(T,a.host,sample,a.uv,a.n,a.ruffle,true);liveBase=Math.min(liveBase,sample.y);}
 const release=T.MathUtils.smootherstep(close,0,.18);
 const lift=release*(Number.isFinite(liveBase)?Math.max(0,liveBase-.012*(root.userData.closeL||1)-root.userData.sepalRootBaseY):0);
 root.userData.sepalLiveBudBase=liveBase;
 const weight=Math.pow(close,8);for(const o of sepals){o.material.userData.roseU.uSepFit.value=weight;o.material.userData.roseU.uSepLift.value=lift;}for(const o of cups){const U=o.material.userData.roseU;U.uCalyxLift.value=lift;U.uCalyxRootY.value=root.userData.sepalRootBaseY;U.uCalyxRootR.value=root.userData.sepalRootRadius;}
}
