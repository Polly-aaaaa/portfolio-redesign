import {PETAL_SHAPES} from './rose_petal_shapes.js?v=qa70';

// One study shell, retaining the flight petal's photograph and UV orientation.
// Dense radial sampling supports soft folds without lifting isolated vertices.
export function createPetalMaster(T,{rings=36,sectors=160,size=1.143,variant=0}={}){
  const source=PETAL_SHAPES[0],sourceHalf=source.positions.length/6;
  const curve=new T.CatmullRomCurve3([
    [.20,.55],[-.15,.32],[-.47,.04],[-.49,-.23],[-.33,-.43],
    [-.11,-.49],[.10,-.43],[.32,-.46],[.51,-.20],[.46,.08],[.30,.34],
  ].map(([x,z],k)=>new T.Vector3(x*(1+.07*Math.sin(variant*1.7))+.018*Math.sin(variant*2.3)*Math.sin(k*1.8),0,z*(1+.06*Math.sin(variant*.9)))),true,'centripetal');
  const outline=curve.getPoints(768).map(p=>({angle:(Math.atan2(p.z,p.x)+Math.PI*2)%(Math.PI*2),radius:Math.hypot(p.x,p.z)})).sort((a,b)=>a.angle-b.angle);
  const radiusAt=angle=>{
    let hi=outline.findIndex(p=>p.angle>=angle);if(hi<0)hi=0;
    const lo=(hi+outline.length-1)%outline.length;
    let a0=outline[lo].angle,a1=outline[hi].angle,a=angle;
    if(hi===0){a0-=Math.PI*2;if(a>a1)a-=Math.PI*2;}
    return T.MathUtils.lerp(outline[lo].radius,outline[hi].radius,(a-a0)/(a1-a0||1));
  };
  let u0=1,v0=1,u1=0,v1=0;
  for(let i=0;i<source.uv.length;i+=2){u0=Math.min(u0,source.uv[i]);u1=Math.max(u1,source.uv[i]);v0=Math.min(v0,source.uv[i+1]);v1=Math.max(v1,source.uv[i+1]);}
  function sourceUV(fraction,angle,side){
    const r=fraction*12,lo=Math.floor(r),hi=Math.min(12,lo+1),mixR=r-lo;
    const a=angle/(Math.PI*2)*96,j=Math.floor(a),mixA=a-j;
    const uv=(ring,sector)=>{
      const index=(ring===0?0:1+(ring-1)*96+(sector%96))+side*sourceHalf;
      return [source.uv[index*2],source.uv[index*2+1]];
    };
    const a0=uv(lo,j),a1=uv(lo,j+1),b0=uv(hi,j),b1=uv(hi,j+1);
    return [0,1].map(k=>T.MathUtils.lerp(T.MathUtils.lerp(a0[k],a1[k],mixA),T.MathUtils.lerp(b0[k],b1[k],mixA),mixR));
  }
  const half=1+rings*sectors,positions=[],uvs=[],flight=[],zones=[],tissue=[],indices=[],topIndices=[];
  const sm=T.MathUtils.smoothstep;
  for(let side=0;side<2;side++)for(let j=0;j<half;j++){
    const angle=j===0?0:((j-1)%sectors)*Math.PI*2/sectors;
    const fraction=j===0?0:Math.ceil(j/sectors)/rings;
    const outlineRadius=radiusAt(angle),rawRadius=outlineRadius*fraction;
    let x=Math.cos(angle)*rawRadius,z=Math.sin(angle)*rawRadius;
    const t=T.MathUtils.clamp((.55-z)/1.1,0,1);
    const sideMask=.88*sm(-Math.cos(angle),.25,.85)*sm(t,.20,.60)+.28*sm(Math.cos(angle),.55,.95)*sm(t,.60,.90);
    const lip=sm(fraction,.68,1),phi=lip*2.15;
    const rolledRadius=outlineRadius*(.68+.32*Math.sin(phi)/2.15);
    const radius=T.MathUtils.lerp(rawRadius,rolledRadius,sideMask*sm(fraction,.68,.76));
    x=Math.cos(angle)*radius;z=Math.sin(angle)*radius;
    const turnedEdge=outlineRadius*.32*(1-Math.cos(phi))/2.15*sideMask;
    const fromBase=Math.hypot(x-.20,z-.55),fan=Math.atan2(x-.20,.55-z);
    const bowl=.014*(Math.pow(x/.55,2)+.5*t*t);
    const diagonal=.16*Math.exp(-Math.pow((x+.16+.35*z+.035*Math.sin(variant*2.1))/.15,2))*sm(t,.15,.75)*(1-.3*t);
    const left=(.15+.025*Math.sin(variant*1.8))*Math.pow(sm(-x,.15,.45),2)*(.65+.35*Math.sin(2*t+.8));
    const right=(.06+.025*Math.sin(variant*.9))*Math.pow(sm(x,.25,.5),2);
    const shoulder=.035*sm(t,.65,1)*(1-.65*Math.sin(Math.PI*T.MathUtils.clamp((x+.5),0,1)));
    const rim=Math.pow(fraction,5)*(.013*Math.sin(angle*3+.8)+.006*Math.sin(angle*7-.2));
    const pleats=.0085*Math.sin(fan*13+1.4*Math.sin(fromBase*5))*sm(fromBase,.10,.50)*sm(fraction,.2,.9);
    const settling=1-.75*Math.exp(-Math.pow((x-.18)/.19,2)-Math.pow((z-.28)/.20,2));
    const height=(bowl+diagonal+left+right+shoulder+rim+pleats+turnedEdge+.006)*sm(fromBase,0,.12)*settling;
    const thickness=.0018*size*(.35+.65*(1-fraction));
    positions.push(x*size,height*size+(side===0?thickness:-thickness),z*size*1.05);
    const photo=sourceUV(fraction,angle,side),u=(photo[0]-u0)/(u1-u0),v=(photo[1]-v0)/(v1-v0);
    flight.push(...photo);uvs.push(u,v);zones.push(0,1-v);tissue.push(x-.20,.55-z);
  }
  const ring=(r,j)=>r===0?0:1+(r-1)*sectors+(j%sectors);
  const top=(a,b,c)=>{topIndices.push(a,b,c);indices.push(a,b,c,c+half,b+half,a+half);};
  for(let j=0;j<sectors;j++)top(0,ring(1,j+1),ring(1,j));
  for(let r=1;r<rings;r++)for(let j=0;j<sectors;j++){
    const a=ring(r,j),b=ring(r+1,j),c=ring(r+1,j+1),d=ring(r,j+1);
    top(a,c,b);top(a,d,c);
  }
  for(let j=0;j<sectors;j++){
    const a=ring(rings,j),b=ring(rings,j+1);indices.push(a,b,a+half,b,b+half,a+half);
  }
  // Extrude along the true surface normal, including the rolled-under lip.
  // A vertical offset would collapse the skin where the curl turns upright.
  const mid=new Float32Array(half*3),thicknesses=new Float32Array(half);
  for(let j=0;j<half;j++){
    for(let k=0;k<3;k++)mid[j*3+k]=(positions[j*3+k]+positions[(j+half)*3+k])*.5;
    thicknesses[j]=(positions[j*3+1]-positions[(j+half)*3+1])*.5;
  }
  const surface=new T.BufferGeometry();surface.setAttribute('position',new T.BufferAttribute(mid,3));surface.setIndex(topIndices);surface.computeVertexNormals();
  const normals=surface.attributes.normal;
  for(let j=0;j<half;j++)for(let k=0;k<3;k++){
    positions[j*3+k]=mid[j*3+k]+normals.array[j*3+k]*thicknesses[j];
    positions[(j+half)*3+k]=mid[j*3+k]-normals.array[j*3+k]*thicknesses[j];
  }
  surface.dispose();
  const geometry=new T.BufferGeometry();
  for(const [name,array,itemSize] of [['position',positions,3],['uv',uvs,2],['flightUV',flight,2],['zones',zones,2],['tissueUV',tissue,2]])geometry.setAttribute(name,new T.Float32BufferAttribute(array,itemSize));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}
