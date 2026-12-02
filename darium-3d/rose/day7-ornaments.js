import {createStamp, masks} from './day7-stamp.js?v=142';
import {companionPlacements, placements, prepareAsset, stageRimColors} from './day7-ornament-assets.js?v=142';
import {createShellHalf, createAmberCenter, positionShell} from './day7-justice.js?v=67';

export {masks};

const assetUrl = name => new URL('./day7-ornaments/' + name, import.meta.url).href;
const rimGlidePeriod = 14;

export function preloadDay7Catalog(loader, textureLoader, preload = true) {
  let textureRequest;
  const catalog = {models:null, ready:Promise.resolve(false), texture};
  function texture() {
    textureRequest ??= textureLoader.loadAsync(assetUrl('engraving-atlas.png?v=71')).catch(error=>{
      textureRequest=undefined;
      throw error;
    });
    return textureRequest;
  }
  async function read() {
    const response=await fetch(assetUrl('castings.glb.gz?v=68'));
    if(!response.ok) throw Error('Не удалось загрузить набор талисманов');
    let bytes=await response.arrayBuffer();
    if(new DataView(bytes).getUint16(0)===0x1f8b) {
      const decoded=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes=await new Response(decoded).arrayBuffer();
    }
    const {scene:collection}=await loader.parseAsync(bytes,'');
    const models=new Map(collection.children.map(child=>[child.name,child]));
    for(const {id} of masks) {
      for(let step=1;step<=(id==='justice'?1:3);step++) {
        if(!models.has(id+'-'+step)) throw Error('Неполный набор талисманов');
      }
    }
    return models;
  }
  if(preload && window.DecompressionStream && !navigator.connection?.saveData &&
      !['slow-2g','2g'].includes(navigator.connection?.effectiveType)) {
    catalog.ready=Promise.all([read(),texture()]).then(([models])=>{
      catalog.models=models;
      return true;
    }).catch(error=>{
      console.warn('Не удалось подготовить набор талисманов',error);
      return false;
    });
  }
  return catalog;
}

export function createDay7Ornaments({THREE, scene, floor, loader, renderer, camera, catalog}) {
  const plate = scene.getObjectByName('rose_dome_brass_base');
  const lip = scene.getObjectByName('continuous_gold_floor_lip');
  const engravingAtlas = {value:null};
  const rimGlide = {value:new THREE.Vector2()};
  const stamp = createStamp(THREE, plate, lip, engravingAtlas, floor.userData.surfacePatina, rimGlide);
  const contact = floor.getObjectByName('contact_smoky_crystal_0').children[0];
  const crystals = floor.children.filter(node => /^(contact_)?smoky_crystal_/.test(node.name))
    .map(node => [node, node.visible]);
  const castings = new Map();
  const group = new THREE.Group();
  group.name='rose_day7_castings';
  floor.add(group);
  let atlasRequest;
  let shellSource;
  let visible = [];
  let activeGene;
  let glideTime = 0;
  let glideBlend;

  function updateGlide(delta, enabled) {
    const dt = Math.min(delta, .05);
    glideTime = (glideTime + dt) % rimGlidePeriod;
    const target = Number(enabled);
    glideBlend ??= target;
    const maxChange = dt/.48;
    glideBlend += THREE.MathUtils.clamp(target - glideBlend, -maxChange, maxChange);
    const amount = glideBlend*glideBlend*(3 - 2*glideBlend);
    rimGlide.value.set(1.01*Math.sin(2*Math.PI*glideTime/rimGlidePeriod), activeGene ? amount : 0);
  }

  function showDecorations(assets) {
    const decorated = assets.length > 0;
    for (const asset of visible) asset.root.visible = false;
    for (const asset of assets) asset.root.visible = true;
    for (const [crystal, wasVisible] of crystals) crystal.visible = !decorated && wasVisible;
    visible = assets;
  }

  function loadAtlas() {
    atlasRequest ??= catalog.texture()
      .then(texture => {
        texture.anisotropy = 4;
        renderer.initTexture(texture);
        engravingAtlas.value = texture;
      }).catch(error => { atlasRequest = undefined; throw error; });
    return atlasRequest;
  }

  function loadModel(id, step) {
    if (id === 'justice' && step === 3) return Promise.resolve(createAmberCenter(THREE));
    const prepared=catalog.models?.get(id+'-'+(id==='justice'?1:step));
    if(prepared) return Promise.resolve(id==='justice' ? createShellHalf(prepared,step) : prepared);
    const url = name => assetUrl(name + '.glb?v=67');
    if (id !== 'justice') return loader.loadAsync(url(id+'-'+step)).then(asset => asset.scene);
    shellSource ??= loader.loadAsync(url('justice-1')).catch(error => { shellSource = undefined; throw error; });
    return shellSource.then(asset => createShellHalf(asset.scene,step));
  }

  async function load(id, step, batch=false) {
    const key = id + '-' + step;
    if (!castings.has(key)) {
      const asset = loadModel(id,step).then(async model => {
        const companion = step > 1 && id !== 'justice';
        const placement = companion ? companionPlacements[id][step - 2] : placements[id];
        const prepared = prepareAsset(THREE, model, contact, id, placement, {staged: true, companion});
        if(!batch) await renderer.compileAsync(prepared.root, camera, scene);
        prepared.root.visible = false;
        group.add(prepared.root);
        castings.set(key, prepared);
        return prepared;
      }).catch(error => {
        castings.delete(key);
        throw error;
      });
      castings.set(key, asset);
    }
    return castings.get(key);
  }

  function clear() {
    activeGene = undefined;
    stamp(null);
    showDecorations([]);
  }

  function show(gene, step, assets) {
    if (gene.id === 'justice') positionShell(THREE, assets, placements.justice);
    activeGene = gene.id;
    stamp({...gene, rim: stageRimColors[gene.id][step - 1]}, step);
    showDecorations(assets);
  }

  function loadSteps(id, step) {
    const models = Promise.all(Array.from({length:step}, (_, i) => load(id,i+1)));
    return Promise.all([models,loadAtlas()]).then(([pieces])=>pieces);
  }

  function readySteps(id, step) {
    const pieces=Array.from({length:step},(_,i)=>castings.get(id+'-'+(i+1)));
    return engravingAtlas.value && pieces.every(piece=>piece?.root) ? pieces : null;
  }

  async function prepareStartup(sceneReady) {
    // Leave the flower usable when the optional catalog cannot arrive during the main scene load.
    const available=await Promise.race([catalog.ready,sceneReady.then(()=>Boolean(catalog.models))]);
    if(!available) return;
    await Promise.all([loadAtlas(),...masks.flatMap(({id})=>[1,2,3].map(step=>load(id,step,true)))]);
    const mirror=floor.getObjectByProperty('isReflector',true);
    // An actual offscreen pass also uploads vertex buffers and warms the shadow,
    // reflection and physical-glass variants that compileAsync alone does not exercise.
    const target=new THREE.WebGLRenderTarget(32,32,{type:THREE.HalfFloatType});
    const previousTarget=renderer.getRenderTarget();
    const previousLip=lip.material;
    const before=group.children.map(root=>root.visible);
    try {
      // Both scene cameras draw to linear HDR targets. Compile those exact variants.
      renderer.setRenderTarget(target);
      const mainReady=renderer.compileAsync(group,camera,scene);
      const mirrorReady=mirror && renderer.compileAsync(group,mirror.camera,scene);
      renderer.setRenderTarget(previousTarget);
      await Promise.all([sceneReady,mainReady,mirrorReady]);
      group.children.forEach(root=>{root.visible=true;});
      const sample=masks[0];
      stamp({...sample,rim:stageRimColors[sample.id][0]},1);
      renderer.setRenderTarget(target);
      renderer.shadowMap.needsUpdate=true;
      renderer.render(scene,camera);
    } finally {
      group.children.forEach((root,index)=>{root.visible=before[index];});
      const selected=masks.find(gene=>gene.id===activeGene);
      if(selected) stamp({...selected,rim:stageRimColors[activeGene][visible.length-1]},visible.length);
      else stamp(null);
      lip.material=previousLip;
      renderer.setRenderTarget(previousTarget);
      renderer.shadowMap.needsUpdate=true;
      target.dispose();
    }
  }

  return {clear, show, loadSteps, readySteps, prepareStartup, updateGlide, state: () => ({gene: activeGene, count: visible.length,
    crystalsVisible: crystals.some(([crystal]) => crystal.visible)})};
}
