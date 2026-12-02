import { PETAL_SHAPES } from './rose_petal_shapes.js?v=qa70';
import { createPetalFlights, samplePetalFlight } from './rose_petal_motion.js?v=qa70';

// rose_bloom.js — 30.10: анимация раскрытия под куполом (по видео-референсу, ~5.5 с):
//   звезда на макушке купола вспыхивает → золотой луч спускается сквозь розу к подставке, подставка разгорается →
//   по лучу осыпаются золотые искры, бутон раскрывается (setRoseClose: 1 → 0) → снаружи и перед куполом падают красные
//   лепестки, крупные пролетают у самой камеры → луч гаснет, звезда остаётся мягкой.
//
//   const fx = createRoseBloom(THREE, { scene, stage, camera, dome });   // dome — createRoseDome
//   fx.play();  fx.update(seconds);  fx.close — сколько закрыт бутон сейчас (0..1), передать в setRoseClose
//   fx.at = 2.0 — заморозить кадр на 2-й секунде (для проверки), null — обычное время

export const ROSE_BLOOM = {
  dur: 5.0,   // 31.10: вся анимация — 5 с
  open: [0.3, 4.4],           // 31.10: раскрытие 5 с — плавно (smootherstep), как на референсе
  sepal: [0.35, 4.2],          // чашелистики раскрываются чуть позже и медленнее лепестков
  beam: { color: '#ffd28a', down: [0.1, 0.8], fade: [2.8, 3.8], width: 0.09, k: 3.6, above: 4.0, back: 0.45, light: 14 },   // above — луч начинается выше купола; back — луч за стеблем (стебель его закрывает); light — золотой свет на стебель и листья
  star: { color: '#ffe2b0', up: [0.05, 0.45], fade: [3.0, 4.6], size: 3.4, k: 2.6, rest: 0.25 },
  base: { color: '#ffd29a', up: [0.7, 1.1], fade: [2.8, 4.0], k: 0.32 },
  dust: { count: 520, color: '#ffd896', on: [0.5, 3.4], size: 7.5, fall: 0.5, r: 0.55 },
  petals: { count: 14, on: [0.7, 1.5], color: '#ffffff', size: [0.58, 0.86], near: 0.142857, tail: 1.8, tex: 'petal_flight_ref.png?v=reference1' },   // Five photographed silhouettes, curved in Blender MCP; sparse foreground passes.
};

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const ramp = (t, a, b) => ease((t - a) / (b - a));
const smoother = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
const easeOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3) * (1 - 0.35 * x));   // раскрытие: быстро в начале, долго и мягко дораскрывается (как на референсе)

export function createRoseBloom(THREE, { scene, stage, camera, dome }, opts = {}) {
  const C = { ...ROSE_BLOOM, ...opts };
  const T = stage.target, col = (h) => new THREE.Color(h);
  const group = new THREE.Group(); group.name = 'rose_bloom'; scene.add(group);
  const top = new THREE.Vector3(), bot = new THREE.Vector3();
  const ends = () => { dome.flare.getWorldPosition(top); bot.set(T.x, stage.plateFloorY === undefined ? dome.group.position.y : T.y + stage.plateFloorY, T.z); top.x = T.x; top.z = T.z; };

  // ---------- луч: плоскость, повёрнутая к камере вокруг вертикали ----------
  const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uC: { value: col(C.beam.color) }, uFront: { value: 0 }, uK: { value: 0 }, uTime: { value: 0 }, uW: { value: C.beam.width } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uFront, uK, uTime, uW; varying vec2 vUv;
      void main(){ float x = vUv.x - 0.5, d = 1.0 - vUv.y;                         // d: 0 — макушка, 1 — подставка
        float core = 1.8*exp(-x*x/(uW*uW*0.08)) + 0.25*exp(-x*x/(uW*uW*0.6)) + 0.02*exp(-x*x/(uW*uW*6.0));   // плотный яркий столб, слабый ореол
        float reach = 1.0 - smoothstep(uFront - 0.06, uFront, d), head = exp(-pow((d - uFront)/0.05, 2.0))*step(0.02, uFront)*(1.0 - step(0.999, uFront));
        float fl = 0.85 + 0.15*sin(uTime*23.0 + d*40.0);
        gl_FragColor = vec4(uC*(core*reach*fl + head*core*2.5)*uK, 1.0); }` });
  const glow = new THREE.PointLight(col(C.beam.color), 0, 2.8, 1.6); group.add(glow);   // создан сразу (интенсивность 0) — шейдеры не перекомпилируются при запуске
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), beamM); beam.frustumCulled = false; beam.renderOrder = 34; group.add(beam);

  // ---------- звезда на макушке: лучи-крест + ореол ----------
  const starM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uC: { value: col(C.star.color) }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uC; uniform float uK, uTime; varying vec2 vUv;
      void main(){ vec2 q = (vUv - 0.5)*2.0; float r = length(q);
        float glow = exp(-r*r*60.0) + 0.12*exp(-r*r*14.0);
        float rays = exp(-abs(q.x)*90.0)*exp(-abs(q.y)*1.6) + exp(-abs(q.y)*90.0)*exp(-abs(q.x)*1.6);
        vec2 d = vec2(q.x + q.y, q.x - q.y)*0.7071; float diag = (exp(-abs(d.x)*120.0)*exp(-abs(d.y)*3.5) + exp(-abs(d.y)*120.0)*exp(-abs(d.x)*3.5))*0.45;
        float tw = 0.9 + 0.1*sin(uTime*7.0);
        gl_FragColor = vec4(uC*(glow*2.0 + rays + diag)*tw*uK*(1.0 - smoothstep(0.9, 1.0, r)), 1.0); }` });
  const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), starM); star.frustumCulled = false; star.renderOrder = 35; group.add(star);

  const baseColor = col(C.base.color);

  // ---------- золотые искры вдоль луча ----------
  const D = C.dust, dpos = new Float32Array(D.count * 3), dsd = new Float32Array(D.count * 4);
  let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < D.count; i++) dsd.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(dsd, 4));
  const dustM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uC: { value: col(D.color) }, uK: { value: 0 }, uT: { value: 0 }, uTop: { value: new THREE.Vector3() }, uH: { value: 1 }, uR: { value: D.r }, uSize: { value: D.size }, uPR: { value: 1 }, uFall: { value: D.fall } },
    vertexShader: `attribute vec4 seed; uniform float uT, uH, uR, uSize, uPR, uFall; uniform vec3 uTop; varying float vA;
      void main(){ float life = fract(seed.x - uT*uFall*(0.6 + 0.8*seed.w));                    // 1 — наверху, 0 — у подставки
        float a = seed.y*6.2832 + uT*(0.6 + seed.z), r = uR*pow(seed.z, 0.7)*(0.3 + 0.7*(1.0 - life));   // книзу облако шире
        vec3 p = uTop + vec3(cos(a)*r, -(1.0 - life)*uH, sin(a)*r);
        vec4 mv = modelViewMatrix*vec4(p, 1.0);
        vA = smoothstep(0.0, 0.08, life)*smoothstep(1.0, 0.9, life)*(0.4 + 0.6*pow(0.5 + 0.5*sin(uT*9.0 + seed.w*50.0), 3.0));
        gl_PointSize = uSize*uPR*(0.5 + seed.w)*(10.0/max(-mv.z, 0.1)); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uC; uniform float uK; varying float vA;
      void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q); if (r > 0.5) discard; gl_FragColor = vec4(uC*(exp(-r*r*60.0)*3.0 + exp(-r*r*12.0)*0.4)*vA*uK, 1.0); }` });
  const dust = new THREE.Points(dg, dustM); dust.frustumCulled = false; dust.renderOrder = 36; group.add(dust);

  // ---------- красные лепестки: выгнутый овал, падают с кручением и покачиванием ----------
  const P = C.petals;
  const ptex = new THREE.TextureLoader().load(P.tex); ptex.colorSpace = THREE.SRGBColorSpace; ptex.anisotropy = 4;
  const petM = new THREE.MeshPhysicalMaterial({ map: ptex, transparent: true, depthWrite: false, alphaTest: 0.5, roughness: 0.52, sheen: 0.22, sheenColor: col('#c02040'), sheenRoughness: 0.5, clearcoat: 0, clearcoatRoughness: 0.5, specularIntensity: 0.2,
    color: col('#b99399'), bumpMap: ptex, bumpScale: 0.006, emissive: col('#7a1827'), emissiveMap: ptex, emissiveIntensity: 0.018, side: THREE.DoubleSide, envMapIntensity: 0.4 });   // бархатный лепесток с фото
  petM.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aFade; attribute float aBend; varying float vPetalFade;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vPetalFade = aFade;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal.xy -= aBend*vec2(8.0*position.x, 2.4*position.y)*objectNormal.z; objectNormal = normalize(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z += aBend*(4.0*position.x*position.x + 1.2*position.y*position.y);');
    // Fade after the texture silhouette test, so the silhouette never pops.
    sh.fragmentShader = 'varying float vPetalFade;\n' + sh.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n diffuseColor.a *= vPetalFade;');
  };
  const pet = new THREE.Group(); pet.name = 'rose_bloom_petals'; group.add(pet);
  // Separate instanced batches retain all five actual Blender silhouettes and folds.
  const pd = createPetalFlights(P), flight = {}, variantCounts = Array(PETAL_SHAPES.length*2).fill(0);
  pd.forEach(p => { p.batch = p.variant+(p.near ? PETAL_SHAPES.length : 0); p.instance = variantCounts[p.batch]++; });
  const batches = variantCounts.map((count, batch) => {
    const shape = PETAL_SHAPES[batch % PETAL_SHAPES.length], foreground = batch >= PETAL_SHAPES.length;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2));
    geometry.setIndex(shape.indices); geometry.computeVertexNormals();
    const fades = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    fades.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('aFade', fades);
    const bends = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); bends.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('aBend', bends);
    const mesh = new THREE.InstancedMesh(geometry, petM, count);
    mesh.name = shape.name+(foreground ? '_foreground' : '_sides'); mesh.frustumCulled = false;
    mesh.renderOrder = foreground ? 40 : 32;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pet.add(mesh);
    return {mesh, fades, bends};
  });
  const ndc = new THREE.Vector3(), tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), localQ = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), toCam = new THREE.Vector3(), side = new THREE.Vector3();
  const hidePetals = () => { m4.makeScale(0, 0, 0); for (const {mesh, fades} of batches) { for (let i = 0; i < mesh.count; i++) { mesh.setMatrixAt(i, m4); fades.setX(i, 0); } mesh.instanceMatrix.needsUpdate = true; fades.needsUpdate = true; } };
  hidePetals();

  let t0 = null; pet.visible = beam.visible = star.visible = dust.visible = false;
  const api = { group, petalMaterial: petM, config: C, playing: false, close: 0, closeS: 0, at: null,
    play() { t0 = null; this.playing = true; hidePetals(); this.close = 1; this.closeS = 1; pet.visible = beam.visible = star.visible = dust.visible = true; },
    stop() { this.playing = false; this.close = 0; this.closeS = 0; glow.intensity = 0; stage.setBloomFloorLight?.(baseColor, 0); pet.visible = beam.visible = star.visible = dust.visible = false; },
    update(t) {
      if (!this.playing) return;
      if (t0 === null) t0 = t;
      const e = this.at ?? (t - t0);
      if (e > C.dur + P.tail && this.at === null) { this.stop(); return; } // Let the final petals finish their flight.
      const u = (e - C.open[0]) / (C.open[1] - C.open[0]); this.close = 1 - Math.max(0, Math.min(1, u));   // плавный старт и долгий мягкий конец
      this.closeS = Math.min(1 - smoother((e - C.sepal[0]) / (C.sepal[1] - C.sepal[0])), Math.pow(this.close, 0.85));   // 01.11: чашелистики раскрываются не позже лепестков — всегда снаружи бутона, не входят в лепестки
      ends(); const H = top.y - bot.y;
      // луч и звезда
      const front = ramp(e, C.beam.down[0], C.beam.down[1]), bk = (e < C.beam.down[0] ? 0 : 1) * (1 - ramp(e, C.beam.fade[0], C.beam.fade[1]));
      toCam.copy(camera.position).sub(top); toCam.y = 0; toCam.normalize();
      const HB = H + C.beam.above; beam.position.copy(top).addScaledVector(toCam, -C.beam.back); beam.position.y += C.beam.above;   // позади стебля — стебель и листья перед лучом
      beam.scale.set(H * 0.5, HB, 1); beam.rotation.set(0, Math.atan2(toCam.x, toCam.z), 0);
      const fr = (C.beam.above + front * H) / HB; beamM.uniforms.uFront.value = e < C.beam.down[0] ? 0 : fr;
      glow.position.set(top.x, top.y - front * H * 0.92, top.z).addScaledVector(toCam, 0.35); glow.intensity = bk * C.beam.light * (0.85 + 0.15 * Math.sin(t * 11)); beamM.uniforms.uK.value = bk * C.beam.k; beamM.uniforms.uTime.value = t;
      const sk = ramp(e, C.star.up[0], C.star.up[1]) * (1 - (1 - C.star.rest) * ramp(e, C.star.fade[0], C.star.fade[1]));
      star.position.copy(top); star.quaternion.copy(camera.quaternion); star.scale.setScalar(C.star.size * (0.8 + 0.2 * sk)); starM.uniforms.uK.value = sk * C.star.k; starM.uniforms.uTime.value = t;
      const floorLight = ramp(e, C.base.up[0], C.base.up[1]) * (1 - ramp(e, C.base.fade[0], C.base.fade[1])) * C.base.k;
      stage.setBloomFloorLight?.(baseColor, floorLight);
      // искры
      const U = dustM.uniforms; U.uT.value = e; U.uTop.value.copy(top); U.uH.value = H; U.uPR.value = Math.min(devicePixelRatio, 2);
      U.uK.value = ramp(e, D.on[0], D.on[0] + 0.4) * (1 - ramp(e, D.on[1] - 0.6, D.on[1]));
      // Continuous trajectories: slow drag, broad drifting arcs and gentle flutter.
      toCam.copy(camera.position).sub(T); toCam.y = 0; const dCam = toCam.length(); toCam.normalize(); side.set(toCam.z, 0, -toCam.x);
      const tailFade = 1 - ramp(e, C.dur + P.tail - 0.55, C.dur + P.tail);
      for (let i = 0; i < pd.length; i++) {
        const p = pd[i], f = samplePetalFlight(p, e, dCam, flight);
        const {mesh, fades, bends} = batches[p.batch], instance = p.instance;
        fades.setX(instance, f.opacity * tailFade); bends.setX(instance, f.flex);
        if (f.opacity === 0) { m4.makeScale(0, 0, 0); mesh.setMatrixAt(instance, m4); continue; }
        v3.copy(top).addScaledVector(side, f.x).addScaledVector(toCam, f.z); v3.y += f.y;
        tilt.set(f.pitch, f.yaw, f.roll, 'YXZ'); localQ.setFromEuler(tilt);
        q.copy(camera.quaternion).multiply(localQ);
        sc.set(f.scale*p.aspect, f.scale, f.scale);
        ndc.copy(v3).project(camera);
        // Cull beyond a generous margin; no irreversible removal on a sway reversal.
        // The GPU clips the actual silhouette at the viewport edge. A centre-based
        // cutoff made oversized foreground petals disappear while still visible.
        if (ndc.z > 1) sc.setScalar(0);
        m4.compose(v3, q, sc); mesh.setMatrixAt(instance, m4);
      }
      for (const {mesh, fades, bends} of batches) { fades.needsUpdate = true; bends.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true; }
    },
  };
  return api;
}
