import {prepareNeck,updateNeck} from './rose_neck.js?v=tender134';
import {fitClosedSepals} from './rose_sepal_fit.js?v=140';
import {refineFidelityEdge,shortenSepals,SEPAL_CLOSE_GLSL} from './rose_botanical.js?v=tender134';
// rose_color.js — цвет и свечение розы v3 «светящееся стекло» (по референсу 02.10).
// 06.10 (ветка «водопад»): ветер заменён на жёсткое покачивание из живой розы — стебель гнётся, головка и листья качаются целиком, без «желе».
// Порт материалов LookDev из Роза_v3_свечение.blend (LDF_Petal, LDF_Leaf, LDF_Stem, LDF_Petiole).
//
//   const color = computeRoseColor(COLORS, { palette: 'confidence', step: 1.0, seed: 'order-8F3K2', open: 0 });
//   applyRoseColor(THREE, gltf.scene, SLOTS, color);   // один раз после загрузки и applyRoseState (заменяет материалы)
//   updateRoseColor(gltf.scene, color);                // при смене палитры / ступени / сида / сердцевины — без перекомпиляции
//   roseColorTick(gltf.scene);                         // после каждого applyRoseState и если цветок двигается
//   roseLife(gltf.scene, seconds);                     // в каждом кадре: мерцание, дыхание сердца, шевеление (слой жизни, не гены)
//
// Что откуда (решения 02.10, документ «Гены формы → ключи 3D-моделей (v2)», раздел «Стиль „светящееся стекло“»):
//   • градиент сердце → тело → внешние ряды = палитра теста дня 1 (до теста — цвет типа);
//   • прожилки = свет тёплого цвета сердца палитры; их рисунок сдвигается сидом подарка (дисперсия);
//   • светящаяся кромка = outer2 палитры; блёстки и точка на кончике — всегда;
//   • свечение сердца растёт с раскрытием сердцевины (тест дня 7); мерцание и пульс — слой жизни;
//   • листья: тёмно-бирюзовое тело + золотые жилки; оттенок тела — от теста дня 1 (смешивание «Color»);
//   • стебель бирюзовый, черешок плавно переходит из цвета стебля в цвет листа;
//   • гены дарителя на цвет не влияют. Золото Харизмы (cup) — металл из glb, сам не светится.
import { h01 } from './rose_runtime.js?v=tender134';
import { thinPetal } from './rose_thin.js?v=qa70';

export function srgbToLinear(hex) {
  const h = hex.replace('#', ''); return [0, 2, 4].map((i) => {
    const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
}
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function rgb2hsv([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mn === mx) return [0, 0, mx];
  const s = (mx - mn) / mx, rc = (mx - r) / (mx - mn), gc = (mx - g) / (mx - mn), bc = (mx - b) / (mx - mn);
  let h = r === mx ? bc - gc : g === mx ? 2 + rc - bc : 4 + gc - rc;
  h = ((h / 6) % 1 + 1) % 1; return [h, s, mx];
}
function hsv2rgb([h, s, v]) {
  if (s === 0) return [v, v, v];
  let i = Math.floor(h * 6); const f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f)); i %= 6;
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
}
function hueShift(c, deg) { if (Math.abs(deg) < 1e-6) return c; const [h, s, v] = rgb2hsv(c); return hsv2rgb([((h + deg / 360) % 1 + 1) % 1, s, v]); }

export function colorDisp(seed) {
  const U = (k, a, b) => a + (b - a) * h01(seed, k);
  // 10.10: дисперсия цвета ×2 (было: edge ±0.08, asym 0.10–0.22, rim_w 0.85–1.2, оттенок ±7°); bend_u — изгиб стебля из сида
  return { seed, edge_shift: U('edge', -0.16, 0.16), cold_dir: U('cold', 0, 2 * Math.PI), asym: U('asym', 0.04, 0.28), rim_w: U('rimw', 0.675, 1.375),
    bend_u: seed === null ? 0.5 : h01(seed, 'bend'), bend_dir: seed === null ? 1 : (h01(seed, 'bend_dir') < 0.5 ? -1 : 1) };   // 11.10: в какую сторону выгибается стебель — из сида
}
const P = (CL, name) => { const p = CL.palettes[name]; const L = {}; for (const k of ['core', 'body', 'outer', 'outer2', 'rim', 'rim2', 'leaf']) if (p[k]) L[k] = srgbToLinear(p[k]); L.core_span = p.core_span ?? 0.45; return L; };

// эталон (CPU) базового цвета лепестка: ti ряд 0..1, au |u| 0..1, vv 0 основание..1 верх, side -1..1 (холодная сторона = +1)
export function petalRGB(CL, palName, ti, au, vv, side, step, d, key) {
  const Tc = srgbToLinear(CL.type_color); const p = P(CL, palName);
  const rho = Math.max(0, Math.min(1, ti * (0.62 + 0.38 * vv) + 0.12 * vv + d.asym * side + d.edge_shift));
  const outer = lerp(p.outer, p.outer2, sm(0.3, 1.0, au)); const cs = p.core_span;
  let pal = rho < cs ? lerp(p.core, p.body, sm(0, cs, rho)) : lerp(p.body, outer, sm(cs, 0.95, rho));
  const rimAlt = h01(d.seed, 'rim:' + key) < 0.5;
  const rimc = rimAlt && p.rim2 ? p.rim2 : p.rim;
  const edge = Math.max(sm(1 - 0.22 * d.rim_w, 1, au), sm(1 - 0.14 * d.rim_w, 1, vv)) * sm(0.15, 0.6, ti);
  pal = lerp(pal, rimc, 0.85 * edge);
  pal = hueShift(pal, -14 + 28 * h01(d.seed, 'hue:' + key));
  const reach = Math.max(rho, edge);
  const w = step < 1 ? sm(1 - step * 1.05, 1 - step * 1.05 + 0.35, reach) : 1;
  return lerp(Tc, pal, w);
}

// ---------- настройки стиля (подобраны по LookDev в Blender; меняются без перекомпиляции через updateRoseColor) ----------
export const ROSE_GLOW = {
  // 26.10 (этап 1): лист по фото-референсу — текстура в координатах сетки листа (leaf_rose.png: R — крупные жилки, G — рельеф, B — оттенок, A — край с зубчиками)
  // 26.10 (этап 3): лепесток — тонкие прожилки веером от основания и бархатистость (petal_rose.png: R — прожилки, G — рельеф, B — оттенок): лак и блики остаются, блик идёт по рельефу
  petalTex: { url: 'petal_rose.png?v=0111g', on: 1, bump: 0.004, vein: 0.08, shade: [0.86, 1.1], pomp: { clearcoat: 0.6, roughness: 0.26, bump: 1.0, vein: 1.0, shade: [0.84, 1.1], tone: 0.06, paleOut: 0.04, deepIn: 0.18 } },
  leafTex: { url: 'leaf_rose.png?v=0111g', heartUrl: 'leaf_heart.png?v=0111g', verUrl: 'leaf_ver.png?v=0111g', on: 1, bump: 0.0045, vein: 0.6, veinMid: 0.55, rim: 0.85, rimColor: '#C9A65A', shade: [0.85, 1.25], alpha: 0.5 },
  petalThin: 0.3,   // 27.10: тоньше (было 0.5)   // 26.10: толщина лепестка — доля толщины из rose.glb (0.5 — вдвое тоньше; 1 — как в модели)
  glow: 0.6,                        // общий множитель свечения (Blender + AgX ≈ 1.0; в three.js с Neutral — мягче)
  type: { core: '#FF8A3D', rim: '#FF9EC0' },     // до теста дня 1: тёплое сердце и розовая кромка у цвета типа
  petal: { body: 0.18, vein: 2.8, rim: 1.6, spark: 6.0, sparkThr: 0.9, tip: 12.0, heart: 2.2, darken: [0.55, 0.55, 0.6],
           veinGold: '#FFD24A', spark_c: '#FFE6F4', tip_c: '#FFB040', roughness: 0.38, clearcoat: 0.12, specular: 0.3 },
  leaf:  { bodyIn: '#05222A', bodyOut: '#0A3442', warm: '#4A2E0C', tintK: 0.56,
           body: 0.55, vein: 4.5, mid: 5.5, ter: 4.5, edge: 0.9, spark: 4.0, tip: 12.0, fres: 0.35, warmGlow: 0.6,
           veinA: '#FF9A2A', veinB: '#FFD56A', edge_c: '#FFC56A', spark_c: '#FFD47A', tip_c: '#FF9A3A', fres_c: '#2FB5C8', warm_c: '#FF8A2A',
           roughness: 0.45, specular: 0.04 },
  // стебель по референсу 02.10: почти чёрный сине-зелёный, узкая оливковая полоса на освещённой стороне, мелкие светлые капли-«росинки»
  stem:  { shadow: '#05141A', mid: '#0B2622', lit: '#315F3D', sil: '#030E10', rim_c: '#3F7A52', body: 0.12, rim: 0.35,
           litBand: 0.45, dew_c: '#9FE0F5', dew: 1.6, dewCell: 0.022, dewSize: 0.18, dewKeep: 0.7,
           roughness: 0.35, clearcoat: 0.25, specular: 0.35 },
  petiole: { warm_c: '#FF9A2A', warm: 1.9, span: 0.28 },
  // шевеление (слой жизни): одно плавное поле «ветра» для всего растения — соседние поверхности
  // двигаются почти одинаково, поэтому новых пересечений нет. sway — покачивание верхушки,
  // flutter — дрожь листьев и краёв лепестков (растёт с расстоянием от стебля), speed — темп.
  vine: { glow_c: '#FFB347', glow: 1.0 },
  // 10.10: Харизма — золотая окантовка края лепестка. Ширина полосы растёт со ступенью: шаг 1 — тонкий кант, шаг 5 — почти до середины лепестка
  bloom: { deg: 34, outer: 8, rigid: 0, liftO: 24 },   // 28.10: rigid — лепестки раскрываются, не провисая
  reflex2: { k: 0.03, tea: 1 },
  point: { a: 0.12, p: 1.6, from: 0.35, cha: 0.3, chaP: 2.4, chaFrom: 0.15 },
  transl: { k: 1.0, glow: 0.35, body: [0.3, 0.7, 1.0], light: '#E8102C', diffuse: 0.7, rough: 0.0, alpha: [0.88, 0.7, 0.55], rim: 2.2, veins: 5.0, gloss: 0.9, coat: 2.0, deep: 0.85 },   // 29.10: Романтичность — стеклянные полупрозрачные лепестки (референс): сквозь наружные видны внутренние, яркая кромка, светящиеся жилки; alpha — непрозрачность тела на шагах 1/2/3
  sens2: { w: 0, roll: 0, from: 0.25, open: 0, openFrom: 0.15, cup: 0.9, cupB: 0.35 },   // 30.10: cup/cupB — чаша Чувственности (сжатие радиуса и подъём края, как uTeaA/uTeaB у Нежности)
   // 29.10: Чувственность — наружные лепестки шире (w — доля углового размаха) и мягко отогнуты сверху (roll — доля размера лепестка)
  cha2: { roll: 0.04, from: 0.4, pale: '#FFE6E8', paleK: 0 },   // 30.10: светлая середина выключена (paleK 0, было 0.55) — вместо неё золотая кайма (gild.k 1, veins 0)
   // 29.10: Харизма по референсу — края лепестков у вершины отогнуты назад (roll — доля размера лепестка; from — с какого ряда), светлая середина лепестка и рубиновая кромка (pale, paleK)   // 29.10: контур лепестка — у уголков верх срезан на a (доля длины), p — форма; from — с какого ряда; cha — добавка от Харизмы   // 28.10: отгиб кромки наружных лепестков при Романтичности / Нежности (доля размера лепестка)
  pomp: { a: [0.12, 0.28, 0.42], belly: [0.04, 0.11, 0.18], cupOpen: 10, cupSens: 14, cupRom: 8, cupSize: 1.6, guardDamp: 1, guardPomp: 1 },   // 28.10: Страстность (помпон) — бутон собирается в шар: сжатие к оси на шагах 1/2/3 (то же преобразование, что у бокала Нежности, без подъёма)
  tea: { a: 0.8, b: 0.35, stretch: 0.2, close: [0.8, 0.6, 0.4], belly: 0.32, bellyY: 0.24, bellyW: 0.35, pomp: { a: 0.12, b: 0.04, stretch: 0, belly: 0.06, bellyY: 0.5, bellyW: 0.6 } },   // 28.10: close шага 1 0.8 (было 1 — бокал был слишком сомкнут); pomp — Нежность у помпона   // 28.10: Нежность — бокал с высоким центром (по референсу). a — сжатие к оси, растущее с расстоянием от оси (rh' = rh/(1 + a·rh)), b — подъём наружных стенками (y += b·rh²), stretch — вытягивание вверх. close — доля бокала на шагах 1/2/3: шаг 1 — сомкнутый бокал, к шагу 3 бутон раскрывается. belly — «животик» у основания: на высоте bellyY бутон шире на эту долю (выгиб, а не прямой конус), выше плавно сходит на треть за bellyW   // 11.10: Романтичность — раскрытие на шаге 5: deg — на сколько градусов отходят от оси средние ряды (у оси и у наружных меньше), outer — насколько дополнительно отгибаются вниз наружные лепестки
  ruffle: { amp: 0.009, n0: 3, n1: 9, depth: 0.5, teaCut: 0.7, cr: 0.2, v0: 0.3, v1: 0.6, v0In: 0.62, v1In: 0.85, asp: 1.2, bump: 0.5, rowMin: 0.7, lipH: 0.0008, lipW: 0.012, shadeMin: 0.8, rowFrom: 0.3, rowTo: 0.85, k: { s0: 0.15, s1: 0.15, s2: 0.4, s4: 0.6, b05: 0.6, b06: 0.3, b07: 0.2, b08: 0.5, b10: 0.3, b11: 0.4, b12: 0.6, b13: 0.6 } },   // 11.10: Страстность — волны по краю: amp высота (доля размера лепестка), n0/n1 волн на лепесток на шагах 1 и 5, depth докуда от края
  gild: { k: 1, veins: 0, color: '#D8BC82', line: '#F4E3BB', w0: 0.035, w1: 0.075, soft: 0.004, metal: 1.0, rough: 0.34, glow: 0.10, lineGlow: 0.40, bump: 0.008, asp: 1.2, veinGlow: 1.0, dark: '#776043', veinColor: '#DFCA9A', veinDark: '#776043', veinLine: '#F4E3BB', halo: 0.45 },   // Харизма: мягкое шампанское, тёплая бронзовая граница и сатиновый блик.
  wind: { sway: 0.035, flutter: 0.035, speed: 1.0, on: 1 },   // 06.10: слабее, чем у живой розы (0.05 / 0.05)   // sway — качание верхушки (единицы розы), flutter — угол покачивания листьев (рад; 0.05 ≈ 3°)
  // лёгкий изгиб стебля (форма, не ген): стебель плавно выгнут дугой, сильнее всего посередине; у земли и под бутоном — ноль.
  // Это сдвиг вбок, зависящий только от высоты, — такой сдвиг не может свести две детали вместе, пересечений нет при любой силе.
  // amount — насколько середина стебля уходит вбок (единицы розы; + вправо, − влево), ground / head — где дуга начинается и кончается.
  bend: { amount: 0, jit: 0, ground: -2.6, head: -0.3, s: 0.12, sJit: 0.25, sMag: 0.1 },   // 11.10: S-изгиб как на референсе: s — сила без гена, sJit — разброс из сида (доля), sMag — добавка Магнетизма на шаге 5; amount/jit — прежняя дуга вбок (выключена)   // jit — 10.10: каждый подарок изогнут по-своему, amount ± jit (сдвиг по высоте — пересечений не даёт)
};

// ---------- состояние цвета подарка ----------
export function computeRoseColor(CL, { palette = null, step = 1, seed = null, open = 0, gild = 0, ruffle = 0, bloom = 0, bloomO = null, tea = 0, pomp = 0, sens = 0, rom = 0, t7 = null, mag = 0, heart = 0, heartSlots = null, firstBud = null }) {
  const d = colorDisp(seed ?? 0); if (seed === null || seed === undefined) { d.bend_u = 0.5; d.bend_dir = 1; }   // эталон: изгиб без дисперсии
  return { CL, firstBud, palette, step, open, d, seed: seed ?? 0, gild, ruffle, bloom, bloomO: bloomO ?? bloom, tea, pomp, sens, rom, t7, mag, heart, heartSlots };   // heart — 26.10: Верность (сердцевидный лист) → текстура липового листа
}

// ---------- GLSL ----------
const GLSL_COMMON = /* glsl */`
float rsm(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0.0, 1.0); return t*t*(3.0-2.0*t); }
float rmr(float x, float a, float b, float c, float d){ return mix(c, d, rsm(a, b, x)); }                 // Map Range (smoothstep)
float rml(float x, float a, float b, float c, float d){ return mix(c, d, clamp((x-a)/(b-a), 0.0, 1.0)); } // Map Range (linear)
float rFacing(vec3 n, vec3 v, float blend){                                                                 // Layer Weight → Facing
  float f = 1.0 - abs(dot(normalize(n), normalize(v)));
  float b = blend < 0.5 ? 2.0*blend : 0.5/(1.0 - blend); return pow(clamp(f, 0.0, 1.0), b);
}
vec3 rgb2hsvP(vec3 c){
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  if (mx == mn) return vec3(0.0, 0.0, mx);
  float d = mx - mn, s = d/mx; vec3 k = (vec3(mx) - c)/d; float h;
  if (c.r == mx) h = k.b - k.g; else if (c.g == mx) h = 2.0 + k.r - k.b; else h = 4.0 + k.g - k.r;
  return vec3(fract(h/6.0), s, mx);
}
vec3 hsv2rgbP(vec3 c){
  if (c.y == 0.0) return vec3(c.z);
  float h6 = c.x*6.0; float i = floor(h6); float f = h6 - i;
  float p = c.z*(1.0-c.y), q = c.z*(1.0-c.y*f), t = c.z*(1.0-c.y*(1.0-f));
  i = mod(i, 6.0);
  if (i < 0.5) return vec3(c.z, t, p); if (i < 1.5) return vec3(q, c.z, p); if (i < 2.5) return vec3(p, c.z, t);
  if (i < 3.5) return vec3(p, q, c.z); if (i < 4.5) return vec3(t, p, c.z); return vec3(c.z, p, q);
}
vec3 rColorBlend(vec3 base, vec3 tint, float f){              // смешивание «Color»: тон и насыщенность от tint, яркость от base
  vec3 th = rgb2hsvP(tint); if (th.y == 0.0) return base;
  return mix(base, hsv2rgbP(vec3(th.x, th.y, rgb2hsvP(base).z)), f);
}
vec2 rHash22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p)*43758.5453); }
// Voronoi 2D: расстояние до ближайшей точки + случайный цвет ячейки (как Voronoi F1 в Blender)
vec3 rVorF1(vec2 x, float rnd){
  vec2 n = floor(x), f = fract(x); float md = 8.0; vec2 mc = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 o = rHash22(n + g); vec2 r = g + o*rnd - f; float d = dot(r, r);
    if (d < md) { md = d; mc = o; }
  }
  return vec3(sqrt(md), mc);
}
// Voronoi 2D: расстояние до края ячейки (Distance to Edge в Blender) — прожилки
float rVorEdge(vec2 x, float rnd){
  vec2 n = floor(x), f = fract(x); vec2 mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); vec2 r = g + rHash22(n + g)*rnd - f; float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)); vec2 r = g + rHash22(n + g)*rnd - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5*(mr + r), normalize(r - mr)));
  }
  return md;
}
float rNoise(vec2 p){                                          // градиентный шум 0..1
  vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0 - 2.0*f);
  float a = dot(rHash22(i) - 0.5, f), b = dot(rHash22(i + vec2(1, 0)) - 0.5, f - vec2(1, 0));
  float c = dot(rHash22(i + vec2(0, 1)) - 0.5, f - vec2(0, 1)), d = dot(rHash22(i + vec2(1, 1)) - 0.5, f - vec2(1, 1));
  return 0.5 + 1.4*mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float rFbm(vec2 p){ return (rNoise(p) + 0.5*rNoise(p*2.03 + 7.1) + 0.25*rNoise(p*4.01 + 3.7))/1.75; }
// линия по полю расстояния без лесенки: 1 на линии, 0 дальше width
float rLine(float d, float width){ float aa = fwidth(d); return 1.0 - smoothstep(0.0, width + aa, d); }
// блёстки: редкие точки в ячейках Voronoi, каждая мерцает со своей фазой
float rSpark(vec2 p, float thr, float size, float t){
  vec3 v = rVorF1(p, 1.0);
  float dot_ = 1.0 - smoothstep(0.0, size + fwidth(v.x), v.x);
  float keep = clamp((v.y - thr)/0.02, 0.0, 1.0);
  float tw = 0.4 + 0.6*(0.5 + 0.5*sin(t*(1.3 + 2.2*v.z) + v.y*31.0));
  return dot_*keep*tw;
}`;

const PETAL_FRAG = /* glsl */`
uniform vec3 uType, uCore, uBody, uOuter, uOuter2, uRimC, uCoreE, uRimE, uVeinGold, uSparkC, uTipC, uDarken;
uniform float uCoreSpan, uEdgeShift, uColdDir, uAsym, uRimW, uHue, uStep, uTi, uHasPal, uVeinOff, uOpen, uTime, uGlow;
uniform float uClose;   // 30.10: закрытый бутон (анимация раскрытия) — тени между лепестками
uniform float uTransl, uTranslBody, uTranslGlow, uTranslDif, uTranslRough, uTranslA, uTranslRim, uTranslVein, uTranslDeep; uniform vec3 uTranslC;
uniform float kBody, kVein, kRim, kSpark, kTip, kHeart, uSparkThr, uSparkF, uPointA, uPointP, uChaPaleK; uniform vec3 uChaPale;
uniform mat4 uHeadInv;
uniform sampler2D uPetTex; uniform float uPetTexOn, uPetBumpH, uPetVeinK, uPetTone, uPompPale; uniform vec2 uPetShade; vec4 rPetT = vec4(0.0, 0.5, 0.5, 1.0);
uniform vec4 uWarmIn;   // свет «Обезоруживающее тепло» (тест дня 3): rgb, сила
uniform float uGildBump, uGildAsp, uGildVeinGlow; uniform float uGild, uGildW0, uGildW1, uGildSoft, uGildMetal, uGildRough, uGildGlow, uGildLineGlow; uniform vec3 uGildC, uGildLine, uGildDark, uGildVeinC, uGildVeinDark, uGildVeinLine; uniform float uGildHalo, uGildVeins;   // Харизма: окантовка
float rGildMask = 0.0;
// Approved concept 2: a smooth gold lip with sparse sweeping tapered tongues.
// Fixed placement per petal; increasing steps extend the same motifs inward.
float rGildH = 0.0, rGildHR = 0.0, rGildVein = 0.0, rGildHalo = 0.0;
float rgLine(float f, float w){ float aa = fwidth(f)*1.2 + 1e-5; return 1.0 - smoothstep(w - aa, w + aa, abs(f)); }
float rgRidge(float f, float w){ return sqrt(max(0.0, 1.0 - (f*f)/(w*w + 1e-8))); }
float rgTongue(float along, float depth, float centre, float width, float reach, float bend){
  float q = clamp(depth/max(reach,0.001),0.0,1.0);
  float sweep = centre + bend*q*q;
  float halfWidth = width*pow(1.0-q,1.65);
  // A signed field shared by gold and its very narrow bronze separator.
  return max(abs(along-sweep)-halfWidth,(depth-reach)*0.45);
}
float roseGild(float u, float v, out float line){
  line = 0.0; rGildH = 0.0; rGildHR = 0.0; rGildVein = 0.0; rGildHalo = 0.0;
  if (uGild <= 0.0) return 0.0;
  float t = clamp((uGild-0.3)/0.7,0.0,1.0);
  float variation = sin(uVeinOff*5.17);
  float leftD=u*2.0, rightD=(1.0-u)*2.0, topD=(1.0-v)*2.2;
  float d=min(min(leftD,rightD),topD);
  float base=smoothstep(0.12,0.25,v);
  float wr=mix(uGildW0*0.65,uGildW1*0.48,t)*(1.0+0.08*sin(u*8.0+v*5.0+uVeinOff));
  float reach=mix(0.045,0.65,t);
  float width=mix(0.035,0.12,t);
  float tongue=rgTongue(u,topD,0.24+0.06*variation,width,reach,0.12);
  tongue=min(tongue,rgTongue(u,topD,0.73+0.04*variation,width*0.72,reach*0.62,-0.09));
  tongue=min(tongue,rgTongue(v,leftD,0.54+0.09*variation,width*0.85,reach*0.78,0.14));
  tongue=min(tongue,rgTongue(v,rightD,0.69-0.08*variation,width*0.70,reach*0.92,-0.13));
  float rimField=(d-wr)*0.45;
  float field=min(rimField,tongue);
  float aa=max(fwidth(field)*0.75,0.0008);
  float mask=(1.0-smoothstep(-aa,aa,field))*base;
  float wide=(1.0-smoothstep(0.004-aa,0.004+aa,field))*base;
  rGildHalo=max(wide-mask,0.0);
  float rim=(1.0-smoothstep(-aa,aa,rimField))*base;
  rGildVein=mask*(1.0-rim);
  // Broad, shallow foil relief instead of a raised rib on every stroke.
  rGildH=mask*(0.32+0.18*smoothstep(0.0,0.025,-field));
  rGildHR=rGildH;
  line=rgLine(field+0.002,0.0012)*base*0.28;
  return mask;
}
// наклон нормали по карте высот (как bumpMap в three.js)
vec3 roseBumpN(vec3 n, float h, float fd, vec3 p){
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1)*fd;
  vec3 g = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2);
  return normalize(abs(det)*n - g);
}
${GLSL_COMMON}
// базовый цвет: палитра теста дня 1 по всему цветку (как раньше, ориентация v исправлена: 0 — основание)
vec3 rosePetalColor(float u, float v){
  if (uHasPal < 0.5) return uType;
  float au = abs(u - 0.5)*2.0, vv = v, ti = uTi;
  vec4 q = uHeadInv * vec4(vRoseW, 1.0);
  float side = cos(atan(-q.z, q.x) - uColdDir);
  float rho = clamp(ti*(0.62 + 0.38*vv) + 0.12*vv + uAsym*side + uEdgeShift, 0.0, 1.0);
  vec3 outer = mix(uOuter, uOuter2, rsm(0.3, 1.0, au));
  vec3 pal = rho < uCoreSpan ? mix(uCore, uBody, rsm(0.0, uCoreSpan, rho)) : mix(uBody, outer, rsm(uCoreSpan, 0.95, rho));
  float edge = max(rsm(1.0 - 0.22*uRimW, 1.0, au), rsm(1.0 - 0.14*uRimW, 1.0, vv)) * rsm(0.15, 0.6, ti);
  pal = mix(pal, uRimC, 0.85*edge);
  if (abs(uHue) > 1e-6) { vec3 h = rgb2hsvP(pal); pal = hsv2rgbP(vec3(fract(h.x + uHue/360.0), h.y, h.z)); }
  float reach = max(rho, edge);
  float w = uStep < 1.0 ? rsm(1.0 - uStep*1.05, 1.0 - uStep*1.05 + 0.35, reach) : 1.0;
  return mix(uType, pal, w);
}
// свечение (LDF_Petal): прожилки, кромка, блёстки, кончик, сердце
vec3 rosePetalGlow(vec3 col, float u, float v, vec3 n, vec3 viewDir){
  float ti = uTi, w = abs(u - 0.5)*2.0;
  float px = (u - 0.5)*1.4;
  float th = atan(px, v + 0.06) + uVeinOff*0.6;
  float d = sqrt(px*px + v*v);
  float nzs = rFbm(vec2(u + uVeinOff, v)*1.6) - 0.5;
  float thw = th + sin(d*4.0 + th*3.0)*0.12 + nzs*0.22;
  float main_ = rLine(rVorEdge(vec2(thw*7.0, d*0.55 + uVeinOff*3.0), 0.7), 0.032);
  float br = rLine(rVorEdge(vec2(thw*15.0, d*0.75 + uVeinOff*3.0), 0.6), 0.03) * rmr(v, 0.12, 0.45, 0.0, 1.0)*0.75;
  float fine = rLine(rVorEdge(vec2(thw*31.0, d*1.5 + uVeinOff*3.0), 0.75), 0.028) * rmr(v, 0.3, 0.8, 0.0, 1.0)*0.4;
  float veins = max(max(main_, br), fine) * rml(v, 0.0, 1.0, 1.0, 0.35);
  vec3 vcol = mix(uVeinGold, uCoreE, rsm(0.0, 0.9, v));
  float lay = mix(0.6, 1.0, clamp(ti, 0.0, 1.0));                       // внутренние ряды (много слоёв) светятся слабее
  float facing = rmr(rFacing(n, viewDir, 0.3), 0.3, 0.95, 0.0, 1.0);
  float uvedge = max(rmr(w, 0.94, 1.0, 0.0, 1.0), rmr(v, 0.965, 1.0, 0.0, 1.0));
  float rim = max(uvedge*(0.35 + 0.65*facing), facing*0.25) * rmr(ti, 0.1, 0.6, 0.15, 1.0);   // кромка — от угла взгляда
  float sp = rSpark(vec2(u*1.5, v)*150.0*uSparkF, uSparkThr, 0.11, uTime) * rml(v, 0.0, 1.0, 0.35, 1.0);
  vec2 td = vec2((u - 0.5)*1.5, v - 0.985);
  float tip = rmr(length(td), 0.0, 0.035, 1.0, 0.0) * rmr(ti, 0.3, 0.8, 0.0, 1.0);
  float heart = rmr(v, 0.0, 0.35, 1.0, 0.0) * rml(ti, 0.0, 0.6, 1.0, 0.25) * (1.0 + 1.5*uOpen) * (1.0 + 0.12*sin(uTime*1.1));
  vec3 E = col*lay*kBody + vcol*veins*lay*kVein + uRimE*rim*kRim + uSparkC*sp*kSpark + uTipC*tip*kTip + uCoreE*heart*kHeart;
  // 11.10: «Обезоруживающее тепло» (тест дня 3) — янтарная кайма на просвет: светятся края и силуэт верхней части
  // наружных лепестков, как стекло против заката. Основание и сердцевина не подсвечиваются — остаются глубоким красным.
  // uWarmIn: rgb — цвет×сила, a — ступень 0..1 (ширина каймы растёт со ступенью)
  float ws = uWarmIn.a;
  if (ws > 0.0) {
    float bw = 0.05 + 0.1*ws;
    float eW = max(rmr(w, 1.0 - 1.4*bw, 1.0, 0.0, 1.0), rmr(v, 1.0 - bw, 1.0, 0.0, 1.0)); eW *= eW;
    float upper = rmr(v, 0.3, 0.85, 0.0, 1.0);
    float sil = (1.0 - facing)*upper;                                         // край, повёрнутый от зрителя, — свет «проходит» сквозь стекло
    float rows = rmr(ti, 0.25, 0.85, 0.12, 1.0);                              // внутренние ряды почти не светятся
    E += uWarmIn.rgb*(eW + 0.18*sil*sil)*rows*(0.85 + 0.15*sin(uTime*0.9));
  }
  return E*uGlow;
}`;

const LEAF_FRAG = /* glsl */`
uniform vec3 uBodyIn, uBodyOut, uWarmC, uLeafTint, uVeinA, uVeinB, uEdgeC, uSparkC, uTipC, uFresC, uWarmGlowC;
uniform float uTintF, uTime, uGlow, kBody, kVein, kMid, kTer, kEdge, kSpark, kTip, kFres, kWarm;
uniform float uDormantLeaf, uLeafWakeFromLowV;

varying vec2 vLeafG; uniform sampler2D uLeafTex; uniform float uLeafTexOn, uLeafBumpH, uLeafVeinK, uLeafVeinMid, uLeafRimK; uniform vec3 uLeafRimC; uniform vec2 uLeafShade;
vec4 rLeafT = vec4(0.0, 0.0, 0.5, 1.0);
uniform sampler2D uLeafMicroTex;
uniform float uLeafMicroOn;
float rLeafMicro = 0.0;
float roseMicroLuma(vec2 uv){ return dot(texture2D(uLeafMicroTex, uv).rgb, vec3(0.22, 0.66, 0.12)); }
vec3 roseBumpN(vec3 n, float h, float fd, vec3 p){
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1)*fd;
  vec3 g = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2);
  return normalize(abs(det)*n - g);
}
${GLSL_COMMON}
vec3 roseLeafBase(){
  float w = clamp(1.0 - vRoseZ.x, 0.0, 1.0), v = 1.0 - vRoseZ.y;
  vec3 body = mix(uBodyIn, uBodyOut, rsm(0.3, 1.0, w));
  float warm = rmr(v, 0.0, 0.42, 1.0, 0.0) * rmr(w, 0.0, 0.45, 1.0, 0.0);
  vec3 c = rColorBlend(mix(body, uWarmC, warm), uLeafTint, uTintF);
  return c*mix(1.0, mix(uLeafShade.x, uLeafShade.y, rLeafT.b), uLeafTexOn);   // 26.10: оттенок живого листа из текстуры
}
vec3 roseLeafGlow(vec3 base, vec3 n, vec3 viewDir){
  float w = clamp(1.0 - vRoseZ.x, 0.0, 1.0), v = 1.0 - vRoseZ.y, u = 0.5 + 0.5*w;
  float nzs = rFbm(vec2(w, v)*5.0) - 0.5;
  float mid = rLine(w, 0.016) * rml(v, 0.0, 1.0, 1.0, 0.5);
  float s_ = v - w*0.55 + w*w*0.25 + nzs*0.012;
  float fl = abs(fract(s_*7.0) - 0.5);
  float sec = rLine(fl, 0.022);
  float m1 = rmr(w, 0.02, 0.07, 0.0, 1.0)*rmr(w, 0.78, 0.94, 1.0, 0.0)*rmr(v, 0.03, 0.1, 0.0, 1.0)*rmr(v, 0.86, 0.97, 1.0, 0.0);
  sec *= m1*rml(w, 0.0, 0.9, 1.0, 0.5);
  float ter = rLine(rVorEdge(vec2(w + nzs*0.03, v*2.2)*16.0, 1.0), 0.02)*0.04;
  float warm = rmr(v, 0.0, 0.42, 1.0, 0.0) * rmr(w, 0.0, 0.45, 1.0, 0.0);
  float edge = rmr(w, 0.965, 1.0, 0.0, 1.0);
  vec3 vcol = mix(uVeinA, uVeinB, rmr(v, 0.0, 0.9, 0.0, 1.0));
  float spk = rSpark(vec2(u*0.6, v)*95.0, 0.93, 0.09, uTime);
  float tip = rmr(length(vec2((u - 0.5)*0.6, v - 0.99)), 0.0, 0.025, 1.0, 0.0);
  float fres = rmr(rFacing(n, viewDir, 0.3), 0.55, 1.0, 0.0, 1.0);
  float pk = 1.0 - uLeafTexOn;                                       // 26.10: с текстурой — жилки и край из фото, процедурные гаснут
  float tv = rLeafT.r*uLeafTexOn, trim = (1.0 - smoothstep(0.55, 0.95, rLeafT.a))*uLeafTexOn;
  vec3 E = base*kBody + vcol*((sec*kVein + mid*kMid + ter*kTer)*pk + tv*uLeafVeinK*mix(1.0, uLeafVeinMid, smoothstep(0.0, 0.2, abs(vLeafG.x - 0.5)))) + uEdgeC*edge*kEdge*pk + uLeafRimC*trim*uLeafRimK + uSparkC*spk*kSpark + uTipC*tip*kTip
         + uFresC*fres*kFres + uWarmGlowC*warm*kWarm;
  return E*uGlow;
}`;

const STEM_FRAG = /* glsl */`
uniform vec3 uShadow, uMid, uLit, uSil, uRimC, uLeafBody, uLeafTint, uPetWarm, uDewC;
uniform float uTintF, uGlow, kBody, kRim, kPetWarm, uSpan, uIsPetiole, uLitBand, kDew, uDewCell, uDewSize, uDewKeep, uTime;
${GLSL_COMMON}
float roseStemT(){ return uIsPetiole > 0.5 ? rmr(length(vRoseObj), 0.0, uSpan, 0.0, 1.0) : 0.0; }
vec3 roseStemBase(vec3 n, vec3 viewDir){
  // свет с одной стороны (как в LookDev: -X, к зрителю); в системе three.js: Blender x = x, Blender y = -z
  vec3 wn = normalize(vRoseWN);
  float side = rmr(0.9*wn.x + 0.2*wn.y, -0.2, 0.9, 0.0, 1.0);          // освещённая сторона — справа, как на референсе
  float edge = rFacing(n, viewDir, 0.35);
  vec3 c = mix(uShadow, uMid, rmr(edge, 0.0, 0.5, 1.0, 0.6));            // тело почти чёрное, к краям чуть светлее
  c = mix(c, uLit, rmr(side, uLitBand, 1.0, 0.0, 1.0)*rmr(edge, 0.25, 0.8, 0.0, 1.0));   // узкая оливковая полоса по краю
  c = mix(c, uSil, rmr(edge, 0.85, 1.0, 0.0, 0.6));
  float t = roseStemT();
  return mix(c, rColorBlend(uLeafBody, uLeafTint, uTintF), t);          // черешок: от стебля к телу листа
}
// росинки: одна точка на ячейку 3D-сетки по поверхности детали, каждая чуть мерцает
float roseDew(vec3 p){
  vec3 q = p/uDewCell, cl = floor(q); vec3 r = vec3(rHash22(cl.xy + cl.z*7.13), rHash22(cl.yz + cl.x*3.71).x);
  if (r.x > uDewKeep) return 0.0;
  vec3 pt = cl + 0.3 + 0.4*r; float d = length(q - pt);
  float s = 1.0 - smoothstep(0.0, uDewSize + fwidth(d), d);
  return s*(0.55 + 0.45*sin(uTime*(0.8 + 1.7*r.y) + r.z*30.0))*(0.5 + r.y);
}
vec3 roseStemGlow(vec3 col, vec3 n, vec3 viewDir){
  float t = roseStemT();
  float rim = rmr(rFacing(n, viewDir, 0.35), 0.62, 1.0, 0.0, 1.0) * (1.0 - t);
  float warm = uIsPetiole > 0.5 ? rmr(length(vRoseObj), 0.04, 0.3, 0.0, 1.0) : 0.0;   // золото у входа в лист — продолжение жилки
  float dew = roseDew(vRoseObj) * (1.0 - t);                    // на черешке к листу росинок меньше
  return (col*kBody + uRimC*rim*kRim + uPetWarm*warm*kPetWarm + uDewC*dew*kDew)*uGlow;
}`;


// 11.10: Страстность — мелкие волны по краю лепестка (вершины сдвигаются по нормали, уже после ключей формы — волна идёт и по отогнутому валику Нежности).
// Чем выше шаг, тем волн больше (uRufN0 → uRufN1 на лепесток) и они чуть глубже. uRufK — высота волны этого лепестка (размер лепестка × ряд: внутренние — меньше).
const RUF_GLSL = /* glsl */`
uniform float uRufKB; uniform float uRuf, uRufK, uRufPh, uRufN0, uRufN1, uRufDepth, uRufAsp, uRufBump, uRufCr, uRufV0, uRufV1, uLipH, uLipW;
float roseRufH(vec2 uv0){
  if (uRuf <= 0.0 || uRufK <= 0.0) return 0.0;
  float v = 1.0 - uv0.y, su = uv0.x - 0.5, au = abs(su)*2.0;
  float d = min(1.0 - au, (1.0 - v)*2.2);
  float t = clamp((uRuf - 0.2)/0.8, 0.0, 1.0);
  float x = clamp(1.0 - d/uRufDepth, 0.0, 1.0); float e = x*x*(3.0 - 2.0*x)*x;      // лепесток плавно изгибается к краю, а не «откусан» у самой кромки
  float base = smoothstep(uRufV0, uRufV1, v);
  float th = atan(su*2.0*uRufAsp, v + 0.06)/1.5708;
  float N = mix(uRufN0, uRufN1, t)*3.14159;
  float w = sin(th*N + uRufPh)*(0.8 + 0.2*sin(th*2.1 + uRufPh*0.7));                  // крупные мягкие волны
  float xc = clamp(1.0 - d/(uRufDepth*0.35), 0.0, 1.0);
  float c = uRufCr*t*xc*xc*sin(th*N*2.6 + uRufPh*1.9 + 0.7);                          // мелкая рябь у самой кромки — растёт со ступенью
  float corner = smoothstep(0.6, 0.95, au)*smoothstep(0.55, 0.9, v);                    // уголки лепестка (сходятся боковой и верхний край) — волна мягче, иначе кончик загибается «каплей»
  return uRufK*mix(0.75, 1.0, t)*base*(1.0 - 0.7*corner)*(e*w + c);
}
`;
// сила волн по ряду: внутренние лепестки бутона гладкие (там лепестки плотно прилегают друг к другу), к внешним — в полную силу
// с какой высоты лепестка начинаются волны: у внутренних — только у самой верхней кромки (ниже лепестки лежат вплотную)
// 28.10: насколько сомкнут бокал Нежности (0 — нет гена, 1 — шаг 1, к шагу 3 меньше): то же, что для uTeaA
function teaK(L, color) { const Tm = L.tea || ROSE_GLOW.tea, v = color.tea || 0; if (!(v > 0)) return 0; const u = Math.max(0, Math.min(1, (v - 0.3) / 0.7)), C3 = Tm.close || [1, 1, 1];
  return u < 0.5 ? C3[0] + (C3[1] - C3[0]) * u / 0.5 : C3[1] + (C3[2] - C3[1]) * (u - 0.5) / 0.5; }
export function roseRuffleV(ti, Rf) { const t = Math.min(1, Math.max(0, (ti - Rf.rowFrom) / (Rf.rowTo - Rf.rowFrom))); return [Rf.v0 + (Rf.v0In - Rf.v0) * (1 - t), Rf.v1 + (Rf.v1In - Rf.v1) * (1 - t)]; }
export function roseRuffleRow(ti, Rf, key) { const t = Math.min(1, Math.max(0, (ti - Rf.rowFrom) / (Rf.rowTo - Rf.rowFrom))); return (Rf.rowMin + (1 - Rf.rowMin) * t * t * (3 - 2 * t)) * ((Rf.k || {})[key] ?? 1); }   // k — поправка отдельных лепестков (подобрана по зазору)
export function roseRuffleH(u, v0, P) {   // то же на JS — для проверки пересечений (v0 — как в glTF: 1 − v)
  if (!(P.ruf > 0) || !(P.k > 0)) return 0;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cl = (x) => Math.min(1, Math.max(0, x));
  const v = 1 - v0, su = u - 0.5, au = Math.abs(su) * 2;
  const d = Math.min(1 - au, (1 - v) * 2.2);
  const t = cl((P.ruf - 0.2) / 0.8);
  const x = cl(1 - d / P.depth), e = x * x * (3 - 2 * x) * x;
  const base = sm(P.v0, P.v1, v);
  const th = Math.atan2(su * 2 * P.asp, v + 0.06) / 1.5708;
  const N = (P.n0 + (P.n1 - P.n0) * t) * 3.14159;
  const w = Math.sin(th * N + P.ph) * (0.8 + 0.2 * Math.sin(th * 2.1 + P.ph * 0.7));
  const xc = cl(1 - d / (P.depth * 0.35));
  const c = P.cr * t * xc * xc * Math.sin(th * N * 2.6 + P.ph * 1.9 + 0.7);
  const corner = sm(0.6, 0.95, au) * sm(0.55, 0.9, v);
  return P.k * (0.75 + 0.25 * t) * base * (1 - 0.7 * corner) * (e * w + c);
}

// 11.10: Романтичность — раскрытие бутона. Не поворот отдельных лепестков (они лежат вплотную и входят друг в друга),
// а одно плавное преобразование пространства всего бутона в системе головки (начало — основание бутона, y — ось):
// каждая точка поворачивается от оси вниз-наружу вокруг основания, расстояние до основания не меняется (лепестки не растягиваются).
// Угол от оси φ растёт на uBloom·sin(2φ) (больше всего — у средних рядов, около 45°) плюс uBloomO у наружных (φ > 50°): нижние лепестки отгибаются вниз.
// Преобразование взаимно однозначное (φ' растёт вместе с φ) — если лепестки не пересекались до него, не пересекаются и после.
const BLOOM_GLSL = /* glsl */`
uniform float uBloom, uBloomO, uTeaA, uTeaB, uTeaY, uTeaBelly, uTeaBY, uTeaBW; uniform mat4 uO2H, uH2O;
uniform float uBloomRigid, uRefl, uReflTi, uLiftO, uChaRoll, uSensW, uSensRoll, uPhiC, uPairCup, uPairCupOpen, uLowerCurl, uCupHandover, uPassionFold; uniform float uClose, uCloseL, uCloseTw, uCloseB, uSoftBud;
vec2 rSensUV = vec2(0.5, 0.0);   // 28.10: раскрытие без провиса (лепесток отклоняется целиком) и отгиб кромки наружных лепестков
float rReflTip = 0.0;
vec4 rPassionFold = vec4(0.0);
// отгиб кромки: полоса у края в верхней части лепестка (сильнее всего — у уголков, кончик заострён), только наружные ряды; растёт к внешнему лепестку — внешний отходит дальше нижнего
float roseReflT(vec2 uv0){ float v = 1.0 - uv0.y, au = abs(uv0.x - 0.5)*2.0; float d = min(1.0 - au, (1.0 - v)*2.2);
  float e = 1.0 - smoothstep(0.0, 0.34, d); float r = uRefl*smoothstep(0.78, 1.0, uReflTi)*smoothstep(0.42, 0.85, v)*e*e;
  float sd = smoothstep(0.45, 1.0, au); r += uChaRoll*sd*sd*smoothstep(0.4, 0.95, v);
  float sr = smoothstep(0.55, 1.0, v); r += uSensRoll*sr*sr*(0.6 + 0.4*(1.0 - au));   // 29.10: Чувственность — верх наружного лепестка мягко отгибается   // 29.10: Харизма — боковые края у вершины отворачиваются наружу, кончик выглядит острым
  return r; }
bool roseBloomOn(){ return uClose != 0.0 || uBloom != 0.0 || uBloomO != 0.0 || uTeaA != 0.0 || uTeaB != 0.0 || uTeaY != 1.0 || uTeaBelly != 0.0 || uRefl != 0.0 || uLiftO != 0.0 || uChaRoll != 0.0 || uSensW != 0.0 || uSensRoll != 0.0 || uPairCup != 0.0 || uLowerCurl != 0.0 || uCupHandover != 0.0 || uPassionFold != 0.0; }
// 30.10: профиль закрытого бутона (во сколько раз радиус на высоте yn 0…1): пухлое яйцо — шире всего на 0.4, округлая верхушка с маленьким кончиком
float roseBudProf(float yn, float B){ float s = sin(3.14159*clamp(0.16 + 0.78*yn, 0.0, 1.0)); return B*pow(max(s,0.0), 0.65)*(1.0 - 0.55*smoothstep(0.48, 1.0, yn)) + 0.12; }
vec3 roseBloomH(vec3 q){
  if (uSensW > 0.0) { float rh1 = length(q.xz); if (rh1 > 1e-6) { float az = atan(q.z, q.x); float dd = az - uPhiC; dd = dd - 6.2831853*floor((dd + 3.14159265)/6.2831853);
      float az2 = uPhiC + dd*(1.0 + uSensW*smoothstep(0.12, 0.85, 1.0 - rSensUV.y)); q.x = cos(az2)*rh1; q.z = sin(az2)*rh1; } }   // 29.10: Чувственность — наружный лепесток шире (к верху сильнее)
  rReflTip *= 1.0 - uClose;   // в закрытом бутоне кромки не отогнуты
  if (rReflTip > 0.0) { float rh0 = max(length(q.xz), 1e-6); q.xz += q.xz/rh0*rReflTip; q.y -= 0.5*rReflTip; }   // кромка отгибается наружу и чуть вниз
  { float teaKeep = 1.0-0.45*uSoftBud*uClose; float r0 = length(q.xz); q.xz *= 1.0/(1.0 + uTeaA*teaKeep*r0); q.y = q.y*mix(1.0,uTeaY,teaKeep) + uTeaB*teaKeep*r0*r0;
    float bl = smoothstep(0.0, uTeaBY, q.y)*(1.0 - 0.66*smoothstep(uTeaBY, uTeaBY + uTeaBW, q.y)); q.xz *= 1.0 + uTeaBelly*(1.0-0.45*uSoftBud*uClose)*bl; }   // выгиб у основания: каждый горизонтальный срез шире на свою долю — взаимно однозначно   // 28.10: Нежность — бокал: радиус монотонно сжимается, высота сдвигается функцией радиуса — преобразование взаимно однозначно
  float rr = length(q); float rh = length(q.xz); if (rr < 1e-6 || rh < 1e-7) return q;
  float ph = atan(rh, q.y);
  float m = min(ph, 1.5708); float so = clamp((ph - 0.87)/0.7, 0.0, 1.0);
  float ph2 = ph + uBloom*mix(sin(2.0*m), smoothstep(0.05, 0.7, ph)*(1.0 - 0.85*smoothstep(1.25, 2.1, ph)), uBloomRigid) + uBloomO*mix(so*so*(3.0 - 2.0*so), smoothstep(0.5, 1.0, ph)*(1.0 - 0.85*smoothstep(1.25, 2.1, ph)), uBloomRigid);   // uBloomRigid 1 — сдвиг угла почти одинаков вдоль лепестка: он отклоняется целиком, не провисает; поправки только растут с φ — взаимно однозначно
  ph2 -= uLiftO*smoothstep(1.3, 2.3, ph2);
  // The upper blade leads the opening; this flex vanishes at both endpoints.
  if (uClose > 0.0) { ph2 *= 1.0 - (0.72-0.025*uSoftBud)*uClose + 0.055*4.0*uClose*(1.0-uClose)*smoothstep(0.20,0.95,1.0-rSensUV.y); rr *= 1.0 - 0.06*uClose; }   // 30.10: анимация раскрытия — бутон закрыт: угол каждой точки от оси сжат (лепестки сложены к оси), взаимно однозначно
  float rClY = 1.0 + (0.06-0.11*uSoftBud)*uClose;   // закрытый бутон чуть вытянут
  // 28.10: нижние части наружных лепестков, ушедшие ниже горизонтали, приподняты — лепесток не висит тряпкой (наклон < 1 — взаимно однозначно)
  vec3 o = vec3(q.x/rh*sin(ph2)*rr, cos(ph2)*rr*rClY, q.z/rh*sin(ph2)*rr);
  if (uClose > 0.0) {   // 30.10: закрытый бутон — яйцо с острой верхушкой (радиус — функция высоты) и закрутка спиралью к верхушке (поворот — функция высоты): взаимно однозначно
    float yn = clamp(o.y/max(uCloseL, 1e-3), 0.0, 1.0);
    float softS = sin(3.14159*clamp(0.16+0.78*yn,0.0,1.0));
    float softProf = uCloseB*pow(max(softS,0.0),0.60)*(1.0-0.45*smoothstep(0.56,1.0,yn))+0.13;
    float prof = mix(1.0, mix(roseBudProf(yn,uCloseB),softProf,uSoftBud), uClose);   // пухлое яйцо, верх округлый
    float a = uClose*uCloseTw*smoothstep(0.10,0.95,yn), ca = cos(a), sa = sin(a);
    o.xz = vec2(ca*o.x - sa*o.z, sa*o.x + ca*o.z)*prof;
    // Small smooth asymmetry across the whole bud, without displacing petal roots.
    float softC = uSoftBud*uClose*uClose;
    float az = atan(o.z,o.x);
    o.xz *= 1.0 + 0.025*softC*sin(az+0.7)*smoothstep(0.10,0.65,yn);
    o.y -= 0.025*softC*uCloseL*smoothstep(0.55,1.0,yn)*(0.5+0.5*sin(az*2.0+0.4));
  }
  float cup = uPairCup*uPairCupOpen;
  if (cup > 0.0) {
    float outer = max(0.0, length(o.xz) - 0.42);
    o.y += cup*(0.26*outer*outer + 0.24*max(0.0, o.y - 0.04));
    o.xz /= 1.0 + 0.10*cup*outer;
  }
  float curl = uLowerCurl*uPairCupOpen;
  if (curl > 0.0) {
    float radius = length(o.xz);
    float edge = curl*smoothstep(0.70, 1.04, radius);
    o.y += 0.13*edge*(1.0 - smoothstep(0.22, 0.55, o.y));
    o.xz *= 1.0 - 0.045*edge/max(radius, 0.70);
  }
  float handover = uCupHandover*smoothstep(0.60, 1.0, uPairCupOpen);
  if (handover > 0.0) {
    float outer = max(0.0, length(o.xz) - 0.28);
    o.y += 0.12*handover*outer*outer;
    o.xz /= 1.0 + 0.28*handover*outer;
  }
  if (uPassionFold > 0.0) {
    float blade = smoothstep(0.61, 1.0, 1.0 - rSensUV.y);
    float across = 1.0 - clamp(2.0*abs(rSensUV.x - 0.5), 0.0, 1.0);
    float fold = uPassionFold*smoothstep(0.86, 1.0, uPairCupOpen)*blade*(0.72 + 0.28*across);
    rPassionFold = vec4(0.045*o.x, -0.28, 0.045*o.z, fold);
    o.xz *= 1.0 + 0.045*fold;
    o.y -= 0.28*fold;
  }
  return o;
}
vec3 roseBloomP(vec3 p){ if (!roseBloomOn()) return p; return (uH2O*vec4(roseBloomH((uO2H*vec4(p, 1.0)).xyz), 1.0)).xyz; }
vec3 roseBloomN(vec3 p, vec3 n){
  if (!roseBloomOn()) return n;
  vec3 a = abs(n.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 t1 = normalize(cross(n, a)), t2 = cross(n, t1); float e = 0.002;
  vec3 p0 = roseBloomP(p), p1 = roseBloomP(p + t1*e), p2 = roseBloomP(p + t2*e);
  vec3 m = cross(p1 - p0, p2 - p0); return dot(m, n) < 0.0 ? -normalize(m) : normalize(m);
}
`;
const FOLD_VARYING = 'varying vec4 vRoseFoldData;\n';
const FOLD_NORMAL_GLSL = /* glsl */`
uniform float uPassionFold;
vec3 roseFoldNormal(vec3 smoothNormal) {
  if (uPassionFold <= 0.0) return smoothNormal;
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec2 gradient = vec2(dFdx(vRoseFoldData.w), dFdy(vRoseFoldData.w));
  if (dot(gradient, gradient) < 1e-12) return smoothNormal;
  // The vertex normal already accounts for a constant fold strength. Add the
  // missing UV gradient by rotating it between the two surface tangent frames.
  vec3 from = cross(dx - vRoseFoldData.xyz*gradient.x, dy - vRoseFoldData.xyz*gradient.y);
  vec3 to = cross(dx, dy);
  if (min(dot(from, from), dot(to, to)) < 1e-14) return smoothNormal;
  from = normalize(from);
  to = normalize(to);
  float turn = 1.0 + dot(from, to);
  if (turn < 1e-4) return smoothNormal;
  vec3 axis = cross(from, to);
  vec3 tangent = cross(axis, smoothNormal);
  return normalize(smoothNormal + tangent + cross(axis, tangent)/turn);
}
`;
export function roseReflTipJS(u, v0, U) {   // то же, что roseReflT в шейдере (u, v0 — uv как в glTF)
  const k = U?.uRefl?.value || 0, cr = U?.uChaRoll?.value || 0; if (!(k > 0) && !(cr > 0) && !(U?.uSensRoll?.value > 0)) return 0; const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const v = 1 - v0, au = Math.abs(u - 0.5) * 2, d = Math.min(1 - au, (1 - v) * 2.2), e = 1 - sm(0, 0.34, d), sd = sm(0.45, 1, au);
  const sr = sm(0.55, 1, v); return k * sm(0.78, 1, U.uReflTi?.value || 0) * sm(0.42, 0.85, v) * e * e + cr * sd * sd * sm(0.4, 0.95, v) + (U.uSensRoll?.value || 0) * sr * sr * (0.6 + 0.4 * (1 - au)); }
const smoothStep = (a, b, value = 0) => {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const passionFoldPetals = { b15: 0.53, b17: 0.70, b19: 1 };

export function rosePassionFold(u, v, strength, open) {
  if (!(strength > 0)) return 0;
  const across = 1 - Math.min(1, 2 * Math.abs(u - 0.5));
  return strength * smoothStep(0.86, 1, open) * smoothStep(0.61, 1, v) * (0.72 + 0.28 * across);
}

// Tenderness in the first slot keeps the rounded bud with every partner.
export function roseSoftBudStrength(color) {
  const tenderness=smoothStep(0,0.15,color.tea);
  const originalPair=smoothStep(0,0.15,color.sens)*(1-smoothStep(0,0.01,color.pomp));
  return tenderness*Math.max(color.firstBud==='reflex'?1:0,originalPair);
}

// Shared head-space profile, with a monotonic radius and height at each radius.
// The curl starts beyond the petal bases and fades out toward the upper rows.
export function rosePairCupProfile(radius, height, strength, curl = 0, handover = 0) {
  const outer = Math.max(0, radius - 0.42);
  let scale = 1 / (1 + 0.10 * strength * outer);
  height += strength * (0.26 * outer * outer + 0.24 * Math.max(0, height - 0.04));
  if (curl > 0) {
    const cupRadius = radius * scale;
    const edge = curl * smoothStep(0.70, 1.04, cupRadius);
    height += 0.13 * edge * (1 - smoothStep(0.22, 0.55, height));
    scale *= 1 - 0.045 * edge / Math.max(cupRadius, 0.70);
  }
  if (handover > 0) {
    const rim = Math.max(0, radius * scale - 0.28);
    height += 0.12 * handover * rim * rim;
    scale /= 1 + 0.28 * handover * rim;
  }
  return [scale, height];
}

export function roseBloomH(q, B) {   // то же на JS (q — [x,y,z] в системе головки; B — { w — угол середины, рад; o — отгиб наружных, рад; a, b, y — бокал Нежности })
  if (B.sensW > 0) { const rh1 = Math.hypot(q[0], q[2]); if (rh1 > 1e-6) { const az = Math.atan2(q[2], q[0]); let dd = az - B.phc; dd -= 2 * Math.PI * Math.floor((dd + Math.PI) / (2 * Math.PI)); const t = Math.min(1, Math.max(0, ((B.v ?? 0) - 0.12) / 0.73)), az2 = B.phc + dd * (1 + B.sensW * t * t * (3 - 2 * t)); q = [Math.cos(az2) * rh1, q[1], Math.sin(az2) * rh1]; } }
  if (B.tip > 0) { const rh0 = Math.max(Math.hypot(q[0], q[2]), 1e-6); q = [q[0] + q[0] / rh0 * B.tip, q[1] - 0.5 * B.tip, q[2] + q[2] / rh0 * B.tip]; }   // 28.10: отгиб кромки (как rReflTip в шейдере)
  { const r0 = Math.hypot(q[0], q[2]), k = 1 / (1 + (B.a || 0) * r0); q = [q[0] * k, q[1] * (B.y ?? 1) + (B.b || 0) * r0 * r0, q[2] * k];
    const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const bl = (B.belly || 0) * ss(0, B.by ?? 0.24, q[1]) * (1 - 0.66 * ss(B.by ?? 0.24, (B.by ?? 0.24) + (B.bw ?? 0.35), q[1])); q = [q[0] * (1 + bl), q[1], q[2] * (1 + bl)]; }   // Нежность — бокал и выгиб у основания
  if (!(B.w > 0 || B.lift > 0 || B.o > 0 || B.pairCup > 0 || B.lowerCurl > 0 || B.cupHandover > 0 || B.passionFold > 0)) return q;
  const rr = Math.hypot(q[0], q[1], q[2]), rh = Math.hypot(q[0], q[2]); if (rr < 1e-6 || rh < 1e-7) return q;
  const ph = Math.atan2(rh, q[1]);
  const m = Math.min(ph, 1.5708), so = Math.min(1, Math.max(0, (ph - 0.87) / 0.7));
  const ss2 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, rg = B.rigid || 0;
  const ph2 = ph + (B.w || 0) * (Math.sin(2 * m) * (1 - rg) + ss2(0.05, 0.7, ph) * (1 - 0.85 * ss2(1.25, 2.1, ph)) * rg) + (B.o || 0) * (so * so * (3 - 2 * so) * (1 - rg) + ss2(0.5, 1.0, ph) * (1 - 0.85 * ss2(1.25, 2.1, ph)) * rg);
  const ph3 = ph2 - (B.lift || 0) * ss2(1.3, 2.3, ph2);
  const radius = Math.sin(ph3) * rr;
  const [scale, height] = rosePairCupProfile(radius, Math.cos(ph3) * rr, B.pairCup || 0, B.lowerCurl || 0, B.cupHandover || 0);
  const fold = rosePassionFold(B.u ?? 0.5, B.v ?? 0, B.passionFold, 1);
  const outward = 1 + 0.045 * fold;
  return [q[0] / rh * radius * scale * outward, height - 0.28 * fold, q[2] / rh * radius * scale * outward];
}

// 4 — тонкая вторичная сеть между жилками, 5 — черта гена. Координаты листа: su −1…1 поперёк (по uv), v 0…1 от черешка к кончику;
// X — поперёк в долях длины листа (по ширине листа на этой высоте), чтобы углы жилок были как на живом листе.
// 30.10: анимация раскрытия — чашелистики обнимают закрытый бутон (свёртка к оси головки, как у лепестков)
const SEPAL_GLSL = SEPAL_CLOSE_GLSL;
// 31.10: крепление под бутоном — не конус, а округлая чашечка, которая обнимает основание бутона (только основной стебель, в системе головки)
const CUP_GLSL = /* glsl */`
uniform float uCup,uCalyxLift,uCalyxRootY,uCalyxRootR,uNeckReady,uStemCupBase; uniform vec4 uStemJoin,uStemTop; uniform vec3 uStemJoinSlope; uniform mat4 uO2H, uH2O;
attribute float aCalyxPart,aNeckTrunk;
float roseCupOld(float y){ return y < -0.2 ? 0.06 : y < -0.1 ? mix(0.07, 0.2, (y + 0.2)/0.1) : y < -0.05 ? mix(0.2, 0.21, (y + 0.1)/0.05) : y < 0.05 ? mix(0.21, 0.13, (y + 0.05)/0.1) : 0.13; }
vec3 roseCup(vec3 p){
 vec3 q=(uO2H*vec4(p,1.0)).xyz;float y=q.y,rh=length(q.xz);
 if(uNeckReady>.5){
  float root=uCalyxRootY+uCalyxLift;
  if(aCalyxPart<.5){
   if(aNeckTrunk>.5 && y>uStemJoin.w){
    float t=clamp((y-uStemJoin.w)/max(uStemTop.w-uStemJoin.w,.04),0.,1.),s=t*t*t*(t*(t*6.-15.)+10.);
    vec2 originalCenter=mix(uStemJoin.xy,uStemTop.xy,t),radial=q.xz-originalCenter;
    float r=length(radial);radial*=mix(1.,.026/max(r,.0001),s*smoothstep(.002,.006,r));
    q.xz=(1.-s)*originalCenter+radial;q.y=y+(root-.10-uStemTop.w)*s;
    return (uH2O*vec4(q,1.)).xyz;
   }
   return p;
  }
  float cupHeight=clamp(1.6*uCalyxRootR,.12,.18);
  float along=clamp((y-uStemCupBase)/max(uCalyxRootY-uStemCupBase,.06),0.,1.);
  float h=y>uCalyxRootY?root+(y-uCalyxRootY):mix(root-cupHeight,root,along);
  float t=clamp((h-root+cupHeight)/cupHeight,0.,1.),s=t*t*t*(t*(t*6.-15.)+10.);
  float radius=mix(.026,.95*uCalyxRootR,s);
  vec2 radial=q.xz*mix(1.,radius/max(rh,.00001),smoothstep(.0005,.006,rh));
  q=vec3(radial.x,h,radial.y);return (uH2O*vec4(q,1.)).xyz;
 }
 if(y<-.3||y>.12||rh>.34)return p;
 float t=clamp((y+.27)/.34,0.,1.),rn=.05+.05*pow(sin(1.5708*t),.75),w=smoothstep(-.3,-.24,y)*uCup;
 q.xz*=mix(1.,rn/max(roseCupOld(y),.04),w);q.y+=.06*t*t*w;return (uH2O*vec4(q,1.)).xyz;
}
vec3 roseCupNormal(vec3 p,vec3 n){
  vec3 a=abs(n.x)<0.9?vec3(1.,0.,0.):vec3(0.,1.,0.);
  vec3 t1=normalize(cross(n,a)),t2=cross(n,t1),p0=roseCup(p);
  vec3 m=cross(roseCup(p+t1*.001)-p0,roseCup(p+t2*.001)-p0);
  if(dot(m,m)<1e-14)return n;
  return dot(m,n)<0.0?-normalize(m):normalize(m);
}
`;

const VERT_HEAD = 'varying vec2 vRoseUV;\nvarying vec2 vRoseZ;\nvarying vec3 vRoseW;\nvarying vec3 vRoseWN;\nvarying vec3 vRoseObj;\n';
// поле ветра в системе розы (Y вверх): основание стебля y ≈ −3, верх бутона y ≈ +1.3
const WIND_GLSL = /* glsl */`
uniform float uTime; uniform mat4 uRoseInv; uniform vec4 uWind;   // x — качание верхушки, y — угол дрожи листьев (рад), z — темп, w — вкл
uniform vec3 uBend;   // x сила, y высота земли, z высота под бутоном
uniform float uWindMode, uWindSeed, uVerWind;   // режим детали: 0 — гнётся по высоте (стебель), 1 — головка целиком, 2 — лист целиком; сид ритма
uniform vec3 uHeadPivot;              // опора головки (основание бутона) в системе розы
uniform vec3 uWaterRotation, uWaterPivot;
uniform vec3 uAnc;                    // 27.10: точка крепления детали к стеблю (в системе детали); у сложных листьев — начало веточки
uniform vec2 uBendS;   // 11.10: S-изгиб стебля (как на референсе): x — сила, y — наклон S в сторону (знак)
// внизу стебель уходит в одну сторону, выше — плавно возвращается, головка остаётся над основанием. Сдвиг только по горизонтали
// и зависит только от высоты — взаимно однозначно, поэтому новых касаний между деталями не даёт.
vec3 roseBend(vec3 p){ float h = clamp((p.y - uBend.y)/(uBend.z - uBend.y), 0.0, 1.0);
  return vec3(uBend.x*sin(3.14159265*h) + uBendS.x*sin(6.2831853*h)*(1.0 - 0.45*h), 0.0, 0.0); }
// лёгкий ветер: медленная огибающая 0.55..1 без резких порывов (та же у травы)
float roseGust(float t){ return 0.78 + 0.14*sin(t*0.29) + 0.08*sin(t*0.71 + 1.7); }
// качание стебля: сдвиг верхушки ~h² (упругий прут), неровное — три несоизмеримые частоты 0.3–0.9 Гц
float roseOsc(float t, float ph){ return 0.55*sin(t*2.1 + ph) + 0.3*sin(t*3.4 + 1.3*ph + 0.7) + 0.15*sin(t*5.6 + 2.1*ph + 1.9); }
vec3 roseSway(float y, float t){
  float h = clamp((y + 2.6)/3.9, 0.0, 1.0), g = roseGust(t), k = uWind.x*g*h*h;
  return vec3(k*(0.25 + roseOsc(t, 0.0)), 0.0, 0.6*k*roseOsc(t*0.93, 2.4));
}
// наклон стебля на высоте y (производная сдвига) как малый поворот: ω × r даёт сдвиг точки детали
vec3 roseSlope(float y, float t){
  float h = clamp((y + 2.6)/3.9, 0.0, 1.0), g = roseGust(t), k = uWind.x*g*2.0*h/3.9;
  float sx = k*(0.25 + roseOsc(t, 0.0)), sz = 0.6*k*roseOsc(t*0.93, 2.4);
  return vec3(sz, 0.0, -sx);
}`;
// деталь двигается как твёрдое тело (поворот + сдвиг вокруг своей опоры) — без «желе»:
//   стебель гнётся по высоте; головка (лепестки, сердцевина, золото Харизмы) наклоняется целиком вместе с верхушкой стебля,
//   лепесток чуть подрагивает целиком вокруг своего основания; лист с черешком качается целиком вокруг места крепления к стеблю.
const WIND_APPLY = `{ vec3 waterDelta = cross(uWaterRotation, transformed - uWaterPivot); mat4 toRose = uRoseInv*modelMatrix; mat3 R3 = mat3(toRose);
  vec3 pr = (toRose*vec4(transformed, 1.0)).xyz, anc = (toRose*vec4(uAnc, 1.0)).xyz;
  float t = uTime*uWind.z, g = roseGust(t), ph = uWindSeed*6.2832; vec3 d;
  if (uWindMode < 0.5) d = roseSway(pr.y, t);
  else {
    vec3 piv = uWindMode < 1.5 ? uHeadPivot : anc;
    vec3 w = roseSlope(piv.y, t);
    vec3 ax = normalize(R3*vec3(1.0, 0.0, 0.0)), side = normalize(cross(ax, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
    if (uWindMode > 1.5) {   // лист: кручение вокруг своей оси и кивок, свой ритм ~0.8–1.8 Гц, мягко
      float tw = 0.6*sin(t*5.3 + ph) + 0.4*sin(t*8.9 + 2.3*ph);
      float nod = 0.6*sin(t*4.1 + 1.7*ph) + 0.4*sin(t*7.4 + 0.7*ph);
      float leafGain = 1.0;
      if (uVerWind > 0.5) {
        // Same layered breeze rhythm as Care/Magnetism, softened for broad Fidelity blades.
        // Matching leaf/petiole seeds and root pivots keep the attachment continuous.
        float rate = 0.94 + 0.12*uWindSeed;
        tw = 0.68*sin(t*3.8*rate + ph) + 0.22*sin(t*6.2*rate + 2.3*ph) + 0.10*sin(t*1.15 + ph);
        nod = 0.70*sin(t*2.9*rate + 1.7*ph) + 0.20*sin(t*5.1*rate + 0.7*ph) + 0.10*sin(t*0.92 + ph);
        leafGain = 1.38;
      }
      w += leafGain*uWind.y*g*(tw*ax + 0.7*nod*side);
      d = roseSway(piv.y, t) + cross(w, pr - piv);
    } else {                 // головка целиком + еле заметная дрожь лепестка вокруг своего основания
      d = roseSway(piv.y, t) + cross(w, pr - piv);
      vec3 wp = uWind.y*0.025*g*vec3(sin(t*6.1 + ph), 0.0, sin(t*7.7 + 1.9*ph));   // 06.10: дрожь лепестка в 5 раз слабее (было 0.12) — лепестки не отходят друг от друга
      d += cross(wp, pr - anc);
    }
  }
  transformed += inverse(R3)*(d*uWind.w + roseBend(uWindMode > 1.5 ? anc : pr)) + waterDelta; }   // 11.10: лист и черешок сдвигаются целиком — как точка крепления на стебле (не перекашиваются)
`;
// только ветер (золото Харизмы и прочие детали из glb): материал остаётся своим
function patchWind(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.roseU);
    sh.vertexShader = WIND_GLSL + '\n' + sh.vertexShader.replace('#include <project_vertex>', WIND_APPLY + '#include <project_vertex>');
  };
  mat.customProgramCacheKey = () => 'rose3-wind';
  mat.needsUpdate = true;
}
// Харизма — золотая лоза: ветер + рост. uv.x — место вдоль лозы (0 у земли), 1 − uv.y — радиус трубки (glTF переворачивает V).
// Всё, что дальше uVineGrow, не рисуется; перед фронтом трубка сужается к кончику, а сам кончик светится.
const VINE_HEAD = 'uniform float uVineGrow; uniform vec3 uVineGlowC; uniform float uVineGlow;\nvarying float vVineT;\n';
function patchVine(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.roseU);
    sh.vertexShader = VINE_HEAD + WIND_GLSL + '\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVineT = uv.x;')
      .replace('#include <project_vertex>', `{ float tp = smoothstep(uVineGrow, uVineGrow - 0.03, uv.x);
          transformed -= normalize(objectNormal)*(1.0 - uv.y)*0.92*(1.0 - tp); }\n` + WIND_APPLY + '#include <project_vertex>');
    sh.fragmentShader = VINE_HEAD + sh.fragmentShader
      .replace('void main() {', 'void main() {\n  if (vVineT > uVineGrow) discard;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uVineGlowC*uVineGlow*(0.18 + 2.2*smoothstep(uVineGrow - 0.05, uVineGrow, vVineT));`);
  };
  mat.customProgramCacheKey = () => 'rose3-vine';
  mat.needsUpdate = true;
}
const WAKE_GLSL = /* glsl */`
uniform float uRoseWakeStart;
vec2 roseWake(float time, float along, float dormant) {
  float progress = uRoseWakeStart < 0.0 ? 2.0 : (time-uRoseWakeStart)/1.4;
  float wakeWindow = step(0.,progress)*(1.-step(1.,progress));
  float edge = mix(-.19,1.19,clamp(progress,0.,1.))-clamp(along,0.,1.);
  float sleeping = max(dormant,wakeWindow*(1.-smoothstep(-.15,.15,edge)));
  float sweep = wakeWindow*(1.-smoothstep(.02,.14,abs(edge)));
  return vec2(sleeping,sweep);
}
float roseWakeLight(float sweep, vec3 normal, vec3 viewDir) {
  float grazing = 1.-abs(dot(normal,viewDir));
  return sweep*(.045+.115*grazing*grazing);
}
`;

function patch(mat, frag, kind) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.roseU);
    sh.vertexShader = VERT_HEAD + WIND_GLSL + (kind === 'petal' ? 'attribute float rufS;\n' + FOLD_VARYING + RUF_GLSL + BLOOM_GLSL : '') + '\nattribute vec2 zones;\n' + (kind === 'leaf' ? 'attribute vec2 leafg;\nvarying vec2 vLeafG;\n' + SEPAL_GLSL : '') + (kind === 'stem' ? CUP_GLSL : '') + '\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoseUV = uv;\nvRoseZ = zones;\nvRoseObj = transformed;' + (kind === 'leaf' ? '\nvLeafG = leafg;' : kind === 'petal' ? '\nvRoseFoldData = vec4(0.0);' : ''))
      .replace('#include <defaultnormal_vertex>', 'objectNormal = normalize(objectNormal + cross(uWaterRotation, objectNormal));\n#include <defaultnormal_vertex>\nvRoseWN = normalize((modelMatrix*vec4(objectNormal, 0.0)).xyz);')
      .replace('#include <fog_vertex>', (kind === 'stem' ? '#ifndef FLAT_SHADED\n if(uCup>0.0 && uNeckReady>0.5){vec3 cn=roseCupNormal(rCupP0,objectNormal);vNormal=normalize(normalMatrix*cn);vRoseWN=normalize((modelMatrix*vec4(cn,0.)).xyz); }\n#endif\n' : '') + (kind === 'leaf' ? '#ifndef FLAT_SHADED\n if(uCloseS>0.0){ vec3 sn=roseSepalNormal(position,objectNormal);vNormal=normalize(normalMatrix*sn);vRoseWN=normalize((modelMatrix*vec4(sn,0.)).xyz); }\n#endif\n' : '') + (kind === 'petal' ? '#ifndef FLAT_SHADED\n if (roseBloomOn()) { vec3 bn = roseBloomN(rP0, objectNormal); vNormal = normalize(normalMatrix*bn); vRoseWN = normalize((modelMatrix*vec4(bn, 0.0)).xyz); }\n#endif\n' : '') + '#include <fog_vertex>')

      .replace('#include <project_vertex>', (kind === 'leaf' ? 'if (uCloseS > 0.0) transformed = roseSepalClose(transformed);\n' : '') + (kind === 'stem' ? 'vec3 rCupP0=transformed; if (uCup > 0.0) transformed = roseCup(transformed);\n' : '') + (kind === 'petal' ? `vec3 rP0 = transformed; rReflTip = roseReflT(uv); rSensUV = uv;
        transformed += normalize(objectNormal)*rufS*roseRufH(uv);
        transformed = roseBloomP(transformed);
        vec3 foldAxis = mat3(uH2O)*rPassionFold.xyz;
        foldAxis += cross(uWaterRotation, foldAxis);
        vRoseFoldData = vec4(mat3(modelViewMatrix)*foldAxis, rPassionFold.w);\n` : '') + WIND_APPLY + '#include <project_vertex>\nvRoseW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let fs = 'uniform float uWaterWet;\n' + sh.fragmentShader;
    if (kind === 'petal') {
      fs = 'uniform float uDormantBudColor, uPetalGloss;\n' + fs;
      fs = fs.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        #ifndef FLAT_SHADED
          normal = roseFoldNormal(normal);
          nonPerturbedNormal = normal;
        #endif
      `);
      fs = fs.replace('#include <lights_physical_fragment>', `
        vec2 budWake = roseWake(uTime,1.-vRoseUV.y,uDormantBudColor);
        // Feather the finish into the rest of each petal with the bend itself.
        float foldSurface = smoothstep(0.008, 0.18, vRoseFoldData.w);
        diffuseColor.rgb *= mix(1., .40, budWake.x)*mix(1.0, 0.82, foldSurface);
        totalEmissiveRadiance *= mix(1., .58, budWake.x)*mix(1.0, 0.88, foldSurface);
        roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.36), foldSurface);
        #include <lights_physical_fragment>
      `);
      fs = fs.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float budGloss = uPetalGloss*(1.+.32*budWake.y);
        float petalGloss = budGloss*mix(1.0, 0.50, foldSurface);
        reflectedLight.directSpecular *= petalGloss;
        reflectedLight.indirectSpecular *= petalGloss;
        #ifdef USE_CLEARCOAT
          float coatGloss = budGloss*mix(1.0, 0.32, foldSurface);
          clearcoatSpecularDirect *= coatGloss;
          clearcoatSpecularIndirect *= coatGloss;
        #endif
        if (budWake.y > 0.) totalEmissiveRadiance += vec3(.77,.64,.68)*roseWakeLight(budWake.y,normal,normalize(vViewPosition));
      `);
    } else if (kind === 'leaf') {
      fs = fs.replace('#include <lights_physical_fragment>', `
        float alongLeaf = mix(1.-vRoseZ.y,vRoseZ.y,uLeafWakeFromLowV);
        vec2 leafWake = roseWake(uTime,alongLeaf,uDormantLeaf);
        float leafSleep = leafWake.x, leafSweep = leafWake.y;
        diffuseColor.rgb *= mix(1.,.72,leafSleep);
        totalEmissiveRadiance *= mix(1.,.76,leafSleep);
        roughnessFactor = mix(roughnessFactor,max(roughnessFactor,.29),leafSleep);
        #include <lights_physical_fragment>
      `).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float leafGloss = mix(1.,.60,leafSleep)*(1.+.32*leafSweep);
        reflectedLight.directSpecular *= leafGloss;
        reflectedLight.indirectSpecular *= leafGloss;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect *= leafGloss;
          clearcoatSpecularIndirect *= leafGloss;
        #endif
        if (leafSweep > 0.) totalEmissiveRadiance += vec3(.44,.69,.66)*roseWakeLight(leafSweep,normal,normalize(vViewPosition));
      `);
    }
    fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= 1.0 - 0.18*uWaterWet;');
    // базовый цвет считается после normal_fragment_begin (там уже есть normal), поэтому тут — переменная, а цвет — ниже
    fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + {
      petal: `{ if (uPetTexOn > 0.5) { rPetT = texture2D(uPetTex, vRoseUV);   // 26.10: рельеф прожилок — блики лака идут по нему
                 float ps = length(dFdx(vViewPosition)) + length(dFdy(vViewPosition)); ps /= max(length(dFdx(vRoseObj)) + length(dFdy(vRoseObj)), 1e-7);
                 vec2 pw = fwidth(vRoseUV); float pk = 1.0 - smoothstep(0.003, 0.012, max(pw.x, pw.y));   // мелко на экране — рельеф гаснет
                 normal = roseBumpN(normal, rPetT.g*uPetBumpH*ps*pk, faceDirection, -vViewPosition);
                 #ifdef USE_CLEARCOAT
                   clearcoatNormal = roseBumpN(clearcoatNormal, rPetT.g*uPetBumpH*ps*pk, faceDirection, -vViewPosition);
                 #endif
               } }
             { float lipH = 0.0;
               if (uLipH > 0.0 && uRufK >= 0.0) {                                   // толщина: скруглённая кромка лепестка ловит блик, как у живого
                 float lv = 1.0 - vRoseUV.y, ld = min(1.0 - abs(vRoseUV.x - 0.5)*2.0, (1.0 - lv)*2.2);
                 float lx = clamp(ld/uLipW, 0.0, 1.0); lipH = uLipH*sqrt(max(0.0, 1.0 - lx*lx))*smoothstep(0.08, 0.3, lv);
               }
               if ((uRuf > 0.0 && uRufK > 0.0) || lipH > 0.0) {                    // Страстность: волны по краю — наклон нормали
                 float rufS = length(dFdx(vViewPosition)) + length(dFdy(vViewPosition)); rufS /= max(length(dFdx(vRoseObj)) + length(dFdy(vRoseObj)), 1e-7);   // объект → вид
                 // освещение волн — по uRufKB: у внутренних лепестков волна видна в бликах, хотя сдвиг почти нулевой (им некуда двигаться)
                 float rh = (roseRufH(vRoseUV)*(uRufKB/max(uRufK, 1e-6))*uRufBump + lipH)*rufS; normal = roseBumpN(normal, rh, faceDirection, -vViewPosition);
                 #ifdef USE_CLEARCOAT
                   clearcoatNormal = roseBumpN(clearcoatNormal, rh, faceDirection, -vViewPosition);
                 #endif
               } }
             { float ru = vRoseUV.x, rv = (1.0 - vRoseUV.y)/rPointH; vec3 vd = normalize(vViewPosition);   // 29.10: цвет и кромка — по новому контуру
               vec3 pc = rosePetalColor(ru, rv)*mix(1.0, mix(uPetShade.x, uPetShade.y, rPetT.b), uPetTexOn);
               if (uChaPaleK > 0.0) { float au2 = abs(ru - 0.5)*2.0; float ed = max(smoothstep(0.5, 0.98, au2), smoothstep(0.62, 0.98, rv)); pc = mix(pc, uChaPale, uChaPaleK*(1.0 - ed)*smoothstep(0.08, 0.45, rv)); }   // 29.10: Харизма — светлая середина, рубиновая кромка (референс)
               if (uPompPale > 0.0) pc = mix(pc, vec3(1.0, 0.72, 0.76)*max(max(pc.r, pc.g), pc.b), uPompPale*smoothstep(0.15, 0.95, rv)); else if (uPompPale < 0.0) pc *= 1.0 + uPompPale*(1.0 - smoothstep(0.2, 1.0, rv));   // 29.10: чаша помпона светлеет к краю, начинка темнее у основания
               if (uPetTone > 0.0) { float tn = rFbm(vRoseObj.xz*2.2 + vRoseObj.y*1.3) - 0.5; pc *= 1.0 + uPetTone*tn*2.0; pc *= mix(0.78, 1.0, smoothstep(0.0, 0.45, rv)); }   // 28.10: помпон — неровный тон и тень у основания
               diffuseColor.rgb = pc*uDarken;
               totalEmissiveRadiance += rosePetalGlow(pc, ru, rv, normal, vd) + pc*rPetT.r*uPetVeinK*uPetTexOn*uGlow;
               if (uTransl > 0.0) { float rTV = clamp((rPetT.a - 0.5)*2.0, 0.0, 1.0); float au3 = abs(ru - 0.5)*2.0;   // 30.10: rTV — ветвящиеся жилки Романтичности (альфа petal_rose.png), вместо параллельных
                float ed3 = max(smoothstep(0.3, 1.0, au3), smoothstep(0.4, 1.0, rv));   // 29.10: Романтичность — просвечивание: тонкая кромка светится, к шагу 3 — весь лепесток
                 float tk = uTransl*mix(ed3, 1.0, uTranslBody)*smoothstep(0.04, 0.4, rv); float fr = pow(1.0 - abs(dot(normal, vd)), 2.0);
                 vec3 lc = uTranslC*max(max(pc.r, pc.g), pc.b)*1.4;
                 diffuseColor.rgb *= (1.0 - uTranslDif*tk)*(1.0 - uTranslDeep*tk*(1.0 - ed3)*(1.0 - rTV)); roughnessFactor *= 1.0 - uTranslRough*tk; totalEmissiveRadiance *= 1.0 - uTranslDeep*tk*(1.0 - ed3)*(1.0 - rTV);   // середина лепестка темнее — глубина рубинового стекла (и собственное свечение розы тоже)
                 totalEmissiveRadiance += lc*tk*(0.15 + 0.85*fr)*(0.4 + 0.6*ed3)*uTranslGlow*uGlow;
                 float rimL = max(smoothstep(0.9, 1.0, au3), smoothstep(0.93, 1.0, rv));   // кромка — яркая красная линия по контуру
                 totalEmissiveRadiance += uTranslC*uTranslRim*rimL*uTransl*uGlow + uTranslC*rTV*uTranslVein*uTransl*uPetTexOn*uGlow;
                 diffuseColor.a = mix(1.0, mix(uTranslA, 1.0, max(rimL, 0.55*rTV)), uTransl > 0.0 ? smoothstep(0.03, 0.3, rv) : 0.0);   // лепесток, видимый с ребра, плотнее (как стекло под скользящим углом) — не превращается в одну линию кромки
                 }
               if (uClose > 0.0) {   // 30.10: закрытый бутон — лепестки плотные, глубина между ними темнее, кромки светлее: видны слои
                 float au5 = abs(ru - 0.5)*2.0, ed5 = max(smoothstep(0.72, 1.0, au5), smoothstep(0.82, 1.0, rv)); float fr5 = 1.0 - abs(dot(normal, vd));
                 float sh5 = mix(0.38, 1.0, ed5)*mix(0.75, 1.15, fr5)*mix(0.7, 1.0, smoothstep(0.0, 0.6, rv));
                 diffuseColor.rgb *= mix(1.0, sh5, uClose); totalEmissiveRadiance *= mix(1.0, 0.3 + 1.1*ed5*ed5, uClose); diffuseColor.a = mix(diffuseColor.a, 1.0, uClose);
                 float vel = pow(fr5, 2.5); totalEmissiveRadiance += (pc*1.6 + vec3(0.25, 0.06, 0.08))*vel*0.55*uClose*uGlow;   // бархат: ворс светится на скользящем свете
                 totalEmissiveRadiance += vec3(1.0, 0.95, 0.9)*rSpark(vec2(ru*0.7, rv)*70.0, 0.955, 0.08, uTime)*0.6*uClose; }   // мелкие искры-росинки
               float gLine; float gM = roseGild(ru, rv, gLine); rGildMask = gM;
               // Local palette luminance controls the bronze separator, not the gold hue.
               float petalLum = dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722));
               float goldContrast = smoothstep(0.06,0.65,petalLum);
               float bronzeMask = rGildHalo*mix(0.42,0.85,goldContrast);
               diffuseColor.rgb = mix(diffuseColor.rgb,uGildDark*0.42,bronzeMask);
               totalEmissiveRadiance *= 1.0-bronzeMask;
               if (gM > 0.0) {                                                     // Харизма: золото — металл с бликом
                 float vf = clamp(rGildVein/max(gM, 1e-4), 0.0, 1.0); float hh = 0.40 + 0.60*smoothstep(0.0, 0.7, rGildH);
                 diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(uGildDark, uGildC, hh), mix(uGildVeinDark, uGildVeinC, hh), vf), gM);
                 metalnessFactor = mix(metalnessFactor, uGildMetal, gM); roughnessFactor = mix(roughnessFactor, max(uGildRough,0.30), gM);
                 totalEmissiveRadiance = mix(totalEmissiveRadiance, uGildC*uGildGlow*uGlow*mix(1.25,0.85,goldContrast), gM) + mix(uGildLine, uGildVeinLine, clamp(rGildVein/max(gM, 1e-4), 0.0, 1.0))*gLine*uGildLineGlow*0.65*uGlow*step(0.001, uGild);
               }
               if (uGild > 0.0 && uGildBump > 0.0) {                              // выпуклость канта и прожилок
                 normal = roseBumpN(normal, rGildH*uGildBump, faceDirection, -vViewPosition);
                 #ifdef USE_CLEARCOAT
                   clearcoatNormal = roseBumpN(clearcoatNormal, rGildHR*uGildBump, faceDirection, -vViewPosition);
                 #endif
               } }`,
      leaf: `{ if (uLeafTexOn > 0.5) { rLeafT = texture2D(uLeafTex, vLeafG); if (rLeafT.a < ${(ROSE_GLOW.leafTex.alpha).toFixed(2)}) discard;   // зубчики края — вырез по текстуре
                 float ls = length(dFdx(vViewPosition)) + length(dFdy(vViewPosition)); ls /= max(length(dFdx(vRoseObj)) + length(dFdy(vRoseObj)), 1e-7);
                 vec2 fw = fwidth(vLeafG); float bk = 1.0 - smoothstep(0.004, 0.02, max(fw.x*0.5, fw.y));   // мелкий на экране лист — рельеф гаснет (иначе дробится в шум)
                 if (uLeafMicroOn > 0.5) {
                   vec2 mu = vec2(0.08) + vLeafG*0.84;
                   float surrounding = (roseMicroLuma(mu+vec2(0.004,0.0)) + roseMicroLuma(mu-vec2(0.004,0.0))
                     + roseMicroLuma(mu+vec2(0.0,0.006)) + roseMicroLuma(mu-vec2(0.0,0.006)))*0.25;
                   // Extract only fine vein relief; discard the photograph's green hue and broad lighting.
                   rLeafMicro = smoothstep(0.008, 0.12, roseMicroLuma(mu)-surrounding)*(1.0-smoothstep(0.012, 0.04, max(fw.x*0.5,fw.y)));
                 }
                 float leafHeight = rLeafT.g*uLeafBumpH*bk + rLeafMicro*0.0010;
                 normal = roseBumpN(normal, leafHeight*ls, faceDirection, -vViewPosition);
                 #ifdef USE_CLEARCOAT
                   clearcoatNormal = roseBumpN(clearcoatNormal, leafHeight*ls, faceDirection, -vViewPosition);
                 #endif
               }
               vec3 vd = normalize(vViewPosition); vec3 lb = roseLeafBase();
               lb *= 1.0 + 0.18*rLeafMicro;
               if (uLeafMicroOn > 0.5) lb *= 1.0 + 0.42*rLeafT.r;
               diffuseColor.rgb = lb; roughnessFactor = clamp(roughnessFactor + 0.025*rLeafMicro, 0.0, 1.0);
               totalEmissiveRadiance += roseLeafGlow(lb, normal, vd);
               }`,   // approved reference leaves
      stem: `{ vec3 vd = normalize(vViewPosition); vec3 sc = roseStemBase(normal, vd); diffuseColor.rgb = sc;
               totalEmissiveRadiance += roseStemGlow(sc, normal, vd); }`,
    }[kind]);
    if (kind === 'leaf' && mat.userData.verFidelity) {
      // The Blender heart mesh defines this silhouette. A second ordinary-leaf
      // alpha mask cut square notches through its rounded upper lobes.
      fs = fs.replace('texture2D(uLeafTex, vLeafG)', 'texture2D(uLeafTex, vec2(0.04 + 0.92*vLeafG.x, 0.04 + 0.92*vLeafG.y))')
        .replace('if (rLeafT.a < ' + ROSE_GLOW.leafTex.alpha.toFixed(2) + ') discard;', 'rLeafT.a = 1.0;');
    }
    if (kind === 'petal' && mat.userData.roseTransChunk) fs = fs.replace('#include <transmission_fragment>', mat.userData.roseTransChunk);
    if (kind === 'petal') fs = fs.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n float rPointH = 1.0; if (uPointA > 0.0) { rPointH = 1.0 - uPointA*pow(abs(2.0*vRoseUV.x - 1.0), uPointP); if (1.0 - vRoseUV.y > rPointH) discard; }   // 29.10: заострённый контур — верх лепестка у уголков срезан, вершина острая');
    sh.fragmentShader = VERT_HEAD + (kind === 'petal' ? FOLD_VARYING + RUF_GLSL : '') + frag
      + (kind === 'stem' ? '' : WAKE_GLSL) + '\n' + (kind === 'petal' ? fs.replace('void main() {', FOLD_NORMAL_GLSL + '\nvoid main() {') : fs);
  };
  mat.customProgramCacheKey = () => 'rose3-' + kind + (mat.userData.verFidelity ? '-ver-contour' : '');
  mat.needsUpdate = true;
}

const lin = (hex) => srgbToLinear(hex);
function phys(THREE, o) { return new THREE.MeshPhysicalMaterial(o); }
const _leafTex = {};
function leafTexture(THREE, url) {   // одна текстура на все листья с этим адресом (данные, не цвет: без перевода sRGB)
  if (!_leafTex[url]) { const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; _leafTex[url] = t; }
  return _leafTex[url];
}
// режим ветра детали (см. WIND_APPLY) и сид её ритма: лист, его черешок и лоза Харизмы на черешке получают один сид — двигаются вместе
function windU(THREE, mode, key) {
  let h = 2166136261; for (const ch of String(key)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return { uWaterRotation: { value: new THREE.Vector3() }, uWaterPivot: { value: new THREE.Vector3() }, uWaterWet: { value: 0 }, uVerWind: { value: 0 }, uWindMode: { value: mode }, uWindSeed: { value: ((h >>> 0) % 10000) / 10000 }, uHeadPivot: { value: new THREE.Vector3() }, uAnc: { value: new THREE.Vector3() } };
}

// заменить материалы: лепестки и сердцевина, листья, черешки, стебель. Золото Харизмы остаётся из glb.
export function applyRoseColor(THREE, root, SL, color, look = ROSE_GLOW) {
  root.userData.roseThree=THREE;
  const keyOf = Object.fromEntries(SL.petals.map((s) => [s.name, s]));
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name, m0 = o.material, mn = m0.name || '';
    if(name==='stem')prepareNeck(THREE,root,o);

    if(keyOf[name]?.sepal) shortenSepals(THREE,o);
    if(o.userData.verFidelity && mn.startsWith('rose_leaf_')) refineFidelityEdge(THREE,o);
    const zones = () => { if (!o.geometry.getAttribute('zones')) o.geometry.setAttribute('zones', o.geometry.getAttribute('uv1') || o.geometry.getAttribute('uv')); };
    let m = null, kind = null;
    if ((keyOf[name] && !keyOf[name].sepal) || name === 'center') {
      const s = keyOf[name]; zones();
      // 26.10: лепесток тоньше (thin — доля прежней толщины) + знак стороны rufS для волн Страстности, см. rose_thin.js
      if (s && s.pompRow === undefined) thinPetal(THREE, o.geometry, look.petal.thin ?? ROSE_GLOW.petalThin);   // 28.10: ряды помпона уже тонкие (и у их лепестков общие UV — утончение по UV их бы склеило)
      else if (!o.geometry.getAttribute('rufS')) o.geometry.setAttribute('rufS', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count).fill(1), 1));
      m = phys(THREE, { roughness: look.petal.roughness, clearcoat: look.petal.clearcoat, clearcoatRoughness: look.petal.ccRough ?? 0.12,
        specularIntensity: look.petal.specular, side: THREE.DoubleSide });
      m.userData.rose = { kind: 'petal', key: s ? s.key : 'center', ti: s ? (s.tt - 0.28) / 0.72 : 0, pomp: !!(s && s.pompRow !== undefined) };
      if (s) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; m.userData.rose.size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z); }
      m.userData.roseTransChunk = THREE.ShaderChunk.transmission_fragment.replace('material.transmission = transmission;', 'material.transmission = transmission*(1.0 - rGildMask);');
      kind = 'petal';
    } else if (mn.startsWith('rose_leaf_')) {
      zones();
      m = phys(THREE, { roughness: look.leaf.roughness, specularIntensity: look.leaf.specular, side: THREE.DoubleSide });
      m.userData.rose = { kind: 'leaf', slot: mn.slice('rose_leaf_'.length), sepal: Boolean(keyOf[name]?.sepal) };
      kind = 'leaf';
    } else if (mn.startsWith('rose_petiole_') || mn === 'rose_stem') {
      zones();
      m = phys(THREE, { roughness: look.stem.roughness, clearcoat: look.stem.clearcoat, clearcoatRoughness: 0.08,
        specularIntensity: look.stem.specular, side: THREE.DoubleSide });
      m.userData.rose = { kind: 'stem', petiole: mn.startsWith('rose_petiole_'), rachis: (() => { for (let x = o; x; x = x.parent) if (/^v2cleaf_/.test(x.name)) return true; return false; })() };   // 27.10: веточка сложного листа — серебро, как стебель
      kind = 'stem';
    }
    if (!m && !o.material.userData.rose) {          // золото Харизмы и всё прочее из glb: свой материал + ветер
      const w = o.material.clone(); w.name = mn || ('rose3_wind_' + name);
      w.userData.rose = { kind: 'wind' }; w.userData.roseLook = look;
      w.userData.roseU = { uRoseInv: { value: new THREE.Matrix4() }, uTime: { value: 0 }, ...windU(THREE, name.startsWith('cup') ? 1 : name.startsWith('vine_leaf_') ? 2 : 0, name.replace('vine_leaf_', '')) };
      if (name.startsWith('vine_')) {                 // Харизма-лоза: своё золото со свечением и рост
        w.userData.rose.kind = 'vine';
        Object.assign(w.userData.roseU, { uVineGrow: { value: o.userData.vineGrow ?? 1 }, uVineGlowC: { value: new THREE.Color(look.vine?.glow_c || '#FFB347') },
          uVineGlow: { value: look.vine?.glow ?? 1 } });
        patchVine(w); o.material = w; return;
      }
      patchWind(w); o.material = w; return;
    }
    if (!m) return;
    m.name = 'rose3_' + kind + '_' + (name || mn);
    m.userData.roseU = { uHeadInv: { value: new THREE.Matrix4() }, uRoseInv: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uWarmIn: { value: [0, 0, 0, 0] },
      ...windU(THREE, kind === 'petal' || keyOf[name]?.sepal ? 1 : kind === 'leaf' || (kind === 'stem' && mn.startsWith('rose_petiole_')) ? 2 : 0, mn.replace(/^rose_(leaf|petiole)_/, '') + (kind === 'petal' ? name : '')) };
    if (kind === 'stem') Object.assign(m.userData.roseU, { uNeckReady:{value:0},uStemJoin:{value:new THREE.Vector4()},uStemTop:{value:new THREE.Vector4()},uStemJoinSlope:{value:new THREE.Vector3()},uStemCupBase:{value:-.30},uCalyxLift:{value:0}, uCalyxRootY:{value:-.04}, uCalyxRootR:{value:.1}, uCup: { value: name === 'stem' ? (look.cup ?? 1) : 0 }, uO2H: { value: new THREE.Matrix4() }, uH2O: { value: new THREE.Matrix4() } });
    if (kind === 'petal') Object.assign(m.userData.roseU, { uDormantBudColor: { value: 0 }, uRoseWakeStart: { value: -1 }, uPetalGloss: { value: 0.72 }, uClose: { value: 0 }, uSoftBud: { value: 0 }, uCloseL: { value: 1 }, uCloseTw: { value: 0.9 }, uCloseB: { value: 1.35 } });   // 30.10: анимация раскрытия (setRoseClose)
    if (kind === 'leaf') Object.assign(m.userData.roseU, { uCloseS: { value: 0 }, uSepFit: {value:0}, uSepLift:{value:0}, uSepCurve: {value:new Float32Array(90)}, uSepL: { value: 1 }, uSepB: { value: 1.6 }, uSepGrow: { value: 0.9 }, ...(keyOf[name]?.sepal ? { uO2H: { value: new THREE.Matrix4() }, uH2O: { value: new THREE.Matrix4() } } : {}) });
    { let x = o; while (x && !(x.userData && x.userData.anchor)) x = x.parent;   // 27.10: начало веточки сложного листа — опора ветра и изгиба стебля
      if (x) { const an = x.userData.anchor; const v = new THREE.Vector3(an[0], an[2], -an[1]); if (x !== o) { o.updateMatrixWorld(true); v.applyMatrix4(x.matrixWorld).applyMatrix4(o.matrixWorld.clone().invert()); } m.userData.roseU.uAnc = { value: v }; } }
    if (kind === 'petal' && keyOf[name]) {   // 26.10: текстура лепестка
      const pt = look.petalTex || ROSE_GLOW.petalTex;
      const pp = keyOf[name].pompRow !== undefined, PT = pt.pomp || ROSE_GLOW.petalTex.pomp || {}; if (pp) { m.clearcoat = PT.clearcoat ?? m.clearcoat; m.roughness = PT.roughness ?? m.roughness; } /* 29.10: помпон блестит как роза шага 2 — мелкие лепестки дают меньше бликов, глянец сильнее */   // 28.10: помпон — рельеф и прожилки заметнее, оттенок пятнами, как у живого лепестка
      Object.assign(m.userData.roseU, { uPetTex: { value: leafTexture(THREE, pt.url) }, uPetTexOn: { value: pt.on ? 1 : 0 }, uPetBumpH: { value: pt.bump * (pp ? PT.bump ?? 1 : 1) }, uPetVeinK: { value: pt.vein * (pp ? PT.vein ?? 1 : 1) }, uPetShade: { value: new THREE.Vector2(...(pp && PT.shade ? PT.shade : pt.shade)) }, uPetTone: { value: pp ? PT.tone ?? 0 : 0 }, uPompPale: { value: pp ? (/^p[g]/.test(keyOf[name].key) ? PT.paleOut ?? 0 : -(PT.deepIn ?? 0)) : 0 } });   // 29.10: помпон по референсу — наружная чаша светлее, начинка глубже по цвету
    } else if (kind === 'petal') Object.assign(m.userData.roseU, { uPetTex: { value: null }, uPetTexOn: { value: 0 }, uPetBumpH: { value: 0 }, uPetVeinK: { value: 0 }, uPetShade: { value: new THREE.Vector2(1, 1) }, uPetTone: { value: 0 }, uPompPale: { value: 0 } });
    if (kind === 'leaf') {   // 26.10: текстура листа в координатах сетки (TEXCOORD_3 → uv3, «leafgrid» в Blender)
      const g = o.geometry, lt = look.leafTex || ROSE_GLOW.leafTex, has = !!g.getAttribute('uv3');
      g.setAttribute('leafg', g.getAttribute('uv3') || g.getAttribute('uv'));
      m.userData.roseLeafTex = { base: leafTexture(THREE, lt.url), heart: leafTexture(THREE, lt.heartUrl), ver: lt.verUrl ? leafTexture(THREE, lt.verUrl) : null };   // ver — лист Верности по фото (31.10)
      Object.assign(m.userData.roseU, {
        uDormantLeaf: { value: 0 }, uRoseWakeStart: { value: -1 },
        // Fidelity's exported zone axis runs from low V at the petiole to high V at the tip.
        uLeafWakeFromLowV: { value: o.userData.verFidelity ? 1 : 0 },
        uLeafMicroTex: { value: o.userData.verFidelity ? leafTexture(THREE, 'vernost_micro_reference.png?v=1') : m.userData.roseLeafTex.base },
        uLeafMicroOn: { value: o.userData.verFidelity ? 1 : 0 },
      });
      Object.assign(m.userData.roseU, { uLeafTex: { value: m.userData.roseLeafTex.base }, uLeafTexOn: { value: has && lt.on ? 1 : 0 }, uLeafBumpH: { value: lt.bump * (o.userData.verFidelity ? 0.85 : 1) },
        uLeafVeinK: { value: lt.vein * (o.userData.verFidelity ? 1.35 : 1) }, uLeafVeinMid: { value: lt.veinMid }, uLeafRimK: { value: lt.rim }, uLeafRimC: { value: new THREE.Color(lt.rimColor) }, uLeafShade: { value: new THREE.Vector2(...lt.shade) } });
    }
    m.userData.verFidelity = !!o.userData.verFidelity;
    m.userData.roseU.uVerWind.value = o.userData.verFidelity ? 1 : 0;
    m.userData.roseLook = look;
    patch(m, { petal: PETAL_FRAG, leaf: LEAF_FRAG, stem: STEM_FRAG }[kind], kind);
    o.material = m;
  });
  updateRoseColor(root, color);
  roseColorTick(root);
}

export function updateRoseColor(root, color, look = null) {
  root.userData.sepalContourReady=false;root.userData.neckDirty=true;
  const { CL, palette, step, d } = color;
  const softBud = roseSoftBudStrength(color);
  const tenderCup = smoothStep(0.38, 1, color.tea);
  const passionCup = 0.85 * smoothStep(0, 0.27, color.pomp) * (1 - smoothStep(0.30, 0.76, color.pomp));
  const sensuality = smoothStep(0.43, 1, color.sens);
  const pairCup = sensuality * Math.max(tenderCup, passionCup);
  const partnerCurl = Math.max(tenderCup, 0.62 * passionCup);
  const sensualRim = smoothStep(0.12, 1, color.sens);
  const passionStrength = smoothStep(0, 0.30, color.pomp);
  const leafClearance = 1 - 0.82 * smoothStep(0.30, 0.95, color.pomp);
  const passionFold = smoothStep(0.06, 1, color.sens) * passionStrength * leafClearance;
  // Keep the lower rim lifted as Passion's existing cup support fades.
  // Fade the extra lift where the partner already curls the outer petals.
  const lowerCurl = sensuality * partnerCurl + sensualRim * (0.82 - 0.34 * partnerCurl);
  // Keep a compact cup at weak Passion settings and fade it out over the
  // first step so its boundary does not gain another shape jump.
  const cupHandover = sensuality * smoothStep(0, 0.12, color.pomp)
    * (1 - smoothStep(0.12, 0.30, color.pomp));
  const p = palette ? P(CL, palette) : null; const Tc = lin(CL.type_color);
  const v3 = (a) => ({ value: [a[0], a[1], a[2]] });
  const tintC = p ? p.leaf : [0, 0, 0], tintF = p ? (look || ROSE_GLOW).leaf.tintK * step : 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material.userData.rose) return;
    const r = o.material.userData.rose, U = o.material.userData.roseU, L = look || o.material.userData.roseLook || ROSE_GLOW;
    const set = (k, v) => { if (U[k]) U[k].value = v.value; else U[k] = v; };
    const f = (v) => ({ value: v });
    const W = L.wind || { sway: 0, flutter: 0, speed: 1, on: 0 };
    set('uWind', { value: [W.sway, W.flutter, W.speed, W.on] });
    const Bd = L.bend || { amount: 0, ground: -2.6, head: -0.3 };
    set('uBend', { value: [Bd.amount + ((d.bend_u ?? 0.5) * 2 - 1) * (Bd.jit ?? 0), Bd.ground, Bd.head] });   // 10.10: изгиб из сида ±jit
    set('uBendS', { value: [(d.bend_dir ?? 1) * ((Bd.s ?? 0) * (1 + ((d.bend_u ?? 0.5) * 2 - 1) * (Bd.sJit ?? 0)) + (Bd.sMag ?? 0) * (color.mag || 0)), 0] });   // 11.10: S-изгиб, Магнетизм усиливает
    if (r.kind === 'wind' || r.kind === 'vine') return;
    const dormantStem = color.dormantStem && (r.kind === 'stem' || (r.kind === 'leaf' && !U.uO2H));
    set('uGlow', f((o.material.userData.roseGlowOverride ?? L.glow) * (dormantStem ? .46 : 1)));   // режим «камера» задаёт своё
    if (r.kind === 'petal') {
      const q = p || {}; const z = [0, 0, 0];
      set('uSoftBud', f(softBud));
      set('uPairCup', f(pairCup));
      if (!U.uPairCupOpen) U.uPairCupOpen = f(1);
      set('uLowerCurl', f(lowerCurl));
      set('uCupHandover', f(cupHandover));
      set('uPassionFold', f(passionFold * (passionFoldPetals[r.key] ?? 0) * (0.92 + 0.16 * h01(d.seed, 'fold:' + r.key))));
      set('uType', v3(Tc)); set('uHasPal', f(p ? 1 : 0)); set('uStep', f(step)); set('uTi', f(r.ti));
      set('uEdgeShift', f(d.edge_shift)); set('uColdDir', f(d.cold_dir)); set('uAsym', f(d.asym)); set('uRimW', f(d.rim_w));
      set('uHue', f(-14 + 28 * h01(d.seed, 'hue:' + r.key)));
      set('uVeinOff', f(h01(d.seed, 'veins:' + r.key)));                         // дисперсия: свой рисунок жилок у каждого подарка
      set('uOpen', f(color.open || 0));
      set('uCore', v3(q.core || z)); set('uBody', v3(q.body || z)); set('uOuter', v3(q.outer || z)); set('uOuter2', v3(q.outer2 || z));
      set('uCoreSpan', f(q.core_span ?? 0.45));
      const rimAlt = h01(d.seed, 'rim:' + r.key) < 0.5;
      set('uRimC', v3(p ? (rimAlt && p.rim2 ? p.rim2 : p.rim) : z));
      // цвета свечения: до теста — тёплые цвета типа, после — палитра (растёт со ступенью)
      const tCore = lin(L.type.core), tRim = lin(L.type.rim);
      set('uCoreE', v3(p ? lerp(tCore, p.core, step) : tCore)); set('uRimE', v3(p ? lerp(tRim, p.outer2, step) : tRim));
      set('uVeinGold', v3(lin(L.petal.veinGold))); set('uSparkC', v3(lin(L.petal.spark_c))); set('uTipC', v3(lin(L.petal.tip_c)));
      set('uDarken', v3(L.petal.darken));
      for (const [k, key] of [['kBody', 'body'], ['kVein', 'vein'], ['kRim', 'rim'], ['kSpark', 'spark'], ['kTip', 'tip'], ['kHeart', 'heart'], ['uSparkThr', 'sparkThr']]) set(k, f(L.petal[key]));
      set('uSparkF', f(r.pomp ? (L.petal.sparkPomp ?? 4.0) : 1.0));
      { const TL = L.transl || ROSE_GLOW.transl, rv = color.rom || 0, ru = Math.max(0, Math.min(1, (rv - 0.3) / 0.7)), B3 = TL.body; set('uTransl', f(rv * TL.k)); set('uTranslBody', f(ru < 0.5 ? B3[0] + (B3[1] - B3[0]) * ru / 0.5 : B3[1] + (B3[2] - B3[1]) * (ru - 0.5) / 0.5)); set('uTranslGlow', f(TL.glow)); set('uTranslDif', f(TL.diffuse)); set('uTranslRough', f(TL.rough)); set('uTranslC', v3(lin(TL.light))); const A3 = TL.alpha; set('uTranslA', f(rv > 0 ? (ru < 0.5 ? A3[0] + (A3[1] - A3[0]) * ru / 0.5 : A3[1] + (A3[2] - A3[1]) * (ru - 0.5) / 0.5) : 1)); set('uTranslRim', f(TL.rim)); set('uTranslVein', f(TL.veins)); set('uTranslDeep', f(TL.deep ?? 0));
        const ud0 = o.material.userData; if (ud0.cc0 === undefined) { ud0.cc0 = o.material.clearcoat || 0; ud0.si0 = o.material.specularIntensity ?? 1; } o.material.clearcoat = ud0.cc0 * Math.max(0, 1 - (TL.coat ?? 1) * rv); o.material.specularIntensity = ud0.si0 * (1 - (TL.gloss || 0) * rv);   /* стекло без белого блеска — красное свечение изнутри */ const wantT = rv > 0; if (!!o.material.transparent !== wantT) { o.material.transparent = wantT; o.material.depthWrite = true; o.material.needsUpdate = true; } }   /* прозрачность включается только с Романтичностью; лепестки — отдельные детали, three сортирует их по расстоянию */
      { const Pt = L.point || ROSE_GLOW.point; const rowk = Math.min(1, Math.max(0, ((r.ti || 0) - Pt.from) / (1 - Pt.from))); const gk7 = Math.pow(color.gild || 0, 0.7), rowkC = Math.min(1, Math.max(0, ((r.ti || 0) - (Pt.chaFrom ?? Pt.from)) / (1 - (Pt.chaFrom ?? Pt.from)))); set('uPointA', f(r.pomp || !r.size ? 0 : (Pt.a * rowk + (Pt.cha || 0) * gk7 * rowkC) * (1 - (Pt.sens ?? 0.8) * (color.sens || 0)))); /* Чувственность — вершина округлее */ set('uPointP', f(Pt.p + ((Pt.chaP ?? Pt.p) - Pt.p) * Math.pow(color.gild || 0, 0.7))); }   // 29.10: острый кончик у наружных рядов, Харизма заостряет сильнее   // 28.10: у помпона UV одного лепестка на большой площади — блёстки мельче, иначе видны квадратиками
      { const Bm = L.bloom || ROSE_GLOW.bloom; const gd = (color.pomp || 0) >= 0.85 ? (r.pomp ? ((L.pomp || ROSE_GLOW.pomp).guardPomp ?? 1) : ((L.pomp || ROSE_GLOW.pomp).guardDamp ?? 1)) : 1; /* шар помпона не раскрывается — его лепестки лежат плотно */ /* 29.10: при помпоне наружные лепестки розы раскрываются вдвое слабее — чаша, не тарелка */ set('uBloom', f(gd * (color.bloom || 0) * Bm.deg * Math.PI / 180)); set('uBloomRigid', f(Bm.rigid ?? 0)); set('uLiftO', f(r.pomp ? 0 : (Bm.liftO ?? 0) * Math.PI / 180));   // помпон не трогаем
        { const Rr = L.reflex2 || ROSE_GLOW.reflex2 || { k: 0 }; const amt = Math.max(color.bloom || 0, (color.tea || 0) * (Rr.tea ?? 1)); set('uRefl', f(r.size && !r.pomp && !(color.pomp > 0) ? Rr.k * r.size * amt : 0)); set('uReflTi', f(r.ti || 0));
          { const SX = L.sens2 || ROSE_GLOW.sens2, sv = color.sens || 0, rks = Math.min(1, Math.max(0, ((r.ti || 0) - SX.from) / (1 - SX.from))); set('uSensW', f(r.size && !r.pomp ? SX.w * sv * rks : 0)); const cupS = r.pomp && /^pg/.test(r.key || '') ? ((L.pomp || ROSE_GLOW.pomp).cupSize ?? 1.6) : 0; /* 29.10: чаша помпона повторяет второй ген (отгиб, острые края) */ set('uSensRoll', f(r.size && (!r.pomp || cupS) ? gd * SX.roll * (cupS || r.size) * sv * (cupS ? 1 : rks) * (1 - 0.5 * Math.min(1, color.gild || 0)) : 0)); /* 29.10: с Харизмой отгиб краёв не складывается вдвое */ if (!U.uPhiC) U.uPhiC = { value: 0 }; r.phiDirty = true; }
          const C2 = L.cha2 || ROSE_GLOW.cha2, rk = Math.min(1, Math.max(0, ((r.ti || 0) - C2.from) / (1 - C2.from))); const gk = Math.pow(color.gild || 0, 0.7); /* 29.10: шаг 1 Харизмы заметнее (√ силы гена) */ { const cupC = r.pomp && /^pg/.test(r.key || '') ? ((L.pomp || ROSE_GLOW.pomp).cupSize ?? 1.6) : 0; set('uChaRoll', f(r.size && (!r.pomp || cupC) ? gd * C2.roll * (cupC || r.size) * gk * (cupC ? 1 : rk) * (1 - 0.85 * Math.min(1, color.sens || 0) * Math.min(1, Math.max(0, ((r.ti || 0) - 0.75) / 0.2))) : 0));   /* наружный ряд с валиком Чувственности — без второго отгиба */ } set('uChaPale', v3(lin(C2.pale))); set('uChaPaleK', f(gk * C2.paleK)); } { const SX = L.sens2 || ROSE_GLOW.sens2, rks0 = Math.min(1, Math.max(0, ((r.ti || 0) - (SX.openFrom ?? SX.from)) / (1 - (SX.openFrom ?? SX.from)))), rks = rks0 * (0.35 + 0.65 * rks0); /* 29.10: Чувственность — лепестки по шагам мягко отходят наружу: наружные сильнее, средние слабее (веером, не плашмя) */ set('uBloomO', f((gd * (color.bloomO ?? color.bloom ?? 0) * Bm.outer + (r.size && !r.pomp ? gd * (SX.open || 0) * (color.sens || 0) * rks * (1 - 0.6 * Math.min(1, color.bloom || 0)) * (1 - 0.4 * Math.min(1, color.gild || 0)) : 0) + (r.pomp && /^pg/.test(r.key || '') ? ((L.pomp || ROSE_GLOW.pomp).cupOpen || 0) + ((L.pomp || ROSE_GLOW.pomp).cupSens || 0) * (color.sens || 0) + ((L.pomp || ROSE_GLOW.pomp).cupRom || 0) * (color.bloom || 0) : 0)) * Math.PI / 180)); }
        const Tm = L.tea || ROSE_GLOW.tea, on = (color.tea || 0) > 0, u = Math.max(0, Math.min(1, ((color.tea || 0) - 0.3) / 0.7)), C3 = Tm.close || [1, 1, 1];
        const kt = on ? (u < 0.5 ? C3[0] + (C3[1] - C3[0]) * u / 0.5 : C3[1] + (C3[2] - C3[1]) * (u - 0.5) / 0.5) : 0;   // шаг 1 — сомкнутый бокал, к шагу 3 раскрывается
        const Pm = L.pomp || ROSE_GLOW.pomp, pv = color.pomp || 0, pu = Math.max(0, Math.min(1, (pv - 0.3) / 0.7));
        const pa = (on ? 1 - (Pm.teaCut ?? 0.85) : 1) * (pv > 0 ? (pu < 0.5 ? Pm.a[0] + (Pm.a[1] - Pm.a[0]) * pu / 0.5 : Pm.a[1] + (Pm.a[2] - Pm.a[1]) * (pu - 0.5) / 0.5) : 0);   /* 29.10: с Нежностью бокал уже сжат — сжатие Страстности почти не добавляется */
        const TP = r.pomp ? { ...Tm, ...(Tm.pomp || {}) } : Tm;   // 28.10: помпон (Нежность + Страстность) — свой мягкий бокал: шар не сжимается в конус и не вытягивается
        const SXc = L.sens2 || ROSE_GLOW.sens2, sCup = !on && !r.pomp && !(pv > 0) ? (SXc.cup || 0) * Math.min(1, color.sens || 0) : 0;   /* 30.10: Чувственность без Нежности — бутон собирается чашей (то же сжатие, что у бокала): раскрытые ряды стоят веером, а не лежат тарелкой */
        set('uTeaA', f(kt * TP.a + (r.pomp ? 0 : pa) + sCup)); set('uTeaB', f(kt * TP.b + sCup * (SXc.cupB || 0))); set('uTeaBelly', f(on ? (TP.belly || 0) : (pv > 0 && !r.pomp && Pm.belly ? (pu < 0.5 ? Pm.belly[0] + (Pm.belly[1] - Pm.belly[0]) * pu / 0.5 : Pm.belly[1] + (Pm.belly[2] - Pm.belly[1]) * (pu - 0.5) / 0.5) : 0))); /* 29.10: Страстность 1–2 — бутон собирается в шар (переход к помпону) */ set('uTeaBY', f(TP.bellyY ?? 0.24)); set('uTeaBW', f(TP.bellyW ?? 0.35)); set('uTeaY', f(1 + kt * TP.stretch));
        if (!U.uO2H) { U.uO2H = { value: new o.matrixWorld.constructor() }; U.uH2O = { value: new o.matrixWorld.constructor() }; } }
      const Rf = L.ruffle || ROSE_GLOW.ruffle; const rowF = roseRuffleRow(r.ti, Rf, r.key);
      set('uRuf', f((color.ruffle || 0) * (1 - (Rf.teaCut ?? 0) * teaK(L, color)))); /* 28.10: в бокале Нежности лепестки стоят тесно и краем к зрителю — волны там слабее */ const kd = r.size ? Rf.amp * r.size * rowF : 0; set('uRufK', f(r.size ? Math.max(kd, 1e-6) : 0)); set('uRufKB', f(r.size ? Rf.amp * r.size * Math.max(rowF, Rf.shadeMin ?? 0.8) : 0)); set('uRufPh', f(6.2832 * h01(d.seed, 'ruf:' + r.key)));
      set('uRufN0', f(Rf.n0)); set('uRufN1', f(Rf.n1)); set('uRufDepth', f(Rf.depth)); set('uRufAsp', f(Rf.asp)); set('uRufBump', f(Rf.bump)); set('uRufCr', f(Rf.cr)); set('uLipH', f(r.size ? (Rf.lipH ?? 0) * r.size : 0)); set('uLipW', f(Rf.lipW ?? 0.03)); { const [a0, a1] = roseRuffleV(r.ti, Rf); set('uRufV0', f(a0)); set('uRufV1', f(a1)); }
      const Gd = L.gild || ROSE_GLOW.gild; set('uGild', f((color.gild || 0) * (Gd.k ?? 1))); set('uGildVeins', f(Gd.veins ?? 1)); /* 29.10: золотая окантовка выключена (gild.k 0) — Харизма теперь заострённые лепестки, см. cha2 */ set('uGildC', v3(lin(Gd.color))); set('uGildLine', v3(lin(Gd.line)));
      set('uGildW0', f(Gd.w0)); set('uGildW1', f(Gd.w1)); set('uGildSoft', f(Gd.soft)); set('uGildMetal', f(Gd.metal)); set('uGildRough', f(Gd.rough)); set('uGildGlow', f(Gd.glow)); set('uGildLineGlow', f(Gd.lineGlow)); set('uGildBump', f(Gd.bump ?? 0.008)); set('uGildAsp', f(Gd.asp ?? 1.2)); set('uGildVeinGlow', f(Gd.veinGlow ?? 0.9)); set('uGildDark', v3(lin(Gd.dark || '#7A4A12'))); set('uGildVeinC', v3(lin(Gd.veinColor || Gd.color))); set('uGildVeinDark', v3(lin(Gd.veinDark || Gd.dark || '#7A4A12'))); set('uGildVeinLine', v3(lin(Gd.veinLine || Gd.line))); set('uGildHalo', f(Gd.halo ?? 0));
    } else if (r.kind === 'leaf') {
      { const T2 = o.material.userData.roseLeafTex; if (T2 && U.uLeafTex) U.uLeafTex.value = o.userData.verHeartDetail ? T2.heart : o.userData.verFidelity ? T2.base : r.slot === 'ver' && T2.ver ? T2.ver : r.slot === 'ver' || (color.heartSlots ? color.heartSlots.includes('leaf_' + r.slot) : color.heart) ? T2.heart : T2.base; }   // 27.10: сердца — только у листьев из heartSlots
      const l = L.leaf;
      set('uBodyIn', v3(lin(l.bodyIn))); set('uBodyOut', v3(lin(l.bodyOut))); set('uWarmC', v3(lin(l.warm)));
      set('uLeafTint', v3(tintC)); set('uTintF', f(tintF));
      for (const [k, key] of [['uVeinA', 'veinA'], ['uVeinB', 'veinB'], ['uEdgeC', 'edge_c'], ['uSparkC', 'spark_c'], ['uTipC', 'tip_c'], ['uFresC', 'fres_c'], ['uWarmGlowC', 'warm_c']]) set(k, v3(lin(l[key])));
      for (const [k, key] of [['kBody', 'body'], ['kVein', 'vein'], ['kMid', 'mid'], ['kTer', 'ter'], ['kEdge', 'edge'], ['kSpark', 'spark'], ['kTip', 'tip'], ['kFres', 'fres'], ['kWarm', 'warmGlow']]) set(k, f(l[key]));
      if(o.userData.sepalShortA){
        set('kVein',f(0));set('kMid',f(0));set('kTer',f(0));set('uLeafVeinK',f(0));
      }
      if (o.userData.verFidelity) {
        // Fidelity veins inherit the blade's teal palette instead of gold emission.
        set('uVeinA', v3(lin(l.bodyOut))); set('uVeinB', v3(lin(l.bodyOut)));
        set('uLeafRimC', v3(lin(l.bodyOut)));
      }
    } else {
      const s = L.stem;
      for (const [k, key] of [['uShadow', 'shadow'], ['uMid', 'mid'], ['uLit', 'lit'], ['uSil', 'sil'], ['uRimC', 'rim_c']]) set(k, v3(lin(s[key])));
      set('kBody', f(s.body)); set('kRim', f(s.rim)); set('uLitBand', f(s.litBand ?? 0.6));
      set('uDewC', v3(lin(s.dew_c || '#9FE0F5'))); set('kDew', f(s.dew ?? 0)); set('uDewCell', f(s.dewCell ?? 0.03));
      set('uDewSize', f(s.dewSize ?? 0.2)); set('uDewKeep', f(s.dewKeep ?? 0.5));
      set('uIsPetiole', f(r.petiole && !o.userData.verFidelity ? 1 : 0)); set('uSpan', f(r.rachis ? 1e3 : L.petiole.span));
      set('uLeafBody', v3(lin(L.leaf.bodyOut))); set('uLeafTint', v3(tintC)); set('uTintF', f(tintF));
      set('uPetWarm', v3(lin(L.petiole.warm_c))); set('kPetWarm', f(o.userData.verFidelity ? 0 : L.petiole.warm));
    }
  });
}

// «Обезоруживающее тепло» (свет, тест дня 3): лепестки светятся изнутри. rgb — линейный цвет, k — сила (0 — выкл.)
export function setRoseWarmth(root, rgb, k) {
  root.traverse((o) => {
    const r = o.isMesh && o.material.userData && o.material.userData.rose; if (!r || r.kind !== 'petal') return;
    o.material.userData.roseU.uWarmIn.value = [rgb[0], rgb[1], rgb[2], k];
  });
}

// 30.10: анимация раскрытия: c 1 — бутон закрыт (лепестки и чашелистики сложены к оси), 0 — как задано генами
export const ROSE_CLOSE = { twist: 1.15, bulge: 1.78, sepalGrow: 0.18, velvetRough: 0.38 };   // закрутка к верхушке (рад), пухлость, рост чашелистиков, матовость бархата   // закрутка к верхушке (рад), ширина «яйца» в нижней трети
// Outer rows begin first; inner spiral remains closed longer. Endpoints exact.
export function roseLayerClose(c, row = 0.5, azimuth = 0) {
  // Broad overlap between rows; a small stable spiral offset avoids lockstep petals.
  const delay = 0.30*(1-Math.min(1,Math.max(0,row))) + 0.025*(0.5+0.5*Math.sin(azimuth));
  const p = Math.min(1,Math.max(0,((1-c)-delay)/(1-delay)));
  return 1-p*p*p*(p*(p*6-15)+10);
}
export function setRoseClose(root, c, cs = c) {   // c — лепестки, cs — чашелистики и крепление
  if (c > 0 && !root.userData.closeL) {   // высота закрытого бутона в системе головки: самая дальняя от основания точка лепестков
    let L = 0; const v = new (root.position.constructor)();
    root.traverse((o) => { const U = o.isMesh && o.visible && o.material.userData && o.material.userData.roseU; if (!U || !U.uClose || !U.uO2H) return;
      const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 5) { v.fromBufferAttribute(P, i).applyMatrix4(U.uO2H.value); L = Math.max(L, v.length()); } });
    root.userData.closeL = L * 0.8;   // кончики наружных лепестков — у верхушки, там профиль сходится
  }
  root.traverse((o) => { const U = o.isMesh && o.material.userData && o.material.userData.roseU; if (!U) return;
    if (U.uPairCupOpen) U.uPairCupOpen.value = 1 - c;
    if (U.uClose) { U.uClose.value = roseLayerClose(c, o.material.userData.rose?.ti ?? 0.5, U.uPhiC?.value ?? 0); U.uCloseL.value = root.userData.closeL || 1; U.uCloseTw.value = ROSE_CLOSE.twist; U.uCloseB.value = ROSE_CLOSE.bulge; }
    if (U.uCloseS && U.uO2H) { U.uCloseS.value = cs; U.uSepL.value = root.userData.closeL || 1; U.uSepB.value = ROSE_CLOSE.bulge; U.uSepGrow.value = ROSE_CLOSE.sepalGrow; }
    const r = o.isMesh && o.material.userData.rose; if (r && r.kind === 'petal') {   // бархат: лак почти уходит, лепесток матовее (clearcoat не до нуля — без перекомпиляции)
      const m = o.material, ud = m.userData; if (ud.cc1 === undefined) { ud.cc1 = m.clearcoat; ud.ro1 = m.roughness; }
      m.clearcoat = Math.max(0.01, ud.cc1 * (1 - 0.35 * U.uClose.value)); m.roughness = ud.ro1 + (ROSE_CLOSE.velvetRough + 0.06*(U.uSoftBud?.value || 0) - ud.ro1) * U.uClose.value; } });
  fitClosedSepals(root,cs);
  if (c <= 0) root.userData.closeL = 0;   // гены могли смениться — пересчитать в следующий раз
}
// матрица «мир -> головка» для холодной стороны; вызывать после applyRoseState и если цветок двигается
export function roseColorTick(root) {
  const c = root.getObjectByName('center'); if (!c) return;
  c.updateWorldMatrix(true, false);
  root.updateWorldMatrix(true, false);
  root.traverse((o) => {
    const U = o.isMesh && o.material.userData && o.material.userData.roseU; if (!U) return;
    if (U.uHeadInv) U.uHeadInv.value.copy(c.matrixWorld).invert();
    if (U.uRoseInv) U.uRoseInv.value.copy(root.matrixWorld).invert();   // поле ветра живёт в системе розы
    if (U.uHeadPivot) U.uHeadPivot.value.setFromMatrixPosition(c.matrixWorld).applyMatrix4(U.uRoseInv.value);   // опора головки — основание сердцевины
    if (U.uO2H) { U.uO2H.value.copy(U.uHeadInv.value).multiply(o.matrixWorld); U.uH2O.value.copy(U.uO2H.value).invert(); }
    { const r = o.material.userData.rose; if (r && r.phiDirty && U.uO2H && U.uSensW && U.uSensW.value > 0) {   // 29.10: азимут середины лепестка в системе головки — для расширения Чувственности
        const P = o.geometry.attributes.position, e = U.uO2H.value.elements; let cx = 0, cz = 0;
        for (let i = 0; i < P.count; i += 7) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); const qx = e[0] * x + e[4] * y + e[8] * z + e[12], qz = e[2] * x + e[6] * y + e[10] * z + e[14]; const l = Math.hypot(qx, qz) || 1; cx += qx / l; cz += qz / l; }
        U.uPhiC.value = Math.atan2(cz, cx); r.phiDirty = false; } }   // раскрытие бутона считается в системе головки
  });
  updateNeck(root);
}

// слой жизни: время для мерцания блёсток, дыхания сердца и шевеления листьев и лепестков (секунды)
export function setDormantBudColor(root, dormant, wakeAt = -1) {
  root.traverse(object => {
    const U = object.isMesh && object.material.userData?.roseU;
    if (!U?.uDormantBudColor) return;
    U.uDormantBudColor.value = dormant ? 1 : 0;
    U.uRoseWakeStart.value = dormant ? -1 : wakeAt;
  });
}

export function setDormantLeafColor(root, dormant, wakeAt = -1) {
  root.traverse(object => {
    if (!object.isMesh) return;
    const { rose, roseU } = object.material.userData;
    if (rose?.kind !== 'leaf' || rose.sepal || !roseU?.uDormantLeaf) return;
    roseU.uDormantLeaf.value = dormant ? 1 : 0;
    roseU.uRoseWakeStart.value = dormant ? -1 : wakeAt;
  });
}

export function roseLife(root, t) {
  root.traverse((o) => {
    const U = o.isMesh && o.material.userData?.roseU;
    if (!U) return;
    if (U.uTime) U.uTime.value = t;
    if (U.uVineGrow) U.uVineGrow.value = o.userData.vineGrow ?? 1;
  });
}

// Geometry beads use the very same deformation code/uniform objects as their
// host surface. No wet-noise modification of the rose material itself.
export function patchWaterBeads(material, source, growth) {
  const petal=source.userData.rose.kind==='petal';
  material.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,source.userData.roseU,{uBeadAge:growth});
    const head=`attribute vec3 iAnchor, iSurfaceNormal; attribute vec2 iSurfaceUV;
      attribute float iRadius, iBirth, iRuffle, iSide; uniform float uBeadAge;\n`;
    const shape=`vec3 sn=normalize(iSurfaceNormal)*iSide;
      vec3 tangent=normalize(cross(abs(sn.y)<.9?vec3(0,1,0):vec3(1,0,0),sn));
      vec3 bitangent=cross(sn,tangent);
      float grow=smoothstep(iBirth,iBirth+.12,uBeadAge);
      float dry=1.0-smoothstep(12.0,27.0,uBeadAge);
      vec3 beadOffset=(tangent*position.x+bitangent*position.z+sn*(position.y*.58+.34))*iRadius*grow*dry;
      transformed=iAnchor;`;
    let deform=petal?`rReflTip=roseReflT(iSurfaceUV); rSensUV=iSurfaceUV;
      transformed+=normalize(iSurfaceNormal)*iRuffle*roseRufH(iSurfaceUV);
      transformed=roseBloomP(transformed+beadOffset);`:'transformed+=beadOffset;';
    sh.vertexShader=head+WIND_GLSL+(petal?RUF_GLSL+BLOOM_GLSL:'')+'\n'+sh.vertexShader
      .replace('#include <defaultnormal_vertex>', `
        vec3 wn=normalize(iSurfaceNormal)*iSide;
        vec3 wt=normalize(cross(abs(wn.y)<.9?vec3(0,1,0):vec3(1,0,0),wn));
        objectNormal=normalize(wt*normal.x+cross(wn,wt)*normal.z+wn*normal.y/.58);
        `+(petal?'rReflTip=roseReflT(iSurfaceUV); rSensUV=iSurfaceUV; objectNormal=roseBloomN(iAnchor,objectNormal);':'')+'\n#include <defaultnormal_vertex>')
      .replace('#include <begin_vertex>','#include <begin_vertex>\n'+shape)
      .replace('#include <project_vertex>',deform+WIND_APPLY+'\n#include <project_vertex>');
  };
  material.customProgramCacheKey=()=> 'rose-water-volume-'+(petal?'petal':'leaf');
}
