import {blendRightLeafRoot} from './rose_botanical.js?v=tender134';
// rose_runtime.js — живая роза v2: гены + сид подарка -> положение и ключи формы каждой детали rose.glb
// Порт gene_lib (Blender). Проверено против Blender на наборе случайных подарков (test/verify.mjs).
// Без зависимостей. three.js нужен только в applyRoseState().
//
//   const state = computeRoseState(SLOTS, GENES, {
//     bud:  { reflex: 0.6, cha: 1.0 },          // 2 гена бутона, значение по шагу 1..3: 0.4 / 0.7 / 1.0
//     stem: { gene: 'zab', value: 0.8 },        // 1 ген стебля (mag | ver | zab)
//     centerOpen: 0,                            // 0..1 раскрытие сердцевины (тест дня 7)
//     seed: 'order-8F3K2'                       // сид подарка: целое число или строка
//   });
//   applyRoseState(THREE, gltf.scene, state);
//
// Координаты: расчёт идёт в системе Blender (Z вверх), applyRoseState переводит в Y вверх.

// ---------- переносимый хэш: тот же результат, что h01() в Python ----------
const _enc = new TextEncoder();
export function h01(seed, key) {
  let h = 2166136261 >>> 0;
  for (const b of _enc.encode(`${seed}|${key}`)) { h ^= b; h = Math.imul(h, 16777619) >>> 0; }
  let t = (h + 0x6D2B79F5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
  t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------- матрицы 4×4 построчно (как mathutils) ----------
const I4 = () => [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
function mul(A, B) {
  const C = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += A[i][k] * B[k][j]; C[i][j] = s;
  }
  return C;
}
const mulAll = (...Ms) => Ms.reduce((a, b) => mul(a, b));
const T = (x, y, z) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
const S = (s) => [[s, 0, 0, 0], [0, s, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]];
function RX(a) { const c = Math.cos(a), s = Math.sin(a); return [[1, 0, 0, 0], [0, c, -s, 0], [0, s, c, 0], [0, 0, 0, 1]]; }
function RY(a) { const c = Math.cos(a), s = Math.sin(a); return [[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]]; }
function RZ(a) { const c = Math.cos(a), s = Math.sin(a); return [[c, -s, 0, 0], [s, c, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]; }
const rad = (d) => d * Math.PI / 180;

// кватернионы (w, x, y, z), как в Blender
function qmul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
          a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
          a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
          a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
function qslerpId(q, t) {           // Quaternion().slerp(q, t) — от единичного по кратчайшему пути
  let cos = q[0], b = q;
  if (cos < 0) { cos = -cos; b = q.map((v) => -v); }
  let s1, s2;
  if (1 - cos > 0.0001) { const om = Math.acos(cos), so = Math.sin(om); s1 = Math.sin((1 - t) * om) / so; s2 = Math.sin(t * om) / so; }
  else { s1 = 1 - t; s2 = t; }
  return [s1 + s2 * b[0], s2 * b[1], s2 * b[2], s2 * b[3]];
}
function qmat(q) {                  // quat_to_mat3 из Blender
  const r2 = Math.SQRT2, q0 = r2 * q[0], q1 = r2 * q[1], q2 = r2 * q[2], q3 = r2 * q[3];
  const qda = q0 * q1, qdb = q0 * q2, qdc = q0 * q3, qaa = q1 * q1, qab = q1 * q2, qac = q1 * q3, qbb = q2 * q2, qbc = q2 * q3, qcc = q3 * q3;
  // Blender хранит m[колонка][строка]; здесь сразу построчно
  return [[1 - qbb - qcc, -qdc + qab, qdb + qac, 0],
          [qdc + qab, 1 - qaa - qcc, -qda + qbc, 0],
          [-qdb + qac, qda + qbc, 1 - qaa - qbb, 0],
          [0, 0, 0, 1]];
}

// ---------- дисперсия: вся вариативность из сида ----------
const KEYS_J = ['sens', 'rom', 'reflex', 'flame', 'cha', 'stem'];
export function dispersion(G, seed) {
  if (seed === null || seed === undefined) return neutral(G);
  const U = (k, a = 0, b = 1) => a + (b - a) * h01(seed, k);
  const pick = (k, arr) => arr[Math.min(arr.length - 1, Math.floor(h01(seed, k) * arr.length))];
  const petalKeys = [...Array(20).keys()].map((j) => 'b' + String(j).padStart(2, '0')).concat([0, 1, 2, 3, 4].map((k) => 's' + k));
  const roll = [15, 16, 17, 18, 19].map((j) => 'b' + j);
  const d = {
    head_rot: 72 * pick('head_k', [0, 1, 2, 3, 4]) + U('head_j', -G.head_rot_jitter_deg, G.head_rot_jitter_deg),
    sens_order: [0, 1, 2, 3, 4].map((i) => [h01(seed, 'sens:' + i), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]),
    flame_mix: U('flame_mix'),
    rom_dir: U('rom_dir', 0, 360),
    cup_tip: pick('cup_tip', G.cup_tips), cup_inner: pick('cup_inner', G.cup_inners), cup_wide: pick('cup_wide', [0, 1]),
    cup_short: [0, 1, 2, 3, 4].map((k) => U('cup_short:' + k)),
    bow_sign: pick('bow', [1, -1]), arc_sign: pick('arc', [1, -1]),
    wrap_pat: pick('wrap', [0, 1]),
    palm_set: pick('palm', G.palm_sets),
    jitter: Object.fromEntries(KEYS_J.map((k) => [k, U('jit:' + k, -G.jitter, G.jitter)])),
    flame_sway: Object.fromEntries(petalKeys.map((k) => [k, pick('sway:' + k, G.flame_sway_choices)])),
    roll_set: pick('roll_set', G.roll_sets),
    vine_leaves: pick('vine_leaves', G.vine.leaf_sets),
    roll_side: Object.fromEntries(roll.map((k) => [k, pick('roll_side:' + k, ['c', 'L', 'R'])])),
    roll_str: Object.fromEntries(petalKeys.map((k) => [k, U('roll_str:' + k, G.roll_str_range[0], G.roll_str_range[1])])),   // внешний ряд — как раньше; внутренние ряды — своя сила валика
    leaf_soft: Object.fromEntries(G.leaf_slots.map((sl) => [sl, Object.fromEntries(G.leaf_soft_keys.map((k) =>
      [k, U(`soft:${k}:${sl}`, G.leaf_soft_range[0], G.leaf_soft_range[1])]))])),
    lift: Object.fromEntries(G.leaf_slots.map((sl) => [sl, 1 - G.zab_lift_jit * h01(seed, 'lift:' + sl)])),
    tilt_j: U('tilt', -(G.head.tilt_jit ?? 0), G.head.tilt_jit ?? 0),   // 10.10: наклон бутона к зрителю тоже из сида
  };
  return d;
}
function neutral(G) {               // NEUTRAL из Blender: эталонная роза без дисперсии
  return { head_rot: 0, sens_order: [0, 1, 2, 3, 4], flame_mix: 0, rom_dir: 0, cup_tip: 'bead', cup_inner: 'scroll', cup_wide: 0,
    cup_short: [0, 0, 0, 0, 0], bow_sign: 1, arc_sign: 1, wrap_pat: 0, palm_set: G.palm_sets[0],
    jitter: Object.fromEntries(KEYS_J.map((k) => [k, 0])), flame_sway: null, vine_leaves: G.vine.leaf_sets[0], roll_set: G.roll_set_neutral, roll_side: null, roll_str: null,
    leaf_soft: Object.fromEntries(G.leaf_slots.map((sl) => [sl, Object.fromEntries(G.leaf_soft_keys.map((k) => [k, G.leaf_soft_neutral]))])),
    lift: Object.fromEntries(G.leaf_slots.map((sl) => [sl, 1])), tilt_j: 0 };
}
const jit = (G, gv, j) => (gv <= 0 ? 0 : Math.max(G.jitter_min, Math.min(1, gv + j)));
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// ---------- части ----------
// наклон верхушки стебля: точные ключи-повороты на 18° / 28.8° / 36° (stem_tilt, _b, _c), между ними — смешивание
function tiltWeights(G, a) {
  const K = G.head.tilt_keys, w = {}; for (const [, k] of K) w[k] = 0;
  if (a <= K[0][0]) { w[K[0][1]] = a / K[0][0]; return w; }
  for (let i = 1; i < K.length; i++) {
    if (a <= K[i][0] || i === K.length - 1) { const u = Math.min(1, (a - K[i - 1][0]) / (K[i][0] - K[i - 1][0])); w[K[i - 1][1]] = 1 - u; w[K[i][1]] = u; return w; }
  }
  return w;
}
// та же точка на стебле после наклона верхушки: поворот вокруг оси X через pivot, у основания наклона — плавно (как в ключах)
function tiltPoint(G, p, a) {
  const [, py, pz] = G.head.pivot; const s0 = (p[2] - G.head.tilt_z[0]) / (G.head.tilt_z[1] - G.head.tilt_z[0]);
  const f = Math.max(0, Math.min(1, s0)); const th = a * rad(G.head.tilt_deg) * f * f * (3 - 2 * f);
  const y = p[1] - py, z = p[2] - pz, c = Math.cos(th), s = Math.sin(th);
  return [p[0], py + y * c - z * s, pz + y * s + z * c];
}
function headMatrix(G, tilt, arcSigned, headBase) {
  const [px, py, pz] = G.head.pivot;
  const R = mulAll(T(px, py, pz), RX(tilt * rad(G.head.tilt_deg)), T(-px, -py, -pz));
  return mulAll(T(arcSigned * G.head.arc_shift, 0, 0), R, headBase);
}
// 27.10: ступень гена стебля по входной силе (шаги 0.3 / 0.65 / 1.0): 0 — шаг 1, 1 — шаг 2, 2 — шаг 3; −1 — гена нет
function stemStage(gene, sg0, at = [0.5, 0.85]) { if (!gene || !(sg0 > 0)) return -1; return sg0 < at[0] ? 0 : sg0 < at[1] ? 1 : 2; }
function stemWeights(G, gene, sg, d) {
  const st = stemStage(gene, sg);
  sg = gene ? jit(G, sg, d.jitter.stem) : 0;
  const bow = 0, arc = 0;      // Забота v3: стебель не меняется (дуги нет). 26.10: Магнетизм больше не гнёт стебель — он даёт сложные листья
  // Магнетизм: изгиб стебля вбок ослаблен (mag_bow_k), наклон головы к зрителю — прежний
  // наклон головки к зрителю: базовый (в исходном положении бутон повёрнут к камере) + добавка от Магнетизма
  // 27.10: Магнетизм по ступеням — с шага 2 бутон поворачивается к зрителю (head.mag_tilt_steps, в единицах наклона: 1 = tilt_deg°)
  const magT = gene === 'mag' && st >= 0 ? (G.head.mag_tilt_steps || [0, 0, 0])[st] : 0;
  const tilt = Math.max(G.head.min_tilt ?? 0, G.head.base_tilt + (d.tilt_j || 0) + magT + (d.extra_tilt || 0));   // extra_tilt — 28.10: помпон Страстности смотрит на зрителя   // 26.10: без наклона к зрителю от Магнетизма   // 11.10: в исходном положении бутон слегка отклонён от зрителя (base_tilt < 0), Магнетизм наклоняет к зрителю
  // 10.10: Верность — шипы сглаживаются и прижимаются к стеблю (ключ thorn_smooth)
  return { sg, bow, arc, tilt, w: { stem_bow: bow * G.mag_bow_k * d.bow_sign, ...tiltWeights(G, tilt), stem_arc: arc * d.arc_sign, thorn_smooth: 0, branch_hide: (gene === 'mag' || (gene === 'ver' && G.ver_branch)) && sg > 0 ? 1 : 0 } };   // 27.10: при Магнетизме боковая ветвь стебля убрана — правая верхняя веточка листа растёт прямо от стебля   // 26.10: Верность больше не сглаживает шипы — она даёт сердцевидные листья
}
function rollPair(g) { if (g <= 0.5) return [g / 0.5, 0]; const t = (g - 0.5) / 0.5; return [1 - t, t]; }
function placeMat(r, z, phi) { return mul(T(-r * Math.sin(phi), r * Math.cos(phi), z), RZ(phi)); }

// 28.10: Страстность — помпонная роза. Ряды лепестков помпона — отдельные детали rose.glb (v2pomp_r0…, Blender: текст _pompon),
// геометрия уже в системе головки бутона. При гене крупные наружные лепестки розы (j ≥ pompon.hide_from) скрываются,
// спиральный центр остаётся, ряды появляются по шагам (pompon.rows_at). Вызвать один раз после загрузки, до applyRoseColor.
export function addPomponPetals(root, SL, G) {
  const P = G.pompon; if (!P || SL.petals.some((s) => s.pompRow !== undefined)) return;
  const names = []; root.traverse((o) => { if (/^v2pomp_[a-z]\d+$/.test(o.name)) names.push(o.name); });
  names.sort().forEach((nm, k) => SL.petals.push({ name: nm, key: 'p' + nm.slice(7), tt: 1, r: 0, z: 0, phi: 0, j: 100 + k, sens: false, pompRow: nm.slice(7) }));
  if (root.getObjectByName('v2sepal')) SL.petals.push({ name: 'v2sepal', key: 'sep', tt: 1, r: 0, z: 0, phi: 0, j: 200, sens: false, sepal: true });
  if (root.getObjectByName('v2sepal_p')) SL.petals.push({ name: 'v2sepal_p', key: 'sepp', tt: 1, r: 0, z: 0, phi: 0, j: 201, sens: false, sepal: true, sepalPomp: true });   // 29.10: чашелистики под шаром помпона — чашелистики есть всегда   // 28.10: зелёные чашелистики под бутоном (Blender: текст _sepals); при помпоне скрыты — шар садится ниже   // g0, g1 — чаша; i0… — кольца начинки
}
// 30.10: лепестки по шагам генов. Между соседними лепестками спирали (по j) — промежуточное место: середина по высоте, радиусу и углу
// (угол — по ходу спирали). Там стоит копия внутреннего из пары (та же геометрия и ключ — валик, раскрытие, волны как у соседа).
// Какие места видны — решает petals() по G.extra_petals: у каждого гена своя полоса рядов (band, доля от центра 0…1) и число мест на шаг.
// Вызвать один раз после загрузки, до applyRoseColor (материалы копиям раздаёт он).
export function addExtraPetals(root, SL, G) {
  const X = G.extra_petals; if (!X || SL.petals.some((s) => s.extra)) return;
  const main = SL.petals.filter((s) => s.pompRow === undefined && s.pompon === undefined && !s.sepal && /^v2petal_\d+$/.test(s.name)).sort((a, b) => a.j - b.j);
  let n = 0;
  for (let i = 0; i + 1 < main.length; i++) {
    const A = main[i], B = main[i + 1], src = root.getObjectByName(A.name); if (!src) continue;
    let dp = (B.phi - A.phi) % (2 * Math.PI); if (dp < 0) dp += 2 * Math.PI;
    const tt = (A.tt + B.tt) / 2, t = (tt - 0.28) / 0.72; if (t < (X.min_t ?? 0) || t > (X.max_t ?? 1)) continue;
    const c = src.clone(); c.name = 'v2petal_x' + String(n).padStart(2, '0'); src.parent.add(c);
    SL.petals.push({ name: c.name, key: A.key, tt, r: (A.r + B.r) / 2 - (X.inset ?? 0), z: (A.z + B.z) / 2, phi: A.phi + dp / 2, j: (A.j + B.j) / 2, sens: false, extra: true, t });
    n++;
  }
}
// 30.10: Верность — лист-сердце (своя геометрия, не копия листа розы): в плоскости x (поперёк) — y (вверх), кончик вниз (y = −1),
// выемка у черешка — в начале координат, лопасти выше неё. Сетка u (поперёк) × v (от выемки к кончику) — по ней лежит текстура листа (leafg).
// P: W — полуширина (доля длины), H — высота лопастей над выемкой, cup — края приподняты, fold — прогиб вдоль жилки, tip — кончик острее (>1)
function heartLeafGeometry(THREE, P) {
  const NU = 28, NV = 36, pos = [], uv = [], zn = [], idx = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const u = i / NU, v = j / NV, su = 2 * u - 1, au = Math.abs(su);
    const hw = P.W * Math.pow(1 - v, P.tip) * (1 + 0.55 * v) ;                            // полуширина: широкие плечи, острый кончик
    const top = P.H * Math.pow(Math.sin(Math.PI * au), 0.85);                           // верхний край: две круглые лопасти, выемка в середине
    const x = su * hw, y = top * Math.pow(1 - v, 2.2) - v;
    const z = P.cup * su * su * (1 - 0.6 * v) - P.fold * au * (1 - v * 0.5) + P.curl * v * v;   // края чуть вверх, прогиб по жилке, кончик к зрителю
    pos.push(x, y, z); uv.push(u, 1 - v); zn.push(1 - au, 1 - v);   // zones (uv1): x — 1 у центральной жилки, 0 у края; y — 1 у черешка
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv3', g.getAttribute('uv')); g.setAttribute('uv1', new THREE.Float32BufferAttribute(zn, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// рисунок листа-сердца по сетке u × v (u поперёк, v от выемки к кончику; край сетки = контур листа):
// тёмно-зелёный глянец, светлые жилки (центральная и боковые дугами к кончику), золотая кайма. emi — та же кайма и жилки для свечения
function heartLeafTextures(THREE, C) {
  const N = 512, mk = () => { const cv = document.createElement('canvas'); cv.width = cv.height = N; return cv; };
  const cv = mk(), g = cv.getContext('2d'), ce = mk(), e = ce.getContext('2d');
  const grd = g.createLinearGradient(0, 0, N, 0); grd.addColorStop(0, C.edge); grd.addColorStop(0.5, C.body); grd.addColorStop(1, C.edge);
  g.fillStyle = grd; g.fillRect(0, 0, N, N); e.fillStyle = '#000'; e.fillRect(0, 0, N, N);
  const vein = (ctx, col, pts, w0, w1) => { ctx.strokeStyle = col; ctx.lineCap = 'round';
    for (let i = 0; i + 1 < pts.length; i++) { ctx.lineWidth = w0 + (w1 - w0) * i / (pts.length - 1); ctx.beginPath(); ctx.moveTo(...pts[i]); ctx.lineTo(...pts[i + 1]); ctx.stroke(); } };
  const curve = (x0, y0, cx, cy, x1, y1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t; return [a * x0 + b * cx + c * x1, a * y0 + b * cy + c * y1]; });
  const all = [];
  all.push([curve(N / 2, 4, N / 2 + 6, N * 0.5, N / 2, N * 0.97), 5, 1]);   // центральная жилка
  for (let k = 0; k < C.lateral; k++) {                                       // боковые: от центральной дугой наружу и к кончику
    const y0 = N * (0.04 + 0.62 * k / C.lateral), dy = N * (0.16 + 0.05 * k / C.lateral);
    for (const sd of [-1, 1]) all.push([curve(N / 2, y0, N / 2 + sd * N * 0.28, y0 + dy * 0.15, N / 2 + sd * N * 0.47, y0 + dy), 3.2, 1]);
  }
  for (const sd of [-1, 1]) all.push([curve(N / 2, 6, N / 2 + sd * N * 0.2, 2, N / 2 + sd * N * 0.4, 14), 2.5, 1]);   // в лопасти — от выемки
  for (const [p, w0, w1] of all) { vein(g, C.vein, p, w0, w1); vein(e, `rgba(255,255,255,${C.veinGlow})`, p, w0, w1); }
  for (const ctx of [g, e]) { ctx.strokeStyle = ctx === g ? C.rim : '#fff'; ctx.lineWidth = C.rimW; ctx.strokeRect(C.rimW / 2, C.rimW / 2, N - C.rimW, N - C.rimW); }   // кайма — по краю сетки = по контуру листа
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const te = new THREE.CanvasTexture(ce); te.anisotropy = 4;
  return { map: t, emi: te };
}
// веточка: S-дуга от стебля вверх-наружу и к листу; лист-сердце на её конце, кончиком вниз-наружу, лицом к зрителю.
// Узел ver_twig_<место>_<n>: x — наружу, y — вверх, z — к зрителю (матрицу задаёт leaves()). Вызвать один раз после загрузки, до applyRoseColor.
export function addVerTwigs(THREE, root, SL, G, leafScene = null) {   // leafScene — heart_leaf.glb (Blender, blender/heart_leaf.py); без него — лист из кода
  const V = G.ver_twig; if (!V || root.getObjectByName('ver_twig_' + V.places[0].name + '_0')) return;
  let glbLeaf = null; if (leafScene) { leafScene.updateMatrixWorld(true); leafScene.traverse((o) => { if (!glbLeaf && o.isMesh) glbLeaf = o; }); }
  const HL = glbLeaf ? glbLeaf.geometry.clone().applyMatrix4(glbLeaf.matrixWorld) : heartLeafGeometry(THREE, V.leaf);
  if (glbLeaf) { const uv = HL.attributes.uv.clone(); for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); HL.setAttribute('uv', uv); HL.setAttribute('uv3', uv); }   // 31.10: glTF переворачивает v — текстура листа (leaf_ver.png) грузится с flipY
  const C_ = 0, C = V.look || {}, TX = heartLeafTextures(THREE, { body: '#1F3A2E', edge: '#2C4A3B', vein: '#9DB39A', rim: '#D7B46A', veinGlow: 0.25, rimW: 10, lateral: 6, ...C });
  // свет в сцене рассчитан на шейдеры розы — у обычного материала лист выгорает. Цвет листа задаёт свечение по рисунку (emissiveMap),
  // освещение — лишь лёгкий объём (lit) и блики лака
  // 30.10: цвет — как у остальных листьев розы (Забота, Магнетизм): тот же материал листа, его раскрасит applyRoseColor (слот 'ver', текстура сердца).
  // Для шейдера листа: uv3 (leafg) — сетка листа, uv1 (zones) — x 1 у средней жилки … 0 у края, y 1 у черешка … 0 у кончика
  { const Pp = HL.attributes.position, zn = new Float32Array(Pp.count * 2); let hw = 0; for (let i = 0; i < Pp.count; i++) hw = Math.max(hw, Math.abs(Pp.getX(i)));
    for (let i = 0; i < Pp.count; i++) { zn[i * 2] = 1 - Math.abs(Pp.getX(i)) / hw; zn[i * 2 + 1] = Math.min(1, Math.max(0, 1 + Pp.getY(i))); }
    HL.setAttribute('uv1', new THREE.BufferAttribute(zn, 2)); if (!HL.getAttribute('uv3')) HL.setAttribute('uv3', HL.getAttribute('uv')); }
  let roseLeafM = null; root.traverse((o) => { if (!roseLeafM && o.isMesh && (o.material.name || '').startsWith('rose_leaf_')) roseLeafM = o.material; });
  const verLeafM = roseLeafM ? Object.assign(roseLeafM.clone(), { name: 'rose_leaf_ver' }) : null;
  const LM = glbLeaf && glbLeaf.material.map ? glbLeaf.material.map : TX.map;   // рисунок листа из Blender (жилки, кайма)
  const heartM = new THREE.MeshPhysicalMaterial({ name: 'ver_heart', map: LM, color: new THREE.Color().setScalar(C.lit ?? 0.25),   // 30.10: тёмный лак: цвет — немного свечения по рисунку,
    emissive: new THREE.Color(1, 1, 1), emissiveMap: LM, emissiveIntensity: C.tone ?? 0.3, roughness: C.roughness ?? 0.22,          // объём — блики лака на выпуклостях между жилками (рельеф из Blender)
    clearcoat: C.clearcoat ?? 0.8, clearcoatRoughness: C.ccRough ?? 0.06, specularIntensity: C.spec ?? 0.35, side: THREE.DoubleSide, envMapIntensity: C.env ?? 0.22 });
  let twigM = null; root.traverse((o) => { if (!twigM && o.isMesh && o.material.name === 'rose_stem') twigM = o.material; });   // 30.10: черешок — материал стебля модели (тот же металл; applyRoseColor раскрасит его как стебель)
  if (!twigM) twigM = new THREE.MeshPhysicalMaterial({ name: 'rose_stem', color: 0xa4aab2, metalness: 1, roughness: 0.16 });
  // 30.10: листья растут прямо из стебля (как на референсе): места — высота по стеблю (h 0 — основание, 1 — под бутоном) и сторона,
  // поочерёдно слева и справа; где именно стебель на этой высоте — считает placeVerTwigs по сетке стебля
  const VZ = G.ver_zab;
  if (VZ) for (const sl of SL.leaves) {   // сердце на месте пластинки листа: основание — у черешка, кончик — к кончику листа, лицо — как у листа
    const node = root.getObjectByName(sl.mesh); if (!node) continue;
    let blade = null; node.traverse((o) => { if (!blade && o.isMesh && (o.material.name || '').startsWith('rose_leaf_')) blade = o; }); if (!blade) continue;
    node.updateMatrixWorld(true);
    const toNode = new THREE.Matrix4().copy(node.matrixWorld).invert().multiply(blade.matrixWorld);
    const BP = blade.geometry.attributes.position, BN = blade.geometry.attributes.normal, BU = blade.geometry.attributes.uv;
    const base = new THREE.Vector3(), tip = new THREE.Vector3(), nrm = new THREE.Vector3(), tv = new THREE.Vector3(); let nb = 0, nt = 0;
    let pet = null; node.traverse((o) => { if (!pet && o.isMesh && (o.material.name || '').startsWith('rose_petiole_')) pet = o; });
    for (let i = 0; i < BP.count; i++) { const vv = 1 - BU.getY(i); tv.fromBufferAttribute(BP, i);
      if (vv < 0.04) { base.add(tv); nb++; } else if (vv > 0.96) { tip.add(tv); nt++; }
      if (vv > 0.3 && vv < 0.7 && Math.abs(BU.getX(i) - 0.5) < 0.15) nrm.add(tv.fromBufferAttribute(BN, i)); }
    if (!nb || !nt) continue;
    base.divideScalar(nb).applyMatrix4(toNode); tip.divideScalar(nt).applyMatrix4(toNode); nrm.transformDirection(toNode);
    if (pet) { const toN2 = new THREE.Matrix4().copy(node.matrixWorld).invert().multiply(pet.matrixWorld), PP = pet.geometry.attributes.position; let best = -1;   // 31.10: основание листа — точно на конце черешка
      for (let i = 0; i < PP.count; i++) { tv.fromBufferAttribute(PP, i).applyMatrix4(toN2); const d2 = tv.lengthSq(); if (d2 > best) { best = d2; base.copy(tv); } } }
    const dir = tip.clone().sub(base), Lb = dir.length(); dir.normalize();
    if (nrm.dot(new THREE.Vector3(0, 1, 0)) < 0) nrm.negate();
    const Ly = dir.clone().negate(), Lz = nrm.addScaledVector(dir, -nrm.dot(dir)).normalize(), Lx = new THREE.Vector3().crossVectors(Ly, Lz);
    const k = Lb / 1.12 * (VZ.k ?? 1);
    const g = new THREE.Group(); g.name = 'ver_hl_' + sl.name; g.visible = false; g.userData.blade = blade; node.add(g);
    const hm = new THREE.Mesh(HL, verLeafM ? verLeafM.clone() : heartM); hm.name = 'ver_heartleaf_' + sl.name; hm.castShadow = hm.receiveShadow = true;
    const b0 = base.clone(), ext = (VZ.ext ?? 0) * Lb;   // 31.10: черешок длиннее — продолжение до листа, лист сдвинут на его конец
    base.addScaledVector(dir, (VZ.shift ?? 0) * Lb + ext); base.y += ext * 0.15;
    if (ext > 0) { let pm = null; root.traverse((o) => { if (!pm && o.isMesh && o.material.name === 'rose_stem') pm = o.material; });
      const mid = b0.clone().lerp(base, 0.5); mid.y += ext * 0.12;
      const tg = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(b0, mid, base), 16, VZ.r ?? 0.012, 6, false);
      const tm = Object.assign((pm || new THREE.MeshStandardMaterial({ color: 0xa4aab2, metalness: 1, roughness: 0.2 })).clone(), { name: 'rose_petiole_ver' });
      const tube = new THREE.Mesh(tg, tm); tube.name = 'ver_hl_pet_' + sl.name; tube.castShadow = true; g.add(tube); }
    hm.matrixAutoUpdate = false; hm.matrix.makeBasis(Lx, Ly, Lz).scale(new THREE.Vector3(k, k, k)).setPosition(base);
    { const o = new THREE.Vector3().applyMatrix4(hm.matrix.clone().invert()); hm.userData.anchor = [o.x, -o.z, o.y]; }   // опора ветра — место крепления листа к стеблю, как у пластинки
    g.add(hm);
  }
  for (const p of V.places) {
    const T0 = { ...V.twig, ...(p.twig || {}) }, place = p.name, n = 0;
    const tw = new THREE.Group(); tw.name = `ver_twig_${place}_${n}`; tw.visible = false; tw.userData.verPlace = p; root.add(tw);
    // 30.10: черешок — от стебля наружу и плавно чуть вверх (выгиб вверх к концу, как на референсе), без провиса; up — подъём конца (доля длины)
    // 30.10 (по разметке): из стебля почти горизонтально, к листу — загиб вверх (крючком); лист выше начала черешка
    const L = T0.len, up = V.twig.up ?? 0.45, path = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(L * 0.45, -L * 0.02, 0),
      new THREE.Vector3(L * 0.88, L * up * 0.2, 0), new THREE.Vector3(L, L * up, 0));
    const geo = new THREE.TubeGeometry(path, 40, V.r, 8, false);
    { const P = geo.attributes.position, c = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { const k = Math.floor(i / 9) / 40; c.copy(path.getPointAt(Math.min(1, k))); const f = 1 - 0.5 * k; P.setXYZ(i, c.x + (P.getX(i) - c.x) * f, c.y + (P.getY(i) - c.y) * f, c.z + (P.getZ(i) - c.z) * f); } geo.computeVertexNormals(); }   // к листу тоньше
    const tube = new THREE.Mesh(geo, twigM); tube.name = `ver_twig_stick_${place}_${n}`; tube.castShadow = true; tw.add(tube);
    const leaf = new THREE.Mesh(HL, verLeafM || heartM); leaf.name = `ver_heart_${place}_${n}`;
    leaf.castShadow = true; leaf.receiveShadow = true; leaf.matrixAutoUpdate = false;
    const end = path.getPointAt(1), k = p.k ?? T0.k;
    { // 30.10: лист лицом вверх, как у Заботы: кончик — наружу и чуть вниз (droop), к зрителю — на угол a; лицо — вверх с наклоном к зрителю (view)
      const LP = V.pose || {}, d = rad((LP.droop ?? 15) + (p.tilt || 0)), a = rad((LP.toView ?? 15) + (p.turn || 0)), vw = rad(LP.view ?? 30);
      const t = new THREE.Vector3(Math.cos(d) * Math.cos(a), -Math.sin(d), Math.cos(d) * Math.sin(a)).normalize();
      const nn = new THREE.Vector3(0, Math.cos(vw), Math.sin(vw)); nn.addScaledVector(t, -nn.dot(t)).normalize();
      const Ly = t.clone().negate(), Lz = nn, Lx = new THREE.Vector3().crossVectors(Ly, Lz);   // лист: кончик −y, лицо +z
      leaf.matrix.makeBasis(Lx, Ly, Lz).scale(new THREE.Vector3(k, k, k)).setPosition(end); }
    // опора ветра листа — его выемка у конца черешка (uAnc по умолчанию 0): лист качается вокруг места, где сидит на черешке, и не отходит от него
    tw.add(leaf);
  }
}
// 31.10: Верность — ветка из Blender (blender/ver_branch.py, по фото-референсу): у каждого листа своя группа «черешок + лист»,
// начало группы — точка на стебле, черешок входит в выемку листа (одна модель — не отрываются). Ставит на стебель placeVerTwigs.
// Верность 2.1: Blender geometry with the rose leaf material and shared wind attachments.
export function addVerBranch(THREE, root, SL, G, scene) {
  if (!scene || !G.ver_branch) return;
  for (const name of Object.keys(G.ver_branch.leaves)) {
    if (root.getObjectByName('ver_br_' + name)) continue;
    const src = scene.getObjectByName('vb_' + name);
    if (!src) continue;
    const g = src.clone(true); g.name = 'ver_br_' + name; g.visible = false;
    // The Blender export already uses the rose's coordinate system and attaches to its stem.
    const anchor = src.userData.anchor;
    if (!Array.isArray(anchor) || anchor.length !== 3 || !anchor.every(Number.isFinite)) throw new Error('Missing exported branch anchor: ' + name);
    // The mesh cap is the authority. Gene JSON may come from an older asset revision.
    g.userData.verAssetAnchor = anchor.slice();
    g.userData.anchor = anchor.slice();
    G.ver_branch.leaves[name].anchor = anchor.slice();
    const slot = ({S3L:'L2',S3R:'R2',T0:'L1',T1:'R1',I1:'L3',L0:'L1',I2:'R1',I3:'R2',L4:'L2',L5:'L3',R4:'R3'})[name] || name;
    g.traverse(o => { if(o.isMesh) {
      o.castShadow = o.receiveShadow = true; o.material = o.material.clone();
      o.material.name = o.material.name.replace(/^(rose_(?:leaf|petiole)_).+$/, '$1' + slot);
      o.material.side = THREE.DoubleSide; o.userData.verFidelity = true;
      o.userData.verHeartDetail = ['L1', 'R1', 'L2', 'R2', 'R3', 'T0', 'S3L', 'S3R'].includes(name) && o.material.name.startsWith('rose_leaf_');
    } });
    root.add(g);
  }
}
// 30.10: ставит видимые листья Верности на стебель: средняя линия стебля — по его сетке с текущими ключами формы
// (по высоте, от основания вверх, каждый срез — только вершины рядом с предыдущим центром, чтобы боковая ветвь не сбивала).
// Вызывать после applyRoseState. Система — корень розы (three.js, Y вверх; зритель — +z).
const _stemLine = { mesh: null };
export function placeVerTwigs(THREE, root, headY = null) {   // headY — низ головки в мире (dome.headBox().y0): листья не заходят в лепестки
  root.traverse((o) => { const b = o.userData.blade; if (!b) return; if (o.visible) b.visible = false; else if (b !== o.parent) b.visible = true; });   // 30.10: сердце вместо пластинки листа (если пластинка — сам узел листа, его видимость задаёт applyRoseState)
  const tws = []; root.children.forEach((o) => { if (o.userData.verPlace && o.visible) tws.push(o); }); if (!tws.length) return;
  if (!_stemLine.mesh) { let best = null; root.traverse((o) => { const r = o.isMesh && o.material.userData && o.material.userData.rose; if (r && r.kind === 'stem' && !r.petiole && !r.rachis && (!best || o.geometry.attributes.position.count > best.geometry.attributes.position.count)) best = o; }); _stemLine.mesh = best; }
  const st = _stemLine.mesh; if (!st) return;
  root.updateMatrixWorld(true);
  const g = st.geometry, P = g.attributes.position, MP = g.morphAttributes.position || [], w = st.morphTargetInfluences || [];
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(st.matrixWorld), v = new THREE.Vector3(), pts = [];
  for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i); for (let k = 0; k < MP.length; k++) if (w[k]) { v.x += w[k] * MP[k].getX(i); v.y += w[k] * MP[k].getY(i); v.z += w[k] * MP[k].getZ(i); } v.applyMatrix4(toRoot); pts.push(v.x, v.y, v.z); }
  let y0 = 1e9, y1 = -1e9; for (let i = 1; i < pts.length; i += 3) { y0 = Math.min(y0, pts[i]); y1 = Math.max(y1, pts[i]); }
  const NB = 60, bins = Array.from({ length: NB }, () => []);
  for (let i = 0; i < pts.length; i += 3) bins[Math.min(NB - 1, Math.floor((pts[i + 1] - y0) / (y1 - y0) * NB))].push(i);
  const line = []; let cx = null, cz = null;
  for (let b = 0; b < NB; b++) { let sx = 0, sz = 0, n = 0;
    for (const i of bins[b]) { if (cx !== null && Math.hypot(pts[i] - cx, pts[i + 2] - cz) > 0.09) continue; sx += pts[i]; sz += pts[i + 2]; n++; }
    if (n) { cx = sx / n; cz = sz / n; } if (cx !== null) line.push([y0 + (b + 0.5) / NB * (y1 - y0), cx, cz]); }
  const at = (y) => { let a = line[0]; for (const q of line) { if (q[0] >= y) { const t = a === q ? 0 : (y - a[0]) / (q[0] - a[0]); return [a[1] + (q[1] - a[1]) * t, a[2] + (q[2] - a[2]) * t]; } a = q; } return [a[1], a[2]]; };
  for (const tw of tws) {
    const p = tw.userData.verPlace, y = y0 + p.h * (y1 - y0), [x, z] = at(y), s = (p.s ?? 1) * (p.rel ? (y1 - y0) / p.rel : 1), side = p.side, yaw = (p.yaw || 0) * Math.PI / 180;
    // x — наружу (side), y — вверх, z — к зрителю; при side = −1 зеркально (лицо листа всё равно к зрителю); yaw — разворот вокруг стебля
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    tw.matrixAutoUpdate = false;
    tw.matrix.set(side * c * s, 0, sn * s, x, 0, s, 0, y, -side * sn * s, 0, c * s, z, 0, 0, 0, 1);
    tw.matrixWorldNeedsUpdate = true;
  }
  if (headY !== null) {   // 01.11: листья не заходят в головку и не наслаиваются: по каждой стороне сверху вниз — лист ниже предыдущего (или головки)
    root.updateMatrixWorld(true); const sy = new THREE.Vector3().setFromMatrixScale(root.matrixWorld).y || 1, box = new THREE.Box3(), sw = new THREE.Vector3();
    const stemW = (yr) => { const [x, z] = at(yr); return sw.set(x, yr, z).applyMatrix4(root.matrixWorld).x; };
    const items = tws.map((tw) => { box.setFromObject(tw); return { tw, b: box.clone() }; });
    for (const side of [-1, 1]) {
      const list = items.filter((it) => Math.sign(it.b.getCenter(sw).x - stemW(it.tw.matrix.elements[13])) === side).sort((a, b) => b.b.max.y - a.b.max.y);
      let limit = headY - 0.04;
      for (const it of list) {
        const over = it.b.max.y - limit;
        if (over > 0) { const e = it.tw.matrix.elements, y = e[13] - over / sy, [x, z] = at(y); e[12] = x; e[13] = y; e[14] = z; it.tw.matrixWorldNeedsUpdate = true; it.b.translate(sw.set(0, -over, 0)); }
        limit = it.b.min.y + 0.2 * (it.b.max.y - it.b.min.y);   // следующий лист — ниже (лёгкое перекрытие кончика допустимо)
      }
    }
    root.updateMatrixWorld(true);
  }
}
// матрица веточки (Blender): начало — точка a, x — наружу (side = ±1), z — вверх, y — к/от зрителя; yaw — разворот вокруг вертикали
function twigMatrix(a, side, yaw, s) {
  // x — наружу, z — вверх, y — от зрителя (тогда лицевая сторона листа смотрит на зрителя с обеих сторон стебля; при side = −1 — зеркально)
  const c = Math.cos(yaw * side), sn = Math.sin(yaw * side);
  const X = [side * c, side * sn, 0], Y = [-sn, c, 0], Z = [0, 0, 1];
  return [[X[0] * s, Y[0] * s, Z[0] * s, a[0]], [X[1] * s, Y[1] * s, Z[1] * s, a[1]], [X[2] * s, Y[2] * s, Z[2] * s, a[2]], [0, 0, 0, 1]];
}
// какие промежуточные места видны: по каждому гену — первые steps[шаг] мест его полосы, по кругу вразбивку; общий предел max
function extraShown(G, SL, bud) {
  const X = G.extra_petals, on = new Set(); if (!X) return on;
  const all = SL.petals.filter((s) => s.extra);
  for (const [g, C] of Object.entries(X.genes || {})) {
    const st = stemStage(g, bud[g] || 0); if (st < 0) continue;
    const want = (C.steps || [])[st] || 0;
    const pool = all.filter((s) => s.t >= C.band[0] && s.t <= C.band[1] && !on.has(s.name)).sort((a, b) => a.j - b.j);   // места, уже занятые другим геном, не считаются — у каждого гена своя прибавка
    if (C.order === 'outer' || C.order === 'inner') { if (C.order === 'outer') pool.reverse(); for (const s of pool.slice(0, want)) on.add(s.name); continue; }   // 30.10: 'outer' — сначала самые наружные места (венец Харизмы), 'inner' — от центра (высокий центр Нежности)
    // вразбивку: 0, n/2, n/4, 3n/4… — новые лепестки распределены по кругу, а не кучей
    const order = []; const used = new Set(); for (let div = 1; order.length < pool.length && div <= 64; div *= 2) for (let k = 0; k < div; k++) { const i = Math.floor((k + 0.5) * pool.length / div); if (!used.has(i) && i < pool.length) { used.add(i); order.push(pool[i]); } }
    for (let i = 0; i < pool.length; i++) if (!used.has(i)) order.push(pool[i]);
    for (const s of order.slice(0, want)) on.add(s.name);
  }
  return new Set([...on].slice(0, X.max ?? 99));
}
function petals(G, SL, bud, d) {
  const J = d.jitter, chaV = d.cha_v || 0;
  const sens = jit(G, bud.sens || 0, J.sens), rom = jit(G, bud.rom || 0, J.rom);
  const reflex = jit(G, bud.reflex || 0, J.reflex), flame = jit(G, bud.flame || 0, J.flame);
  const fst = G.pompon ? stemStage('flame', bud.flame || 0) : -1, fPet = fst >= 0 && fst < (G.pompon.full_from ?? 0) ? (G.pompon.extra_petals || [])[fst] || 0 : 0;   // 29.10: Страстность шаги 1–2 — роза пышнее: запасные лепестки s0…s4 встают между рядами
  const shown = new Set(d.sens_order.slice(0, Math.max(G.sens_petals === false ? 0 : Math.floor(5 * sens + 0.5), fPet)));   // 28.10: Чувственность больше не добавляет лепестки (sens_petals: false) — число лепестков у Страстности
  const HR = RZ(rad(d.head_rot)); const out = [];
  const xOn = extraShown(G, SL, bud);   // 30.10: лепестки по шагам генов
  for (const s of SL.petals) {
    if (s.sens && !shown.has(parseInt(s.key.slice(1), 10))) { out.push({ name: s.name, visible: false }); continue; }
    if (s.extra && !xOn.has(s.name)) { out.push({ name: s.name, visible: false }); continue; }
    const PP = G.pompon, pst = stemStage('flame', bud.flame || 0), pfull = !!PP && pst >= (PP.full_from ?? 0);   // 29.10: помпон растёт по шагам — до full_from он только начинка внутри обычной розы
    if (s.sepal) { const pompOn = pfull && PP.keep_outer === undefined; /* 29.10: при шаге 3 с наружными лепестками розы — обычные чашелистики розы (чашелистики шара рассчитаны на большой шар и висели в воздухе) */ out.push(pompOn === !!s.sepalPomp ? { name: s.name, visible: true, s, lean: 0, w: {}, pomp: s.sepalPomp ? mulAll(T(0, 0, 0), S(1)) : HR } : { name: s.name, visible: false }); continue; }   // 29.10: при помпоне — свой набор под шаром   // 28.10: чашелистики — с головкой (поворот головы как у сердцевины)
    if (s.pompRow !== undefined) {   // 28.10: ряд помпона — геометрия в системе головки, место не меняется; виден с нужного шага Страстности
      const PG = PP.partner || {}, pv = { reflex, rom, sens, cha: jit(G, bud.cha || 0, J.cha) };   // 29.10: второй ген виден и в помпоне — форма шара и плотность начинки
      let pxy = 0, pz = 0, rOff = 0; for (const g in PG) { const x = pv[g] || 0; if (x > 0) { const cv = (v) => Array.isArray(v) ? (x < 0.67 ? v[0] + (v[1] - v[0]) * Math.max(0, x - 0.33) / 0.34 : v[1] + (v[2] - v[1]) * (x - 0.67) / 0.33) : (v || 0) * x; /* массив — значения на шагах 1/2/3 второго гена */ pxy += cv(PG[g].xy); pz += cv(PG[g].z); if (PG[g].rows && x >= (PG[g].rows_at ?? 0.5)) rOff = Math.max(rOff, PG[g].rows); } }
      const ra = PP && pst >= 0 ? (pfull ? PP.rows_at[Math.max(0, pst - rOff)] : PP.part.rows[pst]) : null, vis = !!ra && (ra.includes(s.pompRow) || (pfull && /^g/.test(s.pompRow) && PP.rows_at[pst].includes(s.pompRow))) && !(pfull && PP.keep_outer !== undefined && (PP.guard_hide || []).includes(s.pompRow));   /* 29.10: чашу помпона заменяют наружные лепестки розы */
      const sc = vis ? (pfull ? (PP.scale || [1, 1, 1])[pst] : PP.part.scale[pst]) : 1, zc = PP.zc || 0, dzz = pfull ? (PP.dz || 0) : (PP.part.dz?.[pst] || 0);
      const gs = pfull && PP.keep_outer !== undefined ? (PP.guard_scale ?? 1) : 1; /* 29.10: с наружными лепестками розы шар меньше — сидит внутри их чаши */ const sxy = pfull ? gs * sc * (1 + pxy) : sc, sz = pfull ? gs * sc * (PP.sz ?? 1) * (1 + pz) * (PP.keep_outer !== undefined && /^g/.test(s.pompRow) ? (PP.cup_z ?? 1) : 1) : sc;   /* край чаши ниже — не проходит сквозь наружные лепестки розы */   // шар растёт с шагом вокруг своего центра — взаимно однозначно, касаний не добавляет
      out.push(vis ? { name: s.name, visible: true, s, lean: 0, w: {}, pomp: mulAll(pfull ? S(1) : HR, T(0, 0, (PP.pivot ?? zc) + dzz), [[sxy, 0, 0, 0], [0, sxy, 0, 0], [0, 0, sz, 0], [0, 0, 0, 1]], T(0, 0, -(PP.pivot ?? zc))) } : { name: s.name, visible: false }); continue;
    }
    if (s.pompon !== undefined) {   // 28.10: помпон Страстности — лепесток лежит на шаре черепицей: основание на шаре, кончик вниз вдоль поверхности и чуть наружу (lift)
      const rows = pst < 0 ? 0 : PP.rows_at[pst];
      if (s.row >= rows) { out.push({ name: s.name, visible: false }); continue; }
      const th = s.theta, ph = s.phi + rad(d.head_rot), lift = rad(PP.lift);
      const a = rad(PP.src_tilt), dlt = Math.PI / 2 + th - lift - a;   // поворот кончика лепестка: от его наклона в модели до касательной к шару
      const P0 = [-Math.sin(ph) * Math.sin(th) * PP.r0, Math.cos(ph) * Math.sin(th) * PP.r0, PP.zc + Math.cos(th) * PP.r0];
      out.push({ name: s.name, visible: true, s, lean: 0, w: {}, pomp: mulAll(T(P0[0], P0[1], P0[2]), RZ(ph), RX(-dlt), S(PP.scale)) });
      continue;
    }
    if (PP && pst >= 0 && (pfull ? s.j >= PP.hide_from && !((s.tt - 0.28) / 0.72 >= (PP.keep_outer ?? 2)) : s.j < PP.part.hide_in[pst])) { out.push({ name: s.name, visible: false }); continue; }   // полный помпон — розы нет; начинка — убраны только внутренние лепестки   // крупные наружные лепестки розы уступают место шару
    const t = (s.tt - 0.28) / 0.72;
    const phi = s.phi + rad(d.head_rot);
    let asym = 1 - G.rom_asym * (1 + Math.cos(phi - rad(d.rom_dir))) / 2;
    const az = phi + Math.PI / 2;
    // со стороны стебля внешний ряд раскрывается меньше (иначе ложится на чашелистики); 11.10: только у внешних рядов — внутренние раскрываются равномерно, иначе соседние лепестки под разными углами входят друг в друга
    asym *= 1 - G.stem_side_damp * Math.max(0, Math.cos(az - rad(G.stem_side_deg))) ** 2 * clamp01((t - (G.rom_row?.side_from ?? 0)) / 0.15);
    // 11.10: Романтичность раскрывает весь бутон, а не только внешний ряд: наклон растёт от внутренних рядов к внешним (rom_row: с какого ряда, степень)
    const RR = G.rom_row || { from: 0.7, pow: 1.5 };
    const sm = (a, b, x) => { const q = clamp01((x - a) / (b - a)); return q * q * (3 - 2 * q); };
    const rowk = sm(RR.from, RR.peak, t) * (1 - RR.outer_damp * sm(RR.peak + 0.05, 1, t)) * ((RR.k || {})[s.key] ?? 1)
      * (1 - sens * clamp01((0.8 - t) / 0.1));   // с лепестками Чувственности средние ряды теснее — раскрывается только внешний ряд;   // k — поправка отдельных лепестков (подобрана проверкой касаний)
    // Чувственность: внешние ряды чуть раскрываются; вместе с Романтичностью наклон не больше, чем у одной Романтичности на шаге 5
    // бутон крупнее → внешний ряд ближе к чашелистикам стебля, поэтому предел наклона с Чувственностью ниже (lean_cut)
    const lean = rad(Math.min(G.rom_lean_deg * rowk * asym * (1 - G.sens_bloom.lean_cut * sens),
      G.rom_lean_deg * rom * rowk * asym + G.sens_bloom.open_deg * sens * rowk));
    const w = {};
    // 11.10: Страстность больше не вытягивает лепестки языками пламени (ключи petal_flame* не используются) — она даёт мелкие волны по краю, см. ruffle в rose_color.js
    const rollG = G.sens_roll ? sens * (G.sens_roll.k ?? 1) : (G.reflex_roll === false ? 0 : reflex);   // 29.10 (вечер): валик по краю (формы petal_roll из Blender) — теперь у Чувственности
    if (!(rollG > 0)) { /* нет валика */ }
    else if (G.sens_roll?.wide && !s.sens && s.j >= (G.sens_roll.wide_from_j ?? 15)) { w.petal_roll_w = Math.min(1, rollG * (G.sens_roll.wide ?? 1) * (0.85 + 0.15 * (d.roll_str ? d.roll_str[s.key] ?? 1 : 1))); }   // 29.10 (вечер): широкий валик — у всех лепестков наружного ряда
    else if (!s.sens && s.j >= 15 && d.roll_set.includes(s.j)) {
      const side = d.roll_side ? d.roll_side[s.key] : 'c';
      const base = { c: 'petal_roll', L: 'petal_roll_L', R: 'petal_roll_R' }[side];
      let rg = Math.min(1, rollG * (d.roll_str ? d.roll_str[s.key] : 1));
      if (s.j < 17) rg = Math.min(G.roll_inner_cap, rg * G.roll_inner_cap);
      if (G.sens_roll?.wide && s.j >= (G.sens_roll.wide_from_j ?? 15)) w.petal_roll_w = Math.min(1, rg * (G.sens_roll.wide ?? 1));   // 29.10 (вечер): широкий валик до середины лепестка (ключ petal_roll_w, Blender)
      else { const [hw, fw] = rollPair(rg); w[base + '_h'] = hw; w[base] = fw; }
    } else if ((s.sens || s.j < 15) && rollG > 0 && !G.sens_roll?.outer_only) {
      // внутренние ряды и лепестки Чувственности: тонкая отогнутая кромка (свой ключ у каждого лепестка, подобран по зазору).
      // (11.10: затухание кромки от Страстности убрано — языков пламени больше нет.)
      let rg = Math.min(1, rollG * (d.roll_str ? d.roll_str[s.key] : 1));
      if (rg > 0) { const [hw, fw] = rollPair(rg); w.petal_roll_h = hw; w.petal_roll = fw; }
    }
    const guard = pfull && t >= (PP.keep_outer ?? 2);   // 29.10: наружные лепестки розы вокруг помпона — чашей, обнимают шар снизу
    const tl = reflex > 0 ? ((G.tea_lean || {})[s.key] || 0) * Math.min(1, reflex / 0.67) : 0;   // 29.10: в бокале Нежности нижний наружный лепесток не висит тряпкой — прижат к бокалу
    if (G.cha_point && chaV > 0 && s.j >= (G.cha_point.from_j ?? 15)) {   // 29.10 (вечер): Харизма — острый кончик: оба боковых края у вершины заворачиваются назад (формы petal_roll_L/R)
      const cg = Math.min(1, chaV * (G.cha_point.k ?? 1)) * (1 - (w.petal_roll_w || 0)); const [hw, fw] = rollPair(cg);   // с широким валиком Чувственности края не заворачиваются второй раз (иначе формы складываются — заломы)
      for (const b of ['petal_roll_L', 'petal_roll_R']) { w[b + '_h'] = Math.max(w[b + '_h'] || 0, hw); w[b] = Math.max(w[b] || 0, fw); } }
    out.push({ name: s.name, visible: true, s, lean: (guard ? lean * (PP.guard_k ?? 0.4) - rad(PP.guard_close ?? 0) : lean) - rad(tl), w });
  }
  // 11.10: лепесток не раскрывается сильнее, чем те, что лежат снаружи и рядом с ним (иначе входит в них).
  // Идём от внешних к внутренним; «рядом» — по углу ближе rom_row.cover_deg.
  const vis = out.filter((p) => p.visible).sort((a, b) => b.s.tt - a.s.tt);
  const CD = rad(G.rom_row?.cover_deg ?? 0);
  if (CD > 0) for (let i = 0; i < vis.length; i++) for (let k = 0; k < i; k++) {
    const a = vis[i], o = vis[k]; if (o.s.tt <= a.s.tt) continue;
    let dphi = Math.abs(a.s.phi - o.s.phi) % (2 * Math.PI); if (dphi > Math.PI) dphi = 2 * Math.PI - dphi;
    if (dphi < CD) a.lean = Math.min(a.lean, o.lean * (G.rom_row.cover_k ?? 1));   // cover_k < 1: внутренний — заметно меньше внешнего (оси поворота у них на разной высоте)
  }
  for (const p of out) if (p.visible) {
    if (p.pomp) { p.local = p.pomp; delete p.pomp; delete p.s; delete p.lean; continue; }
    let M = mul(HR, placeMat(p.s.r, p.s.z, p.s.phi));
    if (p.lean) M = mul(M, RX(-p.lean));
    p.local = M; delete p.s; delete p.lean;
  }
  return out;
}
function cupState(G, cha, d) {
  const gw = clamp01((cha - G.vine.cup_from) / (1 - G.vine.cup_from)) * (G.vine.cup_max ?? 1);   // чашелистики появляются последними, когда лоза дорастает до бутона
  const w = { cup_grow: gw, cup_wide: gw * d.cup_wide };
  for (let k = 0; k < 5; k++) w['cup_short_' + k] = gw * d.cup_short[k];
  return { parts: ['cup', 'cup_tip_' + d.cup_tip, 'cup_in_' + d.cup_inner], w };
}
// ступень Заботы по входной силе гена (как у Магнетизма): 0 — шаг 1, 1 — шаг 2, 2 — шаг 3; −1 — гена нет
function zabStage(G, gene, sg0) { if (gene !== 'zab' || !(sg0 > 0)) return -1; const [a, b] = G.zab_stages?.at ?? [0.5, 0.85]; return sg0 < a ? 0 : sg0 < b ? 1 : 2; }
function verHeart(G, sg0, slot) { const st = stemStage('ver', sg0); const H = G.ver_hearts; if (!H || st < 0) return st >= 0; return H[st].includes(slot); }
function leaves(G, SL, gene, sg0, chaOn, d, romOn = false) {
  // 30.10: Верность — листья стоят ровно как у Заботы (её шаг 1: те же черешки и боковая ветвь), вместо пластинки листа — сердце (ver_hl_*),
  // форма сердца проявляется по шагам (ключ heart листа из Blender)
  const VZ = G.ver_zab, verZ = !!VZ && gene === 'ver' && sg0 > 0, hk = verZ ? (VZ.heart_steps || [0.25, 0.65, 1])[stemStage('ver', sg0)] : 0;
  const verSt = gene === 'ver' && sg0 > 0 ? stemStage('ver', sg0) : -1;
  if (verZ) { gene = 'zab'; sg0 = VZ.sg ?? 0.3; }
  const { sg, bow, arc, tilt } = stemWeights(G, gene, sg0, d); const out = [];
  // 27.10: Забота по ступеням — каждый шаг добавляет свой признак: 1 — лодочка, 2 — + листья тянутся к бутону, 3 — + капли в листьях (rose_dew.js)
  const zst = zabStage(G, gene, sg0), ZS = G.zab_stages;
  const zk = (key) => (zst >= 0 && ZS ? ZS[key][zst] : clamp01(sg));
  for (const sl of SL.leaves) {
    const inPalm = d.palm_set.includes(sl.name);
    const palmOn = gene === 'zab' && sl.upper && inPalm;
    const limw = chaOn ? (G.cup_leaf_k_wrap[sl.name] ?? 1) : 1, limp = chaOn ? (G.cup_leaf_k_palm[sl.name] ?? 1) : 1;
    // 10.10: Верность больше не оборачивает листья вокруг стебля — она убирает зубцы на краю листа (ключ leaf_smooth)
    const w = { leaf_front: 0, leaf_wrap: 0, leaf_palm: palmOn ? sg * limp : 0, leaf_smooth: 0 };
    // 26.10: Верность — сердцевидный лист: ключ leaf_heart (шаг 1) → leaf_heart_big (шаг 3, крупнее, выемка глубже)
    // 27.10: Верность по ступеням — сердец больше с каждым шагом: шаг 1 — верхняя пара, шаг 2 — четыре, шаг 3 — все (G.ver_hearts)
    const heartOn = gene === 'ver' && sg > 0 && verHeart(G, sg0, sl.name);
    if (heartOn) { const g = clamp01((sg - 0.3) / 0.7); w.leaf_heart = 1 - g; w.leaf_heart_big = g; }   // 27.10: шаги 0.3 / 0.65 / 1.0
    // мягкий лист: складка / провис / волна из сида; при сильных генах стебля там, где листья сходятся, — приглушается
    const damp = (G.leaf_soft_damp[`${gene}|${chaOn ? 1 : 0}`] || {})[sl.name] || {};
    const [ra, rb] = G.leaf_soft_damp_ramp; const r = Math.max(0, Math.min(1, (sg - ra) / (rb - ra)));
    for (const k of G.leaf_soft_keys) w[k] = d.leaf_soft[sl.name][k] * (1 - (1 - (damp[k] ?? 1)) * r);
    if (heartOn && G.ver_heart) { for (const k of G.leaf_soft_keys) w[k] *= G.ver_heart.soft_k ?? 1; const hk = G.ver_heart.big_k ?? 1; w.leaf_heart *= hk; w.leaf_heart_big *= hk; }   // 30.10: сердце читается — складка/провис/волна слабее, форма сердца сильнее (ver_heart)
    // Забота: лист поднимается к бутону — изгиб в «суставе» черешка, пластинка идёт следом и чуть прогибается под весом
    let g = 0;
    if (gene === 'zab' && sg > 0) g = Math.min(1, zk('lift') * d.lift[sl.name] * ((G.zab_lift_k[chaOn ? 1 : 0] || {})[sl.name] ?? 1)
      * (romOn ? (G.zab_lift_rom[sl.name] ?? 1) : 1));
    [w.leaf_lift_h, w.leaf_lift] = rollPair(g);
    const palm = 0;                                    // старый поворот «ладонью» заменён подъёмом в черешке (ключи leaf_lift*)
    const at = tiltPoint(G, sl.attach, tilt);
    const a = [0, 1, 2].map((i) => at[i] + (sl.attach_bowc[i] - sl.attach[i]) * bow * G.mag_bow_k * d.bow_sign
      + (sl.attach_arc[i] - sl.attach[i]) * arc * d.arc_sign);
    const qw = d.wrap_pat ? sl.q_wrap_b : sl.q_wrap;
    let q = qmul(qslerpId(sl.q_front, w.leaf_front), qslerpId(qw, w.leaf_wrap));
    if (sl.upper && inPalm) q = qmul(qslerpId(sl.q_palm, palm), q);
    let M = mulAll(T(a[0], a[1], a[2]), qmat(qmul(q, sl.R0)), S(sl.s));
    // бутон наклонён к зрителю — верхний лист L1 опущен в суставе черешка, чтобы не задевать бутон и чашелистики Харизмы
    if (G.leaf_drop_deg[sl.name]) M = mul(M, RY(rad(G.leaf_drop_deg[sl.name])));
    // 27.10: Забота v2 — листья тянутся к бутону, как ладони: лист целиком поворачивается в месте крепления кончиком вверх
    // (zab_raise.deg на шаге 3; ось — горизонталь поперёк листа: dir × Z, dir — направление на кончик в покое), пластинка складывается лодочкой (leaf_fold)
    const ZR = G.zab_raise;
    const zOn = ZR && gene === 'zab' && sg > 0, pd = d.pomp_drop?.[sl.name] || 0;   // 28.10: шар Страстности шире бутона — верхние листья опущены (тот же поворот, вниз), подъём Заботы слабее
    if (zOn || pd) {
      const k = zOn ? zk('raise') * d.lift[sl.name] * (romOn ? (ZR.rom_k ?? 1) : 1) * (pd ? (d.pomp_zab_k ?? 1) : 1) : 0;
      const deg = (ZR.deg[sl.name] || 0) * k - pd, dir = ZR.dir[sl.name];
      if (deg !== 0 && dir) {
        let ax = [dir[1], -dir[0], 0]; const n = Math.hypot(ax[0], ax[1]) || 1; ax = ax.map((x) => x / n);
        const h = rad(deg) / 2, R = qmat([Math.cos(h), ax[0] * Math.sin(h), ax[1] * Math.sin(h), 0]);
        M = mulAll(T(a[0], a[1], a[2]), R, T(-a[0], -a[1], -a[2]), M);
      }
      if (zOn && (ZR.fold_slots || []).includes(sl.name)) w.leaf_fold = Math.max(w.leaf_fold, ZR.fold * (ZR.fold_k?.[sl.name] ?? 1) * zk('fold'));
    }
    { const SP = (G.leaf_spread || {})[gene === 'mag' ? 'mag' : gene === 'ver' ? 'ver' : 'base'] || {}, sp0 = SP[sl.name], spP = d.pomp_drop ? ((G.leaf_spread || {}).pomp || {})[sl.name] : null;   // pomp — добавка при помпоне Страстности
      const spS = d.sens_k && !d.pomp_drop ? ((G.leaf_spread || {}).sens || {})[sl.name] : null, sp1 = spP ? [(sp0?.[0] || 0) + spP[0], (sp0?.[1] || 0) + spP[1]] : sp0, sp = spS ? [(sp1?.[0] || 0) + spS[0] * d.sens_k, (sp1?.[1] || 0) + spS[1] * d.sens_k] : sp1;   // 29.10: листья разведены, чтобы не перекрывали друг друга: [поворот вокруг стебля°, наклон кончиком вверх°]
      if (sp && (sp[0] || sp[1])) { const dir = (G.zab_raise?.dir || {})[sl.name] || [1, 0, 0]; let ax = [dir[1], -dir[0], 0]; const n = Math.hypot(ax[0], ax[1]) || 1; ax = ax.map((x) => x / n);
        const h = rad(sp[1] || 0) / 2, Rp = qmat([Math.cos(h), ax[0] * Math.sin(h), ax[1] * Math.sin(h), 0]);
        M = mulAll(T(a[0], a[1], a[2]), RZ(rad(sp[0] || 0)), Rp, T(-a[0], -a[1], -a[2]), M); } }
    const VT = G.ver_twig, verOn = !!VT && gene === 'ver' && sg > 0;   // 30.10: Верность — веточки с сердцами вместо листьев
    const verB = !!G.ver_branch && verSt >= 0;   // 31.10: при Верности — ветка из Blender вместо листьев
    out.push({ name: sl.mesh, visible: gene !== 'mag' && !verOn && !verB, local: M, w: verZ ? { ...w, heart: hk } : w });
    if (VZ) out.push({ name: 'ver_hl_' + sl.name, visible: verZ, local: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], w: { heart: hk } });
    // 26.10: Магнетизм — на месте листа сложный лист (веточка с листочками, v2cleaf_*): шаг 1 — 3 листочка, 2 — 5, 3 — 7
    const pairs = gene === 'mag' ? (sg0 < 0.55 ? 1 : sg0 < 0.85 ? 2 : 3) : 0;
    out.push({ name: sl.mesh.replace('v2leaf_', 'v2cleaf_'), visible: gene === 'mag' && !(G.mag_hide || ['leaf_L2', 'leaf_R2']).includes(sl.name),   // 27.10: как на референсе — 4 ветки и пара внизу (L2 и R2 скрыты)
      local: M, w: { cl_p2: pairs === 2 ? 1 : 0, cl_p3: pairs === 3 ? 1 : 0 } });   // 27.10: ключи — готовые раскладки шагов (ровно один)
  }
  const VB = G.ver_branch;
  if (VB) { const on = verSt >= 0 ? VB.steps[verSt] : [], hk = verSt >= 0 ? VB.heart[verSt] : 0;
    // Appearance is discrete for now, matching the three UI steps. No scale-in.
    const size = verSt === 0 ? -1.25 : verSt === 1 ? 0 : 1;
    for (const [n, cfg] of Object.entries(VB.leaves)) {
      out.push({ name: 'ver_br_' + n, visible: on.includes(n), local: I4(),
        w: { heart: hk, ver_size: size }, anchor: cfg.anchor || [0, 0, 0] });
    }
  }

  const VT = G.ver_twig;   // 30.10: Верность — какие листья на стебле видны на шаге (матрицы ставит placeVerTwigs)
  if (VT) { const st = verSt, on = st >= 0 ? VT.steps[st] : [];
    const hk = st >= 0 ? (VT.heart_steps || [0.25, 0.65, 1])[st] : 0;   // 30.10: форма сердца проявляется по шагам (ключ heart из Blender: 0 — основание почти округлое)
    for (const p of VT.places) out.push({ name: `ver_twig_${p.name}_0`, visible: on.includes(p.name), local: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], w: { heart: hk } }); }
  return out;
}

// ---------- главное: состояние всего цветка ----------
// возвращает { nodes: { <имя узла glb>: { visible, matrix: 4×4 построчно (Blender), weights: {ключ: вес} } }, disp }
export function computeRoseState(SL, G, gift) {
  const d = dispersion(G, gift.seed);
  { const P = G.pompon, st = stemStage('flame', gift.bud?.flame || 0); const pf = P && st >= (P.full_from ?? 0); d.extra_tilt = pf ? (P.tilt || [0, 0, 0])[st] : 0; d.pomp_drop = pf ? P.leaf_drop || null : null; d.pomp_zab_k = P?.zab_k; } d.sens_k = Math.max(0, Math.min(1, gift.bud?.sens || 0)); /* 29.10: Чувственность раскрывает лепестки шире — верхние листья чуть отводятся */   // 28.10: помпон повёрнут к зрителю, как на референсе (единицы наклона: 1 = head.tilt_deg°)
  const bud = { ...(gift.bud || {}) };
  const gene = gift.stem && gift.stem.value > 0 ? gift.stem.gene : null;
  const sgIn = gene ? gift.stem.value : 0;
  const nodes = {};
  const sw = stemWeights(G, gene, sgIn, d);
  nodes.stem = { visible: true, matrix: I4(), weights: sw.w };
  const H = headMatrix(G, sw.tilt, sw.arc * d.arc_sign, SL.head_base);
  // Чувственность: бутон пышнее — с каждым шагом весь бутон крупнее (лепестки, сердцевина и чашелистики вместе, без новых касаний внутри бутона)
  const sensJ = jit(G, bud.sens || 0, d.jitter.sens);
  const Hb = sensJ > 0 ? mul(H, S(1 + G.sens_bloom.scale * sensJ)) : H;
  // 10.10: Харизма — золотая окантовка лепестков (только цвет, rose_color.js). Лозы и золотых чашелистиков больше нет.
  // разброс из сида — втрое слабее, чем у формы, чтобы соседние шаги не путались (жилки появляются по шагам)
  const cha = (bud.cha || 0) > 0 ? Math.max(0, Math.min(1, bud.cha + 0.3 * d.jitter.cha)) : 0; delete bud.cha; d.cha_v = cha;
  for (const p of petals(G, SL, bud, d)) nodes[p.name] = p.visible ? { visible: true, matrix: mul(Hb, p.local), weights: p.w } : { visible: false, matrix: Hb, weights: {} };
  { const P = G.pompon, st = stemStage('flame', gift.bud?.flame || 0); var centerVis = !(P && st >= 0 && st < (P.full_from ?? 0) && P.part?.hide_center); }   // 29.10: начинка занимает место спирального центра
  nodes.center = { visible: centerVis, matrix: mul(Hb, RZ(rad(d.head_rot))), weights: { center_open: gift.centerOpen || 0 } };
  for (const l of leaves(G, SL, gene, sgIn, false, d, (bud.rom || 0) > 0)) nodes[l.name] = { visible: l.visible, matrix: l.local, weights: l.w, ...(l.anchor ? { anchor: l.anchor } : {}) };
  // 11.10: Страстность → волны по краю лепестков (rose_color.js, ruffle); разброс из сида втрое слабее, как у Харизмы
  const fst2 = G.pompon ? stemStage('flame', gift.bud?.flame || 0) : -1, fPart = fst2 >= 0 && fst2 < (G.pompon.full_from ?? 0);
  const ruffle = (!G.pompon || fPart) && G.flame_ruffle !== false && (gift.bud?.flame || 0) > 0 ? Math.max(0, Math.min(1, (gift.bud.flame + 0.3 * d.jitter.flame) * (fPart ? ([].concat(G.pompon.part_ruffle ?? 0.5))[Math.min(fst2, [].concat(G.pompon.part_ruffle ?? 0.5).length - 1)] : 1))) : 0;   // 29.10: на шагах 1–2 — лёгкая волна по краю
  // 11.10: Романтичность → раскрытие бутона (rose_color.js, bloom); разброс из сида втрое слабее
  const romV = (gift.bud?.rom || 0) > 0 ? Math.max(0, Math.min(1, gift.bud.rom + 0.3 * d.jitter.rom)) : 0;   // 29.10: Романтичность — просвечивание лепестков, форму не меняет (rom_translucent)
  const sensV = (gift.bud?.sens || 0) > 0 ? Math.max(0, Math.min(1, gift.bud.sens + 0.3 * (d.jitter.sens || 0))) : 0, SO = G.sens_open;   // 29.10 (вечер): Чувственность — распущенный бутон с подкрученными краями (раскрытие, которое раньше было у Романтичности)
  const bloom = SO ? (SO.k ?? 1) * sensV * (1 - (SO.flame_cut ?? 0) * Math.min(1, gift.bud?.flame || 0)) * (1 - (SO.cha_cut ?? 0) * cha) : (G.rom_translucent ? 0 : romV);
  // наружные лепестки отгибаются вниз меньше, когда Забота поднимает верхний лист L1 (иначе касаются его)
  const bloomO = bloom * (1 - (G.bloom_zab_cut ?? 0) * (gene === 'zab' ? sw.sg : 0));
  const zst = zabStage(G, gene, sgIn); const care = zst >= 0 && G.zab_stages ? G.zab_stages.dew[zst] : 0;   // 27.10: капли в листьях — только с шага 3
  const heartSlots = gene === 'ver' && sgIn > 0 ? G.leaf_slots.filter((sl) => verHeart(G, sgIn, sl)) : null;   // 27.10: какие листья — сердца (текстура липового листа, rose_color.js)
  // 28.10: Нежность → классическая форма с высоким центром (rose_color.js, tea): бутон смыкается и вытягивается бокалом; разброс из сида втрое слабее
  const tea = (gift.bud?.reflex || 0) > 0 ? Math.max(0, Math.min(1, gift.bud.reflex + 0.3 * d.jitter.reflex)) : 0;
  const pomp = (gift.bud?.flame || 0) > 0 ? gift.bud.flame : 0;   // 28.10: Страстность — помпон: шар (rose_color.js, pomp) + ряды лепестков (addPomponPetals)
  return { firstBud: gift.firstBud ?? Object.keys(gift.bud || {}).find(g => gift.bud[g] > 0) ?? null, nodes, disp: d, care, heartSlots, gild: cha, ruffle, bloom, bloomO, tea, pomp, rom: romV, sens: (gift.bud?.sens || 0) > 0 ? Math.max(0, Math.min(1, gift.bud.sens + 0.3 * (d.jitter.sens || 0))) : 0, mag: 0 };   // 26.10: S-изгиб от Магнетизма убран   // mag — 11.10: сила S-изгиба стебля (rose_color.js, bend.sMag)   // gild — сила окантовки (Харизма с дисперсией) для computeRoseColor
}

// ---------- применение к сцене three.js ----------
// Blender Z-up -> glTF Y-up: M_y = C · M_z · C⁻¹,  C: (x, y, z) -> (x, z, -y)
const C = [[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]];
const Ci = [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]];
export function toYup(M) { return mulAll(C, M, Ci); }

export function applyRoseState(THREE, root, state) {
  for (const [name, n] of Object.entries(state.nodes)) {
    const obj = root.getObjectByName(name);
    if (!obj) { console.warn('rose: нет узла', name); continue; }
    obj.visible = n.visible;
    const anchor = n.anchor ? (obj.userData.verAssetAnchor || n.anchor) : null;
    if (anchor) { obj.userData.verLocalAnchor = anchor; obj.userData.anchor = anchor; }
    if (n.grow !== undefined) obj.traverse((o) => { o.userData.vineGrow = n.grow; });
    const m = toYup(n.matrix);
    if (anchor && obj.userData.verAssetAnchor) {
      // Also handle a state calculated before the updated branch asset finished loading.
      const k = n.matrix[0][0];
      m[0][3] += (anchor[0]-n.anchor[0])*(1-k);
      m[1][3] += (anchor[2]-n.anchor[2])*(1-k);
      m[2][3] -= (anchor[1]-n.anchor[1])*(1-k);
    }
    obj.matrixAutoUpdate = false;
    obj.matrix.set(...m[0], ...m[1], ...m[2], ...m[3]);   // Matrix4.set принимает построчно
    obj.matrixWorldNeedsUpdate = true;
    obj.traverse((o) => {
      if (anchor && o.isMesh && o.material.userData?.roseU?.uAnc) o.material.userData.roseU.uAnc.value.set(anchor[0], anchor[2], -anchor[1]);
      if (!o.isMesh || !o.morphTargetDictionary) return;
      o.morphTargetInfluences.fill(0);
      for (const [k, v] of Object.entries(n.weights)) {
        const i = o.morphTargetDictionary[k];
        if (i !== undefined) o.morphTargetInfluences[i] = v;
      }
    });
  }
  attachVerBranches(THREE, root);
  blendRightLeafRoot(THREE,root);
}

// Anchor to the actual morphed stem, not its undeformed export or a hidden side branch.
const verStemCache = new WeakMap();
export function attachVerBranches(THREE, root) {
  const branches = root.children.filter(o => /^ver_br_/.test(o.name) && o.visible && o.userData.verLocalAnchor);
  if (!branches.length) return;
  let stem = root.getObjectByName('stem');
  if (!stem?.isMesh) return;
  root.updateMatrixWorld(true);
  const g = stem.geometry, P = g.attributes.position, morphs = g.morphAttributes.position || [], weights = stem.morphTargetInfluences || [];
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(stem.matrixWorld);
  const signature = weights.join(',') + '/' + toRoot.elements.map(x => x.toFixed(8)).join(',');
  let cache = verStemCache.get(stem);
  if (!cache || cache.signature !== signature) {
    const positions = new Float32Array(P.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      for (let k = 0; k < morphs.length; k++) if (weights[k]) {
        const m = morphs[k], w = weights[k];
        if (g.morphTargetsRelative) { v.x += m.getX(i) * w; v.y += m.getY(i) * w; v.z += m.getZ(i) * w; }
        else { v.x += (m.getX(i) - P.getX(i)) * w; v.y += (m.getY(i) - P.getY(i)) * w; v.z += (m.getZ(i) - P.getZ(i)) * w; }
      }
      v.applyMatrix4(toRoot).toArray(positions, i * 3);
    }
    cache = { signature, positions }; verStemCache.set(stem, cache);
  }
  const index = g.index, count = index ? index.count : P.count;
  const tri = new THREE.Triangle(), point = new THREE.Vector3(), normal = new THREE.Vector3(), closest = new THREE.Vector3(), bestNormal = new THREE.Vector3();
  const cross = new THREE.Vector3(), edge = new THREE.Vector3();
  for (const branch of branches) {
    const a = branch.userData.verLocalAnchor, local = new THREE.Vector3(a[0], a[2], -a[1]), wanted = local.clone().applyMatrix4(branch.matrix);
    let best = Infinity;
    for (let j = 0; j < count; j += 3) {
      const ia = index ? index.getX(j) : j, ib = index ? index.getX(j + 1) : j + 1, ic = index ? index.getX(j + 2) : j + 2;
      tri.a.fromArray(cache.positions, ia * 3); tri.b.fromArray(cache.positions, ib * 3); tri.c.fromArray(cache.positions, ic * 3);
      cross.subVectors(tri.b, tri.a).cross(edge.subVectors(tri.c, tri.a));
      if (cross.lengthSq() < 1e-16) continue; // branch_hide creates invisible, collapsed triangles.
      tri.closestPointToPoint(wanted, point);
      const distance = point.distanceToSquared(wanted);
      if (distance < best) { best = distance; closest.copy(point); bestNormal.copy(cross).normalize(); }
    }
    if (!Number.isFinite(best)) continue;
    const target = closest.clone().addScaledVector(bestNormal, -.002);
    const delta = target.clone().sub(wanted), e = branch.matrix.elements;
    e[12] += delta.x; e[13] += delta.y; e[14] += delta.z;
    branch.matrixWorldNeedsUpdate = true;
    branch.userData.verResolvedAnchor = target.toArray();
    branch.traverse(o => { const U = o.isMesh && o.material.userData?.roseU; if (U?.uAnc) U.uAnc.value.copy(local); });
  }
  root.updateMatrixWorld(true);
}
