import { Matrix4, PropertyBinding, Vector3 } from 'three';

export const referenceBudKey='playfulness-1+company-1';

const openField={outer:1,radius:[1,0,0],depth:[0,0,0,0],depthScale:1,cover:0,tipLift:0,wave:0};
const smooth=t=>t*t*(3-2*t);
const clamp01=t=>Math.min(1,Math.max(0,t));
const ramp=(value,start,end)=>smooth(clamp01((value-start)/(end-start)));
const rayOrder=[
  ['long outer',.066], ['irregular middle',.024], ['ruffled collar',-.027], ['golden fringe',-.064],
];

function reshapePetals(mesh, field, motion, strength, repairStrength, updateNormals=true) {
  const {position,normal,original,originalNormal,repairs}=mesh;
  const points=position.array,directions=normal.array;
  const {outer, radius:[s,a,b], depth:[c0,c1,c2,c3], depthScale,cover,tipLift,wave}=field;
  const [radialFit,depthFit]=motion||[[],[]];
  const [ar,br,cr,er,fr,gr]=radialFit;
  const [ad,bd,cd,ed,fd,gd]=depthFit;
  for(let i=0;i<points.length;i+=3) {
    let x=original[i],z=original[i+2];
    const y=original[i+1];
    const baseRadius=Math.sqrt(x*x+z*z);
    let r=baseRadius,depth=y;
    let rr=1,rd=0,dr=0,dd=1;
    if(strength && motion) {
      const t=clamp01((r-.53)/.52);
      const weight=strength*smooth(t),slope=strength*6*t*(1-t)/.52;
      const u=r-1,u2=u*u;
      const radialChange=ar+u*(br+u*(cr+u*er))+y*(fr+gr*u);
      const depthChange=ad+u*(bd+u*(cd+u*ed))+y*(fd+gd*u);
      rr=1+(weight+r*slope)*radialChange+r*weight*(br+2*cr*u+3*er*u2+gr*y);
      rd=r*weight*(fr+gr*u);
      dr=slope*depthChange+weight*(bd+2*cd*u+3*ed*u2+gd*y);
      dd=1+weight*(fd+gd*u);
      r*=1+weight*radialChange;
      depth+=weight*depthChange;
    }

    const detailed=Boolean(strength && mesh.detail);
    if(detailed) {
      const ratio=r/Math.max(baseRadius,1e-8);
      x=x*ratio+strength*mesh.detail[i];
      z=z*ratio+strength*mesh.detail[i+2];
      depth+=strength*mesh.detail[i+1];
      r=Math.sqrt(x*x+z*z);
    }

    // The opening map uses the same radius and depth coordinates for all rays.
    const unit=r/outer,q=unit-1;
    let radial=s+q*(a+b*q);
    let radialSlope=radial+unit*(a+2*b*q);
    if(cover) {
      const core=(r/.76)**10;
      const rim=cover*Math.exp(-core);
      radialSlope=radialSlope*(1-rim)+radial*10*rim*core;
      radial*=1-rim;
    }
    const tuck=tipLift ? tipLift*Math.exp(-((r/.77)**8)) : 0;
    const shift=c0+r*(c1+r*(c2+r*c3))+tuck;
    const shiftSlope=c1+r*(2*c2+3*c3*r)-(tuck ? tuck*8*(r/.77)**7/.77 : 0);
    let correction=0,correctionSlope=0;
    const repair=repairStrength && repairs?.get(i/3);
    if(repair) {
      const t=clamp01((baseRadius-repair.anchor)/repair.length);
      correction=repairStrength*repair.offset*smooth(t);
      correctionSlope=repairStrength*repair.offset*6*t*(1-t)/repair.length;
    }
    const beforeRadius=detailed ? r : baseRadius;
    const vx=beforeRadius>1e-8 ? x/beforeRadius : 1,vz=beforeRadius>1e-8 ? z/beforeRadius : 0;
    const ratio=detailed ? 1 : r/Math.max(baseRadius,1e-8);
    let aroundSlope=0;
    if(wave) {
      // A continuous angular warp varies the release between adjacent sectors.
      const cos3=vx*(4*vx*vx-3),sin3=vz*(3-4*vz*vz);
      const sector=1+wave*(.78*cos3+.46*sin3);
      aroundSlope=3*wave*(-.78*sin3+.46*cos3)*radial*ratio;
      radial*=sector;
      radialSlope*=sector;
    }
    const scale=radial*ratio;
    points[i]=x*scale;
    points[i+1]=depth*depthScale+shift+correction;
    points[i+2]=z*scale;
    if(!updateNormals) continue;

    // Inverse transpose of the composed maps in cylindrical coordinates.
    let nx=originalNormal[i],ny=originalNormal[i+1],nz=originalNormal[i+2];
    if(detailed && mesh.detailNormals) {
      const normals=mesh.detailNormals;
      nx+=(normals[i]-nx)*strength;
      ny+=(normals[i+1]-ny)*strength;
      nz+=(normals[i+2]-nz)*strength;
      rr=dd=1;
      rd=dr=0;
    }
    const Rr=rr*radialSlope,Rd=rd*radialSlope;
    const Dr=dr*depthScale+rr*shiftSlope+correctionSlope,Dd=dd*depthScale+rd*shiftSlope;
    const determinant=Rr*Dd-Rd*Dr;
    const nr=nx*vx+nz*vz;
    const along=(Dd*nr-Dr*ny)/determinant;
    const around=(nz*vx-nx*vz-along*aroundSlope)/scale;
    directions[i]=along*vx-around*vz;
    directions[i+1]=(Rr*ny-Rd*nr)/determinant;
    directions[i+2]=along*vz+around*vx;
  }
}

function authoredPose(mesh,frame) {
  if(mesh.authoredPose) return mesh.authoredPose;
  const {original,offsets}=mesh;
  const points=new Float32Array(original.length),normals=new Float32Array(original.length);
  for(let i=0;i<points.length;i+=3) {
    const source=offsets[i/3];
    for(let axis=0;axis<3;axis++) {
      points[i+axis]=original[i+axis]+frame.delta[source+axis]/frame.precision;
      normals[i+axis]=frame.normals[source+axis]/127;
    }
  }
  mesh.authoredPose={points,normals};
  return mesh.authoredPose;
}

function blendAuthoredPose(mesh,closed,weight,updateNormals) {
  const points=mesh.position.array,normals=mesh.normal.array;
  for(let i=0;i<points.length;i++) {
    points[i]+=(closed.points[i]-points[i])*weight;
    if(updateNormals) normals[i]+=(closed.normals[i]-normals[i])*weight;
  }
}

function releaseOuterBracts(mesh,closed,openness,up,compact,updateNormals) {
  const points=mesh.position.array,normals=mesh.normal.array;
  const open=mesh.openPositions,openNormals=mesh.openNormals;
  const stagger=.13*Math.sin(Math.PI*openness);
  const settleStart=.74-.10*compact;
  for(let i=0;i<points.length;i+=3) {
    const x=closed.points[i],z=closed.points[i+2],endX=open[i],endZ=open[i+2];
    const startRadius=Math.sqrt(x*x+z*z),endRadius=Math.sqrt(endX*endX+endZ*endZ);
    const vx=x/Math.max(startRadius,1e-8),vz=z/Math.max(startRadius,1e-8);
    const lead=.58*(vx*up.x+vz*up.z)+.42*vx*(4*vx*vx-3);
    const phase=openness+stagger*lead;
    const tip=ramp(Math.max(startRadius,endRadius),.55,1.34);
    const reach=ramp(phase,.025,.70);
    const outerTip=ramp(startRadius,.84,1.57);
    const clear=ramp(phase,.027+.26*outerTip,.36+.40*outerTip);
    const settle=ramp(phase,settleStart,1);
    const clearance=.75-.13*outerTip;
    const depth=clear*(clearance+(1-clearance)*ramp(phase,.80,1));
    // Fold behind the rays early, keeping the rim broad until the petals reach it.
    const outer=Math.max(startRadius,endRadius)+.022*tip;
    const widened=startRadius+(outer-startRadius)*reach;
    const radius=widened+(endRadius-widened)*settle;
    const directionX=vx*(1-settle)+endX/Math.max(endRadius,1e-8)*settle;
    const directionZ=vz*(1-settle)+endZ/Math.max(endRadius,1e-8)*settle;
    const scale=radius/Math.max(Math.sqrt(directionX*directionX+directionZ*directionZ),1e-8);
    points[i]=directionX*scale;
    const tipBend=.09*ramp(startRadius,1.08,1.54)*ramp(phase,.07,.28)*(1-ramp(phase,.34,.58));
    const firstDepth=closed.points[i+1]+tipBend;
    const edgeRelief=.095*ramp(startRadius,.56,.85)*(1-ramp(startRadius,1.24,1.50))*
      ramp(phase,.035,.24)*(1-ramp(phase,.46,.72));
    points[i+1]=firstDepth+(open[i+1]-firstDepth)*depth-edgeRelief;
    points[i+2]=directionZ*scale;
    if(!updateNormals) continue;
    const nx=closed.normals[i]*(1-depth)+openNormals[i]*depth;
    const ny=closed.normals[i+1]*(1-depth)+openNormals[i+1]*depth;
    const nz=closed.normals[i+2]*(1-depth)+openNormals[i+2]*depth;
    const magnitude=Math.max(Math.sqrt(nx*nx+ny*ny+nz*nz),1e-8);
    normals[i]=nx/magnitude;
    normals[i+1]=ny/magnitude;
    normals[i+2]=nz/magnitude;
  }
}

function reshapeFace(mesh, amount, updateNormals=true) {
  const points=mesh.position.array, normals=mesh.normal.array;
  for(let i=0;i<points.length;i+=3) {
    const x=points[i],z=points[i+2];
    const radius=Math.sqrt(x*x+z*z);
    if(radius<1e-8) continue;
    const power=(radius/1.08)**4;
    const pull=amount*Math.exp(-power);
    const scale=1-pull;
    const slope=scale+4*pull*power;
    const vx=x/radius,vz=z/radius;
    points[i]=x*scale;
    points[i+2]=z*scale;
    if(!updateNormals) continue;
    const along=(normals[i]*vx+normals[i+2]*vz)/slope;
    const around=(normals[i+2]*vx-normals[i]*vz)/scale;
    normals[i]=along*vx-around*vz;
    normals[i+2]=along*vz+around*vx;
  }
}

function unpackOpening(buffer,coordinateCount,predictive) {
  if(!predictive) return {delta:new Int16Array(buffer,0,coordinateCount),
    normals:new Int8Array(buffer,coordinateCount*2,coordinateCount)};
  const bytes=new Uint8Array(buffer);
  const delta=new Int16Array(coordinateCount),normals=new Int8Array(coordinateCount);
  const vertices=coordinateCount/3;
  for(let axis=0;axis<3;axis++) {
    let position=0,normal=0;
    const base=axis*vertices;
    for(let i=0;i<vertices;i++) {
      const b=base+i,o=i*3+axis;
      position=(position+bytes[b]+(bytes[b+coordinateCount]<<8))&65535;
      normal=(normal+bytes[b+2*coordinateCount])&255;
      delta[o]=position;
      normals[o]=normal;
    }
  }
  return {delta,normals};
}

function shapeKey(key) {
  return key.split('+').filter(slot=>!slot.startsWith('charisma-')).join('+')||'neutral';
}

export function createBudGeometry(headParts, index, {profiles,repairs:repairRanges,details={},faces={}}, turn) {
  let motion,face=0;
  const headSpace=headParts[0].matrix.clone().invert();
  const pointRepairs=new Map();
  for(const repair of repairRanges) for(const point of repair.ids) pointRepairs.set(point,repair);
  let coordinateCount=0,detailCount=0,openingCoordinateCount=0;
  const parts=index.parts.map(({name,count})=>{
    const node=headParts.find(part=>part.name===PropertyBinding.sanitizeNodeName(name));
    if(!node) throw Error('Р”РµС‚Р°Р»СЊ Р±СѓС‚РѕРЅР° РѕС‚СЃСѓС‚СЃС‚РІСѓРµС‚: '+name);
    const begin=coordinateCount;
    coordinateCount+=count*3;
    const petals=name.startsWith('Ray florets');
    const disk=name.startsWith('Disk florets');
    const bractUp=name.includes('two bud bract rows') ? new Vector3(0,1,0)
      .transformDirection(new Matrix4().multiplyMatrices(turn,node.matrix).invert())
      .setY(0).normalize() : null;
    const packedStart=openingCoordinateCount;
    const rayTiming=rayOrder.find(([row])=>name.includes(row))?.[1]??0;
    if(!petals) openingCoordinateCount+=count*3;
    const detailStart=detailCount;
    if(petals) detailCount+=count*3;
    const primitives=[];
    node.traverse(mesh=>{
      if(!mesh.isMesh) return;
      const id=mesh.geometry.getAttribute('_bud_index');
      const position=mesh.geometry.getAttribute('position');
      const normal=mesh.geometry.getAttribute('normal');
      if(id?.count!==position.count) throw Error('Р’ СЌРєСЃРїРѕСЂС‚Рµ РїРѕС‚РµСЂСЏРЅС‹ РёРЅРґРµРєСЃС‹ Р»РµРїРµСЃС‚РєРѕРІ');
      const offsets=Int32Array.from(id.array,point=>{
        if(!Number.isInteger(point) || point<0 || point>=count) throw Error('РќРµРІРµСЂРЅС‹Р№ РёРЅРґРµРєСЃ РІРµСЂС€РёРЅС‹ Р±СѓС‚РѕРЅР°');
        return begin+point*3;
      });
      const original=position.array.slice(),originalNormal=normal.array.slice();
      const repairs=new Map();
      for(let i=0;i<offsets.length;i++) {
        const repair=pointRepairs.get(offsets[i]/3);
        if(repair) repairs.set(i,repair);
      }
      const packedOffsets=petals ? null : Int32Array.from(offsets,offset=>packedStart+offset-begin);
      const transform=headSpace.clone().multiply(node.matrix);
      if(mesh!==node) transform.multiply(mesh.matrix);
      const depthOrigin=-transform.elements[13]/transform.elements[5];
      primitives.push({geometry:mesh.geometry, position, normal, offsets,packedOffsets,original,originalNormal,repairs,
        openPositions:original,openNormals:originalNormal,depthOrigin});
      mesh.frustumCulled=false;
    });
    return {begin,end:coordinateCount,primitives,petals,disk,bractUp,detailStart,count,rayTiming};
  });
  const meshes=parts.flatMap(part=>part.primitives);

  async function readCompressed(url,count) {
    const response=await fetch(url);
    if(!response.ok || !response.body) throw Error('Не удалось загрузить форму бутона');
    const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
    const buffer=await new Response(stream).arrayBuffer();
    if(buffer.byteLength!==count*2) throw Error('Повреждены данные формы бутона');
    return new Int16Array(buffer);
  }

  async function readDetail(file) {
    if(!file) return null;
    const encoded=await readCompressed('./bud-details/'+file+'?v=reference-1',detailCount);
    const decoded=new Float32Array(detailCount);
    for(const {petals,detailStart,count} of parts) {
      if(!petals) continue;
      for(let axis=0;axis<3;axis++) {
        let value=0;
        for(let i=0;i<count;i++) {
          value=((value+encoded[detailStart+axis*count+i])<<16)>>16;
          decoded[detailStart+i*3+axis]=value/20000;
        }
      }
    }
    return decoded;
  }

  const cache=new Map(),detailCache=new Map();
  function cached(storage,key,loader) {
    if(!storage.has(key)) {
      const request=loader().catch(error=>{
        if(storage.get(key)===request) storage.delete(key);
        throw error;
      });
      storage.set(key,request);
      if(storage.size>6) storage.delete(storage.keys().next().value);
    }
    return storage.get(key);
  }

  async function load(key) {
    if(key===referenceBudKey) return null;
    const preset=index.presets[key||'neutral'];
    if(!preset) throw Error('Форма бутона отсутствует: '+key);
    const shape=shapeKey(key);
    const file=details[shape];
    const [delta,detail]=await Promise.all([
      cached(cache,preset.file,()=>readCompressed('./buds/'+preset.file+'?v=native-1',coordinateCount)),
      file ? cached(detailCache,file,()=>readDetail(file)) : null,
    ]);
    return {delta,detail};
  }

  function apply(payload,key) {
    const {delta,detail}=payload||{};
    const geometryKey=shapeKey(key);
    motion=geometryKey===referenceBudKey ? undefined : profiles[geometryKey];
    face=faces[geometryKey]||0;
    if(geometryKey!==referenceBudKey && !motion) throw Error('Не найдена геометрия генов бутона');
    for(const {begin,end,primitives,petals,detailStart} of parts) {
      let changed=false;
      if(delta && !petals) for(let i=begin;i<end;i++) {
        if(delta[i]) {changed=true;break;}
      }
      for(const primitive of primitives) {
        const {geometry,position,normal,offsets,original,originalNormal}=primitive;
        position.array.set(original);
        primitive.detail=null;
        primitive.detailNormals=null;
        if(petals && motion) {
          if(detail) {
            const vertices=new Float32Array(position.array.length);
            for(let i=0;i<offsets.length;i++) {
              const j=detailStart+offsets[i]-begin;
              vertices[i*3]=detail[j];
              vertices[i*3+1]=detail[j+1];
              vertices[i*3+2]=detail[j+2];
            }
            primitive.detail=vertices;
          }
          reshapePetals(primitive,openField,motion,1,0);
          if(primitive.detail) {
            geometry.computeVertexNormals();
            primitive.detailNormals=normal.array.slice();
          }
          normal.needsUpdate=true;
          primitive.openPositions=position.array.slice();
          primitive.openNormals=normal.array.slice();
        } else if(changed) {
          for(let i=0;i<offsets.length;i++) {
            const source=offsets[i], target=i*3;
            position.array[target]+=delta[source]/index.precision;
            position.array[target+1]+=delta[source+1]/index.precision;
            position.array[target+2]+=delta[source+2]/index.precision;
          }
          geometry.computeVertexNormals();
          primitive.openPositions=position.array.slice();
          primitive.openNormals=normal.array.slice();
        } else {
          normal.array.set(originalNormal);
          normal.needsUpdate=true;
          primitive.openPositions=original;
          primitive.openNormals=originalNormal;
        }
        primitive.beforeFacePositions=null;
        primitive.beforeFaceNormals=null;
        if(face) {
          primitive.beforeFacePositions=primitive.openPositions;
          primitive.beforeFaceNormals=primitive.openNormals;
          reshapeFace(primitive,face);
          primitive.openPositions=position.array.slice();
          primitive.openNormals=normal.array.slice();
          normal.needsUpdate=true;
        }
        position.needsUpdate=true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
    }
  }

  let openingIndex;
  const openingFiles=new Map();
  async function loadOpening({count=Infinity,onProgress}={}) {
    if(!openingIndex) openingIndex=fetch('./opening/index-blender.json?v=1').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить план раскрытия');
      return response.json();
    }).catch(error=>{openingIndex=undefined;throw error;});
    const {frames,precision,encoding,petalField}=await openingIndex;
    const samples=frames.slice(0,count);
    let ready=0;
    const loaded=await Promise.all(samples.map(({open,file,authored})=>{
      if(!openingFiles.has(file)) {
        const compact=!authored && encoding==='predictive-planar-core-1';
        const frameSize=compact ? openingCoordinateCount : coordinateCount;
        const request=fetch('./opening/'+file+'?v=layered-1').then(async response=>{
          if(!response.ok || !response.body) throw Error('Не удалось загрузить форму раскрытия');
          const buffer=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
          if(buffer.byteLength!==frameSize*3) throw Error('Повреждена геометрия раскрытия');
          return {open,precision,compact,...unpackOpening(buffer,frameSize,authored||compact||encoding==='predictive-planar-1'),
            field:petalField && {...petalField.frames.find(item=>item.open===open),outer:petalField.knots.at(-1)}};
        }).catch(error=>{openingFiles.delete(file);throw error;});
        openingFiles.set(file,request);
      }
      return openingFiles.get(file).then(sample=>{
        onProgress?.(++ready,samples.length);
        return sample;
      });
    }));
    return [...loaded,{open:1,field:petalField && {...petalField.frames.at(-1),outer:petalField.knots.at(-1)}}];
  }

  function framePair(samples,openness) {
    const rightIndex=samples.findIndex(frame=>frame.open>=openness);
    const a=samples[Math.max(0,rightIndex-1)],b=samples[rightIndex];
    const fraction=a===b ? 0 : (openness-a.open)/(b.open-a.open);
    return {a,b,fraction};
  }

  function showOpening(samples,openness,updateNormals=true,upload=true) {
    const standard=framePair(samples,openness);
    const strength=smooth(clamp01((openness-.18)/.52));
    const compact=clamp01(Math.max(face/.36,-face/.12));
    const rayLead=(.038+.115*compact)*ramp(openness,.48,.68)*(1-ramp(openness,.73,1));
    const initialRayLead=.27*(1-ramp(openness,0,.62));
    const layered=ramp(openness,.03,.24)*(1-ramp(openness,.58,.91));
    const rayStrength=smooth(clamp01((openness+rayLead-.18)/.52));
    const repairStrength=1-ramp(openness,.13,.27);
    // Keep the bud's thickness as its front bracts begin to turn away.
    const depthScale=1+.115*ramp(openness,0,.18)*(1-ramp(openness,.23,.46));
    // Let the disk reach its shape while the inner rays still cover its face.
    const diskReveal=openness*(.56+.44*ramp(openness,.09,.50));
    const diskPair=framePair(samples,diskReveal);
    for(const {primitives,petals,disk,bractUp,rayTiming} of parts) {
      const layerPhase=clamp01(openness+rayTiming*layered);
      const rayOpenness=clamp01(layerPhase+rayLead+initialRayLead);
      const authoredWeight=1-ramp(layerPhase,0,.36);
      const {a,b,fraction}=petals ? framePair(samples,rayOpenness) : standard;
      const mix=(x,y)=>x+(y-x)*fraction;
      const field=petals && {
        outer:a.field.outer,depthScale:mix(a.field.depthScale,b.field.depthScale),
        cover:mix(a.field.cover||0,b.field.cover||0),
        tipLift:mix(a.field.tipLift||0,b.field.tipLift||0),
        wave:.048*Math.pow(Math.sin(Math.PI*rayOpenness),1.3)*(1.05-.50*rayOpenness),
        radius:a.field.radius.map((value,i)=>mix(value,b.field.radius[i])),
        depth:a.field.depth.map((value,i)=>mix(value,b.field.depth[i])),
      };
      for(const mesh of primitives) {
        const {position,normal,original,offsets,packedOffsets,openPositions,openNormals,
          beforeFacePositions,beforeFaceNormals}=mesh;
        const points=position.array, directions=normal.array;
        if(openness===1) {
          points.set(openPositions);
          if(updateNormals) directions.set(openNormals);
        } else if(openness===0) {
          const closed=authoredPose(mesh,samples[0]);
          points.set(closed.points);
          if(updateNormals) directions.set(closed.normals);
        } else if(bractUp) {
          releaseOuterBracts(mesh,authoredPose(mesh,samples[0]),openness,bractUp,compact,updateNormals);
        } else if(petals && field) {
          reshapePetals(mesh,field,motion,rayStrength,repairStrength,updateNormals);
          if(authoredWeight) blendAuthoredPose(mesh,authoredPose(mesh,samples[0]),authoredWeight,updateNormals);
        } else {
          const {a,b,fraction}=disk ? diskPair : standard;
          const startOffsets=a.compact ? packedOffsets : offsets;
          const endOffsets=b.compact ? packedOffsets : offsets;
          for(let i=0;i<offsets.length;i++) {
            const source=startOffsets[i],destination=endOffsets[i],target=i*3;
            for(let axis=0;axis<3;axis++) {
              const local=target+axis,frame=source+axis;
              const start=original[local]+a.delta[frame]/a.precision;
              const end=b.delta ? original[local]+b.delta[destination+axis]/b.precision : (beforeFacePositions||openPositions)[local];
              points[local]=start+(end-start)*fraction;
              if(!updateNormals) continue;
              const startNormal=a.normals[frame]/127;
              const endNormal=b.normals ? b.normals[destination+axis]/127 : (beforeFaceNormals||openNormals)[local];
              directions[local]=startNormal+(endNormal-startNormal)*fraction;
            }
          }
        }
        const faceStrength=petals ? rayStrength : strength;
        if(!bractUp && face && faceStrength && openness<1) reshapeFace(mesh,face*faceStrength,updateNormals);
        if(depthScale!==1) {
          const center=mesh.depthOrigin;
          for(let i=1;i<points.length;i+=3) {
            points[i]=center+(points[i]-center)*depthScale;
            if(updateNormals) directions[i]/=depthScale;
          }
        }
      }
    }
    if(upload) for(const {position,normal} of meshes) {
      position.needsUpdate=true;
      if(updateNormals) normal.needsUpdate=true;
    }
  }

  return {load,apply,loadOpening,showOpening};
}
