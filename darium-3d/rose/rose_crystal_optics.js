// Convex, faceted gemstone optics. Rays refract at entry and exit, with
// Beer-Lambert absorption and up to six internal Fresnel reflections.
export function convexCrystal(THREE, points) {
  const planes=[];
  for(let a=0;a<points.length;a++)for(let b=a+1;b<points.length;b++)for(let c=b+1;c<points.length;c++){
    const n=new THREE.Vector3().crossVectors(points[b].clone().sub(points[a]),points[c].clone().sub(points[a]));
    if(n.lengthSq()<1e-12)continue;n.normalize();let d=n.dot(points[a]);
    const distances=points.map(p=>n.dot(p)-d);
    if(distances.some(v=>v>1e-8)&&distances.some(v=>v< -1e-8))continue;
    if(distances.some(v=>v>1e-8)){n.negate();d=-d;}
    if(planes.some(p=>p.n.distanceToSquared(n)<1e-14&&Math.abs(p.d-d)<1e-8))continue;
    planes.push({n,d});
  }
  const vertices=[];
  for(const {n,d} of planes){
    const face=points.filter(p=>Math.abs(n.dot(p)-d)<1e-8);
    const center=face.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).divideScalar(face.length);
    const u=face[0].clone().sub(center).normalize(),v=new THREE.Vector3().crossVectors(n,u);
    face.sort((a,b)=>Math.atan2(v.dot(a.clone().sub(center)),u.dot(a.clone().sub(center)))-Math.atan2(v.dot(b.clone().sub(center)),u.dot(b.clone().sub(center))));
    for(let i=1;i<face.length-1;i++)vertices.push(...face[0].toArray(),...face[i].toArray(),...face[i+1].toArray());
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
  return {geometry,planes:planes.map(({n,d})=>new THREE.Vector4(n.x,n.y,n.z,d))};
}

export function installCrystalOptics(THREE,material,planes,{inclusions=false,amberQuartz=false}={}){
  const U={uGemPlanes:{value:planes},uGemBackdrop:{value:null},uGemReady:{value:0},
    uGemCamera:{value:new THREE.Vector3()},uGemMatrix:{value:new THREE.Matrix4()},
    uGemFloor:{value:new THREE.Vector3()},uGemLights:{value:Array.from({length:4},()=>new THREE.Vector4())},uGemLightColors:{value:Array.from({length:4},()=>new THREE.Vector3())},
    uGemCloud:{value:amberQuartz ? .14 : .25},uGemRoughness:{value:material.roughness},uGemIor:{value:material.ior},uGemAbsorption:{value:new THREE.Vector3(.22,.34,.58)},uGemGain:{value:1},uGemDebug:{value:0}};
  const inverse=new THREE.Matrix4();
  material.userData.gemOptics=U;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,U);
    shader.vertexShader='varying vec3 vGemLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvGemLocal=position;');
    const optics=`
      varying vec3 vGemLocal;
      uniform vec4 uGemPlanes[${planes.length}];
      uniform sampler2D uGemBackdrop;
      uniform vec3 uGemFloor,uGemLightColors[4];
      uniform vec4 uGemLights[4];
      uniform float uGemReady,uGemIor,uGemGain,uGemDebug,uGemRoughness,uGemCloud;
      uniform vec3 uGemCamera,uGemAbsorption;
      uniform mat4 uGemMatrix;
      vec3 gemBackdrop(vec3 d){return texture2D(uGemBackdrop,vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5)).rgb;}
      vec3 gemSky(vec3 direction,vec3 localPoint,bool transmitted){
        vec3 d=normalize((uGemMatrix*vec4(direction,0.)).xyz),origin=(uGemMatrix*vec4(localPoint,1.)).xyz;
        vec3 light=gemBackdrop(d)*.35;
        #ifdef ENVMAP_TYPE_CUBE_UV
          light+=textureCubeUV(envMap,envMapRotation*d,.055+uGemRoughness*1.5).rgb;
        #endif
        if(d.y<-.001){float t=(uGemFloor.y-origin.y)/d.y;vec3 p=origin+d*t;
          if(t>0.&&length(p.xz-uGemFloor.xz)<1.67){
            float sheen=exp(-pow((p.x-uGemFloor.x-.28)*2.7,2.)-pow((p.z-uGemFloor.z-.28)*1.35,2.));
            vec3 floorLight=vec3(.032,.014,.008)+vec3(.18,.085,.039)*(.20+.39*sheen);
            #ifdef ENVMAP_TYPE_CUBE_UV
              vec3 floorReflection=textureCubeUV(envMap,envMapRotation*reflect(d,vec3(0.,1.,0.)),.30).rgb;
              floorLight+=floorReflection*vec3(.28,.19,.12);
            #endif
            ${amberQuartz ? `
            // Approximate warm light reflected by the bronze beneath the gem.
            // It enters through the lower facets along the refracted path.
            if(transmitted){
              float bounce=(1.-smoothstep(.12,.85,t))*(.45+.55*abs(d.y));
              floorLight+=vec3(1.22,.67,.32)*bounce*(1.-smoothstep(.25,.54,vGemLocal.y));
            }
            ` : ''}
            light=floorLight;
          }
        }
        for(int i=0;i<4;i++){
          vec3 toLight=uGemLights[i].xyz-origin;float distance=length(toLight);vec3 axis=toLight/distance;
          float forward=dot(d,axis);
          if(forward>.01){vec3 delta=d*(distance/forward)-toLight;
            vec3 right=normalize(cross(axis,vec3(0.,1.,0.))),up=cross(right,axis);
            vec2 q=vec2(dot(delta,right)/1.2,dot(delta,up)/.72);
            float card=1.-smoothstep(.28,1.15,max(abs(q.x),abs(q.y)));
            ${amberQuartz ? `
            // Smaller light cards retain a crisp edge on the polished facets.
            card=1.-smoothstep(.22,.80,max(abs(q.x),abs(q.y)));
            ` : ''}
            light+=uGemLightColors[i]*uGemLights[i].w*card*.18;
          }
        }
        // Limit the photographic light range before internal reflections.
        return light/(vec3(1.)+light*.35)*uGemGain;
      }
      float gemCloudNoise(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec4 k=vec4(dot(i,vec3(127.1,311.7,74.7)))+vec4(0.,127.1,311.7,438.8);
        vec4 a=fract(sin(k)*43758.5453),b=fract(sin(k+74.7)*43758.5453);
        vec2 q=mix(vec2(mix(a.x,a.y,f.x),mix(a.z,a.w,f.x)),vec2(mix(b.x,b.y,f.x),mix(b.z,b.w,f.x)),f.z);
        return mix(q.x,q.y,f.y);
      }
      ${inclusions ? `
      // Smooth optical depth through a small ellipsoid inside the stone.
      float gemInclusion(vec3 origin,vec3 direction,float segment,vec3 center,vec3 radii){
        vec3 p=(origin-center)/radii,d=direction/radii;
        float speed2=dot(d,d),middle=-dot(p,d)/speed2;
        vec3 nearest=p+middle*d;
        float density=max(0.,1.-dot(nearest,nearest));
        float radius=sqrt(density/speed2);
        float chord=max(0.,min(segment,middle+radius)-max(0.,middle-radius));
        return chord*density;
      }
      ` : ''}
      vec3 gemTrace(){
        vec3 incoming=normalize(vGemLocal-uGemCamera),n=vec3(0.,1.,0.);
        float closest=1e9;
        for(int i=0;i<${planes.length};i++){
          float gap=abs(dot(uGemPlanes[i].xyz,vGemLocal)-uGemPlanes[i].w);
          if(gap<closest){closest=gap;n=uGemPlanes[i].xyz;}
        }
        float f0=pow((uGemIor-1.)/(uGemIor+1.),2.);
        float entryF=f0+(1.-f0)*pow(1.-max(dot(-incoming,n),0.),5.);
        vec3 radiance=gemSky(reflect(incoming,n),vGemLocal,false)*entryF;
        vec3 direction=refract(incoming,n,1./uGemIor);
        vec3 origin=vGemLocal+direction*.0005,energy=vec3(1.-entryF);
        for(int bounce=0;bounce<6;bounce++){
          float nearest=1e9;vec3 exitNormal=vec3(0.);
          for(int i=0;i<${planes.length};i++){
            vec3 pn=uGemPlanes[i].xyz;float denom=dot(pn,direction);
            if(denom>.00001){float distance=(uGemPlanes[i].w-dot(pn,origin))/denom;
              if(distance>.00001&&distance<nearest){nearest=distance;exitNormal=pn;}}
          }
          if(nearest>1e8)break;
          vec3 hit=origin+direction*nearest;
          float worldDistance=length((uGemMatrix*vec4(direction*nearest,0.)).xyz);
          // A weak distributed haze gives smoky quartz an interior without
          // painting opaque patches or surface glitter onto its facets.
          vec3 midpoint=(origin+hit)*.5;
          float cloud=uGemCloud*(.35+.65*gemCloudNoise(midpoint*5.5));
          float opticalDepth=cloud*worldDistance;
          ${inclusions ? `
          float wisps=gemInclusion(origin,direction,nearest,vec3(-.24,.31,.14),vec3(.117,.026,.053));
          wisps+=gemInclusion(origin,direction,nearest,vec3(.28,.39,-.16),vec3(.076,.018,.054));
          wisps+=gemInclusion(origin,direction,nearest,vec3(.11,.19,.27),vec3(.062,.036,.046));
          opticalDepth+=wisps*1.8;
          ` : ''}
          float scattering=1.-exp(-opticalDepth);
          radiance+=energy*scattering*vec3(.75,.59,.38)*uGemGain;
          energy*=exp(-uGemAbsorption*worldDistance)*(1.-scattering);
          vec3 outside=refract(direction,-exitNormal,uGemIor);
          float cosine=clamp(dot(direction,exitNormal),0.,1.);
          float fresnel=f0+(1.-f0)*pow(1.-cosine,5.);
          if(dot(outside,outside)>.00001){
            vec3 transmittedLight=gemSky(outside,hit,true);
            ${amberQuartz ? `
            // The broad bronze reflection is most visible through the lower
            // bevels. Trace it along the exit ray so it moves with the view.
            float lowerBevel=1.-smoothstep(.16,.44,vGemLocal.y);
            float warmBand=gemCloudNoise((hit+outside*.18)*7.);
            transmittedLight+=vec3(1.55,.91,.40)*lowerBevel*(.35+.65*warmBand);
            ` : ''}
            radiance+=energy*(1.-fresnel)*transmittedLight;
            energy*=fresnel;
          }
          direction=reflect(direction,exitNormal);origin=hit+direction*.0005;
          if(max(max(energy.r,energy.g),energy.b)<.002)break;
        }
        ${amberQuartz ? `
        // Suppress broad glare on the table while retaining facet contrast.
        radiance*=1.-.32*smoothstep(.38,.74,vGemLocal.y);
        ` : ''}
        return radiance;
      }
    `;
    // Insert after the environment declarations and textureCubeUV function.
    shader.fragmentShader=shader.fragmentShader.replace('void main() {',optics+'\nvoid main() {').replace('#include <opaque_fragment>',`if(uGemReady>.5){
      if(uGemDebug<.5)outgoingLight=gemTrace();
      else if(uGemDebug<1.5)outgoingLight=gemSky(normalize(vGemLocal-uGemCamera),vGemLocal,false);
      else if(uGemDebug<2.5)outgoingLight=gemSky(vec3(0.,-1.,0.),vGemLocal,true);
      else outgoingLight=abs(normalize(vGemLocal-uGemCamera));
    }
    #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>`darium-convex-crystal-${planes.length}-109${inclusions ? '-inclusions' : ''}${amberQuartz ? '-amber' : ''}`;
  return (object,camera)=>{
    U.uGemMatrix.value.copy(object.matrixWorld);
    inverse.copy(object.matrixWorld).invert();camera.getWorldPosition(U.uGemCamera.value).applyMatrix4(inverse);
    U.uGemIor.value=material.ior;
    U.uGemRoughness.value=material.roughness;
    U.uGemGain.value=material.envMapIntensity/3;
    const c=material.attenuationColor,d=Math.max(material.attenuationDistance,.01);
    U.uGemAbsorption.value.set(-Math.log(Math.max(c.r,.01))/d,-Math.log(Math.max(c.g,.01))/d,-Math.log(Math.max(c.b,.01))/d);
  };
}
