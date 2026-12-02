// rose_spray.js — «жизнь» сцены у водопада без движения самой розы (стекло жёсткое — не колышется).
//   1. Скользящий блик: голубой контровой свет от водопада медленно ходит по дуге за розой, отражения окружения
//      чуть поворачиваются — блики перетекают по лаку лепестков и серебру стебля.
//   2. Водяная пыль: редкие капли медленно оседают на дальнем плане (за розой), дальние — мягкие диски боке.
//
//   const amb = createRoseSpray(THREE, { scene, stage, camera });   // stage — результат createRoseWaterfall
//   amb.update(seconds);  amb.glide = true/false;  amb.spray = true/false;

export const ROSE_SPRAY = {
  glide: { period: 14, arc: 0.7, env: 0.5, pulse: 0.3 },
  // near/far — от оси розы назад, y0/y1 — высота над втулкой, w — ширина облака. fall — скорость оседания
  spray: { count: 110, size: 3.6, fall: 0.05, bright: 0.9, w: 7.0, y0: -0.3, y1: 6.5, near: 2.0, far: 9.0, color: [0.75, 0.87, 1.0] },
};

export function createRoseSpray(THREE, { scene, stage, camera }, opts = {}) {
  const C = { ...ROSE_SPRAY, ...opts };
  const T = stage.target, rim = stage.lights.rim;
  const rim0 = rim.position.clone().sub(T), rimI = rim.intensity;

  const D = C.spray, N = D.count;
  const seed = new Float32Array(N * 4), pos = new Float32Array(N * 3);
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) seed.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOrigin: { value: T.clone() }, uBack: { value: new THREE.Vector3(0, 0, -1) }, uSide: { value: new THREE.Vector3(1, 0, 0) },
      uDim: { value: new THREE.Vector3(D.w, D.y0, D.y1) }, uDepth: { value: new THREE.Vector2(D.near, D.far) },
      uSize: { value: D.size }, uFall: { value: D.fall }, uBright: { value: D.bright }, uColor: { value: new THREE.Vector3(...D.color) },
      uPR: { value: 1 }, uFocus: { value: 10 } },
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float uTime, uSize, uFall, uPR, uFocus; uniform vec3 uOrigin, uBack, uSide, uDim; uniform vec2 uDepth;
      varying float vA, vBlur;
      void main(){
        float t = uTime;
        float a = seed.x - 0.5 + 0.03*sin(t*0.37 + seed.w*31.0);
        float b = fract(seed.y - t*uFall*(0.5 + seed.w));          // оседает вниз и появляется сверху
        float c = seed.z;
        vec3 w = uOrigin + uSide*(a*uDim.x) + vec3(0.0, mix(uDim.y, uDim.z, b), 0.0) + uBack*mix(uDepth.x, uDepth.y, c);
        float edge = smoothstep(0.0, 0.1, b)*smoothstep(1.0, 0.85, b);
        float right = 0.45 + 0.55*smoothstep(-0.1, 0.4, a);          // у водопада справа капель больше
        float tw = 0.65 + 0.35*sin(t*(0.5 + 0.8*seed.w) + seed.x*40.0);
        vec4 mv = modelViewMatrix*vec4(w, 1.0);
        vBlur = clamp(abs(-mv.z - uFocus)/5.0, 0.0, 1.0);
        vA = tw*edge*right/(1.0 + 2.0*vBlur);
        gl_PointSize = uSize*uPR*(0.5 + 0.7*seed.w)*(1.0 + 2.2*vBlur)*(8.0/max(-mv.z, 0.1));
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uBright; uniform vec3 uColor; varying float vA, vBlur;
      void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); if (r > 0.5) discard;
        float sharp = smoothstep(0.5, 0.0, r); sharp *= sharp;
        float soft = smoothstep(0.5, 0.38, r)*0.55 + smoothstep(0.5, 0.42, r)*0.25;   // боке: диск с кольцом
        gl_FragColor = vec4(uColor*uBright*vA*mix(sharp, soft, vBlur), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat); pts.name = 'rose_spray'; pts.frustumCulled = false; pts.renderOrder = -5;
  scene.add(pts);
  const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

  return {
    glide: true, spray: true, config: C, points: pts,
    update(t, glideTime = t, glideAmount = this.glide ? 1 : 0) {
      const angle = 2 * Math.PI * glideTime / C.glide.period;
      const ph = glideAmount * Math.sin(angle);
      rim.position.copy(rim0).applyAxisAngle(Y, C.glide.arc * ph).add(T);
      rim.intensity = (stage.config.light.rim.intensity ?? rimI) * (1 + glideAmount * C.glide.pulse * Math.cos(angle) ** 2);
      if (scene.environmentRotation) scene.environmentRotation.y = C.glide.env * ph;
      pts.visible = this.spray && stage.enabled;
      const U = mat.uniforms; U.uTime.value = t; U.uPR.value = Math.min(devicePixelRatio, 2);
      if (camera) {
        v.copy(T).sub(camera.position); v.y = 0; if (v.lengthSq() > 1e-6) v.normalize(); else v.set(0, 0, -1);
        U.uBack.value.copy(v); U.uSide.value.set(-v.z, 0, v.x);
        U.uFocus.value = camera.position.distanceTo(T);
      }
    },
  };
}
