// rose_dew.js — у водопада: отражение розы в стекле подставки и роса.
//   1. Отражение: верх хрустального диска — зеркало (Reflector). Отражается только роза (без фото-фона), мягко, к краю диска гаснет.
//   2. Роса: капли появляются на верхней стороне крупных листьев, стекают к нижней точке листа, набухают, срываются
//      и падают на диск. На диске они копятся — мелкие стеклянные капли, которые медленно растут и сливаются; со временем
//      чуть подсыхают, так что лужица не разрастается бесконечно. Если лист за краем диска, капля пролетает мимо.
//
//   const dew = createRoseDew(THREE, { scene, stage, root, Reflector });   // stage — результат createRoseWaterfall
//   dew.refresh();          // после applyRoseState / смены генов (пересчитать пути капель по листьям)
//   dew.update(seconds);    dew.reflect = true/false;  dew.drops = true/false;
//   dew.care = 0..1         // 27.10: сила Заботы — листья «принимают воду»: в поднятых листьях лежат капли (чем выше шаг, тем больше), вызвать refresh()

export const ROSE_DEW = {
  reflect: { every: 1, strength: 0.95, fade: 0.6, res: 640, squash: 0.07, blur: 1.0 },   // strength — яркость отражения, fade — с какой доли радиуса гаснет к краю, squash — сжатие отражения по высоте, blur — размытие (px текстуры)
  drops: {
    leaves: ['leaf_L1', 'leaf_L2', 'leaf_L3', 'leaf_R1', 'leaf_R2', 'leaf_R3'],
    period: [6, 11],          // с — как часто капля на одном листе (из сида листа, вразнобой)
    slide: 2.6, hang: 1.2,    // с — стекает по листу, висит на краю перед падением
    size: 0.03,              // радиус капли на листе (единицы розы)
    // 27.10: Забота — капли, которые лежат в листьях-ладонях. per — сколько капель на лист на шаге 3 (на шаге 1/2 — пропорционально силе гена),
    // size — радиус [мин, макс], zone — где на листе (u — поперёк от жилки, v — вдоль от черешка), up — насколько поверхность должна смотреть вверх
    care: { leaves: ['leaf_L1', 'leaf_L2', 'leaf_R1', 'leaf_R2', 'leaf_L3', 'leaf_R3'], per: 8, size: [0.026, 0.05], zone: { u: 0.18, v: [0.15, 0.62] }, up: 0.35, max: 48 },
    pool: { max: 70, start: 30, grow: 0.007, rMax: 0.06, merge: 1.6, dry: 0.004, spread: 0.06 },   // капли на диске: сколько, сколько уже есть в начале, прирост радиуса от упавшей капли, макс. радиус, слияние, подсыхание (доля/с), разброс
  },
};

export function createRoseDew(THREE, { scene, stage, root, Reflector }, opts = {}) {
  const C = { ...ROSE_DEW, ...opts };
  const T = stage.target, R = stage.config.disc.r;
  const topY = stage.top.position.y + stage.group.position.y + 0.002;   // верх диска в мире

  // ---------- 1. отражение ----------
  const RS = {
    name: 'RoseDiscReflect',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uStrength: { value: C.reflect.strength }, uFade: { value: C.reflect.fade }, uBlur: { value: C.reflect.blur } },
    vertexShader: /* glsl */`uniform mat4 textureMatrix; varying vec4 vUvR; varying vec2 vP;
      void main(){ vUvR = textureMatrix*vec4(position, 1.0); vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D tDiffuse; uniform float uStrength, uFade, uBlur; varying vec4 vUvR; varying vec2 vP;
      void main(){ vec2 uv = vUvR.xy/vUvR.w; vec2 o = uBlur/vec2(textureSize(tDiffuse, 0));
        vec3 c = 0.4*texture2D(tDiffuse, uv).rgb + 0.15*(texture2D(tDiffuse, uv + vec2(o.x, 0.0)).rgb + texture2D(tDiffuse, uv - vec2(o.x, 0.0)).rgb + texture2D(tDiffuse, uv + vec2(0.0, o.y)).rgb + texture2D(tDiffuse, uv - vec2(0.0, o.y)).rgb);
        float r = length(vP)/${R.toFixed(4)}; float f = 1.0 - smoothstep(uFade, 1.0, r);
        gl_FragColor = vec4(c*uStrength*f, 1.0); }`,
  };
  const refl = new Reflector(new THREE.CircleGeometry(R * 0.985, 96), { shader: RS, textureWidth: C.reflect.res, textureHeight: C.reflect.res, clipBias: 0.003 });
  { const ob = refl.onBeforeRender; let n = 0; refl.onBeforeRender = function (...a) { if ((n++ % (C.reflect.every || 1)) === 0) ob.apply(this, a); }; }   // 12.10: зеркало обновляется раз в 2 кадра — отражение медленное, а кадр заметно дешевле
  refl.material.transparent = true; refl.material.blending = THREE.AdditiveBlending; refl.material.depthWrite = false; refl.material.toneMapped = false;
  refl.rotation.x = -Math.PI / 2; refl.position.set(T.x, topY, T.z); refl.renderOrder = -4; refl.name = 'rose_disc_reflect';
  scene.add(refl);
  const ob = refl.onBeforeRender;
  refl.onBeforeRender = function (renderer, sc, cam) {   // в отражении — только роза и роса: без фото-фона, пыли и теней
    const hide = []; sc.traverse((o) => { if (o.visible && (o.name === 'rose_waterfall_bg' || o.name === 'rose_spray' || o.name === 'rose_waterfall' || o.name === 'rose_aura')) { hide.push(o); o.visible = false; } });
    const bg = sc.background; sc.background = null;
    // стекло видно под малым углом (~10°): честное зеркало показало бы только стебель — листья и бутон отразились бы за краем диска.
    // Поэтому на время отражения роза сжимается по высоте к плоскости диска (squash) — отражение целиком ложится на диск.
    const k = C.reflect.squash, saved = root.matrix.clone(), au = root.matrixAutoUpdate;
    if (k < 1) { root.updateMatrix(); const S = new THREE.Matrix4().makeTranslation(0, topY, 0).multiply(new THREE.Matrix4().makeScale(1, k, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -topY, 0));
      root.matrixAutoUpdate = false; root.matrix.premultiply(S); root.updateMatrixWorld(true); }
    ob.call(this, renderer, sc, cam);
    if (k < 1) { root.matrix.copy(saved); root.matrixAutoUpdate = au; root.updateMatrixWorld(true); }
    hide.forEach((o) => { o.visible = true; }); sc.background = bg;
  };
  refl.material.uniforms.uStrength.value = C.reflect.strength;

  // ---------- 2. роса ----------
  const D = C.drops;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transmission: 1, thickness: 0.05, ior: 1.33,
    clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1, envMapIntensity: 1.6, transparent: true });
  const sph = new THREE.SphereGeometry(1, 20, 14);
  const NL = D.leaves.length;
  const run = new THREE.InstancedMesh(sph, glass, NL); run.name = 'rose_dew_run'; run.frustumCulled = false;   // по капле на лист
  const pool = new THREE.InstancedMesh(sph, glass, D.pool.max); pool.name = 'rose_dew_pool'; pool.frustumCulled = false;
  const cupM = new THREE.InstancedMesh(sph, glass, D.care.max); cupM.name = 'rose_dew_care'; cupM.frustumCulled = false;   // 27.10: капли в листьях (Забота)
  scene.add(run, pool, cupM);
  const resting = [];      // капли в листьях: { p, n, r }

  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const paths = [];        // по листу: { a — старт, b — точка срыва, n — нормаль, period, phase, land, inDisc }
  const beads = [];        // капли на диске: { x, z, r }
  const v = new THREE.Vector3(), nrm = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3();

  // вершина листа в мире: ключи формы + матрица + изгиб стебля (как в шейдере: лист сдвигается целиком, как его точка крепления)
  function leafWorld(o, i, out, outN) {
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, MP = g.morphAttributes.position || [], MN = g.morphAttributes.normal || [], w = o.morphTargetInfluences || [];
    out.fromBufferAttribute(P, i); if (outN) outN.fromBufferAttribute(N, i);
    for (let k = 0; k < MP.length; k++) if (w[k]) { out.x += w[k] * MP[k].getX(i); out.y += w[k] * MP[k].getY(i); out.z += w[k] * MP[k].getZ(i);
      if (outN && MN[k]) { outN.x += w[k] * MN[k].getX(i); outN.y += w[k] * MN[k].getY(i); outN.z += w[k] * MN[k].getZ(i); } }
    out.applyMatrix4(o.matrixWorld); if (outN) outN.transformDirection(o.matrixWorld);
  }
  function bendShift(o) {   // сдвиг листа изгибом стебля (rose_color.js: roseBend(anc)), в мире
    const U = o.material.userData && o.material.userData.roseU; if (!U || !U.uBend) return new THREE.Vector3();
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const anc = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
    const B = U.uBend.value, S = U.uBendS ? U.uBendS.value : [0, 0];
    const h = Math.min(1, Math.max(0, (anc.y - B[1]) / (B[2] - B[1])));
    const dx = (B[0] ?? B.x) * Math.sin(Math.PI * h) + (S[0] ?? S.x) * Math.sin(2 * Math.PI * h) * (1 - 0.45 * h);
    return new THREE.Vector3(1, 0, 0).transformDirection(root.matrixWorld).multiplyScalar(dx);
  }

  function refresh() {
    root.updateMatrixWorld(true); paths.length = 0; seed = 7;
    D.leaves.forEach((name, li) => {
      const mesh = findLeaf(name);
      if (!mesh) return;
      const P = mesh.geometry.attributes.position, UV = mesh.geometry.attributes.uv; const sh = bendShift(mesh);
      // точка срыва — самая нижняя вершина листа; старт — вершина у средней жилки выше неё
      let lo = -1, loY = 1e9; const tmp = new THREE.Vector3();
      for (let i = 0; i < P.count; i += 3) { leafWorld(mesh, i, tmp); if (tmp.y < loY) { loY = tmp.y; lo = i; } }
      let st = -1, best = -1e9;
      for (let i = 0; i < P.count; i += 7) { const u = UV.getX(i), vv = 1 - UV.getY(i); if (Math.abs(u - 0.5) > 0.12 || vv < 0.25 || vv > 0.8) continue;
        leafWorld(mesh, i, tmp); const sc = tmp.y - Math.abs(vv - 0.5) * 0.2; if (sc > best) { best = sc; st = i; } }
      if (st < 0 || lo < 0) return;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), na = new THREE.Vector3(), nb = new THREE.Vector3();
      leafWorld(mesh, st, a, na); leafWorld(mesh, lo, b, nb); a.add(sh); b.add(sh);
      if (na.y < 0) na.negate(); if (nb.y < 0) nb.negate(); na.normalize(); nb.normalize();
      const land = new THREE.Vector3(b.x, topY, b.z); const inDisc = Math.hypot(b.x - T.x, b.z - T.z) < R * 0.93 && b.y > topY;
      const period = D.period[0] + (D.period[1] - D.period[0]) * rnd();
      paths.push({ a, b, na, nb, period, phase: rnd() * period, land, inDisc, mesh, st, lo });
    });
    placeCare();
    // на диске уже есть немного накопившихся капель: прогоняем падения «назад во времени»
    beads.length = 0; seed = 99;
    const landers = paths.filter((p) => p.inDisc);
    if (landers.length) for (let k = 0; k < D.pool.start; k++) addDrop(landers[Math.floor(rnd() * landers.length)].land, 1 + rnd() * 1.5);
    else for (let k = 0; k < Math.floor(D.pool.start * 0.6); k++) {   // ни один лист не над диском — роса всё равно оседает (из воздуха у водопада)
      const a = rnd() * 6.283, r = (0.25 + 0.65 * Math.sqrt(rnd())) * R; addDrop(new THREE.Vector3(T.x + Math.cos(a) * r, topY, T.z + Math.sin(a) * r), 1 + rnd()); }
  }
  function findLeaf(name) {
    let mesh = null; const shown = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };   // 26.10: у места два листа (обычный и сложный) — роса с видимого
      root.traverse((o) => { if (!mesh && o.isMesh && shown(o) && (o.material.name || '').includes('rose3_leaf') && o.material.userData.rose?.slot === name.replace('leaf_', '')) mesh = o; });
      if (!mesh) { root.traverse((o) => { if (!mesh && o.isMesh && o.parent && o.parent.name === 'v2' + name && o.material.userData.rose?.kind === 'leaf') mesh = o; }); }
    return mesh;
  }
  // 27.10: Забота — капли лежат на верхней стороне листьев, ближе к жилке (там лист складывается лодочкой). Места — из сида по номеру листа,
  // поэтому при смене шага капли не прыгают: шаг только добавляет новые.
  function placeCare() {
    resting.length = 0; const CC = D.care, k = Math.max(0, Math.min(1, api.care || 0)); if (k <= 0) return;
    const tmp = new THREE.Vector3(), nn = new THREE.Vector3();
    CC.leaves.forEach((name, li) => {
      const mesh = findLeaf(name); if (!mesh) return;
      const P = mesh.geometry.attributes.position, UV = mesh.geometry.attributes.uv, sh = bendShift(mesh);
      const cand = [];
      for (let i = 0; i < P.count; i += 2) { const u = UV.getX(i), vv = 1 - UV.getY(i);
        if (Math.abs(u - 0.5) > CC.zone.u || vv < CC.zone.v[0] || vv > CC.zone.v[1]) continue; cand.push(i); }
      if (!cand.length) return;
      let s2 = 1000 + li * 97; const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
      const n = Math.round(CC.per * k); let got = 0, tries = 0; const placed = [];
      while (got < n && tries++ < 200) {
        const i = cand[Math.floor(r2() * cand.length)], rad = CC.size[0] + (CC.size[1] - CC.size[0]) * r2();
        leafWorld(mesh, i, tmp, nn); tmp.add(sh); if (nn.y < 0) nn.negate(); nn.normalize();
        if (nn.y < CC.up) continue;                                          // на крутом склоне капля не удержится
        if (placed.some((q) => q.distanceTo(tmp) < (rad + 0.035))) continue;  // не слипаются
        placed.push(tmp.clone()); resting.push({ p: tmp.clone().addScaledVector(nn, rad * 0.35), n: nn.clone(), r: rad }); got++;
      }
    });
    resting.length = Math.min(resting.length, CC.max);
  }
  function addDrop(p, k = 1) {
    const sp = D.pool.spread; const x = p.x + (rnd() - 0.5) * sp, z = p.z + (rnd() - 0.5) * sp;
    const add = D.pool.grow * k;
    for (const bd of beads) if (Math.hypot(bd.x - x, bd.z - z) < bd.r * D.pool.merge) { bd.r = Math.min(D.pool.rMax, Math.cbrt(bd.r ** 3 + add ** 3 * 8)); return; }   // слияние — объём складывается
    if (Math.hypot(x - T.x, z - T.z) > R * 0.95) return;
    if (beads.length >= D.pool.max) { let mi = 0; beads.forEach((bd, i) => { if (bd.r < beads[mi].r) mi = i; }); beads.splice(mi, 1); }
    beads.push({ x, z, r: add * 2 });
  }

  let last = null;
  const api = {
    reflect: true, drops: true, care: 0, config: C, mirror: refl, refresh,
    get pathCount() { return paths.length; },
    update(t) {
      const on = stage.enabled;
      const floorY = stage.floorY === undefined ? topY : T.y + stage.floorY + 0.002;
      refl.visible = on && this.reflect; refl.material.uniforms.uStrength.value = C.reflect.strength; refl.material.uniforms.uFade.value = C.reflect.fade;
      run.visible = pool.visible = cupM.visible = on && this.drops;
      if (!run.visible) { last = t; return; }
      const dt = last === null ? 0 : Math.min(0.2, Math.max(0, t - last)); last = t;
      if (C.followLeafMotion) root.updateMatrixWorld(true);
      paths.forEach((p, i) => {
        if (C.followLeafMotion) {
          leafWorld(p.mesh, p.st, p.a, p.na); leafWorld(p.mesh, p.lo, p.b, p.nb);
          if (p.na.y < 0) p.na.negate(); if (p.nb.y < 0) p.nb.negate();
          p.land.set(p.b.x, topY, p.b.z);
          p.inDisc = Math.hypot(p.b.x - T.x, p.b.z - T.z) < R * 0.93 && p.b.y > topY;
        }
        const c = ((t + p.phase) % p.period + p.period) % p.period, prev = c - dt;
        const sl = D.slide, hg = D.hang, fl = Math.sqrt(2 * Math.max(0.01, p.b.y - floorY) / 9.8); let pos, sc = D.size, stretch = 1, n = p.na;
        if (c < 0.6) { const k = c / 0.6; pos = v.copy(p.a); sc = D.size * (0.3 + 0.7 * k); }                      // появляется
        else if (c < 0.6 + sl) { const k = (c - 0.6) / sl, e = k * k * (3 - 2 * k); pos = v.copy(p.a).lerp(p.b, e); n = nrm.copy(p.na).lerp(p.nb, e).normalize(); }   // стекает
        else if (c < 0.6 + sl + hg) { const k = (c - 0.6 - sl) / hg; pos = v.copy(p.b); n = p.nb; sc = D.size * (1 + 0.35 * k); stretch = 1 + 0.4 * k; }   // набухает на краю
        else if (c < 0.6 + sl + hg + fl) { const k = (c - 0.6 - sl - hg); pos = v.copy(p.b); pos.y -= 0.5 * 9.8 * k * k; n = null; sc = D.size * 1.25; stretch = 1.6;
          if (!p.inDisc && pos.y < floorY - 0.3) sc = 0; }
        else { sc = 0; pos = v.copy(p.b); }
        // момент удара о диск
        const tl = 0.6 + sl + hg + fl; if (p.inDisc && prev < tl && c >= tl) addDrop(p.land);
        if (pos.y < floorY + sc * 0.4 && n === null) sc = 0;
        if (n) pos.addScaledVector(n, sc * 0.45);
        q.identity(); s3.set(sc, sc * stretch * (n ? 0.62 : 1), sc);
        if (n) q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        m4.compose(pos, q, s3); run.setMatrixAt(i, m4);
      });
      for (let i = paths.length; i < NL; i++) { m4.makeScale(0, 0, 0); run.setMatrixAt(i, m4); }
      run.instanceMatrix.needsUpdate = true;
      // капли на диске: подсыхают, мелкие исчезают
      for (let i = beads.length - 1; i >= 0; i--) { beads[i].r *= 1 - D.pool.dry * dt; if (beads[i].r < 0.004) beads.splice(i, 1); }
      for (let i = 0; i < D.pool.max; i++) {
        const bd = beads[i]; if (!bd) { m4.makeScale(0, 0, 0); pool.setMatrixAt(i, m4); continue; }
        m4.compose(v.set(bd.x, floorY + bd.r * 0.18, bd.z), q.identity(), s3.set(bd.r, bd.r * 0.42, bd.r)); pool.setMatrixAt(i, m4);   // на стекле капля приплюснута
      }
      pool.instanceMatrix.needsUpdate = true;
      // капли в листьях (Забота): лежат, приплюснуты по нормали листа, чуть «дышат» на ветру вместе с листом не нужно — лист качается слабо
      for (let i = 0; i < D.care.max; i++) {
        const c = resting[i]; if (!c) { m4.makeScale(0, 0, 0); cupM.setMatrixAt(i, m4); continue; }
        q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.n); m4.compose(c.p, q, s3.set(c.r, c.r * 0.6, c.r)); cupM.setMatrixAt(i, m4);
      }
      cupM.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}
