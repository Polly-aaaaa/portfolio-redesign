// rose_thin.js — 26.10: тоньше лепестки и волны Страстности без «пластов».
//
// Лепесток в rose.glb — пластина с двумя сторонами (лицо и изнанка) и узкой кромкой между ними (Solidify в Blender).
// 1) thinPetal: при загрузке пластина становится тоньше — лицо и изнанка сдвигаются к средней поверхности
//    (k — доля прежней толщины). Модель и .blend не меняются; ключи формы относительные, поэтому толщина
//    остаётся k от прежней и при валике, раскрытии и т.д.
// 2) Волны Страстности сдвигают вершины по нормали. У лица и изнанки нормали смотрят в разные стороны,
//    поэтому раньше на гребне волны лепесток становился в 3–4 раза толще, а во впадине стороны проходили друг
//    сквозь друга. Теперь у каждой вершины есть знак rufS (+1 лицо, −1 изнанка): волна сдвигает обе стороны
//    в одну сторону, толщина не меняется. Вершинам кромки (нормаль вбок) даётся нормаль соседней стороны
//    (и в ключах формы тоже) — кромка шириной в толщину лепестка идёт за волной вместе со сторонами.
//
// Без зависимостей: работает с BufferGeometry three.js (position, normal, uv, index, morphAttributes.normal).

export function thinPetal(THREE, g, k = 0.5) {
  if (g.userData.roseThin) return g.userData.roseThin;
  // в glb без сжатия (артефакт) позиции и нормали лежат вперемешку (interleaved) — переводим в обычные массивы,
  // иначе .array — общий буфер с шагом, и индексы i*3 указывают не туда
  const flat = (a) => (a && a.isInterleavedBufferAttribute ? a.clone() : a);
  for (const name of ['position', 'normal']) if (g.attributes[name]?.isInterleavedBufferAttribute) g.setAttribute(name, flat(g.attributes[name]));
  for (const key of ['position', 'normal']) if (g.morphAttributes[key]) g.morphAttributes[key] = g.morphAttributes[key].map(flat);
  const P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, n = P.count;
  const S = new Float32Array(n).fill(1);
  const info = { k, groups: 0, flips: 0 };
  if (!N || !UV || !g.index) { g.setAttribute('rufS', new THREE.BufferAttribute(S, 1)); g.userData.roseThin = info; return info; }
  const p = P.array, nr = N.array, I = g.index.array;
  const pos = (i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], nor = (i) => [nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);

  // вершины с одинаковым UV: лицо + изнанка (+ вершины кромки у края)
  const byUV = new Map();
  for (let i = 0; i < n; i++) { const key = UV.getX(i).toFixed(5) + ',' + UV.getY(i).toFixed(5); let a = byUV.get(key); if (!a) byUV.set(key, a = []); a.push(i); }

  // в каждой группе — два места (лицо и изнанка); «сторона» — вершина места, чья нормаль сильнее всего смотрит наружу
  const face = new Uint8Array(n);                     // 1 — вершина стороны (не кромки)
  const groups = [];
  for (const ids of byUV.values()) {
    if (ids.length < 2) continue;
    const c0 = pos(ids[0]); let far = null, fd = 0;
    for (const i of ids) { const d = len(sub(pos(i), c0)); if (d > fd) { fd = d; far = pos(i); } }
    if (!far || fd < 1e-6) continue;                  // у основания лепестка толщина сходит на нет — не трогаем
    const A = [], B = [];
    for (const i of ids) (len(sub(pos(i), c0)) <= len(sub(pos(i), far)) ? A : B).push(i);
    const dir = sub(far, c0).map((v) => v / fd);       // от места A к месту B
    const pick = (arr, sgn) => arr.reduce((best, i) => (sgn * dot(nor(i), dir) > (best < 0 ? -2 : sgn * dot(nor(best), dir)) ? i : best), -1);
    const fa = pick(A, -1), fb = pick(B, 1);           // нормаль стороны A смотрит от B, стороны B — от A
    if (fa < 0 || fb < 0) continue;
    face[fa] = 1; face[fb] = 1; groups.push({ A, B, fa, fb, c0, far });
  }
  // вершины, которые ни в одной группе (внутри пластины у основания и т. п.), — тоже стороны
  for (let i = 0; i < n; i++) if (!face[i]) { const ids = byUV.get(UV.getX(i).toFixed(5) + ',' + UV.getY(i).toFixed(5)); if (!ids || ids.length < 2) face[i] = 1; }

  // какая сторона «лицо»: связность по треугольникам, все вершины которых — стороны (кромка их разделяет)
  const par = Int32Array.from({ length: n }, (_, i) => i);
  const f = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (face[a] && face[b] && face[c]) { par[f(b)] = f(a); par[f(c)] = f(a); } }
  const size = new Map(); for (let i = 0; i < n; i++) if (face[i]) { const r = f(i); size.set(r, (size.get(r) || 0) + 1); }
  const front = [...size.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  // знак стороны: + у лица; у изнанки −; если компонента не главная — по нормали относительно соседа по группе
  for (const G of groups) {
    const aFront = f(G.fa) === front ? true : f(G.fb) === front ? false : true;
    for (const i of G.A) S[i] = aFront ? 1 : -1;
    for (const i of G.B) S[i] = aFront ? -1 : 1;
  }
  // кромка: нормаль (и её ключи формы) — как у стороны в том же месте
  const MN = g.morphAttributes.normal || [];
  const copyN = (dst, src) => { for (let c = 0; c < 3; c++) { nr[dst * 3 + c] = nr[src * 3 + c]; for (const m of MN) m.array[dst * 3 + c] = m.array[src * 3 + c]; } };
  for (const G of groups) { for (const i of G.A) if (i !== G.fa && !face[i]) copyN(i, G.fa); for (const i of G.B) if (i !== G.fb && !face[i]) copyN(i, G.fb); }
  // тоньше: каждое место сдвигается к середине между лицом и изнанкой
  for (const G of groups) {
    const mid = [0, 1, 2].map((c) => (G.c0[c] + G.far[c]) / 2);
    for (const i of [...G.A, ...G.B]) for (let c = 0; c < 3; c++) p[i * 3 + c] = mid[c] + (p[i * 3 + c] - mid[c]) * k;
  }
  // 27.10: ключи формы тоже тоньше. Сдвиги ключей сделаны на толстой пластине: там, где ключ поворачивает край (валик Нежности,
  // раскрытие), лицо и изнанка поворачиваются вместе со всей прежней толщиной — и после сдвига к середине лепесток в этом месте
  // становился толще исходного (до ×4.5 на валике). Теперь сдвиг каждой вершины тоже сжимается к сдвигу середины места:
  // d' = dm + k·(d − dm), dm — среднее сдвигов лица и изнанки. Позиция при любом весе ключа: mid(w) + k·(p(w) − mid(w)) — толщина ровно k.
  const MPk = g.morphAttributes.position || [];
  for (const m of MPk) {
    const a = m.array;
    for (const G of groups) {
      const mA = [0, 0, 0], mB = [0, 0, 0];
      for (const i of G.A) for (let c = 0; c < 3; c++) mA[c] += a[i * 3 + c] / G.A.length;
      for (const i of G.B) for (let c = 0; c < 3; c++) mB[c] += a[i * 3 + c] / G.B.length;
      const dm = [0, 1, 2].map((c) => (mA[c] + mB[c]) / 2);
      for (const i of [...G.A, ...G.B]) for (let c = 0; c < 3; c++) a[i * 3 + c] = dm[c] + (a[i * 3 + c] - dm[c]) * k;
    }
    m.needsUpdate = true;
  }
  info.groups = groups.length;
  P.needsUpdate = true; N.needsUpdate = true; for (const m of MN) m.needsUpdate = true;
  g.setAttribute('rufS', new THREE.BufferAttribute(S, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.roseThin = info; return info;
}
