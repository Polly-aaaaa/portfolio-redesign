import { setupViewer, showViewerError } from '../viewer.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRoseWaterfall } from './shared/rose/rose_waterfall.js';
import { createRoseDome, ROSE_DOME } from './shared/rose/rose_dome.js?v=persistent-base-1';
import { createDomeFloor, prepareCrystalEnvironment } from './shared/rose/rose_dome_floor_artist.js?v=69';
import { createForestFloor } from './shared/rose/rose_forest_floor.js';
import { createRoseAura, ROSE_AURA } from './shared/rose/rose_aura.js';
import { createRoseSpray } from './shared/rose/rose_spray.js?v=75';
import { createRoseDew, ROSE_DEW } from './shared/rose/rose_dew.js?v=sunflower-controls';
import { createRoseWater, ROSE_WATER } from './shared/rose/rose_water.js?v=81';
import { createRoseBloom, ROSE_BLOOM } from './shared/rose/rose_bloom.js';
import { createLightPanel } from './light-panel.js?v=leaf-satin-1';
import { connectBudPanel, referenceBud, selectedBud, stepLabel } from './bud.js?v=rose-panel-1';
import { createSunflowerFloorPetals, finishPetalMaterial } from './petal-material.js?v=75';
import { createSunflowerPetalFall } from './sunflower-petal-fall.js?v=foreground-glints-1';
import { portraitOrientation, captureDomeFit, scaleDomeFit, scaleInsideDome } from './portrait-fit.js?v=72';
import { createBudGeometry, referenceBudKey } from './bud-geometry.js?v=layered-opening-1';
import { createSceneLoader, fetchSceneModel } from './scene-loader.js?v=2';
import { createSunflowerDay1, sunflowerPetalRow, sunflowerRayExposure } from './day1-palette.js?v=78';
import { createBudLeafMaterial, finishSunflowerLeaf, installSunflowerFoliage } from './leaf-material.js?v=77';
import { createPlantWind } from './plant-wind.js?v=85';
import { createPlantRainSurface } from './plant-rain.js?v=82';
import { h01 } from './shared/rose/rose_runtime.js';
import { addPetalContact } from './shared/magnolia/magnolia_sculpt_finish.js';
import { createDay7Ornaments, preloadDay7Catalog, masks as talismanGenes } from './day7-ornaments.js?v=80';
import {seedProportions} from './seed-proportions.js?v=73';

const roseBase = './shared/rose/';
const hdrUrl = '../studio.exr';
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const review = params.has('review');
const genes = ['optimism', 'humor', 'adventure'];
const tags = genes.flatMap(gene => [1,2,3].map(step => gene + '-' + step));
const dormantControls = [...document.querySelectorAll('[data-dormant]')];
const viewMilestones = [
  {count:100,name:'Востребованность'},
  {count:1000,name:'Признание',engraving:'honesty'},
  {count:10000,name:'Слава',engraving:'justice'},
];
const milestoneFor = count => viewMilestones.findLast(item=>count>=item.count);
const isViewCount = value => Number.isSafeInteger(value)&&value>=0;
const loading=createSceneLoader($('loading'));
const modelUrls=[0,1].map(index=>'./sunflower-model-'+index+'.bin?v=59');
const modelBytes=27859716;

export function seedNumber(value) {
  const source=String(value).trim();
  if (!source || source==='0') return 0;
  if (/^\d+$/.test(source)) {
    const numeric=Number(source);
    if (Number.isInteger(numeric) && numeric>=1 && numeric<=16777215) return numeric;
    if (numeric===0) return 0;
  }
  return 1 + Math.floor(h01(source,'darium:sunflower')*16777215);
}

async function init() {
  loading.set(.02);
  const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:review});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.NeutralToneMapping;
  renderer.toneMappingExposure=1;
  renderer.shadowMap.enabled=true;
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(30,1,.05,100);
  camera.position.set(0,.7,10.5);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=!review;
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const textureLoader=new THREE.TextureLoader();
  const talismanCatalog=preloadDay7Catalog(loader,textureLoader,false);
  const [{scene:specimen},hdr,budIndex,budMotion,floorRays,floorSupports,leafMounts,{scene:foliage},day1Colors,leafDetail,leafVeins,optimismVeins]=await Promise.all([
    fetchSceneModel(modelUrls,modelBytes,fraction=>loading.set(.04+.74*fraction)).then(buffer=>{
      loading.set(.80,'Собираю подсолнух…');
      return loader.parseAsync(buffer,'./');
    }),new EXRLoader().loadAsync(hdrUrl),
    fetch('./buds/index.json?v=native-2').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить формы бутона');
      return response.json();
    }),
    fetch('./bud-motion.json?v=reference-shapes-1').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить деформации лепестков');
      return response.json();
    }),
    fetch('./floor-rays.json?v=1').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить опавшие лепестки');
      return response.json();
    }),
    fetch('./floor-supports-large.json?v=1').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить раскладку опавших лепестков');
      return response.json();
    }),
    fetch('./leaf-mounts.json').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить точки крепления листьев');
      return response.json();
    }),
    loader.loadAsync('./leaf-blades.glb?v=62'),
    fetch('./day1-colors.json').then(response=>{
      if(!response.ok) throw Error('Не удалось загрузить палитры теста первого дня');
      return response.json();
    }),
    textureLoader.loadAsync('./leaf-detail.png?v=1'),
    textureLoader.loadAsync('./leaf-veins.png?v=3'),
    textureLoader.loadAsync('./leaf-optimism-veins.png?v=1'),
  ]);
  leafDetail.anisotropy=leafVeins.anisotropy=optimismVeins.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  installSunflowerFoliage(specimen,foliage);
  loading.set(.88,'Готовлю сцену…');
  hdr.colorSpace=THREE.LinearSRGBColorSpace;
  hdr.mapping=THREE.EquirectangularReflectionMapping;
  const pmrem=new THREE.PMREMGenerator(renderer);
  scene.environment=pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose();
  pmrem.dispose();

  const root=new THREE.Group();
  scene.add(root);
  root.add(specimen);
  specimen.updateMatrixWorld(true);
  const meshes=[];
  const paletteMaterials=new Map();
  const day1=createSunflowerDay1(THREE,day1Colors.palettes);
  const petalMaterials=new Map(), diskMaterials=new Set();
  const budShadow={value:0};
  const leafTissue={value:1};
  const glideFinish={value:1};
  const leafLights={
    uSunGlide:glideFinish,
    uLeafGlidePhase:{value:0},
    uLeafGlideAmount:{value:1},
    uLeafRimPosition:{value:new THREE.Vector3()},
    uLeafFillPosition:{value:new THREE.Vector3()},
    uLeafLightPower:{value:new THREE.Vector2()},
  };
  const budLeafMaterial=createBudLeafMaterial(THREE,specimen,leafTissue,scene.environment,glideFinish);
  const leafEnvironment=new Map([[budLeafMaterial,budLeafMaterial.envMapIntensity]]);
  const bladeEnvRotation=new THREE.Euler();
  budLeafMaterial.envMapRotation=scene.environmentRotation;
  day1.tissue(budLeafMaterial);
  const charismaUniforms=[];
  const silverStem=new THREE.MeshPhysicalMaterial({
    name:'Sunflower silver stem',
    metalness:1,roughness:.16,clearcoat:1,clearcoatRoughness:.08,side:THREE.DoubleSide,
  });
  silverStem.onBeforeCompile=shader=>{
    // Match the silver, warm edge and cool rim of the rose under the waterfall lights.
    shader.uniforms.stemShadow={value:new THREE.Color('#6e737a')};
    shader.uniforms.stemSilver={value:new THREE.Color('#a4aab2')};
    shader.uniforms.stemGold={value:new THREE.Color('#d9b65c')};
    shader.uniforms.stemSilhouette={value:new THREE.Color('#3a3e44')};
    shader.uniforms.stemRim={value:new THREE.Color('#e8f0ff')};
    shader.fragmentShader='uniform vec3 stemShadow, stemSilver, stemGold, stemSilhouette, stemRim;\n'+
      shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 stemWorldNormal=inverseTransformDirection(normal,viewMatrix);
        float stemSide=smoothstep(-.2,.9,dot(stemWorldNormal,vec3(.9,.2,0.)));
        float stemEdge=pow(clamp(1.0-abs(dot(normal,normalize(vViewPosition))),0.0,1.0),.7);
        vec3 stemColor=mix(stemShadow,stemSilver,1.0-.4*smoothstep(0.0,.5,stemEdge));
        stemColor=mix(stemColor,stemGold,smoothstep(.55,1.0,stemSide)*smoothstep(.25,.8,stemEdge));
        diffuseColor.rgb=mix(stemColor,stemSilhouette,.6*smoothstep(.85,1.0,stemEdge));
        totalEmissiveRadiance+=stemRim*.125*smoothstep(.62,1.0,stemEdge);
      `);
  };
  specimen.traverse(obj=>{
    if (!obj.isMesh) return;
    obj.morphTargetInfluences?.fill(0);
    obj.castShadow=true;
    obj.receiveShadow=true;
    if([obj.name,obj.parent?.name].some(name=>/^Leaf[_ ]\d.*branching[_ ]veins/.test(name||''))) {
      // Keep the authored vein morphs, while the blade renders continuous vein relief.
      obj.visible=false;
    }
    if([obj.name,obj.parent?.name].some(name=>name?.startsWith('Involucre'))) {
      obj.material=budLeafMaterial;
    }
    if(obj.material?.name.startsWith('Rose ·')) obj.material=silverStem;
    const materials=Array.isArray(obj.material) ? obj.material : [obj.material];
    for(const material of materials) {
      if(material?.name.startsWith('Ray ')) {
        const row=sunflowerPetalRow(obj);
        const key=material.name+':'+row;
        if(!petalMaterials.has(key)) {
          const petal=material.clone();
          petal.color.multiplyScalar(sunflowerRayExposure);
          petal.roughness=Math.max(petal.roughness,.52);
          petal.envMapIntensity=.8;
          petal.clearcoat=.34;
          petal.clearcoatRoughness=.27;
          petal.userData.sunflowerColorAdjusted=true;
          petal.userData.rose={kind:'petal'};
          paletteMaterials.set(petal,petal.color.clone());
          const charisma=finishPetalMaterial(THREE,petal,{day1,row,id:key,budShadow,glideFinish});
          if(material.name.includes('винный мазок')) charismaUniforms.push(charisma);
          petalMaterials.set(key,petal);
        }
        obj.material=petalMaterials.get(key);
      }
      if(material?.name.startsWith('Disk ') && !diskMaterials.has(material)) {
        diskMaterials.add(material);
        day1.tissue(material,true);
      }
    }
    const leafName=[obj.name,obj.parent?.name].find(name=>/^Leaf[_ ]\d.*serrated/.test(name||''));
    if(leafName && obj.geometry.attributes.uv) {
      const top=obj.material?.name.startsWith('Leaves · smoky');
      const underside=obj.material?.name.startsWith('Leaves · pale satin');
      if(top || underside) {
        const slot=/^Leaf[_ ](\d)/.exec(leafName)[1];
        const material=obj.material.clone();
        finishSunflowerLeaf(material,{underside,slot,leafTissue,detail:leafDetail,veins:leafVeins,optimismVeins,environment:scene.environment,leafLights});
        leafEnvironment.set(material,material.envMapIntensity);
        material.envMapRotation=bladeEnvRotation;
        if(top) {
          material.name='rose3_leaf_sunflower_'+slot;
          material.userData.rose={kind:'leaf',slot};
        }
        day1.tissue(material);
        obj.material=material;
      }
    }
    meshes.push(obj);
  });
  const stem=specimen.getObjectByName('stem');
  // Three uses the material rotation for an explicit HDR map, even when it is the scene's map.
  if(!stem?.isMesh) throw Error('В модели отсутствует стебель');
  stem.geometry.computeBoundingBox();
  const plantWind=createPlantWind(THREE,specimen,stem,leafMounts);
  const stemY=stem.geometry.boundingBox.min.y+.03;
  const stemBottom=new THREE.Vector3(0,stem.geometry.boundingBox.min.y,0).applyMatrix4(stem.matrixWorld).y;
  const headParts=specimen.children.filter(part=>/^(Ray|Disk|Involucre|Receptacle)/.test(part.name));
  if(headParts.length!==8 || !charismaUniforms.length) throw Error("Не найдены детали бутона");
  const loadedTags=new Set(meshes.flatMap(o=>Object.keys(o.morphTargetDictionary||{})));
  if(tags.some(tag=>!loadedTags.has(tag))) throw Error('В модели отсутствуют шаги листвы');
  const stage=await createRoseWaterfall(THREE,{renderer,scene,camera,controls,root,base:roseBase},
    {stemY,geometryBase:true,lockTilt:true,forestFloor:true,upright:0});
  stage.setEnabled(true);
  renderer.shadowMap.type=THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  const {key,rim,fill,front}=stage.lights;
  // Balance the rose's cool overhead light and warm fill for the broad sunflower face.
  key.position.copy(stage.target).add(new THREE.Vector3(-1.6,8.1,2.0));
  key.intensity=stage.config.light.key.intensity=322;
  key.angle=.46;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.radius=6;
  key.shadow.blurSamples=12;
  key.shadow.bias=-.0005;
  key.shadow.normalBias=.018;
  // The moving cool light reaches the face from the side at the near end of its arc.
  rim.position.copy(stage.target).add(new THREE.Vector3(4.15,5.1,-1.85));
  rim.target.position.copy(stage.target).add(new THREE.Vector3(0,3.2,0));
  rim.intensity=stage.config.light.rim.intensity=322;
  fill.intensity=stage.config.light.fill.intensity=40;
  const leafRimReference=rim.intensity, leafFillReference=fill.intensity;
  front.intensity=stage.config.light.front.intensity=38;
  scene.environmentIntensity=stage.config.light.env=.71;
  scene.add(new THREE.HemisphereLight('#c5d4df','#41313e',.06));

  const petal=new THREE.MeshPhysicalMaterial({color:'#bb771d',roughness:.53,side:THREE.DoubleSide});
  const floor=createDomeFloor(THREE,stage.plateFloorY,petal,null,{
    Reflector,lights:Object.values(stage.lights),environment:scene.environment,
    petalData:[],crystalInclusions:true,amberQuartz:true,waterfallFloor:true,darkBronze:true,
  });
  for(const item of floor.children) {
    if(/^(resting_petal_|contact_resting_petal_)/.test(item.name)) item.visible=false;
  }
  const fallenPetals=createSunflowerFloorPetals(THREE,floorRays,floorSupports,paletteMaterials,addPetalContact,day1);
  floor.add(fallenPetals);
  stage.addDomeFloor(floor);
  await prepareCrystalEnvironment(THREE,floor,stage);
  const foot=stage.target.clone();
  const socket=floor.getObjectByName('stem_metal_socket');
  if(!socket) throw Error('На подставке отсутствует втулка');
  const socketTop=new THREE.Box3().setFromObject(socket).max.y;
  const mountingHeight=socketTop-stage.target.y-stage.plateFloorY-.026;
  const dome=createRoseDome(THREE,{scene,stage,root},{
    forestFloor:true,keepBase:true,crownDrop:.10,
    rim:{...ROSE_DOME.rim,k:.41},
    glow:{...ROSE_DOME.glow,k:1.75,image:roseBase+'dome_glow.png'},
    sparks:{...ROSE_DOME.sparks,k:.82,size:.086},
    base:{...ROSE_DOME.base,color:'#94602f',glowK:.52,glintK:1.18},
  });
  const domeRadius=stage.config.disc.r*dome.config.maxR;
  const domeCap=Math.min(domeRadius,dome.config.fixedH*.45)-dome.config.crownDrop;
  const domeSpace={radius:domeRadius,height:dome.H,cap:domeCap,mountingHeight};
  // The open rose and magnolia leave about .8–.94 units above their top petals.
  const referenceHeadGap=.88;
  const portrait=portraitOrientation(headParts,stem,stemBottom,dome.H-mountingHeight-referenceHeadGap);
  const budGeometry=createBudGeometry(headParts,budIndex,budMotion,portrait.turn);
  stage.group.add(createForestFloor(THREE,stage.config.disc.r*dome.config.base.r,
    stage.plateFloorY-dome.config.base.h-.01,{bodyIn:'#233e2e',bodyOut:'#42523e'}));
  specimen.matrixAutoUpdate=false;

  const composer=new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene,camera));
  const bloomPass=new UnrealBloomPass(new THREE.Vector2(1,1),.17,.35,1.18);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let windOverride=false,glideOverride=false;
  const initial={...referenceBud,gene:genes[0],step:1,seed:'',views:0,glass:false,water:true,wind:!reducedMotion.matches,glide:!reducedMotion.matches,mist:true,dew:true,flower:'open',
    palette:'',aura:'',sleep:'',sleepBud:'','palette-step':3,'aura-step':2,talisman:'',talismanStep:1};
  const requestedViews=Number(params.get('views'));
  const views=isViewCount(requestedViews) ? requestedViews : initial.views;
  const requestedTalisman=talismanGenes.find(gene=>gene.id===params.get('talisman'));
  const model={...initial,gene:genes.includes(params.get('gene')) ? params.get('gene') : initial.gene,
    step:Math.max(1,Math.min(3,Number.parseInt(params.get('step'),10)||1)),seed:params.get('seed')||'',
    views,glass:params.has('glass') ? params.get('glass')!=='0' : Boolean(milestoneFor(views)),water:params.get('water')!=='0',
    talisman:requestedTalisman?.id ?? '',
    talismanStep:requestedTalisman ? Math.max(1,Math.min(3,Number.parseInt(params.get('talisman-step'),10)||1)) : 1};
  // Seeded links issued before v72 carry no version and retain their original specimen.
  let useUnifiedSeed=!params.has('seed') || params.get('seed-version')==='2' || params.get('seed-fit')==='1';
  let seedFitting=useUnifiedSeed;
  const talismanInput=$('talisman'), talismanStep=$('talisman-step'), talismanStatus=$('talisman-status');
  const talismanOutput=document.querySelector('output[for="talisman-step"]');
  for(const {id,name} of talismanGenes) talismanInput.add(new Option(name,id));
  const rimGlide={value:new THREE.Vector2()};
  const ornaments=createDay7Ornaments({THREE,scene,floor,loader,renderer,camera,catalog:talismanCatalog,rimGlide});
  const supportsOpenSelect=CSS.supports('selector(select:open)');
  const menuOpen=()=>supportsOpenSelect && document.activeElement===talismanInput && talismanInput.matches(':open');
  const talismanPanel=talismanInput.closest('fieldset');
  let panelPriorityUntil=0, paintPanelFirst=false, ornamentsInteractive=false;
  const usingTalismanPanel=()=>talismanPanel.contains(document.activeElement) ||
    talismanPanel.matches(':hover') || performance.now()<panelPriorityUntil;
  function prioritizeMenu(){
    paintPanelFirst=true;
    panelPriorityUntil=performance.now()+240;
  }
  for(const event of ['pointerenter','focusin','pointerdown','keydown','input']) {
    talismanPanel.addEventListener(event,prioritizeMenu);
  }
  let ornamentSelection, ornamentFrame, ornamentStatusTimer;
  let ornamentRevision=0;
  function applyOrnaments() {
    const gene=talismanGenes.find(item=>item.id===model.talisman);
    const step=gene ? model.talismanStep : 1;
    talismanInput.value=model.talisman;
    talismanStep.value=step;
    talismanStep.disabled=!model.talisman;
    talismanOutput.value='шаг '+step;
    const selection=gene ? gene.id+'-'+step : '';
    if(gene && !ornamentsInteractive) return;
    if(ornamentSelection===selection) return;
    ornamentSelection=selection;
    const revision=++ornamentRevision;
    cancelAnimationFrame(ornamentFrame);
    clearTimeout(ornamentStatusTimer);
    talismanStatus.textContent='';
    if(!gene) {
      ornaments.clear();
      renderer.shadowMap.needsUpdate=true;
      if(review && document.documentElement.dataset.ready) ornamentFrame=requestAnimationFrame(()=>draw(.72,.72));
      return;
    }
    const commit=assets=>{
      if(revision!==ornamentRevision) return;
      ornaments.show(gene,step,assets);
      clearTimeout(ornamentStatusTimer);
      talismanStatus.textContent='';
      renderer.shadowMap.needsUpdate=true;
      if(review) draw(.72,.72);
    };
    const ready=ornaments.readySteps(gene.id,step);
    if(ready) {
      queueMicrotask(()=>commit(ready));
      return;
    }
    ornamentStatusTimer=setTimeout(()=>{talismanStatus.textContent='Загружаю талисман…';},250);
    // The controls update immediately. Only the latest choice can replace the visible casting and its rim.
    ornamentFrame=requestAnimationFrame(async ()=>{
      try {
        commit(await ornaments.loadSteps(gene.id,step));
      } catch(error) {
        if(revision!==ornamentRevision) return;
        model.talisman='';
        applyOrnaments();
        talismanStatus.textContent='Не удалось загрузить талисман. Выберите ген ещё раз.';
        console.error(error);
      }
    });
  }
  const viewInput=$('view-count');
  viewInput.value=views;
  const viewFormat=new Intl.NumberFormat('ru-RU');
  const viewRows=viewMilestones.map(item=>{
    const row=document.createElement('li');
    const count=document.createElement('span');
    count.className='milestone-count';
    count.textContent=viewFormat.format(item.count);
    const label=document.createElement('span');
    label.textContent=item.name;
    const status=document.createElement('span');
    status.className='milestone-status';
    row.append(count,label,status);
    $('view-milestones').append(row);
    return {item,row,status};
  });
  function applyViewMilestones() {
    // The dome uses the highest unlocked engraving at full detail, independently of the casting on the base.
    dome.setDay7({gene:milestoneFor(model.views)?.engraving,step:1});
    for(const {item,row,status} of viewRows) {
      const reached=model.views>=item.count;
      row.toggleAttribute('data-reached',reached);
      const label=reached ? 'Открыто' : 'Закрыто';
      if(status.textContent!==label) status.textContent=label;
    }
  }
  const amb=createRoseSpray(THREE,{scene,stage,camera},{
    glide:{period:14,arc:.26,env:.12,pulse:0},
  });
  function syncGlide() {
    amb.glide=model.glide;
    $('glide').checked=model.glide;
  }
  const dew=createRoseDew(THREE,{scene,stage,root,Reflector},{
    followLeafMotion:true,
    drops:{...ROSE_DEW.drops,leaves:['1','2','3','4','5'].map(id=>'leaf_'+id),size:.028},
  });
  dew.reflect=false;
  const wetSurface=createPlantRainSurface(THREE,specimen,meshes,scene,stage.target.y+stage.plateFloorY);
  const water=createRoseWater(THREE,{scene,stage,root},{
    surface:wetSurface, g:9.8,rate:132,
    shower:{...ROSE_WATER.shower,r:1.54,v:1.35},
    drop:{...ROSE_WATER.drop,size:.027,streak:.005,k:.81},
    splash:{...ROSE_WATER.splash,n:3,size:.009,speed:.29,up:.55},
    ring:{...ROSE_WATER.ring,r:.18,k:.23},
  });
  const openingDuration=4.30;
  const flowerFx=createRoseBloom(THREE,{scene,stage,camera,dome},{
    dur:openingDuration+.32,open:[0,openingDuration],
    beam:{...ROSE_BLOOM.beam,down:[.45,1.24],fade:[1.78,3.24],width:.174,k:.37,light:2.55,back:.62},
    star:{...ROSE_BLOOM.star,up:[.24,.78],fade:[3.08,openingDuration+.28],size:1.85,k:.91,rest:0},
    base:{...ROSE_BLOOM.base,up:[.8,1.34],fade:[2.55,3.88],k:.18},
    dust:{...ROSE_BLOOM.dust,count:210,on:[.94,3.55],size:5.2},
    petals:{...ROSE_BLOOM.petals,count:0,tail:0,tex:roseBase+ROSE_BLOOM.petals.tex},
  });
  const petalFall=createSunflowerPetalFall(THREE,{scene,camera,stage,dome,domeRadius,fallenPetals,paletteMaterials,day1});
  function stopOpeningEffects() {
    flowerFx.stop();
    petalFall.stop();
  }
  const optionSets={
    palette:{'':'Цвет типа · до теста',...Object.fromEntries(Object.entries(day1.definitions).map(([key,{name}])=>[key,name]))},
    aura:{'':'Без эффекта',...ROSE_AURA.genes},
  };
  for(const [id,options] of Object.entries(optionSets)) {
    for(const [key,label] of Object.entries(options)) {
      $(id).append(new Option(label,key));
    }
  }
  const disk=meshes.find(node=>node.name.startsWith('Disk'));
  if(!disk) throw Error('Не найдена сердцевина подсолнуха');
  // The shared aura reads two named anchors in rose coordinates.
  const footProxy={
    geometry:{getAttribute:()=>new THREE.Float32BufferAttribute([0,-2.6,0],3)},
    matrixWorld:new THREE.Matrix4().makeTranslation(foot.x,socketTop+2.6,foot.z),
  };
  const auraRoot={
    getObjectByName:name=>name==='center' ? disk : footProxy,
    updateMatrixWorld:force=>root.updateMatrixWorld(force),
    worldToLocal:point=>root.worldToLocal(point),
    get matrixWorld(){ return root.matrixWorld; },
    traverse(fn) {
      // The stock warmth code addresses rose shader uniforms. Sunflower uses glTF materials.
      root.traverse(node=>{if(node.material?.userData?.rose?.kind!=='petal') fn(node);});
    },
  };
  const aura=createRoseAura(THREE,{scene,camera,root:auraRoot,renderer});
  const auraFill=new THREE.PointLight(0xffffff,0,3,2);
  scene.add(auraFill);
  const auraColors={warmth:'#ffc68b',calm:'#92c9f1',spark:'#f8cb80',catalyst:'#a5bfff',unity:'#cab6ea'};
  const warm=new THREE.Color('#ad6019');
  const geneStrength=id=>[.4,.7,1][model[id+'-step']-1]*(model.sleep===id ? .25 : 1);
  function applyEffects() {
    const colorSeed=seedFitting ? displayedSeed : params.get('seed');
    day1.update(model.palette,model['palette-step'],colorSeed,model.sleep==='palette');
    const warmth=model.aura==='warmth' ? geneStrength('aura') : 0;
    for(const [material,original] of paletteMaterials) {
      material.color.copy(original);
      if(model.sleep==='bud' && material.userData.sunflowerColorAdjusted) material.color.multiplyScalar(.45);
      material.emissive.copy(warm);
      material.emissiveIntensity=.10*warmth;
    }
    aura.set(model.aura||null,geneStrength('aura'),.72);
    auraFill.intensity=model.aura ? 1.65*geneStrength('aura') : 0;
    if(model.aura) auraFill.color.set(auraColors[model.aura]??'#d5e3ff');
    applyOrnaments();
  }

  const referenceEnvironment=scene.environmentIntensity;
  const lightPanel=createLightPanel({renderer,stage,scene,bloom:bloomPass,onEnvironmentChange:value=>{
    for(const [material,intensity] of leafEnvironment) material.envMapIntensity=intensity*value/referenceEnvironment;
  }});
  const live={...stage.config.live};
  const restHead=new Map();
  const headMeshes=new Set();
  for(const part of headParts) {
    part.updateMatrix();
    restHead.set(part,part.matrix.clone());
    part.matrixAutoUpdate=false;
    part.traverse(node=>{if(node.isMesh) headMeshes.add(node);});
  }
  const pivot=new THREE.Vector3();
  const currentTip=new THREE.Vector3();
  const section=new THREE.Matrix4();
  const poseMatrix=new THREE.Matrix4();
  const sourceFoot=new THREE.Vector3(0,stemBottom,0);
  updateStemAnchors();
  const referenceTip=pivot.clone();
  let closeAmount=0,lastFrame=null,sequence=null,seconds=.72,flowerMotion=null;
  let windShadowTime=-Infinity;
  const auraPosition=new THREE.Vector3();
  let openingSamples=null,preloadedOpening=null,openingRequest=0,loadingOpening=false;
  let bud=selectedBud(model),requestedBud=bud.key;
  let displayedLeaf='',displayedSeed=0;
  let proportions=null;
  let poseScale=portrait.scale;
  const poseScales=new Map();
  const openingMounts=new Map();
  const openingScales=new Map();
  const openingFitJobs=new Map();
  let budRequest=0;
  let syncBud;
  const eased=t=>{const bounded=THREE.MathUtils.clamp(t,0,1);return bounded*bounded*(3-2*bounded);};

  function setClosure(value) {
    if(Math.abs(value-closeAmount)<1e-6) return;
    closeAmount=value;
    budShadow.value=eased((value-.72)/.28);
    if(openingSamples) budGeometry.showOpening(openingSamples,1-value);
    renderer.shadowMap.needsUpdate=true;
  }

  function alignHead(variation=proportions) {
    section.makeTranslation(pivot.x+plantWind.tip.x,pivot.y,pivot.z+plantWind.tip.z);
    if(variation) section.multiply(variation.headFrame);
    section.multiply(plantWind.headTurn).multiply(portrait.turn)
      .multiply(poseMatrix.makeTranslation(-referenceTip.x,-referenceTip.y,-referenceTip.z));
    for(const part of headParts) {
      part.matrix.copy(restHead.get(part)).premultiply(section);
      part.matrixWorldNeedsUpdate=true;
    }
  }

  function updateStemAnchors() {
    const position=stem.geometry.attributes.position;
    const upper=stem.geometry.boundingBox.max.y-.053;
    const lower=stem.geometry.boundingBox.min.y+.026;
    let tipCount=0,footCount=0;
    pivot.set(0,0,0);
    sourceFoot.set(0,0,0);
    for(let i=0;i<position.count;i++) {
      const y=position.getY(i);
      if(y<=upper && y>=lower) continue;
      stem.getVertexPosition(i,currentTip);
      currentTip.applyMatrix4(stem.matrix);
      if(y>upper) {
        pivot.add(currentTip);
        tipCount++;
      } else {
        sourceFoot.add(currentTip);
        footCount++;
      }
    }
    pivot.divideScalar(tipCount);
    sourceFoot.divideScalar(footCount);
    sourceFoot.y=stemBottom;
  }

  function placeSpecimen() {
    const scale=Math.min(portrait.scale,poseScale);
    specimen.matrix.makeScale(scale,scale,scale).setPosition(
      foot.x-root.position.x-scale*sourceFoot.x,
      socketTop-.026-root.position.y-scale*sourceFoot.y,
      foot.z-root.position.z-scale*sourceFoot.z);
    specimen.matrixWorldNeedsUpdate=true;
  }

  function leafPose() {
    return model.sleep==='gene' ? '' : model.gene+'-'+model.step;
  }

  function setLeafGeometry(tag,variation=proportions) {
    leafTissue.value=tag.startsWith('optimism-') ? 1 : 0;
    for(const mesh of meshes) {
      if(!mesh.morphTargetInfluences || headMeshes.has(mesh)) continue;
      mesh.morphTargetInfluences.fill(0);
      const index=mesh.morphTargetDictionary[tag];
      if(index!==undefined) mesh.morphTargetInfluences[index]=1;
    }
    plantWind.setLeafPose(tag,variation,domeRadius/portrait.scale);
    updateStemAnchors();
    alignHead(variation);
  }

  const leafFamily=()=>leafPose() ? model.gene : 'reference';
  const fitKey=(family,count)=>family+':'+bud.key+':'+count;
  function fitOpeningSample(samples,index,contexts,fit) {
    budGeometry.showOpening(samples,samples[index].open,false,false);
    for(const context of contexts) fit=scaleDomeFit(context,domeSpace,fit);
    return fit;
  }

  function prepareOpeningFit(samples,count,request=null) {
    const family=leafFamily(),key=fitKey(family,count);
    if(openingScales.has(key)) return Promise.resolve();
    const existing=openingFitJobs.get(key);
    if(existing) {
      if(request!==null) existing.request=request;
      return existing.ready;
    }
    const job={request};
    const mounts=openingMounts.get(family);
    let frame=0,fit=portrait.scale*1.035;
    job.ready=new Promise((resolve,reject)=>{
      function finish(error) {
        openingFitJobs.delete(key);
        if(error) reject(error);
        else resolve();
      }
      function schedule() {
        if(job.request===null && window.requestIdleCallback) requestIdleCallback(step,{timeout:750});
        else setTimeout(step,0);
      }
      function step() {
        const cancelled=job.request===null ? loadingOpening||model.flower!=='open' :
          job.request!==openingRequest;
        if(cancelled || sequence || flowerMotion || fitKey(leafFamily(),count)!==key) {
          finish();
          return;
        }
        if(job.request===null && usingTalismanPanel()) {
          setTimeout(schedule,450);
          return;
        }
        try {
          try {
            fit=fitOpeningSample(samples,frame,mounts,fit);
          } finally {
            // Restore the visible pose before yielding to the renderer.
            budGeometry.showOpening(openingSamples??samples,1-closeAmount,false,false);
          }
        } catch(error) {
          finish(error);
          return;
        }
        if(++frame<count) schedule();
        else {
          openingScales.set(key,fit);
          finish();
        }
      }
      schedule();
    });
    openingFitJobs.set(key,job);
    return job.ready;
  }

  function warmOpeningFit() {
    if(preloadedOpening && !loadingOpening && !sequence && !flowerMotion && model.flower==='open') {
      prepareOpeningFit(preloadedOpening,preloadedOpening.length-1).catch(()=>{});
    }
  }

  function updatePortrait() {
    plantWind.reset();
    const wantedClosure=flowerMotion?.since!=null ? closeAmount : model.flower==='closed' ? 1 : 0;
    const tag=leafPose();
    const family=leafFamily();
    const poses=tag ? [1,2,3].map(step=>family+'-'+step) : [''];
    const key=family+':'+bud.key;
    if(!poseScales.has(key)) {
      // Fit the authored poses once so choosing a seed cannot resize the stem.
      closeAmount=-1;
      setClosure(0);
      let fit=portrait.scale*1.035;
      const mounts=openingMounts.has(family) ? null : new Map();
      for(const pose of poses) {
        setLeafGeometry(pose,null);
        fit=scaleInsideDome(specimen,meshes,sourceFoot,domeSpace,fit);
        if(mounts) {
          // Leaf steps can share the same placement of the flower head.
          const mount=[...sourceFoot.toArray(),...pivot.toArray()].join(',');
          if(!mounts.has(mount)) mounts.set(mount,captureDomeFit(specimen,headMeshes,sourceFoot));
        }
      }
      if(mounts) openingMounts.set(family,[...mounts.values()]);
      poseScales.set(key,fit);
    }
    poseScale=poseScales.get(key);
    if(openingSamples && model.flower==='closed') {
      const sampleCount=flowerMotion ? openingSamples.length-1 : 1;
      const openingKey=fitKey(family,sampleCount);
      if(!openingScales.has(openingKey)) {
        let fit=portrait.scale*1.035;
        const mounts=openingMounts.get(family);
        for(let frame=0;frame<sampleCount;frame++) {
          fit=fitOpeningSample(openingSamples,frame,mounts,fit);
        }
        openingScales.set(openingKey,fit);
      }
      poseScale=Math.min(poseScale,openingScales.get(openingKey));
    }
    setLeafGeometry(tag);
    closeAmount=-1;
    setClosure(wantedClosure);
    placeSpecimen();
    warmOpeningFit();
  }

  function syncFlowerActions() {
    const busy=Boolean(sequence||flowerMotion||loadingOpening);
    const pending=selectedBud(model).key!==bud.key;
    syncBud?.(Boolean(loadingOpening||flowerMotion));
    const dormantBud=document.querySelector('[data-dormant=bud]');
    dormantBud.disabled=busy;
    $('flower-state').disabled=busy;
    $('bloom').disabled=busy||pending;
    $('pour').disabled=busy;
  }

  async function changeFlower(state,animate=false) {
    if(sequence || flowerMotion || loadingOpening || (animate && selectedBud(model).key!==bud.key)) return;
    const request=++openingRequest;
    stopOpeningEffects();
    if(state==='closed') {
      loadingOpening=true;
      syncFlowerActions();
      $('status').textContent=animate ? 'Загружаю анимацию раскрытия…' : 'Загружаю форму бутона…';
      try {
        const samples=await budGeometry.loadOpening({count:animate ? Infinity : 1,onProgress:(ready,total)=>{
          if(animate&&request===openingRequest) $('status').textContent=`Загружаю раскрытие · ${ready} из ${total}`;
        }});
        if(request!==openingRequest) return;
        if(animate) preloadedOpening=samples;
        const count=animate ? samples.length-1 : 1;
        while(!openingScales.has(fitKey(leafFamily(),count))) {
          $('status').textContent=animate ? 'Готовлю раскрытие…' : 'Готовлю форму бутона…';
          await prepareOpeningFit(samples,count,request);
          if(request!==openingRequest) return;
        }
        openingSamples=samples;
      } catch(error) {
        if(request!==openingRequest) return;
        $('status').textContent=error.message;
        $('flower-state').value=model.flower;
        loadingOpening=false;
        syncFlowerActions();
        return;
      }
    }
    loadingOpening=false;
    model.flower=state;
    if(animate) {
      flowerMotion={since:null};
      flowerFx.play();
      petalFall.play();
    }
    $('status').textContent=animate ? 'Подсолнух раскрывается' : 'Потяните, чтобы повернуть цветок';
    apply();
    if(review) draw(lastFrame??seconds,seconds);
  }

  function updateBud() {
    const next=selectedBud(model);
    if(next.key===requestedBud) return;
    requestedBud=next.key;
    const request=++budRequest;
    const status=$('bud-status');
    syncFlowerActions();
    if(next.key!==referenceBudKey) status.textContent='Загружается форма бутона';
    function show(delta) {
      if(request!==budRequest) return false;
      budGeometry.apply(delta,next.key);
      bud=next;
      syncFlowerActions();
      for(const uniform of charismaUniforms) uniform.value=bud.charisma/3;
      status.textContent='';
      document.documentElement.dataset.bud=bud.key||'neutral';
      renderer.shadowMap.needsUpdate=true;
      return true;
    }
    if(next.key===referenceBudKey) show(null);
    else budGeometry.load(next.key).then(delta=>{
      if(sequence&&request===budRequest) {requestedBud=undefined;return;}
      if(!show(delta)) return;
      updatePortrait();
      if(review) requestAnimationFrame(()=>draw(lastFrame??seconds,seconds));
    }).catch(error=>{
      if(request!==budRequest) return;
      requestedBud=undefined;
      syncFlowerActions();
      status.textContent=error.message;
    });
  }

  function apply() {
    syncFlowerActions();
    const active={bud:!!model.sleepBud && [model.budA,model.budB].includes(model.sleepBud),
      gene:true,palette:!!model.palette,aura:!!model.aura};
    if(model.sleep && !active[model.sleep]) model.sleep='';
    const tag=leafPose();
    const number=seedNumber(model.seed);
    if(!sequence) {
      displayedLeaf=tag;
      if(seedFitting!==useUnifiedSeed || displayedSeed!==number) {
        seedFitting=useUnifiedSeed;
        proportions=seedProportions(number,seedFitting);
      }
      displayedSeed=number;
      updateBud();
      updatePortrait();
    }
    dome.on=model.glass;
    if(!sequence) dome.dissolve=0;
    syncGlide();
    amb.spray=model.mist;
    dew.drops=model.dew;
    Object.assign(stage.config.live,model.water ? live : {...live,flow:0,bokeh:0,sparkle:0,glint:0});
    renderer.shadowMap.needsUpdate=true;
    $('gene').value=model.gene;
    $('flower-state').value=model.flower;
    $('seed').value=model.seed;
    $('glass').disabled=!!sequence;
    viewInput.disabled=!!sequence;
    applyViewMilestones();
    $('neutral').disabled=!number;
    for(const id of ['wind','mist','dew','glass','water']) $(id).checked=model[id];
    $('seed-status').textContent=number ? 'Номер сида '+number : 'Эталонная форма';
    for(const id of ['palette','aura']) $(id).value=model[id];
    const ranges=[['gene','leaf-step',model.step], ...['palette','aura'].map(id=>[id,id+'-step',model[id+'-step']])];
    for(const [id,step,value] of ranges) {
      $(step).disabled=!active[id];
      $(step).value=value;
      document.querySelector('output[for='+step+']').value=stepLabel(value);
    }
    for(const control of dormantControls) {
      const id=control.dataset.dormant;
      control.disabled=!!sequence || (id==='bud' && Boolean(loadingOpening||flowerMotion));
      control.value=model.sleep===id ? (id==='bud' ? model.sleepBud : model[id]) : '';
    }
    applyEffects();
    if(!sequence) dew.refresh();
    if(sequence) showWaterStatus();
    document.documentElement.dataset.pose=displayedLeaf||'reference';
    document.documentElement.dataset.seed=String(displayedSeed);
  }
  function resize() {
    const {width,height}=renderer.domElement.getBoundingClientRect();
    if(!width||!height) return;
    renderer.setSize(width,height,false);
    composer.setSize(width,height);
    camera.zoom=1;
    stage.layout(width,height);
    camera.updateMatrixWorld();
    const center=controls.target.clone().project(camera);
    const sample=new THREE.Vector3();
    const ground=stage.target.y+stage.plateFloorY;
    const footRadius=stage.config.disc.r*dome.config.base.r;
    let zoom=1;
    for(let ring=-1;ring<=12;ring++) {
      const arc=Math.max(0,ring)*Math.PI/24;
      const radius=ring<0 ? footRadius : domeRadius*Math.cos(arc);
      const y=ring<0 ? ground-dome.config.base.h : ground+dome.H-domeCap*(1-Math.sin(arc));
      for(let angle=0;angle<32;angle++) {
        const turn=angle*Math.PI/16;
        sample.set(foot.x+radius*Math.cos(turn),y,foot.z+radius*Math.sin(turn)).project(camera);
        if(sample.x>.96) zoom=Math.min(zoom,(.96-center.x)/(sample.x-center.x));
        if(sample.x<-.96) zoom=Math.min(zoom,(-.96-center.x)/(sample.x-center.x));
        if(sample.y>.94) zoom=Math.min(zoom,(.94-center.y)/(sample.y-center.y));
        if(sample.y<-.96) zoom=Math.min(zoom,(-.96-center.y)/(sample.y-center.y));
      }
    }
    camera.zoom=Math.max(.2,zoom);
    camera.updateProjectionMatrix();
  }
  function showWaterStatus() {
    if(!sequence) return;
    const pending=leafPose()!==displayedLeaf||seedNumber(model.seed)!==displayedSeed||selectedBud(model).key!==bud.key;
    $('status').textContent=pending ? 'Форма и сид изменятся после полива' : sequence.phase==='prepare' ? 'Готовлю полив…' : 'Полив подсолнуха';
  }

  function finishWater(message,completed=false) {
    sequence=null;
    if(completed) {water.drain();wetSurface.drain();}
    else {water.stop();wetSurface.clearWetness();}
    dome.rainTransition(-1);
    apply();
    $('status').textContent=message;
  }

  async function prepareWater() {
    if(sequence||flowerMotion||loadingOpening) return;
    stopOpeningEffects();
    const request={phase:'prepare',elapsed:0};
    sequence=request;
    apply();
    try {
      const ready = await water.prepare();
      if(sequence!==request) return;
      if(!ready) {
        finishWater('Не удалось начать полив');
        return;
      }
      sequence={phase:model.glass ? 'open' : 'rain',elapsed:0};
      if(!model.glass) water.play();
      showWaterStatus();
    } catch(error) {
      if(sequence===request) finishWater('Не удалось начать полив');
      console.error(error);
    }
  }

  function completeWater() {
    if(!model.sleep) {
      finishWater('Полив завершён',true);
      return;
    }
    model.sleep='';
    finishWater('Полив завершён · дремлющая черта пробудилась',true);
    $('wake-note').textContent='Дремлющий ген пробудился';
    $('wake-note').hidden=false;
  }

  function updateWater(dt) {
    if(!sequence||sequence.phase==='prepare') return;
    const elapsed=sequence.elapsed+=dt;
    if(sequence.phase==='open') {
      dome.dissolve=eased(elapsed/1.5);
      dome.rainTransition(elapsed,1.5);
      if(elapsed>=1.5) {
        sequence={phase:'rain',elapsed:0};
        water.play();
      }
    } else if(sequence.phase==='rain') {
      if(model.glass) dome.rainTransition(1.5+elapsed,1.5);
      if(model.glass && (water.readyToCover||water.finished)) {
        sequence={phase:'close',elapsed:0};
        dome.rainTransition(-1);
      } else if(water.finished) completeWater();
    } else if(sequence.phase==='close') {
      dome.dissolve=1-eased(elapsed/1.6);
      if(elapsed>=1.6 && water.finished) completeWater();
    }
  }

  function tickWater(time,dt) {
    updateWater(dt);
    water.update(time,dt);
    wetSurface.updateWetness(dt);
  }

  function movePlant(time) {
    placeSpecimen();
    plantWind.update(time,displayedLeaf,model.wind,pivot.y);
    alignHead();
  }

  function updateFlower(time) {
    if(!flowerMotion) return;
    flowerMotion.since??=time;
    const elapsed=time-flowerMotion.since;
    setClosure(1-eased(elapsed/openingDuration));
    if(elapsed>=openingDuration) {
      flowerMotion=null;
      model.flower='open';
      $('flower-state').value='open';
      syncFlowerActions();
      $('status').textContent='Подсолнух раскрылся';
    }
  }

  function draw(t,visualTime=t,glideTime=t,glideAmount=Number(model.glide),bladeAmount=glideAmount) {
    seconds=visualTime;
    const dt=lastFrame===null ? 1/30 : Math.max(0,Math.min(.05,t-lastFrame));
    lastFrame=t;
    if(!review) controls.update();
    updateFlower(t);
    movePlant(t);
    flowerFx.update(t);
    petalFall.update(t);
    if(model.wind && Math.abs(t-windShadowTime)>.14) {
      renderer.shadowMap.needsUpdate=true;
      windShadowTime=t;
    }
    stage.update(visualTime);
    glideFinish.value=glideAmount;
    leafLights.uLeafGlideAmount.value=bladeAmount;
    leafLights.uLeafGlidePhase.value=2*Math.PI*(glideTime%amb.config.glide.period)/amb.config.glide.period;
    amb.update(visualTime,glideTime,glideAmount);
    // Give the broad leaf blades a longer reflection path through the glass.
    bladeEnvRotation.y=2.05*scene.environmentRotation.y;
    rim.getWorldPosition(leafLights.uLeafRimPosition.value);
    fill.getWorldPosition(leafLights.uLeafFillPosition.value);
    leafLights.uLeafLightPower.value.set(rim.visible?rim.intensity/leafRimReference:0,
      fill.visible?fill.intensity/leafFillReference:0);
    const lightPower=leafLights.uLeafLightPower.value;
    rimGlide.value.set(1.01*Math.sin(leafLights.uLeafGlidePhase.value),
      bladeAmount*Math.min(1.35,.7*lightPower.x+.3*lightPower.y));
    aura.update(visualTime);
    if(auraFill.intensity) {
      disk.getWorldPosition(auraFill.position);
      auraPosition.copy(camera.position).sub(auraFill.position).normalize();
      auraFill.position.addScaledVector(auraPosition,1.1).y+=.35;
    }
    dew.update(visualTime);
    tickWater(t,dt);
    dome.update(visualTime,camera,renderer);
    composer.render();
  }

  // Keep at most one animation frame on the GPU. Commands for old frames can
  // otherwise queue ahead of the native picker and the first frame of a new gene.
  const gl=renderer.getContext();
  let sceneFence;
  function recordFrame(){
    sceneFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.flush();
  }
  function frameFinished(){
    if(!sceneFence) return true;
    if(!gl.isContextLost() && gl.clientWaitSync(sceneFence,0,0)===gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(sceneFence);
    sceneFence=undefined;
    return true;
  }

  function changeTrait(id) {
    if(model.sleep===id && model[id]!==$(id).value) model.sleep='';
    model[id]=$(id).value;
    $('wake-note').hidden=true;
    apply();
  }
  $('gene').addEventListener('change',()=>changeTrait('gene'));
  talismanInput.addEventListener('change',()=>{model.talisman=talismanInput.value;applyOrnaments();});
  talismanStep.addEventListener('input',()=>{model.talismanStep=+talismanStep.value;applyOrnaments();});
  $('leaf-step').addEventListener('input',()=>{model.step=+$('leaf-step').value;apply();});
  function selectSeed(value) {
    if(value!==model.seed) useUnifiedSeed=true;
    model.seed=value;
    apply();
  }
  function updateSeedLink() {
    const url=new URL(location.href);
    if(!useUnifiedSeed) return;
    url.searchParams.delete('seed-fit');
    if(model.seed.trim()) {
      url.searchParams.set('seed',model.seed.trim());
      url.searchParams.set('seed-version','2');
    } else {
      url.searchParams.delete('seed');
      url.searchParams.delete('seed-version');
    }
    if(url.href!==location.href) history.replaceState(history.state,'',url);
  }
  $('seed').addEventListener('input',()=>selectSeed($('seed').value));
  $('seed').addEventListener('change',updateSeedLink);
  $('random').addEventListener('click',()=>{
    const value=crypto.getRandomValues(new Uint32Array(1))[0].toString(36).slice(-5).toUpperCase();
    selectSeed('order-'+value);
    updateSeedLink();
  });
  $('neutral').addEventListener('click',()=>{selectSeed('');updateSeedLink();});
  $('wind').addEventListener('change',()=>{
    windOverride=true;
    model.wind=$('wind').checked;
    apply();
  });
  reducedMotion.addEventListener('change',()=>{
    initial.wind=!reducedMotion.matches;
    initial.glide=!reducedMotion.matches;
    if(!glideOverride){
      model.glide=initial.glide;
      syncGlide();
    }
    if(windOverride) return;
    model.wind=initial.wind;
    $('wind').checked=model.wind;
    renderer.shadowMap.needsUpdate=true;
  });
  $('glide').addEventListener('change',()=>{
    glideOverride=true;
    model.glide=$('glide').checked;
    syncGlide();
  });
  for(const id of ['mist','dew','glass','water']) {
    $(id).addEventListener('change',()=>{model[id]=$(id).checked;apply();});
  }
  viewInput.addEventListener('input',()=>{
    const count=viewInput.valueAsNumber;
    if(!isViewCount(count)) return;
    const previous=milestoneFor(model.views);
    const next=milestoneFor(count);
    model.views=count;
    if(next===previous) return;
    model.glass=Boolean(next);
    apply();
  });
  viewInput.addEventListener('change',()=>{viewInput.value=model.views;});
  for(const id of ['palette','aura']) {
    $(id).addEventListener('change',()=>changeTrait(id));
  }
  syncBud=connectBudPanel(model,apply);
  for(const control of dormantControls) {
    const id=control.dataset.dormant;
    control.append(new Option('Активный режим',''));
    for(const option of $(id==='bud' ? 'bud-a' : id).options) {
      if(option.value && option.value!=='reference') control.append(new Option(option.text,option.value));
    }
    control.addEventListener('change',()=>{
      if(control.disabled) return;
      if(control.value) {
        if(id==='bud') {
          model.sleepBud=control.value;
          if(![model.budA,model.budB].includes(control.value)) model.budA=control.value;
        } else {
          model[id]=control.value;
        }
        model.sleep=id;
      } else if(model.sleep===id) {
        model.sleep='';
      }
      $('wake-note').hidden=true;
      apply();
    });
  }
  for(const id of ['palette-step','aura-step']) {
    $(id).addEventListener('input',()=>{model[id]=+$(id).value;apply();});
  }
  $('flower-state').addEventListener('change',()=>changeFlower($('flower-state').value));
  $('bloom').addEventListener('click',()=>{
    if(!sequence&&!flowerMotion&&!loadingOpening) changeFlower('closed',true);
  });
  $('pour').addEventListener('click',prepareWater);
  function resetView() {
    controls.reset();
    resize();
  }
  $('view').addEventListener('click',resetView);
  $('reset').addEventListener('click',()=>{
    if(sequence) finishWater('');
    wetSurface.clearWetness();
    $('wake-note').hidden=true;
    openingRequest++;
    loadingOpening=false;
    stopOpeningEffects();
    flowerMotion=null;
    windOverride=false;
    glideOverride=false;
    Object.assign(model,initial);
    useUnifiedSeed=true;
    updateSeedLink();
    viewInput.value=model.views;
    lightPanel.reset();
    resetView();
    $('status').textContent='Потяните, чтобы повернуть цветок';
    apply();
  });
  ['gene','seed','random','neutral','glass','water','wind','glide','mist','dew',
    'reset','view','styleToggle','palette','aura','palette-step','aura-step','talisman'].forEach(id=>{$(id).disabled=false;});
  resize();
  const polar=THREE.MathUtils.degToRad(80);
  controls.minPolarAngle=controls.maxPolarAngle=polar;
  const distance=camera.position.distanceTo(controls.target);
  camera.position.copy(controls.target).addScaledVector(
    new THREE.Vector3(.31*Math.sin(polar),Math.cos(polar),.9507366*Math.sin(polar)),distance);
  controls.update();
  controls.saveState();
  document.documentElement.dataset.bud=bud.key;
  apply();
  dome.fit();
  // The dome exposes the floor on its first update. Include it in the offscreen warmup.
  dome.update(.72,camera);
  new ResizeObserver(()=>{resize();if(review) draw(.72,.72);}).observe(renderer.domElement);
  loading.set(.95,'Зажигаю свет…');
  // The visible scene is rendered into the composer's HDR target on every frame.
  // Compiling it against the canvas would build a second set of unused programs.
  renderer.setRenderTarget(composer.readBuffer);
  const sceneReady=renderer.compileAsync(scene,camera);
  renderer.setRenderTarget(null);
  await sceneReady;
  ornamentsInteractive=true;
  applyOrnaments();
  await Promise.resolve();
  petalFall.stop();
  draw(.72);
  recordFrame();
  loading.set(1,'Готово');
  document.documentElement.dataset.ready='true';
  if(!review&&!navigator.connection?.saveData && !['slow-2g','2g'].includes(navigator.connection?.effectiveType)) {
    function warmOpening() {
      if(usingTalismanPanel()) {setTimeout(warmOpening,450);return;}
      budGeometry.loadOpening().then(samples=>{
        preloadedOpening=samples;
        warmOpeningFit();
      }).catch(()=>{});
    }
    // Let the first interaction reach the panel before decoding unrelated bud poses.
    setTimeout(()=>{
      if(window.requestIdleCallback) requestIdleCallback(warmOpening,{timeout:1500});
      else warmOpening();
    },1600);
  }
  function portraitMetrics() {
    root.updateMatrixWorld(true);
    const radius=domeRadius;
    const cap=domeCap;
    const floorY=stage.target.y+stage.plateFloorY;
    const shoulder=floorY+dome.H-cap;
    const vertex=new THREE.Vector3();
    const seat=sourceFoot.clone().applyMatrix4(specimen.matrixWorld);
    let top=-Infinity,bottom=Infinity,domeLoad=0;
    for(const mesh of meshes) {
      const count=mesh.geometry.attributes.position.count;
      const stride=Math.max(1,Math.floor(count/2500));
      for(let i=0;i<count;i+=stride) {
        mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld);
        top=Math.max(top,vertex.y);
        if(mesh===stem) bottom=Math.min(bottom,vertex.y);
        const radial=Math.hypot(vertex.x-stage.target.x,vertex.z-stage.target.z);
        domeLoad=Math.max(domeLoad,Math.hypot(radial/radius,Math.max(0,vertex.y-shoulder)/cap));
      }
    }
    const center=pivot.clone().applyMatrix4(specimen.matrixWorld);
    const front=new THREE.Vector3(0,1,0).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(headParts[0].matrixWorld));
    return {height:top-bottom,socketDepth:socketTop-bottom,seatOffset:Math.hypot(seat.x-foot.x,seat.z-foot.z),
      domeLoad,radius,domeHeight:dome.H,headGap:floorY+dome.H-top,
      facing:front.dot(camera.position.clone().sub(center).normalize())};
  }
  if(review) window.sunflowerReview={
    ornaments:()=>ornaments.state(),
    draw:(time=.72)=>draw(time,time),
    state:()=>({closure:closeAmount,opening:flowerMotion ? 'opening' : null,
      openingLight:flowerFx.playing,watering:sequence?.phase||null,
      openingFitReady:!!preloadedOpening&&openingScales.has(fitKey(leafFamily(),preloadedOpening.length-1)),
      dissolve:dome.dissolve,drops:dew.drops,glide:amb.glide,spray:amb.spray}),
    panel:()=>({wind:plantWind.tip.toArray(),headWind:plantWind.headTurn.toArray(),leafMatrices:specimen.children.filter(node=>/^Leaf[_ ]/.test(node.name)).map(node=>node.matrix.toArray()),
      drops:dew.pathCount,water:{...water.stats,...wetSurface.stats},palette:[...paletteMaterials.keys()].map(material=>material.color.getHex()),
      aura:aura.gene,auraLight:auraFill.intensity,sleep:model.sleep,glass:dome.on,waterFlow:stage.config.live.flow}),
    environment:()=>({rim:rim.intensity,position:rim.position.toArray(),spark:dome.config.sparks.k,
      domeVisible:dome.visible,glint:dome.config.base.glintK,mist:amb.points.visible,
      leaves:meshes.filter(({name,parent})=>/serrated[_ ]blade|branching[_ ]veins/.test(name+' '+parent.name))
        .map(({geometry})=>{
          const {array,count}=geometry.attributes.position;
          return Array.from({length:16},(_,i)=>{
            const start=3*Math.floor(i*count/16);
            return Array.from(array.slice(start,start+3));
          });
        })}),
    tickWater:(time,dt=.05)=>tickWater(time,dt),
    movePlant,
    activeMorphs:()=>meshes.flatMap(mesh=>Object.entries(mesh.morphTargetDictionary||{}).filter(([,index])=>mesh.morphTargetInfluences[index]===1).map(([name])=>name)),
    matrix:()=>specimen.matrix.toArray(),
    stemLine:()=>({base:sourceFoot.toArray(),top:pivot.toArray()}),
    fit:()=>portrait.scale,
    day1:()=>day1.review(),
    fallenPalette:()=>fallenPetals.children.filter(item=>item.name.startsWith('sunflower_fallen_petal_'))
      .map(item=>item.material.color.getHex()),
    fallingPetals:()=>petalFall.group.visible ? petalFall.group.children.filter(item=>item.visible)
      .map(item=>({name:item.name,position:item.position.toArray(),opacity:item.material.opacity})) : [],
    metrics:portraitMetrics,
    budShape:()=>[...headMeshes].filter(mesh=>mesh.name.startsWith('Ray')).flatMap(mesh=>{
      const points=mesh.geometry.attributes.position;
      const stride=Math.max(1,Math.floor(points.count/80));
      const sample=[];
      for(let i=0;i<points.count;i+=stride) sample.push(points.getX(i),points.getY(i),points.getZ(i));
      return sample;
    }),
    portrait:()=>({scale:specimen.matrix.elements[0],referenceScale:portrait.scale,currentBud:{...bud},charisma:charismaUniforms.map(item=>item.value)}),
  };
  if(!review) {
    const canRender = setupViewer({
      controls,
      bloom: $('bloom'),
      water: $('pour'),
      palette: $('palette'),
      renderArea: $('stage')
    });
    let last=-Infinity;
    let glideTime=.72,glideBlend=Number(model.glide),bladeBlend=glideBlend;
    renderer.setAnimationLoop(ms=>{
      if (!canRender()) return;
      if(paintPanelFirst){paintPanelFirst=false;return;}
      const open=menuOpen();
      if(open && ms<panelPriorityUntil) return;
      const interval=open ? 1000/15 : 1000/30;
      if(ms-last<interval || !frameFinished()) return;
      // A delayed frame or a resumed tab should take one small step along the light's arc.
      const elapsed=(ms-last)/1000;
      const lightDt=Math.min(elapsed,.05);
      last=ms;
      glideTime+=lightDt;
      const fadeStep=Math.min(elapsed,.12)/.48;
      bladeBlend+=THREE.MathUtils.clamp(Number(model.glide)-bladeBlend,-fadeStep,fadeStep);
      glideBlend+=THREE.MathUtils.clamp(Number(model.glide)-glideBlend,-lightDt/.9,lightDt/.9);
      draw(ms/1000,reducedMotion.matches ? .72 : ms/1000,glideTime,eased(glideBlend),eased(bladeBlend));
      recordFrame();
    });
  }
}
init().catch(error=>{
  loading.fail(/WebGL|context/i.test(error.message) ? 'Не удалось открыть 3D-сцену в этом браузере' : error.message || 'Не удалось загрузить сцену');
  document.documentElement.dataset.error=String(error);
  showViewerError();
  console.error(error);
});
