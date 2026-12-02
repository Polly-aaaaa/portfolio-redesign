import {Matrix4} from 'three';
import {h01} from './shared/rose/rose_runtime.js';

// Apply variation in each organ's attachment frame; the stem is the fixed reference.
export function seedProportions(seed,unified) {
  if(!seed) return null;
  const axis=(multiple,offset,modulus)=>2*((seed*multiple+offset)%modulus)/(modulus-1)-1;
  const width=axis(37,17,997), height=axis(51,43,991), tilt=axis(97,79,983);
  if(!unified) {
    const size=1+.035*height;
    const frame=new Matrix4().makeRotationY(.075*tilt).multiply(new Matrix4().makeScale(size,size,size));
    return {leafFrame:frame,headFrame:frame,span:size,leaf:-1};
  }
  const span=1+.055*(width+height+2*tilt);
  const rise=1+.035*(height+tilt);
  const lean=.045*tilt;
  const leafFrame=new Matrix4().set(span,lean,0,0, 0,rise,0,0, 0,0,span,0, 0,0,0,1);
  const headFrame=new Matrix4().makeRotationZ(-Math.atan2(lean,rise));
  return {leafFrame,headFrame,span,leaf:Math.floor(2*h01(seed,'optimism:leaf'))};
}
