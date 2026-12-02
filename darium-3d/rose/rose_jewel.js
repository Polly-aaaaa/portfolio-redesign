// rose_jewel.js — стиль «ночной водопад» (референс 06.10): поверх rose_color.js, сам rose_color.js не меняется.
// Основа — «красное стекло» студии (rose_crystal.js), доработаны цвет и фактура под новый референс:
//
//   import { ROSE_JEWEL, applyJewel, updateJewel } from './rose_jewel.js?v=qa70';
//   applyRoseColor(THREE, root, SL, color, ROSE_JEWEL);   // те же гены, палитры, тест дня 1 — с настройками этого стиля
//   applyJewel(THREE, root);                             // один раз сразу после applyRoseColor
//   updateJewel(root);                                    // после правки ROSE_JEWEL.glass / .edge (ползунки)
//
// Что меняется относительно студийного стекла:
//   • лепестки — глянцевое густо-красное стекло, плотнее (меньше прозрачности), сильный лак (clearcoat) ловит блики;
//     чеканки почти нет — поверхность гладкая, как на референсе;
//   • «огоньки по кромке» — цепочка мелких мерцающих искр вдоль края лепестка (новое, только этот стиль);
//   • стебель — полированное серебро (металл) с тонкой тёплой золотой полосой на освещённой стороне;
//   • листья — сине-бирюзовое прозрачное стекло, золотые жилки, золотой кончик и кромка, холодные блёстки.
// Гены дарителя по-прежнему меняют только форму. Тест дня 1 по-прежнему меняет цвет лепестков и оттенок листьев.
import { ROSE_GLOW } from './rose_color.js?v=140';

const clone = (o) => JSON.parse(JSON.stringify(o));
export const ROSE_JEWEL = Object.assign(clone(ROSE_GLOW), {
  glow: 0.5,
  fidelity: { leafRoughness: .32, leafSpecular: .28, leafEnv: .55, bump: .22, glints: .35, dots: .4 },
  type: { core: '#FF1A2E', rim: '#FFE4E4' },            // до теста: рубиновое сердце, почти белая кромка-блик
  petal: { body: 0.03, vein: 0.0, rim: 0.15, spark: 0.5, sparkThr: 0.975, tip: 0.0, heart: 0.35, darken: [0.36, 0.3, 0.32],
           veinGold: '#FFD24A', spark_c: '#FFF4F4', tip_c: '#FFB040', roughness: 0.22, clearcoat: 0.35, ccRough: 0.2, specular: 0.35 },   // 30.10: лак мягче — сатиновый блеск вместо мокрого (было roughness 0.1, clearcoat 1.0, specular 0.8)
  // листья (06.10, по крупному плану референса): дымчатое серо-зелёное стекло — темнее и мутнее у жилки, светлее и голубее к краю;
  // тонкие янтарные жилки; кончик — едва заметная золотинка; по зубчикам кромки — цепочка белых огоньков; редкие голубые искры
  leaf:  { bodyIn: '#2E4842', bodyOut: '#86A39F', warm: '#5E5230', tintK: 0.5,
           body: 0.1, vein: 1.0, mid: 1.25, ter: 0.0, edge: 0.35, spark: 1.2, tip: 0.35, fres: 0.18, warmGlow: 0.2,
           veinA: '#C98A38', veinB: '#F2C77A', edge_c: '#E8D2A8', spark_c: '#A8D8FF', tip_c: '#F2DCA8', fres_c: '#A9D8F0', warm_c: '#D9B472',
           roughness: 0.07, specular: 1.0 },
  // доработка листа поверх rose_color.js: дымка (пятнистая муть внутри стекла), оранжевый кончик, огоньки по кромке
  leafx: { smoke: 0.8, smokeScale: 3.2, tipWarm: '#D8BC7E', tipK: 0.18, tipFrom: 0.78, tipGlow: 0.18,   // 06.10: кончик — лишь лёгкая золотинка, без красного
           glints: { color: '#9AD2FF', power: 1.6, scale: 8.0, keep: 0.12, size: 0.11 },   // 26.10: тише — на мелких листочках сливались в шум   // крупные голубые светящиеся точки внутри стекла
           dots: { color: '#FFFFFF', power: 1.2, density: 38, size: 0.24, keep: 0.4, band: 0.06 } },   // 26.10: тише (край теперь — зубчики из текстуры)
  // стебель: серебро. Цвета здесь — цвет металла (отражения тонируются им), а не краска
  stem:  { shadow: '#6E737A', mid: '#A4AAB2', lit: '#D9B65C', sil: '#3A3E44', rim_c: '#E8F0FF', body: 0.0, rim: 0.25,
           litBand: 0.55, dew_c: '#FFFFFF', dew: 0.0, dewCell: 0.022, dewSize: 0.18, dewKeep: 0.7,
           roughness: 0.16, clearcoat: 1.0, specular: 1.0, metal: 1.0 },
  petiole: { warm_c: '#FFD27A', warm: 0.9, span: 0.28 },   // золотистый переход черешка в лист
  vine: { glow_c: '#FFB347', glow: 1.0 },
  // огоньки по кромке лепестка: band — ширина полосы у края (доля от края), density — частота, size — размер точки,
  // keep — какая доля точек горит (0..1), power — яркость, color — цвет
  cavity: { k: 0.95, color: '#8A0E20', reach: 0.9 },   // глубина бутона: насколько темнеют основания лепестков и каким цветом там отражается (тёмно-красным, а не небом)
  edge: { band: 0.035, density: 45, size: 0.16, keep: 0.3, power: 3.5,   /* 27.10: искры по кромке мельче и тише — кромка не выглядит толстой */ color: '#FFFFFF' },
  glass: {
    petal: { transmission: 0.1, thickness: 0.15, ior: 1.5, attenuation: '#6A0010', attDist: 0.1 },
    clear: { color: '#FF8A96', amount: 0.12, from: 0.85 },   // лёгкое осветление к краю лепестка
    leaf:  { transmission: 0.72, thickness: 0.06, ior: 1.5, attenuation: '#4E7C80', attDist: 0.5 },   // 06.10: прозрачнее, оттенок стекла серо-бирюзовый
    stem:  { transmission: 0.0, thickness: 0.0, ior: 1.5 },
    hammer: { scale: 2.0, strength: 0.06, leaf: 0.05 },   // почти гладко: лёгкая неровность стекла, чтобы блики «жили»
  },
});

// ---------- карта нормалей «чеканка» (та же, что у студии; здесь — очень слабая) ----------
let HAMMER = null;
function hammerTexture(THREE, size = 512) {
  if (HAMMER) return HAMMER;
  const N = size, h = new Float32Array(N * N);
  let s = 1234567; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cells = 26, pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([(i + 0.15 + 0.7 * rnd()) / cells, (j + 0.15 + 0.7 * rnd()) / cells, 0.6 + 0.8 * rnd()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, ci = Math.floor(u * cells), cj = Math.floor(v * cells); let d1 = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = (ci + di + cells) % cells, jj = (cj + dj + cells) % cells, p = pts[jj * cells + ii];
      let dx = p[0] - u, dy = p[1] - v; dx -= Math.round(dx); dy -= Math.round(dy);
      d1 = Math.min(d1, Math.hypot(dx, dy) * cells / p[2]);
    }
    h[y * N + x] = Math.min(1, d1 * d1);
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const H = (xx, yy) => h[((yy + N) % N) * N + ((xx + N) % N)];
    const dx = (H(x + 1, y) - H(x - 1, y)) * 4, dy = (H(x, y + 1) - H(x, y - 1)) * 4;
    const l = Math.hypot(dx, dy, 1), k = (y * N + x) * 4;
    data[k] = (-dx / l * 0.5 + 0.5) * 255; data[k + 1] = (-dy / l * 0.5 + 0.5) * 255; data[k + 2] = (1 / l * 0.5 + 0.5) * 255; data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  HAMMER = t; return t;
}

// осветление к краю + огоньки по кромке: вставляется в шейдер лепестка из rose_color.js
const PETAL_GLSL = /* glsl */`
uniform vec3 uClearC, uEdgeC, uCavC; uniform float uCavK, uCavR, uClearK, uClearFrom, uEdgeBand, uEdgeDen, uEdgeSize, uEdgeKeep, uEdgePow;
vec3 roseGlassClear(vec3 pc, float u, float v){
  float au = abs(u - 0.5)*2.0;
  float e = max(smoothstep(uClearFrom, 1.0, au), smoothstep(uClearFrom + 0.15, 1.0, v));
  return mix(pc, uClearC, e*uClearK);
}
// цепочка искр вдоль кромки: точки сидят в ячейках вдоль края, каждая мерцает своей фазой
float roseEdgeLights(float u, float v, float t){
  float au = abs(u - 0.5)*2.0;
  float dSide = 1.0 - au, dTop = (1.0 - v)*1.4;          // расстояние до бокового и верхнего края (в долях развёртки)
  float d = min(dSide, dTop);
  if (d > uEdgeBand) return 0.0;
  float s = dSide < dTop ? v + step(0.5, u)*7.31 : u*1.6 + 13.7;   // координата вдоль края (у каждого края своя)
  float c = s*uEdgeDen, ci = floor(c), f = fract(c) - 0.5;
  float h1 = fract(sin(ci*127.1 + 311.7)*43758.5453), h2 = fract(sin(ci*269.5 + 183.3)*43758.5453);
  if (h1 > uEdgeKeep) return 0.0;
  // поперёк края — в тех же единицах, что вдоль: точка круглая, а не штрих
  float across = (d - (0.3 + 0.4*h2)*uEdgeBand)*uEdgeDen;
  float r = length(vec2(f, across));
  float aa = max(fwidth(c), 1e-4);
  float dot_ = 1.0 - smoothstep(uEdgeSize - aa, uEdgeSize + aa, r);
  dot_ *= clamp(uEdgeSize/(aa*1.5), 0.0, 1.0);             // точка мельче пикселя — гаснет, а не рябит
  float tw = 0.35 + 0.65*pow(0.5 + 0.5*sin(t*(0.8 + 2.4*h2) + h1*40.0), 2.0);
  return dot_*tw*(0.6 + 0.4*h2);
}
`;
const PETAL_HOOK = 'vec3 pc = rosePetalColor(ru, rv)*mix(1.0, mix(uPetShade.x, uPetShade.y, rPetT.b), uPetTexOn);';
const GLOW_HOOK = 'totalEmissiveRadiance += rosePetalGlow(pc, ru, rv, normal, vd) + pc*rPetT.r*uPetVeinK*uPetTexOn*uGlow;';

function wrapPetal(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    if (!sh.fragmentShader.includes(PETAL_HOOK) || !sh.fragmentShader.includes(GLOW_HOOK)) { console.warn('rose_jewel: шейдер лепестка изменился, кромка отключена'); return; }
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', PETAL_GLSL + 'void main() {')
      .replace(PETAL_HOOK, PETAL_HOOK + ' pc = roseGlassClear(pc, ru, rv);')
      .replace(GLOW_HOOK, GLOW_HOOK + ' { float cvE = (1.0 - smoothstep(0.06, uCavR, rv))*mix(1.0, 0.45, clamp(uTi, 0.0, 1.0));'
        + ' totalEmissiveRadiance *= mix(vec3(1.0), vec3(0.55, 0.08, 0.11), cvE*uCavK); }'   // в глубине нет светлой кромки «по углу взгляда» — только тёмно-красное
        + ' totalEmissiveRadiance += uEdgeC*roseEdgeLights(ru, rv, uTime)*uEdgePow*uGlow;')
      // 06.10: глубина бутона. Основания лепестков (особенно внутренних рядов) спрятаны в чаше — туда не попадают ни небо, ни блики.
      // Без этого просветы между рядами светились серыми отражениями и выглядели пустотой; теперь это тёмно-красная глубина.
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float cv = (1.0 - smoothstep(0.06, uCavR, 1.0 - vRoseUV.y))*mix(1.0, 0.45, clamp(uTi, 0.0, 1.0));
          float occ = 1.0 - uCavK*cv;
          reflectedLight.indirectDiffuse *= occ;
          reflectedLight.indirectSpecular *= occ*mix(uCavC, vec3(1.0), occ);
          reflectedLight.directDiffuse *= mix(1.0, occ, 0.75);            // свет сверху в глубину чаши почти не доходит
          reflectedLight.directSpecular *= occ*mix(uCavC, vec3(1.0), occ);
          #ifdef USE_CLEARCOAT
            clearcoatSpecularIndirect *= occ*occ; clearcoatSpecularDirect *= occ*occ;
          #endif
        }`);
  };
  mat.customProgramCacheKey = () => 'rose-jewel-petal';
}


// ---------- лист (06.10): дымка, оранжевый кончик, огоньки по кромке ----------
const LEAF_GLSL = /* glsl */`
uniform float uSmoke, uSmokeScale, uTipK, uTipFrom, uTipGlow, uLGlPow, uLGlScale, uLGlKeep, uLGlSize; uniform vec3 uLGlC;
uniform float uLDotPow, uLDotDen, uLDotSize, uLDotKeep, uLDotBand; uniform vec3 uTipWarm, uLDotC;
float rlN(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0 - 2.0*f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7)))*43758.5453), b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7)))*43758.5453);
  float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7)))*43758.5453), d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7)))*43758.5453);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }
vec3 roseLeafSmoke(vec3 lb){
  float w = clamp(1.0 - vRoseZ.x, 0.0, 1.0), v = 1.0 - vRoseZ.y;
  vec2 q = vec2(w*(vRoseUV.x > 0.5 ? 1.0 : -1.0), v)*uSmokeScale;
  float n = rlN(q*1.0)*0.55 + rlN(q*2.3 + 4.1)*0.3 + rlN(q*5.1 + 9.7)*0.15;     // мутные облачка внутри стекла
  lb *= mix(1.0, mix(0.35, 1.35, smoothstep(0.25, 0.8, n)), uSmoke*(1.0 - w*0.5));   // тёмные и светлые облачка
  float tip = smoothstep(uTipFrom, 1.0, v)*(0.6 + 0.4*w);                         // кончик тлеет оранжевым
  return mix(lb, uTipWarm, tip*uTipK);
}
float roseLeafGlints(float t){
  float w = clamp(1.0 - vRoseZ.x, 0.0, 1.0), v = 1.0 - vRoseZ.y;
  vec2 q = vec2(w*(vRoseUV.x > 0.5 ? 1.0 : -1.0)*0.6, v)*uLGlScale;
  vec2 ci = floor(q), f = fract(q) - 0.5;
  vec2 h = fract(sin(vec2(dot(ci, vec2(127.1, 311.7)), dot(ci, vec2(269.5, 183.3))))*43758.5453);
  if (h.x > uLGlKeep) return 0.0;
  float r = length(f - (h - 0.5)*0.5);
  float g = exp(-r*r/(uLGlSize*uLGlSize))*1.0 + exp(-r*r/(uLGlSize*uLGlSize*6.0))*0.35;   // яркое ядро + ореол
  return g*(0.45 + 0.55*pow(0.5 + 0.5*sin(t*(0.5 + 1.5*h.y) + h.x*50.0), 2.0))*smoothstep(0.98, 0.85, w);
}
float roseLeafDots(float t){
  float w = clamp(1.0 - vRoseZ.x, 0.0, 1.0), v = 1.0 - vRoseZ.y;
  float d = 1.0 - w; if (d > uLDotBand) return 0.0;
  float s = v + (vRoseUV.x > 0.5 ? 0.0 : 5.3);
  float c = s*uLDotDen, ci = floor(c), f = fract(c) - 0.5;
  float h1 = fract(sin(ci*127.1 + 311.7)*43758.5453), h2 = fract(sin(ci*269.5 + 183.3)*43758.5453);
  if (h1 > uLDotKeep) return 0.0;
  float across = (d - (0.25 + 0.35*h2)*uLDotBand)*uLDotDen;
  float r = length(vec2(f, across)); float aa = max(fwidth(c), 1e-4);
  float dot_ = (1.0 - smoothstep(uLDotSize - aa, uLDotSize + aa, r))*clamp(uLDotSize/(aa*1.5), 0.0, 1.0);
  return dot_*(0.4 + 0.6*pow(0.5 + 0.5*sin(t*(0.7 + 2.0*h2) + h1*40.0), 2.0))*smoothstep(0.02, 0.12, v)*smoothstep(1.0, 0.9, v);
}
`;
const LEAF_BASE_HOOK = 'vec3 lb = roseLeafBase();';
const LEAF_GLOW_HOOK = 'totalEmissiveRadiance += roseLeafGlow(lb, normal, vd);';
function wrapLeaf(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    if (!sh.fragmentShader.includes(LEAF_BASE_HOOK) || !sh.fragmentShader.includes(LEAF_GLOW_HOOK)) { console.warn('rose_jewel: шейдер листа изменился, доработка листа отключена'); return; }
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', LEAF_GLSL + 'void main() {')
      .replace(LEAF_BASE_HOOK, LEAF_BASE_HOOK + ' lb = roseLeafSmoke(lb); diffuseColor.rgb = lb;')
      .replace(LEAF_GLOW_HOOK, LEAF_GLOW_HOOK + ' totalEmissiveRadiance += uLDotC*roseLeafDots(uTime)*uLDotPow*uGlow;'
        + ' totalEmissiveRadiance += uLGlC*roseLeafGlints(uTime)*uLGlPow*uGlow;'
        + ' { float lv = 1.0 - vRoseZ.y, lw = clamp(1.0 - vRoseZ.x, 0.0, 1.0); totalEmissiveRadiance += uTipWarm*smoothstep(uTipFrom, 1.0, lv)*(0.5 + 0.5*lw)*uTipGlow*uGlow; }');
  };
  mat.customProgramCacheKey = () => 'rose-jewel-leaf';
}

export function applyJewel(THREE, root, look = ROSE_JEWEL) {
  const tex = hammerTexture(THREE);
  root.traverse((o) => {
    const m = o.isMesh && o.material, r = m && m.userData.rose; if (!r) return;
    if (r.kind === 'petal') {
      m.normalMap = tex;
      Object.assign(m.userData.roseU, { uCavC: { value: new THREE.Color() }, uCavK: { value: 0 }, uCavR: { value: 0.8 }, uClearC: { value: new THREE.Color() }, uClearK: { value: 0 }, uClearFrom: { value: 0.5 },
        uEdgeC: { value: new THREE.Color() }, uEdgeBand: { value: 0.07 }, uEdgeDen: { value: 200 }, uEdgeSize: { value: 0.15 }, uEdgeKeep: { value: 0.5 }, uEdgePow: { value: 0 } });
      wrapPetal(m);
    } else if (r.kind === 'leaf') {
      m.normalMap = tex;
      Object.assign(m.userData.roseU, { uSmoke: { value: 0 }, uSmokeScale: { value: 5 }, uTipK: { value: 0 }, uTipFrom: { value: 0.6 }, uTipGlow: { value: 0 }, uLGlC: { value: new THREE.Color() }, uLGlPow: { value: 0 }, uLGlScale: { value: 7 }, uLGlKeep: { value: 0.2 }, uLGlSize: { value: 0.2 }, uTipWarm: { value: new THREE.Color() },
        uLDotC: { value: new THREE.Color() }, uLDotPow: { value: 0 }, uLDotDen: { value: 40 }, uLDotSize: { value: 0.2 }, uLDotKeep: { value: 0.5 }, uLDotBand: { value: 0.06 } });
      wrapLeaf(m);
    } else if (r.kind !== 'stem') return;
    m.userData.roseJewel = true; m.needsUpdate = true;
  });
  updateJewel(root, look);
}

export function updateJewel(root, look = ROSE_JEWEL) {
  const G = look.glass, E = look.edge;
  root.traverse((o) => {
    const m = o.isMesh && o.material, r = m && m.userData.roseJewel && m.userData.rose; if (!r) return;
    const g = r.kind === 'petal' ? G.petal : r.kind === 'leaf' ? G.leaf : G.stem;
    m.transmission = g.transmission; m.thickness = g.thickness; m.ior = g.ior;
    if (g.attenuation) { m.attenuationColor.set(g.attenuation); m.attenuationDistance = g.attDist; }
    if (r.kind === 'petal') {
      const s = G.hammer.strength; m.normalScale.set(s, s);
      const U = m.userData.roseU; U.uCavK.value = look.cavity.k; U.uCavR.value = look.cavity.reach ?? 0.8; U.uCavC.value.set(look.cavity.color).convertSRGBToLinear(); U.uClearC.value.set(G.clear.color); U.uClearK.value = G.clear.amount; U.uClearFrom.value = G.clear.from;
      U.uEdgeC.value.set(E.color); U.uEdgeBand.value = E.band; U.uEdgeDen.value = E.density; U.uEdgeSize.value = E.size; U.uEdgeKeep.value = E.keep; U.uEdgePow.value = E.power;
    }
    if (r.kind === 'leaf') {
      const fidelity = !!o.userData.verFidelity, F = look.fidelity || ROSE_JEWEL.fidelity;
      if (fidelity) { m.roughness = F.leafRoughness; m.specularIntensity = F.leafSpecular; m.envMapIntensity = F.leafEnv; m.clearcoat = 0; }
      const s = G.hammer.leaf * (fidelity ? .5 : 1); m.normalScale.set(s, s);
      const U = m.userData.roseU, X = look.leafx, Dt = X.dots;
      U.uSmoke.value = X.smoke; U.uSmokeScale.value = X.smokeScale; U.uTipK.value = X.tipK; U.uTipFrom.value = X.tipFrom; U.uTipGlow.value = X.tipGlow ?? 0;
      const Gl = X.glints; U.uLGlC.value.set(Gl.color); U.uLGlPow.value = Gl.power * (fidelity ? F.glints : 1); U.uLGlScale.value = Gl.scale; U.uLGlKeep.value = Gl.keep; U.uLGlSize.value = Gl.size; U.uTipWarm.value.set(X.tipWarm).convertSRGBToLinear();
      U.uLDotC.value.set(Dt.color); U.uLDotPow.value = Dt.power * (fidelity ? F.dots : 1); U.uLDotDen.value = Dt.density; U.uLDotSize.value = Dt.size; U.uLDotKeep.value = Dt.keep; U.uLDotBand.value = Dt.band;
    }
    if (r.kind === 'stem') {   // серебро: металл, отражения тонируются цветом стебля из шейдера
      m.metalness = look.stem.metal ?? 0; m.roughness = look.stem.roughness; m.clearcoat = look.stem.clearcoat;
    }
  });
  if (HAMMER) HAMMER.repeat.set(G.hammer.scale, G.hammer.scale);
}
