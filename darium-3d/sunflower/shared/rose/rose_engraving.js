// Day 7: surface-space engraving masks. No camera-facing geometry.
export const DAY7_GENES = ['honesty','justice','freedom','closeness','meaning'];
export function engravingPaths(gene, step) {
  const detailed=step===3;
  step=Math.min(3,step+1); // New steps 1/2 preserve the former 2/3 exactly.
  const paths=[], nodes=[];
  const line=(p,w=1)=>paths.push({points:p,width:w});
  const curve=(p,w=1)=>{const q=[];for(let i=0;i<=48;i++){const t=i/48,u=1-t;q.push([u*u*u*p[0][0]+3*u*u*t*p[1][0]+3*u*t*t*p[2][0]+t*t*t*p[3][0],u*u*u*p[0][1]+3*u*u*t*p[1][1]+3*u*t*t*p[2][1]+t*t*t*p[3][1]]);}line(q,w);};
  if(gene==='honesty') {
    const facets=[ [[-.9,.07],[-.83,.32],[-.5,.15],[-.9,.07]], [[-.83,.32],[-.88,.55],[-.55,.43],[-.5,.15]], [[-.5,.15],[.15,.08],[.65,.3],[.86,.65]], [[.65,.3],[.86,.11],[.92,.43],[.86,.65]], [[.86,.65],[.60,.91],[.9,.79]], [[-.88,.55],[-.64,.89],[-.74,.72]] ];
    facets.slice(0,step===1?1:step===2?4:6).forEach(p=>line(p,.85));
  } else if(gene==='justice') {
    for(const side of [-1,1])for(let i=0;i<step;i++) {
      const p=step<3?[[.27,.07],[.87,.28+i*.13]]:i===0?[[.27,.07],[.9,.46],[.59,.94]]:i===1?[[.27,.07],[.76,.46],[.68,.79]]:[[.27,.07],[.9,.32]];
      line(p.map(([x,y])=>[side*x,y]),1.1);
    }
  } else if(gene==='closeness') {
    for(const side of [-1,1])for(let i=0;i<(step===3?5:step);i++) {
      const h=step===1?.25:step===2?.48:.94-i*.105;
      curve([[side*.05,.07],[side*(.57+i*.025),.07],[side*(1.02-i*.03),h*.52],[side*(step===3?.60+i*.05:.90),h]],1-i*.1);
    }
  } else if(gene==='freedom') {
    const loc=[[-.78,.12],[.70,.22],[-.79,.39],[.78,.56],[-.65,.73],[.51,.90],[.15,.82],[-.3,.25]];
    loc.slice(0,[0,2,5,8][step]).forEach(([x,y],i)=>{const d=i%2?1:-1;for(let j=0;j<3;j++)curve([[x-d*.12,y-.035],[x+d*.03,y-.03],[x+d*.12,y+.025],[x+d*(.18-j*.025),y+.065+j*.012]],.8-j*.14);});
  } else if(gene==='meaning') {
    const l=[[0,.08],[-.46,.17],[-.71,.29],[-.85,.43],[-.76,.57],[-.88,.69],[-.67,.83],[-.51,.94]];
    const r=[[0,.08],[.46,.19],[.67,.32],[.86,.47],[.70,.62],[.87,.77],[.59,.92]];
    if(step===1){line([[-.67,.21],[0,.08],[.66,.22]]);nodes.push([-.67,.21],[0,.08],[.66,.22]);}
    else {for(const p of [l.slice(0,step===2?4:8),r.slice(0,step===2?4:7)]){line(p,.8);nodes.push(...p);}
      const branches=[[l[2],[-.51,.37]],[r[2],[.88,.39]],...(step===3?[[l[4],[-.52,.64]]]:[])];branches.forEach(p=>{line(p,.7);nodes.push(p[1]);});}
  }
  if(detailed) {
    // Additional facets, paired rays, nested curves, feathers and constellation
    // branches keep each gene distinct; the crown remains open.
    if(gene==='honesty') {
      [ [[-.83,.32],[-.66,.45],[-.88,.55]],
        [[-.88,.55],[-.64,.89],[-.48,.70],[-.55,.43]],
        [[.65,.30],[.73,.51],[.86,.65]],
        [[.86,.65],[.70,.76],[.60,.91]] ].forEach(p=>line(p,.65));
    } else if(gene==='justice') {
      for(const side of [-1,1]) {
        [ [[.27,.07],[.84,.39],[.69,.87]],
          [[.27,.07],[.83,.55],[.48,.96]] ].forEach(p=>line(p.map(([x,y])=>[side*x,y]),.8));
      }
    } else if(gene==='closeness') {
      for(const side of [-1,1])for(let i=0;i<3;i++) {
        const h=.895-i*.105;
        curve([[side*.05,.07],[side*(.582+i*.025),.07],[side*(1.005-i*.03),h*.52],[side*(.625+i*.05),h]],.65-i*.06);
      }
    } else if(gene==='freedom') {
      [[-.82,.58],[.72,.38],[-.41,.86],[.40,.13]].forEach(([x,y],i)=>{
        const d=i%2?1:-1;
        for(let j=0;j<3;j++)curve([[x-d*.10,y-.025],[x+d*.02,y-.02],[x+d*.10,y+.02],[x+d*(.15-j*.025),y+.055+j*.01]],.7-j*.12);
      });
    } else if(gene==='meaning') {
      [ [[-.85,.43],[-.60,.48],[-.49,.55]],
        [[.70,.62],[.49,.69],[.57,.76]],
        [[-.88,.69],[-.71,.73],[-.59,.79]],
        [[.87,.77],[.72,.85],[.68,.94]],
        [[-.67,.83],[-.44,.90],[-.40,.96]] ].forEach(p=>{line(p,.65);nodes.push(...p.slice(1));});
    }
  }
  return {paths,nodes};
}
// Arc-length samples encode distance along each individual stroke, not height.
export function engravingSamples(points) {
  const lengths=points.slice(1).map((p,i)=>Math.hypot((p[0]-points[i][0])*.5,p[1]-points[i][1]));
  const total=lengths.reduce((a,b)=>a+b,0); const samples=[]; let distance=0;
  lengths.forEach((length,i)=>{
    const count=Math.max(1,Math.ceil(length*1024/2));
    for(let j=0;j<count;j++) {
      const point=t=>points[i].map((v,k)=>v+(points[i+1][k]-v)*t);
      samples.push({a:point(j/count),b:point((j+1)/count),progress:total?(distance+length*(j+.5)/count)/total:0});
    }
    distance+=length;
  });
  return samples;
}
export function createEngravingMasks(THREE) {
  const textures=[];
  for(let i=0;i<3;i++){const canvas=document.createElement('canvas');canvas.width=canvas.height=1024;const t=new THREE.CanvasTexture(canvas);t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;textures.push(t);}
  let current;
  return {textures,set(gene){if(current===gene)return;current=gene; textures.forEach((t,i)=>{
    const c=t.image.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,1024,1024);c.strokeStyle='#fff';c.fillStyle='#fff';c.lineCap='round';c.lineJoin='round';
    // x is fixed azimuth / 1.25, y is physical height / H; never camera coordinates.
    const xy=([x,y])=>[(x*.5+.5)*1024,(1-y)*1024];
    const {paths,nodes}=engravingPaths(gene,i+1);
    // R coverage, G arc progress, B per-stroke phase. Data stays linear.
    const encoded=[];
    paths.forEach((p,index)=>{
      const phase=(index*.173)%1;
      c.lineWidth=3.2*p.width;
      for(const sample of engravingSamples(p.points)) {
        const color=`rgb(255,${Math.round(sample.progress*255)},${Math.round(phase*255)})`;
        c.strokeStyle=color;c.beginPath();c.moveTo(...xy(sample.a));c.lineTo(...xy(sample.b));c.stroke();
        encoded.push({...sample,color});
      }
    });
    for(const v of nodes){
      const nearest=encoded.reduce((best,s)=>{const d=Math.hypot(s.b[0]-v[0],s.b[1]-v[1]);return !best||d<best.d?{d,color:s.color}:best;},null);
      c.fillStyle=nearest?.color||'#fff';const [x,y]=xy(v);c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.fill();}t.needsUpdate=true;
  });}};
}
