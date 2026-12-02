import {convexCrystal} from './rose_crystal_optics.js?v=109';

// Unequal polished cushion cuts. The shoulder vertices sit at different
// heights; there is no repeating horizontal belt or bevel ring.
export function createSmokyCut(T,variant=0){
 const dimensions=[[1.08,.92],[.97,1.06],[1.10,.88],[.96,1.07]][variant%4];
 const phase=variant*1.73+.4;
 const outline=[[1.02,.29,-.06],[.66,.40,.68],[-.12,.34,.88],[-.88,.26,.42],[-1,.32,-.12],[-.61,.25,-.72],[.22,.31,-.83],[.87,.23,-.52]];
 const shoulders=outline.map(([x,y,z],k)=>new T.Vector3(
  (x+.025*Math.sin(k*2.1+phase))*dimensions[0],y+.018*Math.sin(k*1.4+phase),
  (z+.025*Math.sin(k*1.7+phase*.8))*dimensions[1]));
 const lower=[[.63,.06],[.10,.48],[-.58,.23],[-.45,-.39],[.35,-.45]].map(([x,z])=>new T.Vector3(x*dimensions[0],0,z*dimensions[1]));
 const offsets=[[.07,-.04],[-.055,.04],[.05,.05],[-.04,-.03]][variant%4];
 const twist=[.19,-.12,.27,-.20][variant%4],c=Math.cos(twist),s=Math.sin(twist);
 const table=[[.45,-.18],[.28,.28],[-.24,.34],[-.43,-.06],[-.04,-.38]].map(([x,z])=>{
  const a=offsets[0]+(x*c-z*s)*dimensions[0],b=offsets[1]+(x*s+z*c)*dimensions[1];
  return new T.Vector3(a,.75+.035*a-.028*b,b);
 });
 return convexCrystal(T,[...lower,...shoulders,...table]);
}
