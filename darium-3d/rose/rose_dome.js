import { createEngravingMasks, DAY7_GENES } from './rose_engraving.js?v=qa70';
// rose_dome.js — стеклянный купол над розой (по референсу): прозрачный колпак — цилиндр со скруглённым верхом,
// стоит на медном кольце по кромке хрустального диска. Стекло почти невидимо в середине и светится по краям
// (тёплые медные отсветы по силуэту), по стенкам — вертикальные блики и мерцающие искорки, на макушке — звезда-вспышка.
// Сцена (фон, диск, свет, роза) не меняется; купол только добавляет свечение поверх (аддитивно), розу не закрывает.
//
//   const dome = createRoseDome(THREE, { scene, stage, root });   // stage — результат createRoseWaterfall
//   dome.fit();          // подобрать размер под розу (после applyRoseState / смены генов)
//   dome.update(seconds);  dome.visible = true/false;

export const ROSE_DOME = {
  pad: 0.12,              // зазор от розы до стекла (единицы розы)
  fixedH: 5.0,            // расчётная высота для прежней подгонки бутона
  crownDrop: 0,          // допустимое понижение свода за счёт зазора над бутоном
  minR: 1.0,              // радиус купола не меньше (доля радиуса диска) …
  maxR: 1.3,             // … и не больше — купол стоит на диске, роза может быть шире: тогда он охватывает её по кольцу у основания
  rim: { color: '#ffae6a', k: 0.45, pow: 5.0 },         // свечение по силуэту стекла
  body: { color: '#cfe2ff', k: 0.0 },                    // лёгкая дымка стекла
  streak: { color: '#ffe6c8', k: 0.2 },                  // вертикальные блики на стенках
  sparks: { color: '#ffc27a', count: 260, size: 0.1, k: 1.6 },   // искорки по стеклу
  flare: { color: '#ffcf96', size: 0.9, k: 0.7 },         // звезда на макушке
  glow: { image: 'dome_glow.png', k: 2.0 },              // 11.10: золотые блики колпака — сняты с референса (tools/bake_dome_glow.py), натянуты на стенку и свод
  refract: { k: 0.011, chroma: 0.035, res: 0.5, every: 1 },   // 12.10: копия кадра — в половинном разрешении; каждый кадр (через кадр — роза за стеклом дёргалась при покачивании)          // преломление: сила сдвига у краёв (доля экрана), расслоение по цветам, разрешение копии кадра
  reflect: { k: 0.22 },                                   // отражение фото-окружения в стекле
  dissolve: { color: '#ffcf7a', band: 0.012, noise: 0.03 },   // растворение снизу вверх: цвет тающего края, ширина полосы, неровность края
  base: { color: '#8e4a1c', r: 1.36, h: 0.26, lip: 0.05, sparks: 260, glow: '#ff7a2a', glint: '#ffc98a', glowK: 0.7, glintK: 1.6, sparkK: 4.2, sparkSize: 0.14 },   // позолоченная подставка под хрустальным диском: радиус (доля радиуса диска), высота, бортик; купол стоит на ней
};

import { roseBloomH, roseColorTick, roseReflTipJS } from './rose_color.js?v=140';

function createBronzeWaterContact(THREE, radius, y, time, flow) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uRadius: { value: radius }, uTime: time, uFlow: flow },
    vertexShader: `
      varying vec2 vGround;
      void main() {
        vGround = vec2(position.x,-position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float uRadius, uTime, uFlow;
      varying vec2 vGround;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        float gap = length(vGround)-uRadius;
        float grit = noise(vGround*23.);
        float shadow = smoothstep(-.035,.004,gap)
                     * (1.-smoothstep(.035,.19+.05*grit,gap))*(.55+.16*grit);
        vec2 right = normalize(vec2(viewMatrix[0][0],viewMatrix[2][0]));
        vec2 near = vec2(-right.y,right.x);
        float x = dot(vGround,right), z = dot(vGround,near);
        float edge = sqrt(max(0.,uRadius*uRadius-x*x));
        float depth = z-edge;
        float falloff = smoothstep(.095,.23,depth)*(1.-smoothstep(.70,1.25,depth));
        float time = uTime*uFlow*.16;
        float ripple = .5+.5*cos(z*29. + 1.1*sin(x*6.2+z*3.) - time*.9);
        float breakup = noise(vec2(x*7.,z*11.-time*.17))*.7
                      + noise(vec2(x*15.,z*21.+time*.23))*.3;
        float a = (x+.39)/.51, b = (x-.54)/.31;
        float patches = exp(-a*a)+.43*exp(-b*b);
        float warm = falloff * patches * smoothstep(.64,.97,ripple)
                   * smoothstep(.39,.77,breakup)*.34;
        float alpha = shadow + warm*(1.-shadow);
        vec3 color = (vec3(.002,.004,.008)*shadow
                   + vec3(.38,.15,.045)*warm*(1.-shadow))/max(.001,alpha);
        gl_FragColor = vec4(color,alpha);
        #include <colorspace_fragment>
      }`,
  });
  const span = 2 * (radius + 1.3);
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(span, span), material);
  surface.name = 'bronze_water_contact';
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = y - .004;
  surface.renderOrder = -1;
  return surface;
}

export function createRoseDome(THREE, { scene, stage, root }, opts = {}) {
  const C = { ...ROSE_DOME, ...opts };
  const T = stage.target, discR = stage.config.disc.r;
  const geometryBase = stage.config.geometryBase === true;
  const glassRadius = discR * C.maxR;
  const fitCap = Math.min(glassRadius, C.fixedH * .45);
  const crownDrop = THREE.MathUtils.clamp(C.crownDrop, 0, Math.min(C.pad, fitCap * .5));
  const H = C.fixedH - crownDrop, R = glassRadius, cap = fitCap - crownDrop;
  const seatDepth = geometryBase ? .018 : 0;
  const topY = stage.top.position.y + stage.group.position.y;
  const WC = stage.config, kpx = 2 * discR / WC.topPx, discH = (WC.discImg?.bottomDy ?? WC.discPx.h) * kpx;   // 11.10: низ диска на фото (115 px) — на нём стоит подставка
  const plateY = geometryBase ? stage.group.position.y + stage.plateFloorY : topY - discH;                                  // верх позолоченной подставки = низ хрустального диска
  const group = new THREE.Group(); group.name = 'rose_dome'; scene.add(group);
  const keepBase = geometryBase && C.keepBase === true;
  const baseGroup = keepBase ? new THREE.Group() : group;
  if (keepBase) {
    baseGroup.name = 'rose_dome_base';
    baseGroup.visible = false;
    scene.add(baseGroup);
  }
  const col = (h) => new THREE.Color(h);

  // профиль колпака: вертикальная стенка + четверть эллипса сверху (LatheGeometry), высота и радиус — в fit()
  const prof = (R, H, cap) => { const pts = [], N = 28; const hw = H - cap;
    pts.push(new THREE.Vector2(R, -seatDepth)); for (let i = 1; i <= 6; i++) pts.push(new THREE.Vector2(R, hw * i / 6));
    for (let i = 1; i <= N; i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(1e-3, R * Math.cos(a)), hw + cap * Math.sin(a))); }
    return pts; };

  const engraving = createEngravingMasks(THREE); engraving.set(null);
  const U = { uEtch1: {value:engraving.textures[0]}, uEtch2: {value:engraving.textures[1]}, uEtch3: {value:engraving.textures[2]}, uEtchStep:{value:0}, uEtchOn:{value:0}, uTime: { value: 0 }, uRim: { value: col(C.rim.color) }, uRimK: { value: C.rim.k }, uRimP: { value: C.rim.pow },
    uRainEdge: {value:0}, uBody: { value: col(C.body.color) }, uY0: { value: 0 }, uDis: { value: 0 }, uDisC: { value: col(C.dissolve.color) }, uBodyK: { value: C.body.k }, uStreak: { value: col(C.streak.color) }, uStreakK: { value: C.streak.k }, uH: { value: 1 }, uWaterfallLight: { value: geometryBase ? 1 : 0 }, uSeatGlow: { value: C.forestFloor ? .10 : 1 } };
  const BASE_LIGHT_GLSL = `
      uniform float uWaterfallLight;
      uniform float uSeatGlow;
      float waterfallSide(vec3 p) {
        vec2 screenRight = vec2(viewMatrix[0][0], viewMatrix[2][0]);
        float side = dot(p.xz/max(length(p.xz),.001),screenRight);
        return smoothstep(-.08,.86,side);
      }
      float footFalloff(float h) {
        return uWaterfallLight*(1.-smoothstep(.015,.19,h));
      }
      vec3 coolBaseLight(vec3 light, float amount) {
        float luminance = dot(light,vec3(.24,.62,.14));
        return mix(light,luminance*vec3(.63,.83,1.06),amount);
      }
      vec3 balanceGlassFoot(vec3 light, float h, vec3 p) {
        float foot = footFalloff(h);
        float seat = foot*(1.-smoothstep(.012,.10,h));
        float gain = (1.-foot*.27)*(1.-seat*(1.-uSeatGlow)*.63);
        return coolBaseLight(light,foot*(.16+.50*waterfallSide(p)))*gain;
      }
  `;
  const DIS_GLSL = `
      uniform float uDis, uRainEdge; uniform vec3 uDisC;
      float dHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
      float dNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
        return mix(mix(dHash(i), dHash(i + vec2(1, 0)), f.x), mix(dHash(i + vec2(0, 1)), dHash(i + vec2(1, 1)), f.x), f.y); }
      // растворение снизу вверх: граница hc поднимается от 0 до 1 (uDis), край неровный; возвращает 1 — стекло есть, 0 — растаяло; edge — светящийся тающий край
      float roseDomeDis(float h, float ang, out float edge){
        edge = 0.0; if (uDis <= 0.0) return 1.0;
        float hc = uDis*1.12 - 0.06 + DNZ*(dNoise(vec2(ang*7.0, h*9.0 + uDis*3.0)) - 0.5) + 0.5*DNZ*(dNoise(vec2(ang*23.0, h*30.0)) - 0.5);
        float d = h - hc;
        edge = (1.0 + 3.4*uRainEdge)*exp(-pow(d/(DBAND*(1.0+0.65*uRainEdge)), 2.0))*step(0.0, d + DBAND*0.3)*(0.5 + 0.5*dNoise(vec2(ang*40.0, uDis*20.0)));
        return smoothstep(0.0, DBAND*1.5, d);
      }
`.replace(/DNZ/g, C.dissolve.noise.toFixed(4)).replace(/DBAND/g, C.dissolve.band.toFixed(4));
  const glassMat = (side) => new THREE.ShaderMaterial({ uniforms: U, side, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: /* glsl */`varying vec3 vN, vV, vW, vGlassP; varying vec2 vUv;
      void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; vGlassP = position; vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); vUv = uv;
        gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`uniform vec3 uRim, uBody, uStreak; uniform float uRimK, uRimP, uBodyK, uStreakK, uTime, uH, uY0; varying vec3 vN, vV, vW, vGlassP; varying vec2 vUv;
      ${DIS_GLSL}
      ${BASE_LIGHT_GLSL}
      // стекло как на референсе: прозрачное, светится только тем, что отражает — тёплые медные края (толщина стекла даёт двойную линию),
      // отражения ярких «окон» (софтбоксы и водопад) мягкими вертикальными полосами, сильнее по краям (Френель), и холодный блик слева
      float sb(float x, float c, float w){ return exp(-pow((x - c)/w, 2.0)); }
      void main(){
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        vec3 v = normalize(vV);
        float cosT = abs(dot(n, v)), f = 1.0 - cosT;
        float fres = 0.04 + 0.96*pow(f, 5.0);                       // Френель стекла
        float h = clamp((vW.y - uY0)/uH, 0.0, 1.0);               // высота по стеклу: 0 — низ, 1 — макушка
        // отражение окружения: направление отражённого луча → полосы-«окна»
        vec3 r = reflect(-v, n); float az = atan(r.x, -r.z);         // азимут отражения (0 — за зрителем)
        float win = sb(az, 0.0, 0.18)*0.8 + sb(az, 1.25, 0.12) + sb(az, -1.35, 0.09)*0.7 + sb(az, 2.4, 0.2)*0.5;   // три софтбокса + водопад
        win *= smoothstep(-0.4, 0.3, r.y)*(0.6 + 0.4*smoothstep(0.0, 1.0, r.y));
        vec3 envC = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.72, 0.45), smoothstep(-0.2, 0.6, sin(az*1.3 + 0.8)));   // часть отражений тёплая (медь, свечи), часть холодная (вода)
        // силуэт: двойная линия (внешняя и внутренняя поверхность толстого стекла)
        float edge1 = exp(-pow((f - 0.995)/0.012, 2.0)), edge2 = exp(-pow((f - 0.955)/0.02, 2.0))*0.6;
        float rim = pow(f, uRimP);
        float base = (1.0 - smoothstep(0.0, 0.05, h))*smoothstep(0.40, 0.84, f)*0.7*uSeatGlow;
        float cap = smoothstep(0.8, 1.0, h);
        vec3 c = envC*win*fres*3.2
               + uRim*(rim*uRimK*0.55 + (edge1 + edge2)*1.1)*(0.75 + 0.5*base)
               + uRim*base*(0.25 + 1.2*rim)
               + uStreak*sb(vUv.x, 0.09, 0.012)*smoothstep(0.95, 0.5, h)*uStreakK*(0.4 + rim)   // узкий длинный блик слева
               + vec3(0.8, 0.9, 1.0)*sb(vUv.x, 0.16, 0.03)*smoothstep(0.9, 0.3, h)*0.07     // широкий мягкий холодный блик
               + uRim*cap*rim*0.35;
        float de; float keep = roseDomeDis(h, vUv.x*6.2832, de); if (keep <= 0.0 && de < 0.01) discard;
        c = balanceGlassFoot(c,h,vGlassP);
        gl_FragColor = vec4(c*(gl_FrontFacing ? 1.0 : 0.5)*keep + uDisC*de*(0.1 + 1.2*pow(f, 2.0)), 1.0);
      }` });
  let geo = null;
  const back = new THREE.Mesh(new THREE.BufferGeometry(), glassMat(THREE.BackSide)); back.renderOrder = 30;
  // передняя стенка — настоящее преломление: перед ней копируется уже нарисованный кадр (фон, роза, задняя стенка),
  // и стекло показывает его со сдвигом по нормали — у краёв сильнее, с расслоением по цветам; поверх — отражение фото-окружения,
  // блики и медный контур (как у задней стенки)
  const grab = { tex: null, w: 0, h: 0 };
  const RU = { tGrab: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uRefK: { value: C.refract.k }, uChroma: { value: C.refract.chroma },
    uEnv: { value: stage.bg && stage.bg.material.uniforms.uMap ? stage.bg.material.uniforms.uMap.value : null }, uReflK: { value: C.reflect.k },
    tGlow: { value: null }, uGlowK: { value: 0 }, uGeo: { value: new THREE.Vector4(1, 1, 0.5, 0) }, uAx: { value: new THREE.Vector2(T.x, T.z) } };   // uGeo: R, высота стенки, свод, —
  const glowBase = typeof opts.base === 'string' ? opts.base : '';
  if (C.glow) new THREE.TextureLoader().loadAsync(glowBase + C.glow.image).then((t) => { t.colorSpace = THREE.SRGBColorSpace; RU.tGlow.value = t; RU.uGlowK.value = C.glow.k; stage.setDomeRefl?.(t, RU.uGeo.value.x, RU.uGeo.value.y, RU.uGeo.value.z); }).catch(() => {});
  const frontM = new THREE.ShaderMaterial({ uniforms: Object.assign(RU, U), side: THREE.FrontSide, transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: glassMat(THREE.FrontSide).vertexShader,
    fragmentShader: /* glsl */`uniform vec3 uRim, uBody, uStreak; uniform float uRimK, uRimP, uBodyK, uStreakK, uTime, uH, uY0; varying vec3 vN, vV, vW, vGlassP; varying vec2 vUv;
      uniform sampler2D tGrab, uEnv, tGlow; uniform vec2 uRes; uniform float uRefK, uChroma, uReflK, uGlowK; uniform vec4 uGeo; uniform vec2 uAx;
      uniform sampler2D uEtch1, uEtch2, uEtch3; uniform float uEtchStep, uEtchOn;
      ${BASE_LIGHT_GLSL}
      float etchSweep(vec3 data){
        float progress=data.g/max(data.r,.001);
        float phase=data.b/max(data.r,.001);
        // A visible stroke travels along its own arc length, revealing at the
        // front and erasing behind. No stationary engraving remains underneath.
        // 3.8 s passage (including tail departure), then 1.0 s fully absent.
        float head=mod(uTime+phase*1.15,4.8)/3.8*1.50-.05;
        float behind=head-progress;
        float reveal=smoothstep(0.0,.07,behind);
        float erase=1.0-smoothstep(.24,.45,behind);
        return data.r*reveal*erase;
      }
      float etchLight(vec2 uv){
        float a=etchSweep(texture2D(uEtch1,uv).rgb);
        float b=etchSweep(texture2D(uEtch2,uv).rgb);
        float c=etchSweep(texture2D(uEtch3,uv).rgb);
        return uEtchOn*(uEtchStep<1.0?mix(a,b,uEtchStep):mix(b,c,uEtchStep-1.0));
      }
      // блики с референса: точка стекла → то же место на куполе референса (по экранной ширине и высоте по стенке/своду)
      vec3 refGlow(vec3 w){
        vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        float xr = dot(vec3(w.x - uAx.x, 0.0, w.z - uAx.y), cr)/uGeo.x;
        float yl = w.y - uY0, ry = yl < uGeo.y ? 980.0 - 680.0*yl/uGeo.y : 300.0 - 282.0*clamp((yl - uGeo.y)/uGeo.z, 0.0, 1.0);
        vec2 t = vec2((485.0 + 320.0*xr - 145.0)/680.0, 1.0 - ry/1000.0);
        // The texture also contains the photographed back rim. The actual
        // gold rim is already rendered by the waterfall stage.
        float rearRim = (1.0 - smoothstep(0.12, 0.20, yl/uH))*(1.0 - smoothstep(0.84, 0.98, abs(xr)));
        vec3 glow = texture2D(tGlow,clamp(t,.001,.999)).rgb;
        // The reference texture has its own star and long rays at the crown.
        float star = (1.-smoothstep(.084,.18,abs(t.x-.512)))
                   * (1.-smoothstep(.145,.25,1.-t.y));
        return glow*(1.-rearRim)*(1.-uWaterfallLight*.96*star); }
      ${DIS_GLSL}
      float sb(float x, float c, float w){ return exp(-pow((x - c)/w, 2.0)); }
      void main(){
        vec3 n = normalize(vN), v = normalize(vV);
        float f = 1.0 - abs(dot(n, v)), fres = 0.04 + 0.96*pow(f, 5.0);
        float h = clamp((vW.y - uY0)/uH, 0.0, 1.0);
        float de; float keep = roseDomeDis(h, vUv.x*6.2832, de);
        vec2 uv = gl_FragCoord.xy/uRes;   // uRes — размер экрана в пикселях отрисовки
        // преломление: сдвиг по экранной проекции нормали, растёт к краям (толстое стекло по касательной)
        vec3 nv = normalize((viewMatrix*vec4(n, 0.0)).xyz);
        vec2 off = -nv.xy*uRefK*(0.1 + 1.6*pow(f, 4.0))*keep; off = clamp(off, vec2(-0.012), vec2(0.012));   // мягко, только у самого силуэта
        float band = smoothstep(0.18, 0.5, f);
      #if PASS == 1
        vec3 refr = vec3(texture2D(tGrab, uv + off*(1.0 - uChroma)).r, texture2D(tGrab, uv + off).g, texture2D(tGrab, uv + off*(1.0 + uChroma)).b);
        vec3 edgeTint=mix(vec3(.62,.46,.32),vec3(.46,.48,.52),footFalloff(h)*(.30+.45*waterfallSide(vGlassP)));
        refr = mix(refr, min(refr, vec3(0.3))*edgeTint, band*0.85);   // кромка — толстое тёмное медное стекло: яркие пятна фона сквозь неё гаснут   // по краю стекло толстое: фон сквозь него темнее и теплее (как на референсе — кромка медная, без голубого)
        float a = max(smoothstep(0.2, 0.7, f), band*0.85)*keep;
        gl_FragColor = vec4(refr*a, a);   // подложка: фон за стеклом с преломлением (роза рисуется поверх — она внутри купола)
      #else
        // отражение: фото окружения по отражённому лучу (размыто), плюс софтбоксы
        vec3 r = reflect(-v, n); float az = atan(r.x, -r.z);
        vec3 env = texture2D(uEnv, vec2(fract(az/6.2832 + 0.5), clamp(0.35 + r.y*0.45, 0.02, 0.98))).rgb;
        float win = sb(az, 0.0, 0.18)*0.8 + sb(az, 1.25, 0.12) + sb(az, -1.35, 0.09)*0.7;
        vec3 envC = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.72, 0.45), smoothstep(-0.2, 0.6, sin(az*1.3 + 0.8)));
        float edge1 = exp(-pow((f - 0.995)/0.012, 2.0)), edge2 = exp(-pow((f - 0.955)/0.02, 2.0))*0.6;
        float base = (1.0 - smoothstep(0.0, 0.05, h))*0.12*uSeatGlow, cap = smoothstep(0.8, 1.0, h);
        vec3 refl = (env*uReflK*2.0 + envC*win*2.6)*fres
                  + uRim*(pow(f, uRimP)*uRimK*0.45 + (edge1 + edge2)*1.1)*(0.75 + 0.5*base) + uRim*base*(0.2 + 1.0*pow(f, uRimP))
                  + uStreak*sb(vUv.x, 0.09, 0.012)*smoothstep(0.95, 0.5, h)*uStreakK*0.6
                  + uRim*cap*pow(f, uRimP)*0.3;
        // A broad reflection moves slowly across the curved glass.
        float glintAz = 0.66 + 0.32*sin(uTime*0.48);
        float glintH = 0.66 + 0.10*sin(uTime*0.38 + 0.7);
        float glint = sb(az, glintAz, 0.14)*sb(h, glintH, 0.28);
        vec3 glintTint = mix(vec3(0.66,0.82,1.0), vec3(1.0,0.88,0.67), smoothstep(0.4,0.84,h));
        refl += glintTint*glint*(0.12 + 0.56*fres);
        // The front foot stays clear so reflections cannot wash out floor petals.
        float footCenter = (1.0-smoothstep(.10,.18,h))*(1.0-smoothstep(.68,.92,abs(vGlassP.x)/uGeo.x));
        refl *= 1.0-footCenter;
        // смешение «премультиплицированное»: в середине стекла виден настоящий кадр в полном разрешении,
        // к краям — преломлённая копия (там стекло и искажает); отражения и блики добавляются сверху
        // Fixed object-space azimuth: engraving belongs to the existing glass mesh.
        float angle=atan(vGlassP.x,vGlassP.z);
        vec2 euv=vec2(angle/2.5+0.5,clamp(vGlassP.y/uH,0.0,1.0));
        float sweep=abs(angle)<1.25?etchLight(euv):0.0;
        float grain=.94+.06*dHash(floor(euv*1800.0));
        vec3 gold=mix(vec3(1.0,.51,.16),vec3(1.0,.86,.52),clamp(.35+.45*win+.20*env.r,0.0,1.0));
        float reflectionVeil=1.0/(1.0+dot(refl,vec3(.3,.6,.1))*.45);
        // Only the new final stage gains brightness; stages 1/2 retain approved gold.
        float detailGain=1.0+.4*smoothstep(1.0,2.0,uEtchStep);
        vec3 etched=gold*sweep*2.8*detailGain*grain*reflectionVeil*keep;
        // Coverage follows the moving stroke too: no static line or edge ghost.
        vec3 glassLight = refl + (uGlowK > 0.0 ? refGlow(vW)*uGlowK*2.2 : vec3(0.0));
        glassLight = balanceGlassFoot(glassLight,h,vGlassP);
        // The waterfall stays on the right of the background as the camera
        // orbits. Project its highlights onto the curved glass in that frame.
        vec2 screenRight = vec2(viewMatrix[0][0],viewMatrix[2][0]);
        float glassX = dot(vGlassP.xz,screenRight)/uGeo.x;
        float shoulder = uGeo.y + uGeo.z*sqrt(max(0.,1.-glassX*glassX));
        float belowCrown = (shoulder-vGlassP.y)/uGeo.z;
        float crown = sb(belowCrown,.064,.045)
                    * smoothstep(.10,.32,glassX)*(1.-smoothstep(.67,.90,glassX));
        float streakX = .84+.042*smoothstep(.26,.79,h)+.012*sin(h*10.);
        float streak = sb(glassX,streakX,.023+.014*smoothstep(.54,.83,h));
        float broken = .32*sb(h,.23,.086)+.46*sb(h,.49,.082)+.88*sb(h,.73,.079);
        vec3 waterfallLight = vec3(.46,.67,.90)*(crown*.56+streak*broken*.50);
        glassLight += waterfallLight*uWaterfallLight*(.64+.36*fres);
        // Feather down the broad reflection in the center of the crown.
        float crownCenter = (1.-smoothstep(.06,.37,abs(glassX-.012)))
                           * smoothstep(.84,.98,h);
        glassLight *= 1.-.86*uWaterfallLight*crownCenter;
        gl_FragColor = vec4(etched + glassLight*keep + uDisC*de*(0.15 + 1.6*pow(f, 2.0)), sweep*.26*keep);

      #endif
      }` });
  frontM.defines = { PASS: 0 };
  // 12.10: подложка преломления — в очереди непрозрачных, ДО розы: показывает фон за стеклом (копия только фона — один дешёвый проход),
  // роза рисуется поверх неё. Раньше для преломления каждый кадр перерисовывалась вся сцена с розой — отсюда тормоза.
  const underM = frontM.clone(); underM.uniforms = frontM.uniforms; underM.defines = { PASS: 1 }; underM.transparent = false;
  const under = new THREE.Mesh(new THREE.BufferGeometry(), underM); under.renderOrder = -50;
  const front = new THREE.Mesh(new THREE.BufferGeometry(), frontM); front.renderOrder = 31;
  // кадр без купола — рисуется заранее, в каждом кадре (prepass), в половинном разрешении (refract.res)
  function prepass(renderer, sc, camera) {
    const pr = renderer.getPixelRatio(), sz = renderer.getSize(new THREE.Vector2());
    const w = Math.max(2, Math.floor(sz.x * pr * C.refract.res)), hh = Math.max(2, Math.floor(sz.y * pr * C.refract.res));
    if (!grab.tex || grab.w !== w || grab.h !== hh) { grab.tex?.dispose(); grab.tex = new THREE.WebGLRenderTarget(w, hh, { type: THREE.HalfFloatType }); grab.w = w; grab.h = hh; }
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(grab.tex); renderer.clear(); if (stage.bg) renderer.render(stage.bg, camera); renderer.setRenderTarget(prev);   // только фон (фото + подставка + пол)
    RU.tGrab.value = grab.tex.texture;
  }

  group.add(back, front, under);

  // медное кольцо-основание
  // позолоченная подставка: широкий полированный диск под хрустальным, с бортиком, на котором стоит купол
  const B = C.base, Rp = discR * B.r, hp = B.h + (geometryBase ? .010 : 0);
  const gold = new THREE.MeshPhysicalMaterial({ color: col(C.base.color).lerp(col('#605b57'),.20).multiplyScalar(.50), metalness: 1, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5, emissive: col('#3a1606'), emissiveIntensity: 0.48, vertexColors: true });
  if (C.forestFloor) {
    gold.color.set('#593d2d');
    gold.roughness = .61;
    gold.clearcoat = 0;
    gold.envMapIntensity = .67;
    gold.emissiveIntensity = .065;
    gold.onBeforeCompile = shader => {
      shader.uniforms.uBronzeHeight = { value: hp };
      shader.vertexShader = 'varying vec3 vBronzePosition;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvBronzePosition = position;');
      shader.fragmentShader = `
        varying vec3 vBronzePosition;
        uniform float uBronzeHeight;
        float bronzeHash(vec3 p) {
          return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
        }
        float bronzeNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          vec4 a = vec4(bronzeHash(i), bronzeHash(i + vec3(1,0,0)),
                        bronzeHash(i + vec3(0,1,0)), bronzeHash(i + vec3(1,1,0)));
          i.z += 1.0;
          vec4 b = vec4(bronzeHash(i), bronzeHash(i + vec3(1,0,0)),
                        bronzeHash(i + vec3(0,1,0)), bronzeHash(i + vec3(1,1,0)));
          vec4 n = mix(a, b, f.z);
          return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y);
        }
      ` + shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec3 p = vBronzePosition;
        float pores = bronzeNoise(p * 112.0);
        float mottling = bronzeNoise(p * vec3(9.0, 16.0, 9.0)) * .71
                       + bronzeNoise(p * 33.0) * .24 + pores * .05;
        float side = 1.0 - smoothstep(-.073, -.012, p.y);
        float patina = smoothstep(.33, .77, mottling) * side;
        float contact = 1.-smoothstep(.0,.14,p.y+uBronzeHeight);
        float lip = smoothstep(-.058,.012,p.y);
        diffuseColor.rgb *= .74 + .20 * pores;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.009, .024, .021), patina * .64);
        diffuseColor.rgb *= (1.-.47*contact)*(1.-.52*lip);
        roughnessFactor += .12*patina + .09*contact;
      `).replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        // Aged bronze keeps a soft grazing reflection near the water.
        material.specularF90 = mix(.24,.49,smoothstep(-.26,-.10,vBronzePosition.y));
      `);
    };
  }
  // ступенчатый профиль: широкий нижний цоколь с валиком, выемка, верхний полированный бортик
  const bprof = C.forestFloor
    ? [[0, -hp], [Rp + .038, -hp], [Rp + .061, -hp + .023], [Rp + .057, -hp + .047],
       [Rp + .030, -hp + .079], [Rp + .011, -hp * .58], [Rp + .006, -hp * .38],
       [Rp + .002, -.059], [Rp - .010, -.024], [Rp - .030, .008]]
    : [[0, -hp], [Rp + 0.03, -hp], [Rp + 0.06, -hp + 0.012], [Rp + 0.065, -hp + 0.035], [Rp + 0.05, -hp + 0.05], [Rp + 0.01, -hp + 0.06],
       [Rp + 0.005, -hp * 0.55], [Rp + 0.02, -hp * 0.5], [Rp + 0.028, -hp * 0.42], [Rp + 0.018, -hp * 0.34], [Rp, -hp * 0.3],
       [Rp, -0.05], [Rp - 0.012, -0.012], [Rp - 0.03, .008]];
  const outerProfile = bprof.map(([r, y]) => new THREE.Vector2(r, y));
  const profile = C.forestFloor ? [outerProfile[0]] : outerProfile;
  if (C.forestFloor) {
    for (let i = 1; i < outerProfile.length - 1; i++) {
      const corner = outerProfile[i];
      const before = corner.clone().lerp(outerProfile[i - 1], .28);
      const after = corner.clone().lerp(outerProfile[i + 1], .28);
      profile.push(...new THREE.QuadraticBezierCurve(before, corner, after).getPoints(4));
    }
    profile.push(outerProfile.at(-1));
  }
  // The glass groove keeps its original clearance.
  profile.push(...[[glassRadius + .022, .014], [glassRadius + .015, .008],
    [glassRadius + .012, -.024], [glassRadius - .012, -.024],
    [glassRadius - .018, .007], [glassRadius - .025, .008],
    [glassRadius - .052, -.011], [0, -.011]].map(([r, y]) => new THREE.Vector2(r, y)));
  const plateG = new THREE.LatheGeometry(profile, 200);
  { const nn = plateG.attributes.normal, vc = new Float32Array(nn.count * 3);   // верх темнее (тёмное зеркало, как на референсе), бока — яркая медь
    for (let i = 0; i < nn.count; i++) { const k = 1 - 0.6 * Math.max(0, nn.getY(i)); vc.set([k, k * 0.95, k * 0.9], i * 3); }
    plateG.setAttribute('color', new THREE.BufferAttribute(vc, 3)); }
  const plate = new THREE.Mesh(plateG, gold);
  plate.name = 'rose_dome_brass_base';
  // накладка-блеск: медное свечение + горизонтальные полосы бликов (полированный металл), мерцающие точки
  const glintM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: U.uTime, uWaterfallLight: U.uWaterfallLight, uSeatGlow: U.uSeatGlow, uG: { value: col(B.glow) }, uL: { value: col(B.glint) }, uGK: { value: B.glowK * .28 }, uLK: { value: B.glintK * .55 } },
    vertexShader: /* glsl */`varying vec3 vN, vV, vP; void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vP = position; vN = normalize(mat3(modelMatrix)*normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uG, uL; uniform float uGK, uLK, uTime; varying vec3 vN, vV, vP;
      ${BASE_LIGHT_GLSL}
      void main(){ vec3 n = normalize(vN), v = normalize(vV); float nv = clamp(dot(n, v), 0.0, 1.0), f = 1.0 - nv;
        float a = atan(vP.z, vP.x), side = 1.0 - abs(n.y);
        // свечение меди: ярче на скосах и кромках
        vec3 c = uG*uGK*(0.2 + 0.9*pow(f, 2.0))*(0.05 + 0.95*side);
        // полосы бликов: отражение софтбоксов на цилиндре — вертикальные пятна по азимуту к камере, + горизонтальные кольца
        vec3 r = reflect(-v, n); float az = atan(r.x, -r.z);
        float win = exp(-pow(az/0.16, 2.0)) + 0.8*exp(-pow((az - 1.2)/0.1, 2.0)) + 0.6*exp(-pow((az + 1.35)/0.08, 2.0));
        float band = (vP.y+.14)/.085;
        float ring = mix(.85 + .15 * exp(-band*band), 0.75 + 0.25*sin(vP.y*90.0), uSeatGlow);
        c += uL*uLK*win*(0.5 + 0.5*ring)*(0.08 + 0.92*side);
        c += uL*0.6*pow(f, 4.0)*side;   // тонкая светлая кромка по силуэту
        // Warm contact highlights stay above the cooler side of the band.
        float body = uWaterfallLight*(1.-smoothstep(-.085,-.012,vP.y));
        float cool = body*waterfallSide(vP);
        c = coolBaseLight(c,cool*.66)*(1.-body*.46);
        c += vec3(.045,.075,.12)*cool*side*(.25+.60*pow(f,2.0));
        // The edge emerges under the reflected lights and falls away between them.
        float highlight = clamp(win, 0.0, 1.0);
        float edgeGain = mix(.24+.76*highlight, 1.0, uSeatGlow);
        gl_FragColor = vec4(c*uSeatGlow*edgeGain, 1.0); }` });
  const glint = new THREE.Mesh(plateG, glintM); glint.renderOrder = 31;  plate.add(glint);
  plate.position.y = plateY - topY;
  if (geometryBase) {
    baseGroup.add(plate);
  }
  if (geometryBase && C.forestFloor) {
    const flow = stage.bg?.material.uniforms.uFlow ?? { value: 0 };
    baseGroup.add(createBronzeWaterContact(THREE, Rp + .047, plate.position.y - hp, U.uTime, flow));
  } else if (geometryBase) {
    // A soft reflection shares the contact plane and projects with the camera.
    const mirrorGold = gold.clone();
    mirrorGold.transparent = true;
    mirrorGold.depthWrite = false;
    mirrorGold.color.lerp(col('#4c5662'),.28);
    mirrorGold.opacity = .22;
    mirrorGold.roughness = .49;
    mirrorGold.onBeforeCompile = shader => {
      shader.uniforms.uBaseHeight = { value: hp };
      shader.vertexShader = 'varying float vBaseY;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvBaseY=position.y;');
      shader.fragmentShader = 'varying float vBaseY; uniform float uBaseHeight;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>', 'diffuseColor.a*=1.-smoothstep(0.,uBaseHeight+.016,vBaseY+uBaseHeight);\n#include <opaque_fragment>');
    };
    const reflection = new THREE.Mesh(plateG, mirrorGold);
    reflection.name = 'rose_dome_brass_reflection';
    reflection.position.y = plate.position.y - 2 * hp;
    reflection.scale.y = -1;
    baseGroup.add(reflection);
  }
  // искорки по кромке подставки
  const PB = B.sparks, pp = new Float32Array(PB * 3), pr = new Float32Array(PB * 4);

  // искорки по стеклу
  const S = C.sparks, sp = new Float32Array(S.count * 3), sr = new Float32Array(S.count * 4);
  let s = 31; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < S.count; i++) sr.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('rnd', new THREE.BufferAttribute(sr, 4));
  const sparkM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uC: { value: col(S.color) }, uK: { value: S.k }, uSize: { value: S.size }, uScale: { value: 800 }, uDis: U.uDis, uHD: { value: 1 } },
    vertexShader: /* glsl */`attribute vec4 rnd; uniform float uTime, uSize, uScale, uDis, uHD; varying float vA;
      void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vec3 n = normalize(w.xyz - (modelMatrix*vec4(0.0, position.y, 0.0, 1.0)).xyz);
        float f = 1.0 - abs(dot(n, normalize(cameraPosition - w.xyz)));       // искры ярче у силуэта
        vA = pow(0.5 + 0.5*sin(uTime*(0.7 + 2.0*rnd.y) + rnd.z*40.0), 6.0)*(uHD > 0.0 ? 0.1 + 0.9*pow(f, 1.5) : 0.6 + 0.4*rnd.x);   // искры — по краям стекла; на золоте — везде
        float hh = position.y/uHD; if (uHD > 0.0 && uDis > 0.0) { float dd = hh - (uDis*1.12 - 0.06); vA *= smoothstep(-0.02, 0.03, dd); vA += 3.0*exp(-dd*dd/0.0012)*pow(rnd.x, 3.0); }   // у тающего края — вспышки
        vec4 mv = viewMatrix*w; gl_Position = projectionMatrix*mv; gl_PointSize = uSize*(0.5 + rnd.w)*uScale/max(-mv.z, 0.1); }`,
    fragmentShader: /* glsl */`uniform vec3 uC; uniform float uK; varying float vA;
      void main(){ vec2 q = (gl_PointCoord - 0.5)*2.0; float r = length(q); if (r > 1.0) discard;
        float core = exp(-r*r*40.0), ray = (exp(-abs(q.y)*28.0) + exp(-abs(q.x)*28.0))*(1.0 - r)*0.7;
        gl_FragColor = vec4(uC*(core + ray)*vA*uK, 1.0); }` });
  const sparks = new THREE.Points(sg, sparkM); sparks.frustumCulled = false; sparks.renderOrder = 32; group.add(sparks);
  { let q = 77; const r2 = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < PB; i++) { const a = r2() * 6.2832, k = r2(); const top = k < 0.4, bead = k > 0.75; const rr = top ? Rp - (Rp - discR * 1.03) * r2() : bead ? Rp + 0.066 : Rp + 0.03, y = top ? -0.005 : bead ? -hp + 0.035 : -hp * (0.3 + 0.25 * r2());
      pp.set([Math.cos(a) * rr, y, Math.sin(a) * rr], i * 3); pr.set([r2(), r2(), r2(), r2()], i * 4); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('rnd', new THREE.BufferAttribute(pr, 4));
    const ps = new THREE.Points(pg, sparkM.clone()); ps.material.uniforms.uHD.value = 0; ps.material.uniforms.uK.value = B.sparkK; ps.material.uniforms.uSize.value = B.sparkSize; ps.material.uniforms.uTime = sparkM.uniforms.uTime; ps.material.uniforms.uScale = sparkM.uniforms.uScale; ps.frustumCulled = false; ps.renderOrder = 32; ps.position.y = plateY - topY; }   // искорки на золоте подставки

  // звезда-вспышка на макушке (всегда к камере)
  const flareM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uC: { value: col(C.flare.color) }, uK: { value: C.flare.k } },
    vertexShader: /* glsl */`varying vec2 vP; void main(){ vP = uv*2.0 - 1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uC; uniform float uK, uTime; varying vec2 vP;
      void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
        float core = exp(-r*r*120.0)*2.0 + exp(-r*r*14.0)*0.35;
        float rays = pow(abs(cos(a*6.0)), 40.0)*exp(-r*3.5)*0.6 + pow(abs(cos(a*2.0)), 200.0)*exp(-r*2.0)*0.9;   // лучи звезды
        float tw = 0.85 + 0.15*sin(uTime*1.3);
        gl_FragColor = vec4(uC*(core + rays*(1.0 - r))*uK*tw*smoothstep(1.0, 0.8, r), 1.0); }` });
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flareM); flare.renderOrder = 33; flare.frustumCulled = false;
  // Keep the anchor for the opening animation even without the star mesh.
  flare.visible = !geometryBase;
  group.add(flare);

  // 28.10: размер розы — как она нарисована: с ключами формы и раскрытием лепестков в шейдере (Романтичность, Нежность), а не по исходной сетке.
  // Если роза шире, чем позволяет подставка (купол не больше discR·maxR), роза целиком немного уменьшается вокруг основания стебля — лепестки не выходят за стекло.
  let k0 = null; const rInv = new THREE.Matrix4(), v = new THREE.Vector3(), q3 = [0, 0, 0], pts = [];
  function measure() {
    root.updateMatrixWorld(true); roseColorTick(root);   // матрицы розы в шейдере (ветер, изгиб) — под текущий масштаб
    let maxY = topY + 1, maxR = 0; pts.length = 0;
    root.traverse((o) => { if (!o.isMesh || !o.visible) return; let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) vis = false; if (!vis) return;
      let isHead = false; for (let p = o; p && p !== root; p = p.parent) if (/^(v2petal_|v2pomp_|v2sepal|center$)/.test(p.name)) isHead = true;   // 29.10: в купол вписывается только головка — листья (крупные сердца Верности) бутон не уменьшают
      const g = o.geometry, UV = g.attributes.uv, P = g.attributes.position, MP = g.morphAttributes.position || [], w = o.morphTargetInfluences || [], st = Math.max(1, Math.floor(P.count / 400));
      const U = o.material && o.material.userData && o.material.userData.roseU, pet = o.material?.userData?.rose?.kind === 'petal' && U && U.uO2H;
      const leafMode = U && U.uWindMode && U.uWindMode.value > 1.5;
      const anc = leafMode && U.uAnc && U.uRoseInv ? new THREE.Vector3().copy(U.uAnc.value).applyMatrix4(o.matrixWorld).applyMatrix4(U.uRoseInv.value) : null;   // лист сдвигается целиком, как точка крепления
      const B = pet ? { w: U.uBloom?.value || 0, o: U.uBloomO?.value || 0, a: U.uTeaA?.value || 0, b: U.uTeaB?.value || 0, y: U.uTeaY?.value ?? 1, belly: U.uTeaBelly?.value || 0, by: U.uTeaBY?.value, bw: U.uTeaBW?.value, rigid: U.uBloomRigid?.value || 0, lift: U.uLiftO?.value || 0, sensW: U.uSensW?.value || 0, phc: U.uPhiC?.value || 0, pairCup: U.uPairCup?.value || 0, lowerCurl: U.uLowerCurl?.value || 0, cupHandover: U.uCupHandover?.value || 0, passionFold: U.uPassionFold?.value || 0 } : null;
      for (let i = 0; i < P.count; i += st) {
        v.fromBufferAttribute(P, i); for (let m = 0; m < MP.length; m++) if (w[m]) { v.x += w[m] * MP[m].getX(i); v.y += w[m] * MP[m].getY(i); v.z += w[m] * MP[m].getZ(i); }
        if (B) { B.u = UV?.getX(i) ?? 0.5; const v0 = UV?.getY(i) ?? 1; B.v = 1 - v0; B.tip = UV ? roseReflTipJS(B.u, v0, U) : 0; v.applyMatrix4(U.uO2H.value); q3[0] = v.x; q3[1] = v.y; q3[2] = v.z; const r = roseBloomH(q3, B); v.set(r[0], r[1], r[2]).applyMatrix4(U.uH2O.value); }
        v.applyMatrix4(o.matrixWorld);
        if (U && U.uRoseInv && U.uBend) {   // изгиб стебля из шейдера (roseBend): сдвиг по x в системе розы — головка уходит вбок
          v.applyMatrix4(U.uRoseInv.value); const Bd = U.uBend.value, S2 = U.uBendS ? U.uBendS.value : [0, 0];
          const yy = anc ? anc.y : v.y, h = Math.min(1, Math.max(0, (yy - Bd[1]) / (Bd[2] - Bd[1])));
          v.x += (Bd[0] ?? Bd.x) * Math.sin(Math.PI * h) + (S2[0] ?? S2.x) * Math.sin(2 * Math.PI * h) * (1 - 0.45 * h); v.applyMatrix4(rInv.copy(U.uRoseInv.value).invert()); }
        const rr = Math.hypot(v.x - T.x, v.z - T.z); maxY = Math.max(maxY, v.y); maxR = Math.max(maxR, rr); if (isHead) pts.push(rr, v.y); } });
    return [maxR, maxY];
  }
  // Подгонка использует исходную расчётную высоту. Если форма выходит за этот контур,
  // уменьшается головка вокруг основания бутона.
  let geoBuilt = false;
  const HEAD_RE = /^(v2petal_|v2pomp_|v2sepal$|center$)/;
  function inside(H0, R0, cap) {   // все точки розы внутри купола с зазором pad
    const hw = H0 - cap;
    for (let i = 0; i < pts.length; i += 2) { const r = pts[i] + C.pad, y = pts[i + 1] - plateY;
      if (r > R0) return false;
      if (y > hw) { const e = (r / R0) ** 2 + ((y - hw) / Math.max(1e-3, cap - C.pad)) ** 2; if (e > 1) return false; } }
    return true;
  }
  function fit(kCap = 1) {   // kCap — верхняя граница масштаба головки (одна для всех шагов выбранных генов)
    if (k0 && k0.s) { root.scale.copy(k0.s); if (k0.p) root.position.copy(k0.p); }   // прежний способ (уменьшение всей розы) больше не используется
    const heads = []; root.traverse((o) => { if (o !== root && HEAD_RE.test(o.name) && o.parent === root) heads.push(o); });
    const base = heads.map((o) => o.matrix.clone());
    const c = root.getObjectByName('center'); const piv = new THREE.Vector3().setFromMatrixPosition(c ? c.matrix : new THREE.Matrix4());
    const setK = (k) => { const M = new THREE.Matrix4().makeTranslation(piv.x, piv.y, piv.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z));
      heads.forEach((o, i) => { o.matrix.copy(base[i]).premultiply(M); o.matrixWorldNeedsUpdate = true; }); root.userData.budK = k; measure(); };
    const k1 = Math.min(1, kCap); setK(k1);
    // The shorter cap still encloses the original padded fit envelope:
    // its shoulder is unchanged and the drop is bounded by the fit padding.
    if (!inside(C.fixedH, R, fitCap)) { let lo = 0.4, hi = k1; for (let it = 0; it < 8; it++) { const mid = (lo + hi) / 2; setK(mid); if (inside(C.fixedH, R, fitCap)) lo = mid; else hi = mid; } setK(lo); }
    root.updateMatrixWorld(true); roseColorTick(root);
    if (!geoBuilt) {
      const g = new THREE.LatheGeometry(prof(R, H, cap), 96);
      back.geometry.dispose(); back.geometry = g; front.geometry = g; under.geometry = g;
      U.uH.value = H; U.uY0.value = plateY; RU.uGeo.value.set(R, H - cap, cap, 0); stage.setDomeRefl?.(RU.tGlow.value, R, H - cap, cap); sparkM.uniforms.uHD.value = H;
      back.position.y = front.position.y = under.position.y = sparks.position.y = plateY - topY;
      for (let i = 0; i < S.count; i++) { const a = sr[i * 4] * 6.2832, hh = Math.pow(sr[i * 4 + 1], 1.6);   // искорки — случайные точки на колпаке, ближе к основанию больше
        let y = hh * H, r = R; const hw = H - cap; if (y > hw) { const t = Math.asin(Math.min(1, (y - hw) / cap)); r = R * Math.cos(t); }
        sp.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3); }
      sg.attributes.position.needsUpdate = true;
      group.position.set(T.x, topY + (geometryBase ? 0 : .001), T.z);
      if (keepBase) baseGroup.position.copy(group.position);
      geoBuilt = true;
    }
  }

  // A brief trace follows the existing dissolving surface, then fades above the rain.
  const traceCount=48,tracePos=new Float32Array(traceCount*3),traceAlpha=new Float32Array(traceCount);
  const traceGeo=new THREE.BufferGeometry();traceGeo.setAttribute('position',new THREE.BufferAttribute(tracePos,3));traceGeo.setAttribute('strength',new THREE.BufferAttribute(traceAlpha,1));
  const traceMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    uniforms:{uScale:{value:700},uColor:{value:col('#ffe1a1')}},
    vertexShader:`attribute float strength; uniform float uScale; varying float a; void main(){a=strength;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(uScale*.055/max(.1,-p.z),2.,14.);}`,
    fragmentShader:`uniform vec3 uColor;varying float a;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.)discard;gl_FragColor=vec4(uColor,exp(-r*5.)*a);}`});
  const trace=new THREE.Points(traceGeo,traceMat);trace.frustumCulled=false;trace.visible=true;trace.renderOrder=33;group.add(trace);
  const rainLight=new THREE.PointLight(0xffdfae,0,4,2);rainLight.position.set(0,plateY-topY+H-.25,.25);group.add(rainLight);
  const smooth=(a,b,x)=>{const q=Math.max(0,Math.min(1,(x-a)/(b-a)));return q*q*(3-2*q);};
  function rainTransition(seconds,duration=1.5){
    const active=Number.isFinite(seconds)&&seconds>=0;
    const envelope=active?smooth(.35,.9,seconds)*(1-smooth(duration+.15,duration+.8,seconds)):0;
    U.uRainEdge.value=envelope;rainLight.intensity=envelope*.8;trace.visible=true;
    const wall=H-cap;
    for(let i=0;i<traceCount;i++){
      const birth=duration*(.58+.37*(i/(traceCount-1))),age=seconds-birth,h=Math.max(0,Math.min(1,birth/duration*1.12-.06)),y=h*H;
      const r=y>wall?R*Math.sqrt(Math.max(0,1-((y-wall)/cap)**2)):R,angle=i*2.399963;
      tracePos[i*3]=Math.cos(angle)*(r+Math.max(0,age)*.06);tracePos[i*3+2]=Math.sin(angle)*(r+Math.max(0,age)*.06);
      tracePos[i*3+1]=plateY-topY+y-Math.max(0,age)**2*.35;
      traceAlpha[i]=active&&age>=0?smooth(0,.07,age)*(1-smooth(.12,.72,age))*.85:0;
    }traceGeo.attributes.position.needsUpdate=traceGeo.attributes.strength.needsUpdate=true;
  }

  const api = { group, flare, rainTransition, setDay7(test) { const on=DAY7_GENES.includes(test?.gene) && test.step>0; engraving.set(on?test.gene:null); U.uEtchOn.value=on?(test.intensity ?? 1):0; U.uEtchStep.value=Math.max(0,Math.min(2,((test?.step ?? .3)-.3)/.35)); }, get H() { return H; }, config: C, fit, headBox() { const hid = []; root.traverse((o) => { if (/^v2sepal/.test(o.name) && o.visible) { o.visible = false; hid.push(o); } }); measure(); hid.forEach((o) => { o.visible = true; }); let r = 0, y0 = 1e9, y1 = -1e9; for (let i = 0; i < pts.length; i += 2) { r = Math.max(r, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); } return { r, y0, y1, k: root.userData.budK ?? 1 }; }, get visible() { return group.visible; }, set visible(v) { group.visible = v; },
    get dissolve() { return U.uDis.value; }, set dissolve(x) { U.uDis.value = Math.max(0, Math.min(1, x)); },   // 0 — купол целый, 1 — растаял (снизу вверх)
    update(t, camera, renderer) {
      group.visible = this.on !== false && stage.enabled;
      if (keepBase) baseGroup.visible = stage.enabled;
      stage.setPlate?.(baseGroup.visible ? 1 : 0);
      stage.setDomeDis?.(group.visible ? U.uDis.value : 1);
      grab.n = (grab.n || 0) + 1;
      if (renderer && camera && group.visible && U.uDis.value < 1 && (!grab.tex || grab.n % (C.refract.every || 1) === 0)) {
        const sz = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(); RU.uRes.value.set(sz.x * pr, sz.y * pr);
        prepass(renderer, scene, camera);
      }
      U.uTime.value = t; sparkM.uniforms.uTime.value = t; flareM.uniforms.uTime.value = t;
      if (camera) { flare.position.set(0, H + plateY - topY + 0.02, 0); flare.quaternion.copy(camera.quaternion); flare.scale.setScalar(C.flare.size * (1 - Math.min(1, Math.max(0, (U.uDis.value - 0.82) / 0.12))));
        if (renderer) { const sz = renderer.getSize(new THREE.Vector2()); traceMat.uniforms.uScale.value = sz.y * renderer.getPixelRatio(); sparkM.uniforms.uScale.value = sz.y * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); } }
    } };
  return api;
}
