// Continuous motion in camera-right / up / forward axes. Each leaf has its own air current.
const smooth = x => { x=Math.max(0,Math.min(1,x));return x*x*x*(x*(x*6-15)+10); };
const LANES = [
  [-2.65,-.4,.60], [2.4,.35,-.45], [-1.65,-1.0,-.60], [3.1,.7,-.65],
  [-3.0,.8,.45], [1.35,-1.3,.70], [-2.2,-1.5,.55], [2.85,-.4,.35],
  [-.9,-1.8,-.65], [1.9,.6,.55]
];
export function createPetalFlights(config, seed=17) {
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  const nearCount=Math.round(config.count*config.near), shapes=[0,4,1,0,4,2,0,4,1,0];
  return Array.from({length:config.count},(_,i)=>{
    const near=i<nearCount, lane=i-nearCount, L=LANES[(lane+LANES.length)%LANES.length];
    return {
      t0:near ? .1+i*.25 : config.on[0]+(config.on[1]-config.on[0])*(lane+rnd())/(config.count-nearCount),
      near,variant:near ? (i===0?0:4):shapes[lane%shapes.length],
      side:near?(i===0?-.66:.66):L[0],zStart:near?0:L[1],
      depth:near?.4+.03*rnd():rnd(),lift:near?.5:.15+.9*rnd(),
      size:near?.98+.06*rnd():config.size[0]+(config.size[1]-config.size[0])*rnd(),
      vt:near?2.24+.14*rnd():2.6+.5*rnd(),tau:near?.65:.5+.2*rnd(),
      travel:near?(i===0?-.62:.53):L[2],zDrift:near?0:(rnd()-.5)*1.2,
      sway:near?.15+.07*rnd():.22+.22*rnd(),frequency:1.05+.6*rnd(),phase:rnd()*Math.PI*2,
      pitch:(rnd()-.5)*.45,yaw:(rnd()-.5)*.6,
      roll:near?(i===0?-.24:.32):rnd()*Math.PI*2,turn:(rnd()-.5)*.38,
      flutter:near?.38+.07*rnd():.45+.18*rnd(),aspect:near?1:.92+.14*rnd()
    };
  });
}
export function samplePetalFlight(p, elapsed, cameraDistance, out={}) {
  const a=Math.max(0,elapsed-p.t0),phase=p.frequency*a+p.phase,enter=smooth(a/.6),arc=smooth(a/3.1);
  out.x=p.side+p.travel*arc+p.sway*enter*(Math.sin(phase)-Math.sin(p.phase));
  out.y=p.lift-p.vt*(a-p.tau*(1-Math.exp(-a/p.tau)))
    +.045*enter*(Math.sin(phase*1.3)-Math.sin(p.phase*1.3));
  out.z=p.near?cameraDistance*(p.depth+.02*arc):p.zStart+p.zDrift*arc;
  out.z+=.12*enter*(Math.sin(phase*.65)-Math.sin(p.phase*.65));
  out.pitch=p.pitch+p.flutter*Math.sin(phase);
  out.yaw=p.yaw+(p.near?.54:.7)*Math.sin(phase*.7)+p.turn*a;
  out.roll=p.roll+(p.near?.34:.42)*enter*Math.sin(phase*.75+.6)-.2*p.travel*arc;
  out.flex=.022*Math.sin(phase*.8);
  out.scale=p.size*(p.near?1+.05*smooth(a/2.4):1);
  out.opacity=elapsed<p.t0?0:smooth(a/.24);
  return out;
}
