// Deterministic variation and continuous morphing of the saved three-step model.
export function geneStrength(step){const v=Math.max(0,Math.min(3,Number(step)||0)),a=[0,.3,.65,1],i=Math.min(2,Math.floor(v));return a[i]+(a[i+1]-a[i])*(v-i);}
// Same keyed FNV + avalanche sampling as the Rose runtime. Every feature gets
// its own stream; neighbouring seed strings do not share a byte-sized control.
const encoder=new TextEncoder();
export function h01(seed,key){let h=2166136261>>>0;for(const byte of encoder.encode(`${seed}|${key}`)){h^=byte;h=Math.imul(h,16777619)>>>0;}let t=(h+0x6D2B79F5)>>>0;t=Math.imul(t^(t>>>15),t|1)>>>0;t=(t^((t+Math.imul(t^(t>>>7),t|61))>>>0))>>>0;return ((t^(t>>>14))>>>0)/4294967296;}
const memo=new Map();
function variation(seed,key,create,neutral){const text=String(seed??'').trim();if(!text)return neutral;const id=JSON.stringify([text,key]);if(memo.has(id))return memo.get(id);const U=(name,min,max)=>min+(max-min)*h01(text,key+':'+name),v=create(U);if(memo.size>=512)memo.delete(memo.keys().next().value);memo.set(id,v);return v;}
export function seedVariation(seed=''){return variation(seed,'plant',U=>({
 bend:1,
 headTurn:U('head-turn',-8,8)*Math.PI/180,turn:0,
 hue:U('hue',-3,3),saturation:U('saturation',-.025,.025),pigment:U('pigment',.94,1.04)
 }),{bend:1,headTurn:0,turn:0,hue:0,saturation:0,pigment:1});}
export function petalVariation(seed,key){return variation(seed,'petal:'+key,U=>({
 turn:U('turn',-.035,.035),width:U('width',.95,1.05),curl:U('curl',-.028,.028),lift:U('lift',-.025,.025),wave:U('wave',.65,1.35),phase:U('phase',-Math.PI,Math.PI),hue:U('hue',-2,2),pigment:U('pigment',.97,1.03)
 }),{turn:0,width:1,curl:0,lift:0,wave:1,phase:0,hue:0,pigment:1});}
export function leafVariation(seed,key){return variation(seed,'leaf:'+key,U=>({
 fold:U('fold',.60,1.40),droop:U('droop',.65,1.30),wave:U('wave',.50,1.50),twist:U('twist',-.06,.06),lift:U('lift',-6,6)*Math.PI/180,width:U('width',.94,1.06),length:U('length',.97,1.03)
 }),{fold:1,droop:1,wave:1,twist:0,lift:0,width:1,length:1});}
export function describeSeed(seed,leafKeys=[],petalKeys=[]){if(!String(seed??'').trim())return 'Эталон · без вариации';const v=seedVariation(seed),L=leafKeys.map(k=>leafVariation(seed,k)),P=petalKeys.map(k=>petalVariation(seed,k));const spread=(a,key)=>a.length?`${Math.round(Math.min(...a.map(x=>x[key]))*100)}–${Math.round(Math.max(...a.map(x=>x[key]))*100)}%`:'—';return `Отклонение бутона ${v.headTurn>=0?'+':''}${(v.headTurn*180/Math.PI).toFixed(1)}° · стебель: мягкий изгиб · складки листьев ${spread(L,'fold')} · подъём листьев ${L.length?(Math.min(...L.map(x=>x.lift))*180/Math.PI).toFixed(1):'0'}…${L.length?(Math.max(...L.map(x=>x.lift))*180/Math.PI).toFixed(1):'0'}° · изгибы лепестков ${spread(P,'wave')} · оттенок ${v.hue>0?'+':''}${v.hue.toFixed(1)}°`;}
export function blendArrays(a,b,t){if(a.length!==b.length)throw Error('Несовместимая геометрия шагов');return a.map((v,i)=>v+(b[i]-v)*t);}
export function geneDelta(rec,key,step,pi,length){const v=Math.max(0,Math.min(3,Number(step)||0)),lo=Math.floor(v),hi=Math.min(3,lo+1),a=rec.states?.[key+lo]?.[pi],b=rec.states?.[key+hi]?.[pi];if(!a&&!b)return null;const out=new Array(length),t=v-lo;for(let j=0;j<length;j++)out[j]=(a?.[j]||0)*(1-t)+(b?.[j]||0)*t;return out;}
// The exported care petiole has a different triangulation at each step.
// Reproject onto its neighbour surface once; keep exact meshes at saved steps.
const remaps=new WeakMap();
function reproject(a,b){let cache=remaps.get(a);if(!cache){cache=new WeakMap();remaps.set(a,cache);}if(cache.has(b))return cache.get(b);
 const grid=new Map(),cell=160,key=(x,y,z)=>x+','+y+','+z;
 for(let j=0;j<b.v.length;j+=3){const k=key(Math.floor(b.v[j]/cell),Math.floor(b.v[j+1]/cell),Math.floor(b.v[j+2]/cell));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(j);}
 const out=a.v.slice();for(let j=0;j<a.v.length;j+=3){const x=Math.floor(a.v[j]/cell),y=Math.floor(a.v[j+1]/cell),z=Math.floor(a.v[j+2]/cell);let best=-1,dist=Infinity;
  for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)for(let dz=-2;dz<=2;dz++)for(const k of grid.get(key(x+dx,y+dy,z+dz))||[]){const d=(a.v[j]-b.v[k])**2+(a.v[j+1]-b.v[k+1])**2+(a.v[j+2]-b.v[k+2])**2;if(d<dist){dist=d;best=k;}}
  if(best>=0)for(let k=0;k<3;k++)out[j+k]=b.v[best+k];
 }cache.set(b,out);return out;
}
export function leafParts(rec,gene,step){const v=Math.max(1,Math.min(3,Number(step)||1)),lo=Math.floor(v),hi=Math.min(3,lo+1),a=rec.states?.[`leaf${gene}${lo}`]||rec.parts,b=rec.states?.[`leaf${gene}${hi}`]||a;if(v===lo)return a;return a.map((p,i)=>({...p,v:blendArrays(p.v,b[i].v.length===p.v.length?b[i].v:reproject(p,b[i]),v-lo)}));}
