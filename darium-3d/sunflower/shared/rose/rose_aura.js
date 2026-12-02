// rose_aura.js — «Свет», тест дня 3 («Поле влияния»): как роза действует на пространство вокруг себя.
// Один ген из пяти, у каждого свой световой эффект вокруг цветка:
//   spark    — Искра:                  золотые четырёхлучевые звёздочки вокруг розы, мерцают и медленно плывут
//   calm     — Умиротворение:          одно мягкое пятно света за головкой, медленно «дышит»
//   catalyst — Катализатор:            много тонких золотых колец вокруг цветка, медленно расходятся от центра
//   unity    — Сплочение:              светящиеся золотые нити со всех сторон сходятся в цветок, по ним к нему бегут огоньки
//   warmth   — Обезоруживающее тепло:  янтарная кайма на просвет по краям лепестков + тёплый отсвет на листьях, стебле и диске (11.10; сердцевина не светится)
// Сила (шаг 1–3) — насколько эффект заметен.
//
//   import { createRoseAura } from './rose_aura.js?v=qa70';
//   const aura = createRoseAura(THREE, { scene, camera, root, renderer });
//   aura.set('unity', 0.8);          // ген и сила 0..1 (шаг 1..3 → 0.4 / 0.7 / 1.0); null — без эффекта
//   aura.update(seconds);            // в каждом кадре, после того как поставлена камера
//
// Все эффекты — шейдеры на точках и плоскостях, без текстур. Лепестки не пересекаются: всё, что за головкой,
// закрывается лепестками по глубине; свечение «тепла» — дополнительная эмиссия в шейдере лепестков (rose_color.js).

import { setRoseWarmth } from './rose_color.js?v=tender134';

export const ROSE_AURA = {
  genes: { spark: 'Искра', calm: 'Умиротворение', catalyst: 'Катализатор', unity: 'Сплочение', warmth: 'Обезоруживающее тепло' },
  spark:    { count: 120, color: '#ffc45a', color2: '#ff8a2a', size: [0.35, 0.95], box: [8.5, 7.5, 5.0], speed: 0.05, glow: 2.4, rays: 1.0 },   // 11.10: четырёхлучевые звёздочки-вспышки
  calm:     { color: '#ff9f8a', color2: '#ffe6d2', radius: 2.7, back: 1.4, period: 7.0, glow: 0.32 },
  catalyst: { color: '#ffc98a', color2: '#fff0d8', radius: 3.6, back: 1.2, period: 12.0, rings: 7, width: 1.8, glow: 0.75, from: 0.22, blur: 0.012 },   // 11.10: кольца вокруг цветка — тонкие, мягкие, с лёгким ореолом; radius — размер, blur — ширина ореола
  unity:    { threads: 18, color: '#ffd796', color2: '#ffb050', from: [3.6, 6.0], to: 0.5, seg: 420, beads: 13, speed: 0.04, size: 0.1, line: 0.32, glow: 2.4, waves: 1.6, wave: 0.9 },   // 11.10: плавные волнистые нити от бутона веером вверх-в стороны, с бусинами и блёстками
  // 11.10: rim — сила каймы; light — тёплый свет под бутоном (lightDrop ниже центра головки), освещает листья и стебель, но не сердцевину;
  // disc — тёплый отсвет и каустика на хрустальном диске (dy — верх диска ниже точки входа стебля, r — радиус, в единицах розы)
  warmth:   { color: '#ffa04a', petal: '#ff1f3d', petalRim: 1.6, rim: 3.2, light: '#ff7a5a',   // 29.10: petal — рубиновое свечение лепестков (было янтарное #ffa04a — роза уходила в оранжевый); color — отсвет на листьях и диске
            lightK: 1.5, lightDist: 4.0, lightDrop: 1.15, disc: { color: '#ff9a45', k: 0.8, r: 1.27, dy: -0.152 } },
};

const hash = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

export function createRoseAura(THREE, { scene, camera, root, renderer }, opts = {}) {
  const A = { ...ROSE_AURA, ...opts };
  const group = new THREE.Group(); group.name = 'rose_aura'; scene.add(group);
  const col = (h) => new THREE.Color(h);
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false };

  // опорные точки: центр бутона и точка входа стебля в землю (в системе root — живут вместе с розой)
  const head = root.getObjectByName('center');
  head.geometry.computeBoundingBox();
  const headLocal = head.geometry.boundingBox.getCenter(new THREE.Vector3());
  const groundRoot = new THREE.Vector3(); {
    const stem = root.getObjectByName('stem'); const P = stem.geometry.getAttribute('position'); let n = 0;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (Math.abs(y + 2.6) < 0.03) { groundRoot.x += P.getX(i); groundRoot.z += P.getZ(i); n++; } }
    groundRoot.x /= n; groundRoot.z /= n; groundRoot.y = -2.6;
    root.updateMatrixWorld(true); groundRoot.applyMatrix4(stem.matrixWorld); root.worldToLocal(groundRoot);
  }
  const H = new THREE.Vector3(), G = new THREE.Vector3(), toCam = new THREE.Vector3();

  // ── Искра: всплывающие золотые точки ─────────────────────────────────────────────
  const spark = (() => {
    const B = A.spark, n = B.count, P = new Float32Array(n * 3), R = new Float32Array(n * 4), rnd = hash(12345);
    for (let i = 0; i < n; i++) { P.set([(rnd() - 0.5) * B.box[0], rnd() * B.box[1], (rnd() - 0.5) * B.box[2]], i * 3); R.set([rnd(), rnd(), rnd(), rnd()], i * 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(R, 4));
    const m = new THREE.ShaderMaterial({ ...additive,
      uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uH: { value: B.box[1] }, uSize: { value: new THREE.Vector2(...B.size) }, uSpeed: { value: B.speed },
        uC1: { value: col(B.color) }, uC2: { value: col(B.color2) }, uGlow: { value: B.glow }, uK: { value: 1 } },
      vertexShader: `attribute vec4 rnd; uniform float uTime, uScale, uH, uSpeed; uniform vec2 uSize; varying float vA, vMix;
        void main(){
          vec3 p = position; float t = uTime*uSpeed*(0.5 + rnd.x);
          p.y = mod(p.y + t, uH);                                                   // всплывают и снова появляются снизу
          p.x += 0.25*sin(uTime*0.31 + rnd.y*6.28) + 0.12*sin(uTime*0.77 + rnd.z*6.28);
          p.z += 0.25*cos(uTime*0.27 + rnd.z*6.28);
          float edge = smoothstep(0.0, 0.6, p.y)*smoothstep(uH, uH - 0.8, p.y);
          vA = edge*(0.15 + 0.85*pow(0.5 + 0.5*sin(uTime*(0.6 + 1.6*rnd.w) + rnd.x*40.0), 3.0));
          vMix = rnd.y;
          vec4 mv = modelViewMatrix*vec4(p, 1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = mix(uSize.x, uSize.y, rnd.w*rnd.w)*uScale/max(-mv.z, 0.1);
        }`,
      fragmentShader: `uniform vec3 uC1, uC2; uniform float uGlow, uK; varying float vA, vMix;
        void main(){
          vec2 q = (gl_PointCoord - 0.5)*2.0; float r = length(q); if (r > 1.0) discard;
          float core = exp(-r*r*90.0)*1.6, halo = exp(-r*r*14.0)*0.35;
          float ray = exp(-abs(q.y)*60.0)*pow(1.0 - abs(q.x), 3.0) + exp(-abs(q.x)*60.0)*pow(1.0 - abs(q.y), 3.0);   // четыре луча
          gl_FragColor = vec4(mix(uC1, uC2, vMix)*(core*uGlow + halo + ray*0.9*uGlow)*vA*uK, 1.0);
        }` });
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 20; return o;
  })();

  // плоскость, всегда повёрнутая к камере (для ореола и колец)
  const billboard = (frag, uniforms, R) => {
    const m = new THREE.ShaderMaterial({ ...additive, uniforms,
      vertexShader: `varying vec2 vP; void main(){ vP = uv*2.0 - 1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
      fragmentShader: frag });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(2 * R, 2 * R), m); o.frustumCulled = false; o.renderOrder = 5; return o;
  };

  // ── Умиротворение: мягкий дышащий ореол за головкой ───────────────────────────────
  const calm = billboard(`uniform vec3 uC1, uC2; uniform float uTime, uPer, uGlow, uK; varying vec2 vP;
    void main(){
      float b = 0.5 + 0.5*sin(uTime*6.2832/uPer);                       // вдох-выдох
      float r = length(vP)/(0.86 + 0.14*b);
      float a = exp(-r*r*4.5)*(1.0 - smoothstep(0.7, 1.0, length(vP)));
      vec3 c = mix(uC1, uC2, exp(-r*r*9.0));                            // к центру светлее
      gl_FragColor = vec4(c*a*uGlow*(0.7 + 0.3*b)*uK, 1.0);
    }`, { uC1: { value: col(A.calm.color) }, uC2: { value: col(A.calm.color2) }, uTime: { value: 0 }, uPer: { value: A.calm.period }, uGlow: { value: A.calm.glow }, uK: { value: 1 } }, A.calm.radius);

  // ── Катализатор: тонкие чёткие кольца расходятся от центра ───────────────────────
  const catalyst = billboard(`uniform vec3 uC, uC2; uniform float uTime, uPer, uN, uW, uGlow, uK, uFrom, uBlur; varying vec2 vP;
    float h1(float n){ return fract(sin(n*91.7)*43758.5); }
    void main(){
      float d = length(vP), px = fwidth(d), s = 0.0, hi = 0.0, ang = atan(vP.y, vP.x);
      for (int i = 0; i < 8; i++) {
        if (float(i) >= uN) break;
        float p = fract(uTime/uPer + float(i)/uN);                        // фаза кольца: 0 — у цветка, 1 — у края
        float r = mix(uFrom, 0.95, p);
        float x = d - r;
        float line = exp(-x*x/(px*px*uW*uW));                              // мягкая тонкая линия (без резкого края)
        float glow = exp(-x*x/(uBlur*uBlur))*0.22;                         // размытый ореол вокруг линии
        float fade = smoothstep(0.0, 0.25, p)*pow(1.0 - p, 1.4);           // плавно появляется у цветка и гаснет к краю
        float arc = 0.55 + 0.45*smoothstep(-0.3, 1.0, sin(ang - 1.2 + h1(float(i))*1.5));   // верхняя дуга ярче, как на референсе
        s += (line*0.8 + glow)*fade*arc;
        hi += line*fade*pow(max(0.0, sin(ang*1.0 - uTime*0.35 + float(i)*1.7)), 30.0);      // медленный блик по кольцу
      }
      float edge = 1.0 - smoothstep(0.85, 1.0, d);
      gl_FragColor = vec4((uC*s + uC2*hi)*uGlow*uK*edge, 1.0);
    }`, { uC: { value: col(A.catalyst.color) }, uC2: { value: col(A.catalyst.color2) }, uTime: { value: 0 }, uPer: { value: A.catalyst.period }, uN: { value: A.catalyst.rings },
    uW: { value: A.catalyst.width }, uGlow: { value: A.catalyst.glow }, uK: { value: 1 }, uFrom: { value: A.catalyst.from }, uBlur: { value: A.catalyst.blur } }, A.catalyst.radius);
  catalyst.material.extensions = { derivatives: true };

  // ── Сплочение: частицы со всех сторон слетаются к цветку ─────────────────────────
  const unity = (() => {
    // нити выходят из верха бутона веером вверх и в стороны и плавно волнятся (как на референсе);
    // вдоль нити — тонкая светящаяся линия из частых точек, редкие блёстки и бусины-огоньки, которые бегут к цветку
    const U = A.unity, n = U.threads, S = U.seg, rnd = hash(777);
    const P = new Float32Array(n * S * 3), R = new Float32Array(n * S * 4), G2 = new Float32Array(n * S);
    const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
    for (let i = 0; i < n; i++) {
      const fan = -0.25 + (i + rnd() * 0.8) / n * 3.64;                         // угол веера: от чуть ниже горизонта справа до чуть ниже слева
      const dir = v3(Math.cos(fan), Math.sin(fan) * 1.05 + 0.08, 0).normalize();
      const r0 = U.from[0] + (U.from[1] - U.from[0]) * rnd();
      const start = v3(dir.x * U.to * (0.6 + 0.6 * rnd()), 0.45 + 0.15 * rnd(), -0.2 - 0.3 * rnd());   // точка на верхе бутона
      const end = v3(dir.x * r0, start.y + dir.y * r0, -0.6 - rnd() * 1.4);
      const side = v3(-dir.y, dir.x, 0); const ph = rnd() * 6.28, k = U.waves * (0.7 + 0.6 * rnd()), amp = U.wave * (0.6 + 0.8 * rnd());
      const sp = 0.7 + 0.6 * rnd(), wob = rnd() * 6.28;
      for (let j = 0; j < S; j++) {
        const t = j / (S - 1);                                                    // 0 — вдали, 1 — у цветка
        const u = 1 - t, e = u * u * (3 - 2 * u) * 0.35 + u * 0.65;
        const q = start.clone().lerp(end, e).addScaledVector(side, amp * Math.sin(u * k * 3.1416 + ph) * Math.pow(u, 0.8));
        P.set([q.x, q.y, q.z], (i * S + j) * 3); R.set([t, rnd(), sp, wob], (i * S + j) * 4); G2[i * S + j] = rnd();
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('rnd', new THREE.BufferAttribute(R, 4)); g.setAttribute('gl', new THREE.BufferAttribute(G2, 1));
    const m = new THREE.ShaderMaterial({ ...additive,
      uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uSize: { value: U.size }, uBeads: { value: U.beads }, uSpeed: { value: U.speed }, uLine: { value: U.line }, uLen: { value: 1 },
        uC1: { value: col(U.color) }, uC2: { value: col(U.color2) }, uGlow: { value: U.glow }, uK: { value: 1 }, uBrightness: { value: 1 } },
      vertexShader: `attribute vec4 rnd; attribute float gl; uniform float uTime, uScale, uSize, uBeads, uSpeed, uLine, uK, uLen; varying float vA, vB, vG;
        void main(){
          float t = rnd.x;
          vec3 p = position + 0.05*vec3(sin(uTime*0.5 + rnd.w + t*6.0), cos(uTime*0.4 + rnd.w*1.3 + t*5.0), 0.0)*(1.0 - t);   // нить мягко колышется (у цветка — неподвижна)
          float f = fract((1.0 - t)*uBeads + uTime*uSpeed*rnd.z*uBeads + rnd.w);   // бусины бегут к цветку
          float bead = smoothstep(0.955, 0.985, f)*(1.0 - smoothstep(0.985, 1.0, f));
          float glit = step(0.93, gl)*pow(0.5 + 0.5*sin(uTime*(1.5 + 3.0*gl) + gl*60.0), 6.0);   // блёстки вдоль нити
          float vis = smoothstep(0.0, 0.15, t)*(1.0 - smoothstep(0.97, 1.0, t))*smoothstep(1.0 - uLen, 1.0 - uLen + 0.2, t);   // на низких ступенях нить короче — растёт от цветка
          vA = vis; vB = bead; vG = glit;
          vec4 mv = modelViewMatrix*vec4(p, 1.0); gl_Position = projectionMatrix*mv;
          gl_PointSize = uSize*mix(uLine, 1.0, max(bead, glit*0.7))*uScale/max(-mv.z, 0.1);
        }`,
      fragmentShader: `uniform vec3 uC1, uC2; uniform float uGlow, uK, uBrightness; varying float vA, vB, vG;
        void main(){
          vec2 q = (gl_PointCoord - 0.5)*2.0; float r = length(q); if (r > 1.0) discard;
          float s = max(vB, vG);
          float core = exp(-r*r*16.0), halo = exp(-r*r*3.5)*0.4;
          float ray = s*(exp(-abs(q.y)*30.0) + exp(-abs(q.x)*30.0))*0.6*(1.0 - r);   // лучики у бусин и блёсток
          float a = mix(0.28, 1.7, s);
          gl_FragColor = vec4(mix(uC2, uC1, s)*(core*uGlow*a + halo*s + ray*uGlow)*vA*min(1.0, uK*1.3)*uBrightness, 1.0);
        }` });
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 21; return o;
  })();

  // ── Обезоруживающее тепло: свет изнутри лепестков + тёплый свет на листья ───────
  const warmLight = new THREE.PointLight(A.warmth.light, 0, A.warmth.lightDist, 2); warmLight.name = 'rose_aura_warm';
  const warmLin = col(A.warmth.petal || A.warmth.color);   // THREE.Color хранит линейные значения; 28.10: petal — свой цвет свечения лепестков (красный, а не янтарный)
  // тёплый отсвет на хрустальном диске: пятно вокруг стебля, медленная каустика и блик по кромке
  const warmDisc = (() => {
    const D = A.warmth.disc;
    const m = new THREE.ShaderMaterial({ ...additive, uniforms: { uC: { value: col(D.color) }, uTime: { value: 0 }, uK: { value: 0 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uC; uniform float uTime, uK; varying vec2 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          float r = length(vP); if (r > 1.0) discard;
          float pool = exp(-r*r*2.2);                                                     // тёплое пятно вокруг стебля
          float c1 = n2(vP*5.0 + vec2(uTime*0.11, -uTime*0.07)), c2 = n2(vP*7.3 - vec2(uTime*0.05, uTime*0.09));
          float caus = pow(1.0 - abs(c1 + c2 - 1.0), 5.0);   // мягкая рябь света, без резких нитей                                // тонкие светлые нити, как свет сквозь стекло
          float edge = exp(-pow((r - 0.97)/0.025, 2.0))*(0.4 + 0.6*n2(vec2(atan(vP.y, vP.x)*3.0, uTime*0.2)));
          gl_FragColor = vec4(uC*(pool*0.3 + caus*pool*0.35 + edge*0.7)*smoothstep(1.0, 0.92, r)*uK, 1.0);
        }` });
    const o = new THREE.Mesh(new THREE.CircleGeometry(1, 96), m); o.scale.setScalar(D.r); o.rotation.x = -Math.PI / 2; o.renderOrder = 6; o.frustumCulled = false;
    return o;
  })();

  const all = { spark, calm, catalyst, unity };
  Object.values(all).forEach((o) => { o.visible = false; group.add(o); });
  warmDisc.visible = false; group.add(warmDisc);
  group.add(warmLight);
  let gene = null, k = 0;

  function set(g, strength = 1, brightness = 1) {
    gene = A.genes[g] ? g : null; k = gene ? Math.max(0, Math.min(1, strength)) : 0;
    const vis = 0.35 + 0.65 * k;                                              // ступень 1 — заметно, 5 — в полную силу
    for (const [name, o] of Object.entries(all)) {
      o.visible = name === gene;
      const level = name === 'catalyst' ? 0.15 + 0.85 * Math.pow(k, 1.4) : vis;
      o.material.uniforms.uK.value = name === 'unity' ? level : level * brightness;
    }
    unity.material.uniforms.uBrightness.value = brightness;
    unity.material.uniforms.uLen.value = 0.2 + 0.85 * Math.pow(k, 1.3);   // Сплочение: длина нитей по ступени
    const warmBrightness = vis * brightness;
    const wr = gene === 'warmth' ? (A.warmth.petalRim ?? A.warmth.rim) * warmBrightness : 0;
    setRoseWarmth(root, [warmLin.r * wr, warmLin.g * wr, warmLin.b * wr], gene === 'warmth' ? k : 0);   // a — ступень: ширина каймы
    warmDisc.visible = gene === 'warmth'; warmDisc.material.uniforms.uK.value = A.warmth.disc.k * warmBrightness;
    warmLight.intensity = 0; warmLight.userData.k = gene === 'warmth' ? A.warmth.lightK * warmBrightness : 0;
  }

  function update(t) {
    if (!gene) return;
    root.updateMatrixWorld(true);
    H.copy(headLocal).applyMatrix4(head.matrixWorld);
    G.copy(groundRoot).applyMatrix4(root.matrixWorld);
    toCam.copy(camera.position).sub(H).normalize();
    const size = renderer.getSize(new THREE.Vector2());
    const scale = size.y * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (gene === 'spark') { spark.position.set(G.x, G.y - 0.6, G.z); spark.rotation.set(0, Math.atan2(toCam.x, toCam.z), 0); spark.material.uniforms.uTime.value = t; spark.material.uniforms.uScale.value = scale; }
    if (gene === 'calm') { calm.position.copy(H).addScaledVector(toCam, -A.calm.back); calm.quaternion.copy(camera.quaternion); calm.material.uniforms.uTime.value = t; }
    if (gene === 'catalyst') { catalyst.position.copy(H).addScaledVector(toCam, -A.catalyst.back); catalyst.quaternion.copy(camera.quaternion); catalyst.material.uniforms.uTime.value = t; }
    if (gene === 'unity') { unity.position.copy(H); unity.rotation.set(0, Math.atan2(toCam.x, toCam.z), 0); unity.material.uniforms.uTime.value = t; unity.material.uniforms.uScale.value = scale; }   // веер нитей развёрнут к зрителю
    if (gene === 'warmth') {
      warmLight.position.copy(H).add(new THREE.Vector3(0, -A.warmth.lightDrop, 0)).addScaledVector(toCam, 0.35);   // под бутоном: листья и стебель, не сердцевина
      warmLight.intensity = warmLight.userData.k * (0.85 + 0.15 * Math.sin(t * 0.9));
      warmDisc.position.set(G.x, G.y + A.warmth.disc.dy, G.z); warmDisc.material.uniforms.uTime.value = t;
    }
  }

  return { group, set, update, get gene() { return gene; }, objects: all, light: warmLight };
}
