// Identify the existing calyx shell and attach it to the actual trunk cross-section.
export function prepareNeck(T,root,mesh){
 if(mesh.geometry.attributes.aCalyxPart)return;
 const g=mesh.geometry.clone(),P=g.attributes.position,n=P.count,parent=Int32Array.from({length:n},(_,i)=>i),find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;},join=(a,b)=>parent[find(a)]=find(b),weld=new Map();
 for(let i=0;i<n;i++){const key=[P.getX(i),P.getY(i),P.getZ(i)].map(v=>Math.round(v*1e5)).join(',');if(weld.has(key))join(i,weld.get(key));else weld.set(key,i);}
 const idx=g.index.array;for(let i=0;i<idx.length;i+=3){join(idx[i],idx[i+1]);join(idx[i+1],idx[i+2]);}
 const head=root.getObjectByName('center');head.updateWorldMatrix(true,false);mesh.updateWorldMatrix(true,false);const matrix=new T.Matrix4().copy(head.matrixWorld).invert().multiply(mesh.matrixWorld),parts=new Map(),p=new T.Vector3();
 for(let i=0;i<n;i++){const id=find(i);if(!parts.has(id))parts.set(id,{indices:[],minY:Infinity,maxY:-Infinity,maxR:0});const part=parts.get(id);mesh.getVertexPosition(i,p).applyMatrix4(matrix);part.indices.push(i);part.minY=Math.min(part.minY,p.y);part.maxY=Math.max(part.maxY,p.y);part.maxR=Math.max(part.maxR,Math.hypot(p.x,p.z));}
 const trunk=[...parts.values()].sort((a,b)=>(b.maxY-b.minY)-(a.maxY-a.minY))[0],flag=new Float32Array(n);
 for(const part of parts.values())if(part!==trunk&&part.minY>-.36&&part.maxY>-.12&&part.maxR<.3)for(const i of part.indices)flag[i]=1;
 const trunkSet=new Set(trunk.indices),trunkTriangles=[];for(let i=0;i<idx.length;i+=3)if(trunkSet.has(idx[i]))trunkTriangles.push(idx[i],idx[i+1],idx[i+2]);
 if(!flag.some(v=>v===1))throw new Error('Calyx shell missing');g.setAttribute('aCalyxPart',new T.BufferAttribute(flag,1));const trunkFlag=new Float32Array(n);for(const i of trunk.indices)trunkFlag[i]=1;g.setAttribute('aNeckTrunk',new T.BufferAttribute(trunkFlag,1));mesh.geometry=g;mesh.userData.neckTrunkTriangles=trunkTriangles;
}
export function updateNeck(root){
 if(!root.userData.neckDirty)return;const T=root.userData.roseThree,o=root.getObjectByName('stem'),U=o?.material?.userData?.roseU;if(!T||!U?.uStemJoin||!o.userData.neckTrunkTriangles)return;
 const g=o.geometry,P=g.attributes.position,points=new Float64Array(P.count*3),p=new T.Vector3();let bottom=Infinity;
 for(let i=0;i<P.count;i++){o.getVertexPosition(i,p).applyMatrix4(U.uO2H.value);p.toArray(points,i*3);if(g.attributes.aCalyxPart.getX(i)>.5)bottom=Math.min(bottom,p.y);}
 const at=y=>{let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;const hits=[];const idx=o.userData.neckTrunkTriangles;
 for(let i=0;i<idx.length;i+=3)for(let e=0;e<3;e++){const a=idx[i+e]*3,b=idx[i+(e+1)%3]*3,dy=points[b+1]-points[a+1];if(Math.abs(dy)<1e-9)continue;const f=(y-points[a+1])/dy;if(f<0||f>1)continue;const x=points[a]+f*(points[b]-points[a]),z=points[a+2]+f*(points[b+2]-points[a+2]);hits.push([x,z]);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);}
 if(!hits.length)throw new Error('Trunk cross-section missing');const x=(minX+maxX)/2,z=(minZ+maxZ)/2;return {x,z,r:Math.max(...hits.map(p=>Math.hypot(p[0]-x,p[1]-z)))};
 };
 const topY=Math.max(...o.userData.neckTrunkTriangles.map(i=>points[i*3+1])),top=at(topY-.02);U.uStemTop.value.set(top.x,top.z,top.r,topY);
 const y=-.40,a=at(y),b=at(y-.02),c=at(y+.02),sx=(c.x-b.x)/.04,sz=(c.z-b.z)/.04,distance=Math.hypot(a.x,a.z),span=Math.max(.05,Math.min(.14,2*distance/Math.max(.01,Math.hypot(sx,sz))));
 U.uStemJoin.value.set(a.x,a.z,a.r*1.02,y);U.uStemJoinSlope.value.set(sx,sz,span);U.uStemCupBase.value=bottom;U.uNeckReady.value=1;root.userData.neckDirty=false;
}
