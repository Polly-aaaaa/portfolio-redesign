import * as THREE from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';
import { setupViewer } from '../viewer.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { computeRoseState, applyRoseState, addPomponPetals, addExtraPetals, addVerTwigs, placeVerTwigs, addVerBranch } from './rose_runtime.js?v=tender134';
import { createRoseAura, ROSE_AURA } from './rose_aura.js?v=140';
import { computeRoseColor, applyRoseColor, updateRoseColor, roseColorTick, roseLife, setRoseClose, setDormantBudColor, setDormantLeafColor } from './rose_color.js?v=140';
import { createRoseBloom } from './rose_bloom.js?v=141';
import { createDomeFloor, prepareCrystalEnvironment } from './rose_dome_floor_artist.js?v=140';
import { FLOOR_PETALS } from './rose_floor_petals_artist.js?v=tissue108';
import { TRIAL_PETALS } from './rose_floor_petals_trial.js?v=113';
import { ROSE_JEWEL, applyJewel, updateJewel } from './rose_jewel.js?v=140';
import { createRoseWaterfall } from './rose_waterfall.js?v=right-ripple1';
import { createRoseSpray } from './rose_spray.js?v=qa70';
import { createRoseDew, ROSE_DEW } from './rose_dew.js?v=138';
import { createRoseDome } from './rose_dome.js?v=140';
import { createForestFloor } from './rose_forest_floor.js?v=water-contact1';
import { createRoseWater } from './rose_water.js?v=140';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { connectDay7Panel, connectPreviewRewards, preloadDay7Catalog } from './rose_preview_rewards.js?v=142';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const talismanLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const talismanCatalog = preloadDay7Catalog(talismanLoader, new THREE.TextureLoader(), false);
// 12.10: прогресс загрузки цветка — кольцо плавно догоняет реальный прогресс (скачивание модели → сборка → сцена → шейдеры)
const LD = (() => {
  const el = $('ld'), bar = $('ldb'), pct = $('ldp'), cap = $('ldc'), sp = $('lds'), C = 276.46;
  let target = 0, shown = 0, fin = false, fr = 0;
  if (!el) return { set() {}, frame() {} };
  if (/[?&]nogui/.test(location.search)) { el.remove(); return { set() {}, frame() {} }; }   // проверочные снимки — без заставки
  function draw() { bar.setAttribute('stroke-dashoffset', (C * (1 - shown)).toFixed(2)); const p = Math.round(shown * 100); pct.textContent = p + '%'; el.setAttribute('aria-valuenow', p);
    const a = shown * 6.2832 - Math.PI / 2; sp.style.transform = `translate(${Math.cos(a) * 58}px, ${Math.sin(a) * 58}px)`; sp.style.opacity = shown > 0.005 && shown < 0.999 ? 1 : 0; }
  let out = false;
  let lt = performance.now();
  (function tick() { const now = performance.now(), dt = Math.min(1, (now - lt) / 1000); lt = now;
    shown += (target - shown) * (1 - Math.exp(-dt * (fin ? 9 : 5))); if (Math.abs(target - shown) < 0.001) shown = target; draw();   // по времени, а не по кадрам — плавно при любой частоте кадров
    if (fin && shown >= 0.999 && !out) { out = true; setTimeout(() => el.classList.add('out'), 250); setTimeout(() => el.remove(), 1300); }   // гаснет, только когда кольцо дошло до 100%
    if (!out) requestAnimationFrame(tick); })();
  return {
    set(p, label) { target = Math.max(target, Math.min(1, p)); if (label) cap.textContent = label; },
    frame() { if (fin || ++fr < 2) return; fin = true; this.set(1, 'Готово'); },
  };
})();
async function fetchParts(urls, total, onp) {   // скачивание с подсчётом байтов (для кольца)
  const got = new Array(urls.length).fill(0);
  return Promise.all(urls.map(async (u, i) => { const r = await fetch(u); if (!r.ok) throw new Error(u);
    if (!r.body || !r.body.getReader) { const b = await r.arrayBuffer(); got[i] = b.byteLength; onp(got.reduce((a, b) => a + b, 0) / total); return b; }
    const rd = r.body.getReader(), chunks = []; for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got[i] += value.byteLength; onp(got.reduce((a, b) => a + b, 0) / total); }
    const out = new Uint8Array(got[i]); let o = 0; for (const c of chunks) { out.set(c, o); o += c.byteLength; } return out.buffer; }));
}

const st = $('st');
const BUD = { reflex: 'Нежность', sens: 'Чувственность', rom: 'Романтичность', flame: 'Страстность', cha: 'Харизма' };
const STEM = { mag: 'Магнетизм', ver: 'Верность', zab: 'Забота' };
const PAL = { none: 'цвет типа (до теста)', confidence: 'Уверенность', friendly: 'Дружелюбие', natural: 'Естественность', lively: 'Живость', people: 'Интерес к людям' };
const fill = (el, obj, v) => { el.innerHTML = Object.entries(obj).map(([k, t]) => `<option value="${k}">${t}</option>`).join(''); el.value = v; };
// 26.10: у каждого гена 3 шага вместо 5 — каждый шаг заметнее. Сила гена по шагу (0..1): шаг 1 — 0.4, шаг 2 — 0.7, шаг 3 — 1.0 (полная сила, как бывший шаг 5)
const STEP_V = [0, 0.3, 0.65, 1.0];   // 27.10: шаги дальше друг от друга (было 0.4 / 0.7 / 1.0)
// 30.10: слайдер вместо шага — 3 опорных шага по 100%, сдвиг +10%. Внутри шага сила растёт от нижней границы коридора шага
// до его опорного значения (на 100% — ровно прежний шаг), при переходе через 100% — скачок на следующий шаг (новые лепестки, сердца, веточки).
// Коридоры подобраны так, чтобы не пересекать пороги ступеней в коде розы (0.5 / 0.55 / 0.85).
const STEP_LO = [0, 0.12, 0.56, 0.86];
const sp = (id) => { const s = Math.max(10, Math.min(300, +$(id).value || 0)), st = Math.min(3, Math.ceil(s / 100 - 1e-9)), fr = (s - (st - 1) * 100) / 100; return { st, fr }; };
const sv = (id) => { const { st, fr } = sp(id); return STEP_LO[st] + (STEP_V[st] - STEP_LO[st]) * fr; };
const sleepWakeGroups = [
  ['budA', 'sleepBud', BUD], ['stemG', 'sleepStem', STEM],
  ['pal', 'sleepColor', PAL], ['aura', 'sleepLight', ROSE_AURA.genes],
];
const dormantAuraBrightness = .40;
const dormantGenes = {};
function isSleepGeneSelected(inputId, gene) {
  return $(inputId).value === gene || (inputId === 'budA' && $('budB').value === gene);
}
const showStep = (id) => { const o = $(id + '_o'); if (o) { const { st, fr } = sp(id); o.textContent = `шаг ${st} · ${Math.round(fr * 100)}%`; } };
const steps = (el, v) => { el.value = v * 100; showStep(el.id); el.addEventListener('input', () => showStep(el.id)); };   // v — шаг (на 100%)
fill($('budA'), BUD, 'sens'); fill($('budB'), BUD, 'flame'); steps($('stepA'), 1); steps($('stepB'), 1);
fill($('stemG'), STEM, 'zab'); steps($('stepS'), 1); fill($('pal'), PAL, 'none'); steps($('stepC'), 3);
fill($('aura'), { none: 'без света', ...ROSE_AURA.genes }, 'none'); steps($('stepL'), 2);

LD.set(0.02, 'Загружаю розу…');
const [SL, G, CL] = await Promise.all(['rose_slots.json', 'rose_genes.json', 'rose_colors.json'].map((u) => fetch(u + (u === 'rose_genes.json' ? '?v=ver-stage3-raised2' : '?v=ver28')).then((r) => r.json())));
CL.type_color = '#C8102E';   // этот стиль: до теста — рубиново-красное лаковое стекло (в основном пакете #E8476A)

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x030303);
try {   // студийный HDRI — только для бликов на стекле, фон остаётся чёрным
  const texture = await new EXRLoader().loadAsync('../studio.exr');
  texture.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(texture).texture;
  texture.dispose();
} catch (e) {
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
}
const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 100); cam.position.set(0, 0.7, 10.5);
const ctl = new OrbitControls(cam, canvas); ctl.enableDamping = true;

const modelParts = ['rose-part-0.bin.gz', 'rose-part-1.bin.gz', 'rose-part-2.bin.gz'];
const buffers = await fetchParts(modelParts, 13690424, k => LD.set(0.04 + 0.74 * k));
const parts = buffers.map(buffer => gunzipSync(new Uint8Array(buffer)));
const geometry = new Uint8Array(parts.reduce((size, part) => size + part.byteLength, 0));
let offset = 0;
for (const part of parts) {
  geometry.set(part, offset);
  offset += part.byteLength;
}
LD.set(0.8, 'Собираю розу…');
const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(geometry.buffer, '', resolve, reject));
LD.set(0.88, 'Готовлю сцену…');
const root = gltf.scene; scene.add(root);
addPomponPetals(root, SL, G); addExtraPetals(root, SL, G); addVerTwigs(THREE, root, SL, G, (await new GLTFLoader().loadAsync('heart_leaf.wasm?v=ver28').catch(() => new GLTFLoader().loadAsync('heart_leaf.glb').catch(() => null)))?.scene); addVerBranch(THREE, root, SL, G, (await new GLTFLoader().loadAsync('ver_branch.wasm?v=ver-stage3-raised2').catch(() => new GLTFLoader().loadAsync('ver_branch.glb').catch(() => null)))?.scene);   // 31.10: ветка Верности из Blender   // 30.10: лист-сердце Верности из Blender   // 30.10: лепестки по шагам генов (копии в промежутках спирали)   // 28.10: Страстность — ряды лепестков помпона (копии наружных), до раскраски
// толщина листьев и стебля (rose_thick.js студии) здесь не используется: с новой моделью (бутон к зрителю) она даёт касания — см. README
root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

function gift() {
  const bud = {};
  const a = $('budA').value, b = $('budB').value;
  bud[a] = sv('stepA'); if (b !== a) bud[b] = sv('stepB');
  const sg = $('stemG').value;
  const seedTxt = $('seed').value.trim();
  const seed = seedTxt === '' ? null : (/^\d+$/.test(seedTxt) ? +seedTxt : seedTxt);
  return { bud, stem: sg === 'none' ? null : { gene: sg, value: sv('stepS') }, centerOpen: 0, seed,
    color: { palette: $('pal').value === 'none' ? null : $('pal').value, step: sv('stepC'), seed, open: 0 } };
}
let colored = false;
let restClosed=false,autoBloomTimer=null;
const kCache = new Map();   // 29.10: размер бутона не меняется при смене шага — купол подгоняется по самому крупному шагу выбранных генов
function stepLockK(g) {
  const genes = Object.keys(g.bud); if (!genes.length || !window.__dome) return 1;
  const key = JSON.stringify([genes.sort(), g.seed, g.stem && g.stem.gene, g.stem && (g.stem.gene === 'ver' ? 'shared-growth' : g.stem.value)]); if (kCache.has(key)) return kCache.get(key);
  let kMin = 1; const vals = [0, 1, 2, 3].map((i) => STEP_V[i] ?? 0);
  const combos = genes.length === 1 ? vals.map((v) => ({ [genes[0]]: v })) : vals.flatMap((a) => vals.map((b) => ({ [genes[0]]: a, [genes[1]]: b })));
  for (const bud of combos) { applyGift({ ...g, bud }); window.__dome.fit(); kMin = Math.min(kMin, root.userData.budK ?? 1); }
  kCache.set(key, kMin); return kMin;
}
function update() {
  if (window.__water) cancelPour();
  const g = gift();
  const kLock = G.dome_step_lock === false ? 1 : stepLockK(g);
  const s = applyGift(g);
  if (window.__dome) window.__dome.fit(kLock);
  if (window.__dome && g.stem && g.stem.gene === 'ver') placeVerTwigs(THREE, root, window.__dome.headBox().y0);   // 31.10: листья Верности — под головкой
  root.traverse((o) => { const U = o.isMesh && o.material.userData.roseU; if (!U || !U.uWindMode) return; for (let p = o.parent; p; p = p.parent) if (/^ver_br_/.test(p.name)) { U.uWindMode.value = 2; if (U.uWindSeed) { let hh = 7; for (const ch of p.name) hh = (hh * 31 + ch.charCodeAt(0)) % 10007; U.uWindSeed.value = hh / 10007; } break; } });   // 01.11: ветка Верности — покачивание листа, как у Заботы; лист и черешок в одной системе и с одним ритмом — качаются вместе
  showDisp(g, s);
}
function applyGift(g) {
  const s = computeRoseState(SL, G, g);
  applyRoseState(THREE, root, s); placeVerTwigs(THREE, root);   // 30.10: листья Верности — на стебель
  const c = computeRoseColor(CL, { ...g.color, firstBud: s.firstBud, gild: s.gild || 0, ruffle: s.ruffle || 0, bloom: s.bloom || 0, bloomO: s.bloomO, tea: s.tea || 0, pomp: s.pomp || 0, sens: s.sens || 0, rom: s.rom || 0, mag: s.mag, heart: g.stem && g.stem.gene === 'ver' ? 1 : 0, heartSlots: s.heartSlots });   // Харизма → золотая окантовка лепестков
  if (!colored) { applyRoseColor(THREE, root, SL, c, ROSE_JEWEL); applyJewel(THREE, root, ROSE_JEWEL); colored = true; }
  else updateRoseColor(root, c);
  root.updateMatrixWorld(true); roseColorTick(root);
  if(restClosed)setRoseClose(root,1,1);
  if(window.__water){window.__water.stop();scheduleWaterPreparation();}
  if (window.__dew) { window.__dew.care = s.care || 0; window.__dew.refresh(); }   // 27.10: Забота — капли лежат в листьях
  return s;
}
function showDisp(g, s) {
  const d = s.disp;
  const rows = [['поворот головы', d.head_rot.toFixed(1) + '°'], ['валик', (d.roll_set || []).join(' ')], ['изгиб стебля', d.bow_sign > 0 ? '→' : '←'],
    ['ладонь', (d.palm_set || []).map((x) => x.replace('leaf_', '')).join(' ')]];
  $('disp').innerHTML = g.seed === null ? '<span>без дисперсии</span><b>эталон</b>' : rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
}
function setDormantGene(inputId, control, gene, wakeAt = -1) {
  dormantGenes[inputId] = gene;
  control.value = gene;
  if (inputId === 'budA' || inputId === 'pal') setDormantBudColor(root, Boolean(dormantGenes.budA || dormantGenes.pal));
  if (inputId === 'stemG') setDormantLeafColor(root, Boolean(gene), wakeAt);
}
['budA', 'stepA', 'budB', 'stepB', 'stemG', 'stepS', 'pal', 'stepC', 'seed'].forEach((id) => $(id).addEventListener('input', () => update()));
$('rnd').addEventListener('click', () => { $('seed').value = 'order-' + Math.random().toString(36).slice(2, 7).toUpperCase(); update(); });
$('neu').addEventListener('click', () => { $('seed').value = ''; update(); });
update();
ROSE_JEWEL.wind.on = 1;   // лёгкое покачивание на ветру, как у живой розы: стебель гнётся, головка и листья качаются целиком
const studio = await createRoseWaterfall(THREE, { renderer, scene, camera: cam, controls: ctl, root }, { geometryBase: true, lockTilt: true, forestFloor: true });
studio.setEnabled(true); update();
const amb = createRoseSpray(THREE, { scene, stage: studio, camera: cam });
const glideControl = $('glideOn');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let glideOverride = false;
function syncGlidePreference() {
  if (!glideOverride) amb.glide = glideControl.checked = !reducedMotion.matches;
}
syncGlidePreference();
reducedMotion.addEventListener('change', syncGlidePreference);
glideControl.addEventListener('input', () => {
  glideOverride = true;
  amb.glide = glideControl.checked;
});
$('windOn').addEventListener('input', () => { ROSE_JEWEL.wind.on = $('windOn').checked ? 1 : 0; update(); });
$('dustOn').addEventListener('input', () => { amb.spray = $('dustOn').checked; });
const dew = createRoseDew(THREE, { scene, stage: studio, root, Reflector }); dew.refresh(); window.__dew = dew;
dew.reflect = false;   // 30.10: отражения розы в подставке нет
$('dewOn').addEventListener('input', () => { dew.drops = $('dewOn').checked; });
const dome = createRoseDome(THREE, { scene, stage: studio, root }, { forestFloor: true, keepBase: true, crownDrop: .10 });
dome.fit(); window.__dome = dome;
const forestRadius = studio.config.disc.r * dome.config.base.r;
const forestGroundY = studio.plateFloorY - dome.config.base.h - .010;
studio.group.add(createForestFloor(THREE, forestRadius, forestGroundY, ROSE_JEWEL.leaf));
// 30.10: анимация раскрытия (rose_bloom.js): до шага 1 выбранных генов
const bloomFx = createRoseBloom(THREE, { scene, stage: studio, camera: cam, dome }); let closeOn = false;
let floorPetalMaterial = null;
root.traverse(o => {
  if (o.isMesh && o.material.userData?.rose?.kind === 'petal'
      && o.material.userData?.roseU?.uPetTexOn?.value > .5
      && (!floorPetalMaterial || o.material.userData.rose.ti > floorPetalMaterial.userData.rose.ti)) floorPetalMaterial = o.material;
});
const domeFloor = createDomeFloor(THREE, studio.plateFloorY, bloomFx.petalMaterial, floorPetalMaterial, {
  Reflector,
  lights: Object.values(studio.lights),
  environment: scene.environment,
  petalData: FLOOR_PETALS.map(data => TRIAL_PETALS[data.name] ?? data),
  omittedPetal: 'resting_petal_8',
  crystalInclusions: true,
  amberQuartz: true,
  waterfallFloor: true,
  darkBronze: true,
});
if (params.has('petalStudy')) {
  for (const object of domeFloor.children) {
    if (/^(resting_petal_|smoky_crystal_|contact_)/.test(object.name)) object.visible = object.name === 'resting_petal_0' || object.name === 'contact_resting_petal_0';
  }

}
studio.addDomeFloor(domeFloor);
dome.fit();
const rewards = connectPreviewRewards(dome, params);
// The warm-up pass must see the bronze base and the actual dew positions.
dome.update(0, cam);
dew.update(0);
const day7 = connectDay7Panel({THREE, scene, floor: domeFloor, loader: talismanLoader, renderer, camera: cam, catalog: talismanCatalog}, params);
await prepareCrystalEnvironment(THREE,domeFloor,studio);
function setRoseRest(mode){
  cancelPour();
  clearTimeout(autoBloomTimer);bloomFx.at=null;bloomFx.stop();closeOn=false;
  restClosed=mode==='closed';$('roseState').value=restClosed?'closed':'open';
  setRoseClose(root,restClosed?1:0,restClosed?1:0);
  studio.lights.key.intensity=SC.key.intensity;
  water.stop();scheduleWaterPreparation();
}
$('roseState').addEventListener('change',()=>setRoseRest($('roseState').value));
function playBloom() {
  clearTimeout(autoBloomTimer);restClosed=false;$('roseState').value='open';bloomFx.at=null;
  for (const id of ['stepA', 'stepB', 'stepS']) { $(id).value = 100; showStep(id); }
  update();
  setRoseClose(root,1,1); // Prepare the fitted calyx before the animation clock starts.
  bloomFx.play();
}
$('bloomGo').addEventListener('click', playBloom);
const water = createRoseWater(THREE, { scene, stage: studio, root }); window.__water = water;
let waterPrepareTimer, waterWarm=false, waterPrepGeneration=0, waterWarmTask=null;
function scheduleWaterPreparation(){waterWarm=false;waterPrepGeneration++;waterWarmTask=null;clearTimeout(waterPrepareTimer);const run=()=>{if(bloomFx.playing||closeOn){waterPrepareTimer=setTimeout(run,150);return;}warmWater().catch(console.warn);};waterPrepareTimer=setTimeout(run,250);}
function warmWater(){if(water.ready&&waterWarm)return Promise.resolve(true);if(waterWarmTask)return waterWarmTask;const rev=waterPrepGeneration;
 waterWarmTask=(async()=>{const ready=await water.prepare();if(ready&&renderer.compileAsync)await renderer.compileAsync(scene,cam);if(rev===waterPrepGeneration)waterWarm=ready;return ready;})().finally(()=>{if(rev===waterPrepGeneration)waterWarmTask=null;});return waterWarmTask;}
let pourSeq = null;
const DIS_T = 1.5, BACK_T = 1.6;
function finishPour(completed) {
  if (completed) water.drain();
  else water.stop();
  pourSeq = null;
  dome.rainTransition(-1);
  dome.dissolve = 0;
  rewards.lock(false);
  $('waterGo').disabled = false;
  return completed;
}
function cancelPour() {
  if (pourSeq) finishPour(false);
}
$('waterGo').addEventListener('click', async () => {
  if (pourSeq) return;
  clearTimeout(autoBloomTimer);
  clearTimeout(waterPrepareTimer);
  const sequence = {phase: 'prepare', glass: dome.on, elapsed: 0};
  pourSeq = sequence;
  $('waterGo').disabled = true;
  rewards.lock(true);
  try {
    const ready = await warmWater();
    if (pourSeq !== sequence) return;
    if (!ready) { finishPour(false); return; }
    dome.dissolve = 0;
    sequence.phase = sequence.glass ? 'open' : 'rain';
    if (!sequence.glass) water.play();
  } catch (error) {
    if (pourSeq === sequence) finishPour(false);
    console.warn(error);
  }
});
function pourTick(dt) {
  if (!pourSeq || pourSeq.phase === 'prepare') return;
  const sequence = pourSeq;
  sequence.elapsed += Math.min(.05, dt);
  if (sequence.phase === 'open') {
    dome.dissolve = Math.min(1, sequence.elapsed / DIS_T);
    dome.rainTransition(sequence.elapsed, DIS_T);
    if (sequence.elapsed >= DIS_T) {
      sequence.phase = 'rain';
      sequence.elapsed = 0;
      water.play();
    }
  } else if (sequence.phase === 'rain') {
    if (!water.playing && !water.finished) return finishPour(false);
    if (!sequence.glass && water.finished) return finishPour(true);
    if (sequence.glass) {
      dome.rainTransition(DIS_T + sequence.elapsed, DIS_T);
      if (water.readyToCover || water.finished) {
        sequence.phase = 'close';
        sequence.elapsed = 0;
      }
    }
  } else {
    if (!water.playing && !water.finished) return finishPour(false);
    dome.rainTransition(-1);
    dome.dissolve = 1 - Math.min(1, sequence.elapsed / BACK_T);
    if (sequence.elapsed >= BACK_T && water.finished) return finishPour(true);
  }
  rewards.syncDissolve();
}
let lastT = null;
const LIVE0 = { ...studio.config.live };
$('flowOn').addEventListener('input', () => { const on = $('flowOn').checked; Object.assign(studio.config.live, on ? LIVE0 : { flow: 0, bokeh: 0, sparkle: 0, glint: 0 }); });

// постобработка: очень лёгкий bloom — только самые яркие блики слегка ореолятся, как у объектива
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.35, 0.9);   // искры по кромке и на полу чуть ореолятся composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false); composer.setSize(r.width, r.height);
  cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
  studio.layout(r.width, r.height);
  if (params.has('petalStudy')) {
    const fy = studio.target.y + studio.plateFloorY;
    ctl.minPolarAngle = .2; ctl.maxPolarAngle = 1.55;
    ctl.target.set(0, fy+.10, 0); ctl.minDistance = ctl.maxDistance = 3.8;
    cam.position.set(0, fy+1.7, 3.4); cam.clearViewOffset();
    cam.updateProjectionMatrix(); ctl.update();
  }
}
new ResizeObserver(resize).observe(canvas.parentElement); resize();
const aura = createRoseAura(THREE, { scene, camera: cam, root, renderer });
const syncAura = () => aura.set($('aura').value, sv('stepL'), dormantGenes.aura ? dormantAuraBrightness : 1);
['aura', 'stepL'].forEach((id) => $(id).addEventListener('input', syncAura)); syncAura();
for (const [inputId, controlId, genes] of sleepWakeGroups) {
  const control = $(controlId);
  control.append(new Option('Активный режим', ''));
  for (const [gene, name] of Object.entries(genes)) {
    if (gene !== 'none') control.append(new Option(name, gene));
  }
  control.parentElement.hidden = false;
  for (const id of inputId === 'budA' ? ['budA', 'budB'] : [inputId]) {
    $(id).addEventListener('input', () => {
      const gene = dormantGenes[inputId];
      if (gene && !isSleepGeneSelected(inputId, gene)) setDormantGene(inputId, control, '');
    }, { capture: true });
  }
  control.addEventListener('change', () => {
    if (pourSeq) { control.value = dormantGenes[inputId] || ''; return; }
    $('sleepWakeNote').hidden = true;
    const gene = control.value;
    const geneChanged = gene && !isSleepGeneSelected(inputId, gene);
    if (geneChanged) $(inputId).value = gene;
    setDormantGene(inputId, control, gene);
    if (inputId === 'aura') syncAura();
    else if (geneChanged) update();
  });
}

// ---------- ползунки стиля: подбирать значения здесь, потом «Скопировать настройки» ----------
const L = ROSE_JEWEL, GL = L.glass, SC = studio.config.light;
const gui = new GUI({ container: canvas.parentElement, title: 'Стиль · водопад', width: 270 });
gui.hide();
$('styleToggle').onclick = () => { const hidden = gui.domElement.style.display === 'none'; hidden ? gui.show() : gui.hide(); $('styleToggle').setAttribute('aria-expanded', String(hidden)); };
ctl.saveState(); $('resetView').onclick = () => ctl.reset();
const recolor = () => update(), reglass = () => updateJewel(root, L);
const fP = gui.addFolder('Лепестки — стекло');
fP.add(GL.petal, 'transmission', 0, 1, 0.01).name('прозрачность').onChange(reglass);
fP.add(GL.petal, 'thickness', 0, 1, 0.01).name('толщина').onChange(reglass);
fP.addColor(GL.petal, 'attenuation').name('цвет толщи').onChange(reglass);
fP.add(GL.petal, 'attDist', 0.02, 2, 0.01).name('глубина цвета').onChange(reglass);
fP.add(GL.clear, 'amount', 0, 1, 0.01).name('светлый край').onChange(reglass);
fP.add(GL.clear, 'from', 0, 0.95, 0.01).name('край начинается').onChange(reglass);
fP.addColor(GL.clear, 'color').name('цвет края').onChange(reglass);
fP.add(GL.hammer, 'scale', 1, 16, 0.5).name('чеканка: частота').onChange(reglass);
fP.add(GL.hammer, 'strength', 0, 2, 0.01).name('чеканка: сила').onChange(reglass);
const fG = gui.addFolder('Лепестки — свечение');
fG.add(L, 'glow', 0, 3, 0.01).name('общее').onChange(recolor);
fG.add(L.petal, 'body', 0, 1.5, 0.01).name('тело').onChange(recolor);
fG.add(L.petal, 'rim', 0, 6, 0.05).name('кромка').onChange(recolor);
fG.add(L.petal, 'heart', 0, 4, 0.05).name('сердце').onChange(recolor);
fG.add(L.petal, 'spark', 0, 8, 0.1).name('блёстки').onChange(recolor);
fG.addColor(L.type, 'rim').name('цвет кромки').onChange(recolor);
fG.addColor(L.type, 'core').name('цвет сердца').onChange(recolor);
const fE = gui.addFolder('Огоньки по кромке'); fE.close();
fE.add(L.edge, 'power', 0, 10, 0.1).name('яркость').onChange(reglass);
fE.add(L.edge, 'keep', 0, 1, 0.01).name('сколько горит').onChange(reglass);
fE.add(L.edge, 'density', 40, 600, 1).name('частота').onChange(reglass);
fE.add(L.edge, 'size', 0.03, 0.45, 0.01).name('размер').onChange(reglass);
fE.add(L.edge, 'band', 0.01, 0.2, 0.005).name('ширина полосы').onChange(reglass);
fE.addColor(L.edge, 'color').name('цвет').onChange(reglass);
const fL = gui.addFolder('Листья и стебель'); fL.close(); fG.close();
fL.add(GL.leaf, 'transmission', 0, 1, 0.01).name('листья: прозрачность').onChange(reglass);
fL.add(L.leaf, 'body', 0, 0.5, 0.005).name('листья: свечение').onChange(recolor);
fL.add(L.leaf, 'edge', 0, 4, 0.05).name('листья: кромка').onChange(recolor);
fL.addColor(L.leaf, 'bodyIn').name('листья: у жилки').onChange(recolor);
fL.addColor(L.leaf, 'bodyOut').name('листья: к краю').onChange(recolor);
fL.add(L.leaf, 'vein', 0, 6, 0.05).name('листья: жилки').onChange(recolor);
fL.addColor(L.leaf, 'veinB').name('листья: цвет жилок').onChange(recolor);
fL.add(L.leafx, 'smoke', 0, 1.2, 0.01).name('листья: дымка').onChange(reglass);
fL.add(L.leafx, 'tipGlow', 0, 4, 0.05).name('листья: огонь кончика').onChange(reglass);
fL.addColor(L.leafx, 'tipWarm').name('листья: цвет кончика').onChange(reglass);
fL.add(L.leafx.glints, 'power', 0, 10, 0.1).name('листья: голубые огоньки').onChange(reglass);
fL.add(L.leafx.dots, 'power', 0, 10, 0.1).name('листья: искры по кромке').onChange(reglass);
fL.add(L.petiole, 'warm', 0, 12, 0.1).name('золото в узлах').onChange(recolor);
fL.addColor(L.stem, 'mid').name('стебель: серебро').onChange(recolor);
fL.addColor(L.stem, 'lit').name('стебель: золотая полоса').onChange(recolor);
fL.add(L.stem, 'roughness', 0, 0.6, 0.01).name('стебель: матовость').onChange(reglass);
fL.add(L.stem, 'rim', 0, 3, 0.05).name('стебель: блик').onChange(recolor);
const fS = gui.addFolder('Свет и bloom'); fS.close();
const li = (k, max) => fS.add(studio.lights[k], 'intensity', 0, max, 1).name({ key: 'ключевой', rim: 'контровой (водопад)', fill: 'тёплый слева' }[k]).onChange((v) => { SC[k].intensity = v; });
li('key', 1000); li('rim', 1000); li('fill', 400);
fS.add(studio.top.material, 'opacity', 0, 1, 0.01).name('тень на диске');
const fW = gui.addFolder('Водопад'); fW.close();
fW.add(studio.config.live, 'flow', 0, 1, 0.01).name('течение');
fW.add(studio.config.live, 'flowSpeed', 0, 3, 0.05).name('скорость');
fW.add(studio.config.live, 'bokeh', 0, 0.5, 0.01).name('дыхание боке');
fW.add(studio.config.live, 'sparkle', 0, 3, 0.05).name('искры на полу');
fW.add(studio.config.live, 'glint', 0, 3, 0.05).name('блики на диске');
fS.add(studio.lights.key.shadow, 'radius', 1, 30, 0.5).name('мягкость тени');
fS.add(scene, 'environmentIntensity', 0, 2, 0.01).name('блики HDRI');
fS.add(renderer, 'toneMappingExposure', 0.3, 2.5, 0.01).name('экспозиция');
fS.add(bloom, 'strength', 0, 2, 0.01).name('bloom: сила');
fS.add(bloom, 'radius', 0, 1, 0.01).name('bloom: радиус');
fS.add(bloom, 'threshold', 0, 1.5, 0.01).name('bloom: порог');
gui.add({ copy() {
  const out = { glow: L.glow, type: L.type, petal: L.petal, edge: L.edge, leaf: { body: L.leaf.body, edge: L.leaf.edge, bodyIn: L.leaf.bodyIn, bodyOut: L.leaf.bodyOut, vein: L.leaf.vein, veinB: L.leaf.veinB }, leafx: L.leafx, petiole: L.petiole,
    stem: { mid: L.stem.mid, lit: L.stem.lit, rim: L.stem.rim, roughness: L.stem.roughness }, glass: GL, live: studio.config.live,
    light: { key: studio.lights.key.intensity, rim: studio.lights.rim.intensity, fill: studio.lights.fill.intensity, shadow: studio.top.material.opacity, soft: studio.lights.key.shadow.radius, env: scene.environmentIntensity,
      exposure: renderer.toneMappingExposure, bloom: [bloom.strength, bloom.radius, bloom.threshold] } };
  navigator.clipboard.writeText(JSON.stringify(out, null, 1)).then(() => { st.textContent = 'Настройки скопированы'; });
} }, 'copy').name('Скопировать настройки');
gui.close();

window.rose = { THREE, scene, cam, ctl, root, studio, renderer, bloom, G, update, bloomFx, playBloom };   // для отладки из консоли
LD.set(0.95, 'Зажигаю свет…'); await new Promise((r) => setTimeout(r, 30));
const sceneReady = renderer.compileAsync(scene, cam).catch(() => {});
await sceneReady;
day7.enable();
$('waterGo').disabled = false;
const bloomControl = $('bloomGo');
const canRender = setupViewer({
  controls: ctl,
  bloom: bloomControl,
  water: $('waterGo'),
  palette: $('pal'),
  onBloom() {
    bloomControl.disabled = true;
    playBloom();
  },
  renderArea: canvas.parentElement
});
const clock = new THREE.Clock();
let lastRender = -Infinity;
renderer.setAnimationLoop((ms) => {
  if (!canRender() || ms - lastRender < 1000 / 30) return;
  lastRender = ms;
  if (day7.prioritizePanel()) return;
  ctl.update();
  const t = clock.getElapsedTime();
  const ambientTime = reducedMotion.matches ? .72 : t;
  const dtw = lastT === null ? 1/60 : Math.max(0, t - lastT);
  lastT = t;
  day7.updateGlide(dtw, amb.glide);
  roseLife(root, ambientTime);
  bloomFx.update(t);
  if (bloomControl.disabled && !bloomFx.playing) bloomControl.disabled = false;
  if (bloomFx.playing || closeOn) {
    setRoseClose(root, bloomFx.close, bloomFx.closeS);
    closeOn = bloomFx.playing;
    studio.lights.key.intensity = SC.key.intensity * (1 + 0.6 * bloomFx.close);
  }
  studio.update(ambientTime);
  amb.update(ambientTime);
  dew.update(ambientTime);
  if (pourTick(dtw)) {
    const wakeAura = Boolean(dormantGenes.aura);
    const wakeBud = Boolean(dormantGenes.budA);
    const woken = [];
    for (const [inputId, controlId, genes] of sleepWakeGroups) {
      const gene = dormantGenes[inputId];
      if (gene) {
        woken.push(genes[gene]);
        setDormantGene(inputId, $(controlId), '', t);
      }
    }
    if (wakeBud) setDormantBudColor(root, false, t);
    if (wakeAura) syncAura();
    if (woken.length) {
      const note = $('sleepWakeNote');
      note.hidden = false;
      note.textContent = `${woken.join(', ')} · ${woken.length === 1 ? 'проснулся' : 'проснулись'} после полива`;
    }
  }
  dome.update(ambientTime, cam, renderer);
  water.update(t, dtw);
  aura.update(t);
  composer.render();
  LD.frame();
});
setTimeout(() => { st.textContent = ''; }, 800);
