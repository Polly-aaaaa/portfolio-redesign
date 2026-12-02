export const masks = [
  {
    id:'honesty', name:'Честность', rim:'#456f8b', ink:'#a9e1fd',
    layers:[
      [
        'M450 79 L480 40 L522 40 L552 79 L500 112 Z',
        'M480 40 L497 74 L450 79 M522 40 L509 73 L552 79 M497 74 L500 112 L509 73 Z',
      ],
      [
        'M430 77 L399 63 L364 84 L328 76 M570 77 L601 63 L636 84 L672 76',
      ],
      [
        'M328 76 L291 64 L252 82 M672 76 L709 64 L748 82',
        'M359 95 L330 106 L307 99 M641 95 L670 106 L693 99',
      ],
    ],
  },
  {
    id:'justice', name:'Справедливость', rim:'#a17634', ink:'#ffda82',
    layers:[
      [
        'M500 30 V114 M480 114 H520',
        'M422 51 Q453 48 475 54 Q500 62 525 54 Q547 48 578 51',
        'M422 51 L400 85 Q421 110 444 85 Z M578 51 L556 85 Q579 110 600 85 Z',
      ],
      [
        'M381 84 Q349 91 317 72 M619 84 Q651 91 683 72',
      ],
      [
        'M317 72 Q289 53 254 63 M683 72 Q711 53 746 63',
        'M303 78 Q277 88 250 84 M697 78 Q723 88 750 84',
      ],
    ],
  },
  {
    id:'freedom', name:'Свобода', rim:'#356e5c', ink:'#8fefce',
    layers:[
      [
        'M396 105 C459 101 496 77 555 57 C578 50 591 45 609 36',
        'M452 91 Q444 74 475 68 Q500 46 538 45 Q568 31 609 36',
        'M464 91 Q493 98 526 76 M492 79 Q517 85 552 62',
      ],
      [
        'M365 111 Q324 112 291 94 M562 92 Q617 81 660 54',
      ],
      [
        'M279 92 Q258 84 232 87 M662 54 Q704 31 744 35',
        'M648 76 Q697 72 741 55',
      ],
    ],
  },
  {
    id:'closeness', name:'Близость', rim:'#8c495a', ink:'#ffc1cf',
    layers:[
      [
        'M499 101 C469 119 433 110 433 88 C433 66 462 52 499 62 C533 71 542 95 523 104 C519 107 514 106 509 103',
        'M501 47 C531 29 567 38 567 60 C567 82 538 96 501 86 C473 78 461 57 475 47 C481 43 489 43 494 46',
      ],
      [
        'M407 73 C380 60 360 65 339 85 M593 77 C620 90 640 85 661 65',
      ],
      [
        'M339 85 C314 107 290 106 262 92 M661 65 C686 43 710 44 738 58',
        'M323 79 Q300 71 278 77 M677 71 Q700 79 722 73',
      ],
    ],
  },
  {
    id:'meaning', name:'Смысл', rim:'#625394', ink:'#d9c5ff',
    layers:[
      [
        'M500 43 Q504 69 528 74 Q505 78 500 104 Q496 80 472 74 Q496 68 500 43 Z',
        'M441 74 l6 -5 l6 5 l-6 5 Z M548 80 l6 -5 l6 5 l-6 5 Z',
      ],
      [
        'M422 74 L383 53 L339 79 M578 80 L617 57 L661 82',
      ],
      [
        'M339 79 L295 68 L259 81 M661 82 L705 71 L741 84',
        'M253 79 l6 -6 l6 6 l-6 6 Z M735 82 l6 -6 l6 6 l-6 6 Z',
      ],
    ],
  },
];

const fullAngle=1.14;

export function createStamp(THREE,plate,lip,engravingAtlas,surfacePatina,rimGlide) {
  const stampChannel={value:new THREE.Vector3()};
  const stampTile={value:0};
  const patinaStep={value:0};
  const rimColor=surfacePatina.color;
  const inkColor={value:new THREE.Color()};
  const colorStage={value:new THREE.Vector2()};
  const originalLip=lip.material;
  const brushedLip=originalLip.clone();
  brushedLip.color.set('#ae7951');
  brushedLip.roughness=.38;
  brushedLip.clearcoat=.14;
  brushedLip.clearcoatRoughness=.31;
  const select=(gene,step)=>{
    if(!gene) {
      stampChannel.value.set(0,0,0);
      patinaStep.value=0;
      surfacePatina.strength.value=0;
      colorStage.value.set(0,0);
      lip.material=originalLip;
      return;
    }
    const index=step-1;
    stampChannel.value.set(Number(step===1),Number(step===2),Number(step===3));
    stampTile.value=masks.length-1-masks.findIndex(item=>item.id===gene.id);
    patinaStep.value=step;
    rimColor.value.set(gene.rim);
    surfacePatina.strength.value=[.57,.74,.90][index];
    inkColor.value.set(gene.ink);
    colorStage.value.set([.48,.56,.65][index],[.16,.225,.29][index]);
    brushedLip.color.set('#ae7951').lerp(rimColor.value,.17+.055*step);
    lip.material=brushedLip;
  };
  select(null);
  const material=plate.material;
  const finishBronze=material.onBeforeCompile.bind(material);
  const bronzeKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=> bronzeKey+'-day7-chased-bronze';
  material.onBeforeCompile=(shader,renderer)=>{
    finishBronze(shader,renderer);
    shader.uniforms.uDay7Stamp=engravingAtlas;
    shader.uniforms.uStampTile=stampTile;
    shader.uniforms.uStampChannel=stampChannel;
    shader.uniforms.uPatinaStep=patinaStep;
    shader.uniforms.uDay7Rim=rimColor;
    shader.uniforms.uDay7Ink=inkColor;
    shader.uniforms.uDay7ColorStage=colorStage;
    shader.uniforms.uRimGlide=rimGlide;
    const rimArcVarying='varying vec2 vRimArc;\n';
    shader.vertexShader=rimArcVarying+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 rimRadius=mat3(modelViewMatrix)*vec3(position.x,0.,position.z);
      vRimArc=rimRadius.xz/max(length(rimRadius),.0001);
    `);
    shader.fragmentShader=rimArcVarying+`
      uniform vec2 uRimGlide;
      uniform sampler2D uDay7Stamp;
      uniform vec3 uDay7Rim,uDay7Ink;
      uniform vec2 uDay7ColorStage;
      uniform float uStampTile,uPatinaStep;
      uniform vec3 uStampChannel;
      float sampleEngraving(vec2 uv){
        if(uPatinaStep<.5) return 0.;
        // The atlas stores five rows and three cumulative bevel profiles per RGB texel.
        vec2 tileUV=clamp(vec2((uv.x-.2)/.6,uv.y),0.,1.);
        tileUV.y=(tileUV.y+uStampTile)/5.;
        return dot(texture2D(uDay7Stamp,tileUV).rgb,uStampChannel);
      }
    `+shader.fragmentShader
      .replace('roughnessFactor += .12*patina + .09*contact;',`
        roughnessFactor += .12*patina + .09*contact;
        // The front of the rose's base faces +Z in the default view.
        float stampAngle=atan(vBronzePosition.x,vBronzePosition.z);
        float absAngle=abs(stampAngle);
        float taper=1.0-smoothstep(uDay7ColorStage.y*.68,uDay7ColorStage.y+.001,absAngle);
        float halfWidth=mix(.0015,.009,taper);
        float coloredBand=(1.-smoothstep(halfWidth*.45,halfWidth+.002,abs(vBronzePosition.y+.066)))*taper;
        float channelDepth=coloredBand*uDay7ColorStage.x;
        vec3 tintedBronze=mix(uDay7Rim,vec3(.15,.085,.042),.18)*(.52+.16*pores+.18*mottling)
          *(.97-.25*contact)*(1.0-.31*patina);
        float tintedArea=coloredBand*uDay7ColorStage.x*(.78+.22*mottling);
        diffuseColor.rgb=mix(diffuseColor.rgb,tintedBronze,tintedArea);
        float channelShoulder=4.0*coloredBand*(1.0-coloredBand)*uDay7ColorStage.x;
        roughnessFactor+=tintedArea*(.04+.06*patina)-.13*channelShoulder;
        vec2 stampUV=vec2(stampAngle/${fullAngle}+.5,(vBronzePosition.y+.2155)/.174);
        float stampCut=sampleEngraving(stampUV);
        float wallY=vBronzePosition.y;
        // Expand the colored wall symmetrically, leaving the two bronze borders exposed.
        float border=.006*(1.+uPatinaStep);
        float enamel=smoothstep(-.201-border,-.184-border,wallY)*
          (1.-smoothstep(-.088+border,-.071+border,wallY))*step(.5,uPatinaStep);
        vec3 pigment=uDay7Rim*(.30+.12*mottling+.07*pores)*(1.-.13*contact-.12*patina);
        diffuseColor.rgb=mix(diffuseColor.rgb,pigment,.88*enamel);
        roughnessFactor=mix(roughnessFactor,.48+.075*patina,.76*enamel);
        // A central accent on step one, two flanks on step two and a closed cartouche on step three.
        vec2 cartouche=vec2(1.36*stampAngle,wallY+.13);
        float axial=clamp(abs(cartouche.x)/.49,0.,1.);
        float edge=abs(cartouche.y)-.060*(1.-pow(axial,2.1));
        float frame=(1.-smoothstep(.0018,.0036+max(fwidth(edge),.0015),abs(edge)))*
          (1.-smoothstep(.476,.499,abs(cartouche.x)));
        float centerSetting=(1.-smoothstep(.076,.112,abs(cartouche.x)))*(1.-step(0.,cartouche.y));
        float sideSettings=smoothstep(.315,.358,abs(cartouche.x))*step(1.5,uPatinaStep);
        frame*=max(max(centerSetting,sideSettings),step(2.5,uPatinaStep))*step(.5,uPatinaStep);
        vec3 burnished=mix(vec3(.23,.13,.064),uDay7Rim,.16)*(.87+.13*mottling);
        diffuseColor.rgb=mix(diffuseColor.rgb,burnished,frame*.71);
        roughnessFactor=mix(roughnessFactor,.34,frame*.83);
        // The sloping faces expose warm bronze. Oxide collects along the floor of the cut.
        float wall=smoothstep(.025,.24,stampCut)*(1.-smoothstep(.61,.94,stampCut));
        float bottom=smoothstep(.53,.90,stampCut);
        vec3 freshBronze=mix(vec3(.54,.31,.14),uDay7Ink,.045)*(.90+.10*mottling);
        vec3 oxide=mix(vec3(.033,.015,.008),uDay7Rim,.035);
        diffuseColor.rgb=mix(diffuseColor.rgb,freshBronze,.95*wall);
        diffuseColor.rgb=mix(diffuseColor.rgb,oxide,.87*bottom);
        roughnessFactor=mix(roughnessFactor,.36+.05*mottling,.91*wall);
        roughnessFactor=mix(roughnessFactor,.56+.055*patina,.82*bottom);
      `)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=mix(metalnessFactor,.76,.86*enamel*(1.-smoothstep(.08,.50,stampCut))*(1.-frame));
        metalnessFactor=mix(metalnessFactor,.20,.90*bottom);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 stampX=dFdx(-vViewPosition),stampY=dFdy(-vViewPosition);
        vec3 stampA=cross(stampY,normal),stampB=cross(normal,stampX);
        float stampDet=dot(stampX,stampA);
        // Sample the bevel in its UV plane. Screen-space differences alone flatten subpixel cuts.
        vec2 ds=max(vec2(.0015,.007),.45*fwidth(stampUV));
        float dhdu=(sampleEngraving(stampUV+vec2(ds.x,0.))-
                    sampleEngraving(stampUV-vec2(ds.x,0.)))/(2.*ds.x);
        float dhdv=(sampleEngraving(stampUV+vec2(0.,ds.y))-
                    sampleEngraving(stampUV-vec2(0.,ds.y)))/(2.*ds.y);
        vec2 cutSlope=vec2(dhdu,dhdv)*-.0048;
        float depthX=dot(cutSlope,dFdx(stampUV))-.0025*dFdx(channelDepth);
        float depthY=dot(cutSlope,dFdy(stampUV))-.0025*dFdy(channelDepth);
        vec3 stampGradient=sign(stampDet)*(depthX*stampA+depthY*stampB);
        normal=normalize(max(abs(stampDet),1e-8)*normal-stampGradient);
      `)
      .replace('#include <opaque_fragment>',`
        if(uRimGlide.y>0. && enamel>0.) {
          // An angular width foreshortens the reflection at the ends of the front arc.
          float heightOnBand=clamp((wallY+.22)/.18,0.,1.);
          float sweep=asin(clamp(vRimArc.x,-.999,.999))-uRimGlide.x
            +.115*(heightOnBand-.5)+.032*sin(3.14159*heightOnBand);
          float shoulder=smoothstep(.10,.78,heightOnBand)*(1.-smoothstep(.82,1.,heightOnBand));
          float width=mix(.10,.19,clamp(roughnessFactor,0.,1.));
          float skyDistance=sweep/(width*(1.45+.56*smoothstep(-.12,.24,sweep)));
          float edgeDistance=(sweep+.030)/(width*.69);
          float sky=exp(-.5*skyDistance*skyDistance)*(.14+.11*shoulder);
          float edgeLight=exp(-.5*edgeDistance*edgeDistance)*(.10+.23*shoulder);
          vec3 alloy=uDay7Rim/max(.001,max(uDay7Rim.r,max(uDay7Rim.g,uDay7Rim.b)));
          vec3 reflection=sky*mix(alloy,vec3(.74,.81,.82),.35)
            +edgeLight*vec3(1.,.80,.57)*mix(vec3(1.),alloy,.30);
          float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          float front=smoothstep(0.,.26,vRimArc.y);
          outgoingLight+=reflection*enamel*uRimGlide.y*front*(.72+.28*facing)
            *(.79+.21*mottling)*(1.-.24*patina)*(1.-bottom);
        }
        #include <opaque_fragment>
      `);
  };
  material.needsUpdate=true;
  return select;
}
