// rose_waterfall.js — окружение «ночной водопад» (06.10): фото-фон с водопадами в боке, мокрый пол с искрами,
// хрустальный диск с серебряной втулкой; роза вставлена во втулку. Тот же интерфейс, что у rose_platform.js / rose_cave.js:
//
//   const stage = await createRoseWaterfall(THREE, { renderer, scene, camera, controls, root });
//   stage.setEnabled(true); stage.layout(w, h); stage.update(t);
//
// Как сделано:
// • Фон — фото с хрустальным диском и лучами сверху (waterfall_bg.jpg, 06.10); серебряная втулка вклеена в него из первого фото
//   вместе с её отражением в стекле. Стебель розы входит точно в центр верха втулки (anchor). Масштаб и ракурс сняты с фото: верх диска — эллипс с отношением
//   осей ~0.176 → камера смотрит сверху на ~10°; размер розы задан радиусом диска в единицах розы (disc.r).
// • Фон рисуется шейдером на весь экран (а не scene.background), поэтому он «живой»: струи водопадов текут вниз,
//   боке слегка дышит, на мокром полу и диске мерцают искры. Всё — по яркости и цвету самого фото, без ручной разметки.
// • Невидимый двойник втулки и диска пишет только глубину — прячет низ стебля, как настоящий предмет.
// • Свет как на фото: холодный ключевой спереди-сверху, голубой контровой от водопада справа-сзади, слабый тёплый
//   заполняющий слева (оранжевые огни боке). Тень розы — едва заметная, на верхе диска.

export const ROSE_WATERFALL = {
  image: 'waterfall_bg.jpg', imgW: 3754, imgH: 2590,   // сам кадр — середина 1754 px, по бокам по 1000 px мягкого продолжения (для широких экранов)
  anchor: { u: 0.5133, vb: 0.1541 },
  lift: 0.11,                                // 11.10: кадр поднят на 7% высоты — золотая подставка купола помещается целиком         // центр верха втулки на фото (доли ширины; от нижнего края — доли высоты)
  topPx: 930,                                 // диаметр диска на фото, px
  hubPx: { r: 75, h: 55 },                   // втулка на фото: радиус и высота, px
  discPx: { drop: 55, h: 150 },              // верх диска ниже верха втулки на drop px; толщина диска, px
  disc: { r: 1.3 },                          // радиус диска в единицах розы (роза ≈ 4.45 над втулкой)
  uprightQ: [-0.028361, 0, -0.032358, 0.999074],   // выпрямление розы — как в основном пакете (без наклона бутона)
  stemY: -2.6, upright: 1.0,
  fov: 30, polar: [78, 83], polar0: 80,
  shadow: { top: 0.18 },
  // живой фон
  live: {
    flow: 0.55,        // сила течения струй (0 — фото неподвижно); 06.10: было 0.32 — течение заметнее
    flowSpeed: 1.15,   // скорость течения
    bokeh: 0.12,       // дыхание пятен боке
    sparkle: 1.0,      // искры на мокром полу и диске
    glint: 1.0,        // блики на хрустальном диске: звёздочки по кромке + блик, который медленно обходит кромку
  },
  // хрустальный диск на фото (px фото, без боковых продолжений; y — сверху): центр верхней грани, полуоси, где нижняя кромка
  discImg: { cx: 927, cy: 2246, a: 465, b: 85, bottomDy: 115 },
  // 11.10: медная подставка купола — взята с референса (tools/bake_base.py: развёртка верх+пояс+отражение, вырез под диск),
  // лежит в пикселях фото (x0, y0 — левый верхний угол куска, px ядра 1754, y сверху). Видна, когда купол включён (setPlate).
  plate: { image: 'dome_base.png', x0: 250, y0: 2227, w: 1354, h: 406, cx: 927, cy: 2361, a: 665, b: 121.7, H: 133, refl: 0.22, twinkle: 0.9, tone: 0.72, gamma: 1.18, discWarm: 0.92 },   // discWarm — насколько диск перекрашивается в тёплое при куполе
  light: {
    env: 0.75,
    key:  { color: '#e6f0ff', intensity: 380, pos: [-0.4, 8.5, 1.2], aim: [0, 2.4, 0], angle: 0.42, penumbra: 1.0, soft: 14 },  // 06.10: сверху, как лучи на фоне — холодно-белый, чуть спереди
    rim:  { color: '#8fbcff', intensity: 360, pos: [3.5, 4.5, -4.5], aim: [0, 2.6, 0], angle: 0.55, penumbra: 1.0 },              // голубой контровой от водопада справа
    fill: { color: '#ffb070', intensity: 45, pos: [-5.0, 2.0, 2.0], aim: [0, 2.2, 0], angle: 0.6, penumbra: 1.0 },               // тёплые огни слева
    front: { color: '#dfe8ff', intensity: 70, pos: [0.5, 2.5, 8.0], aim: [0, 2.0, 0], angle: 0.6, penumbra: 1.0 },              // слабый фронтальный, чтобы лицо цветка не проваливалось
  },
};

const BG_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;
const BG_FRAG = /* glsl */`
uniform sampler2D uMap; uniform vec4 uFit; uniform vec2 uImg; uniform float uTime, uFlow, uFlowSpeed, uBokeh, uSparkle, uGlint;
uniform float uForestFloor;
uniform sampler2D uPlate; uniform vec4 uPlateR; uniform float uPlateK, uPlateTw, uPlateTone, uPlateGam, uGeometryBase;
uniform vec4 uPlG; uniform vec2 uPlH;        // подставка: центр верха (px фото, y снизу), полуоси; высота пояса, сила отражения
uniform sampler2D uDomeG; uniform vec4 uDomeR; uniform float uDomeDis;   // uDomeDis — растворение купола (0 — целый, 1 — растаял)   // блики купола (с референса) и купол в px фото: R, стенка, свод, есть ли
vec3 plateTex(vec2 P){ vec2 t = (P - uPlateR.xy)/uPlateR.zw; if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) return vec3(0.0);
  vec4 l = texture2D(uPlate, t); return pow(l.rgb, vec3(uPlateGam))*uPlateTone*l.a; }
vec3 domeTex(float ux, float hh){ if (uDomeR.w < 0.5 || abs(ux) > 1.0 || hh < 0.0) return vec3(0.0);
  float ry = hh < uDomeR.y ? 980.0 - 680.0*hh/uDomeR.y : 300.0 - 282.0*clamp((hh - uDomeR.y)/uDomeR.z, 0.0, 1.0);
  // Exclude the photographed bottom strip from the glass reflection.
  float foot = (1.0 - smoothstep(0.025, 0.26, hh))*(1.0 - smoothstep(0.63, 0.88, abs(ux)));
  return texture2D(uDomeG, vec2((485.0 + 320.0*ux - 145.0)/680.0, 1.0 - ry/1000.0)).rgb*(1.0-foot); }
uniform vec4 uDisc; uniform float uDiscDy;   // центр верхней грани диска (px фото, y снизу), полуоси; сдвиг нижней кромки вниз
varying vec2 vUv;
vec2 h22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p)*43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0 - 2.0*f);
  float a = h22(i).x, b = h22(i + vec2(1, 0)).x, c = h22(i + vec2(0, 1)).x, d = h22(i + vec2(1, 1)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }
vec3 sampleForegroundWater(vec2 uv) {
  vec2 edge = vec2(0.,5./uImg.y);
  return texture2D(uMap,uv).rgb*.60
       + (texture2D(uMap,uv-edge).rgb+texture2D(uMap,uv+edge).rgb)*.20;
}
vec3 blueReflection(vec3 color) {
  float cool = max(0.,color.b-color.r);
  float light = smoothstep(.035,.18,color.b);
  return min(color,vec3(.46,.76,1.)*cool*light);
}
void main(){
  // экран → фото: фото вписано по высоте; на сверхшироком экране за краем продолжения — темнота
  vec2 q = (vUv - uFit.xy)/uFit.zw;                      // q — координаты фото (0..1, y снизу)
  float side = q.x < 0.0 ? -q.x : (q.x > 1.0 ? q.x - 1.0 : 0.0);
  vec2 qc = vec2(clamp(q.x, 0.001, 0.999), q.y < 0.0 ? 0.004 + abs(mod(-q.y*0.85 + 0.045, 0.09) - 0.045) : q.y);   // 11.10: кадр поднят — ниже фото продолжается тот же мокрый пол (зеркально)
  vec3 c = texture2D(uMap, qc).rgb;
  float foregroundMask = 0.;
  // Project the foreground through the water image once, from bottom to top.
  float wetY = .004 + .34 * vUv.y;
  if (uForestFloor > 0.0 && q.y < .055) {
    vec3 foreground = texture2D(uMap,vec2(qc.x,wetY)).rgb;
    c = mix(foreground,c,smoothstep(0.,.055,q.y));
  }
  // Clear the old baked pedestal before drawing the original gold rim.
  if (uPlateK > 0.0) {
    vec2 P = qc*uImg;
    vec2 discQ = (P - uDisc.xy)/uDisc.zw;
    float arch = sqrt(max(0.0, 1.0 - discQ.x*discQ.x));
    float top = uDisc.y + uDisc.w*arch + 42.0*exp(-pow(abs(P.x - uDisc.x + 24.0)/94.0, 2.0));
    float mask = (1.0 - smoothstep(1.0, 1.12, abs(discQ.x)))
      *(1.0 - smoothstep(top + 3.0, top + 27.0, P.y))
      *smoothstep(uDisc.y - uDiscDy - uDisc.w*arch - 22.0, uDisc.y - uDiscDy - uDisc.w*arch - 4.0, P.y);
    vec3 behind = texture2D(uMap, vec2(qc.x, (max(top + 42.0, P.y + 32.0) + max(top - P.y, 0.0)*0.34)/uImg.y)).rgb;
    behind = min(behind, vec3(.045,.057,.075));
    c = mix(c, behind*.77, mask*uPlateK);
    if (uForestFloor > 0.0) {
      // Use one continuous water strip so there is no join beneath the plinth.
      float foot = uDisc.y - uDiscDy - uDisc.w * arch;
      float depth = q.y*uImg.y;
      float reflection = (1.0 - smoothstep(.94,1.18,abs(discQ.x)))
                       * (1.0 - smoothstep(-21.0,13.0,depth-foot));
      foregroundMask = reflection*uPlateK;
      if (foregroundMask > 0.) {
        float across = smoothstep(-1.18,1.18,discQ.x);
        float stripX = uDisc.x + uDisc.z*mix(1.13,1.62,across);
        vec2 waterUv = vec2(stripX/uImg.x,wetY);
        vec3 water = sampleForegroundWater(waterUv);
        float rippleStrength = uFlow*smoothstep(-.10,.84,discQ.x);
        if (rippleStrength > 0.) {
          // Waves travel left from the waterfall and only shift its cool reflection.
          float time = uTime*uFlowSpeed;
          float wave = P.x*.071 + depth*.054 + .82*sin(depth*.019) + time*2.05;
          float secondary = P.x*.032 - depth*.028 + time*1.18;
          vec2 offset = rippleStrength*vec2(8.*sin(wave)+3.*sin(secondary),5.*sin(wave+.85))/uImg;
          vec3 shifted = sampleForegroundWater(waterUv+offset);
          water += blueReflection(shifted)-blueReflection(water);
        }
        float peak = max(water.r,max(water.g,water.b));
        c = mix(c,water*.95/(1.0+2.1*peak),foregroundMask);
      }
    }
  }
  vec2 p = qc*uImg;                                      // пиксели фото
  if (uForestFloor > 0.0) p.y = q.y*uImg.y;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  // 1. течение воды: светлые голубые струи (по цвету фото) — вниз бегут вытянутые волокна
  float blue = smoothstep(0.02, 0.18, c.b - c.r);
  // лучи сверху (06.10): по центру верхней половины кадра — это не вода, там течения нет; лучи только медленно «дышат»
  float rays = smoothstep(1300.0, 1450.0, p.x)*smoothstep(2120.0, 1970.0, p.x)*smoothstep(0.55, 0.75, qc.y);
  float water = blue*smoothstep(0.12, 0.45, lum)*(1.0 - rays)*(1.0 - foregroundMask);
  float t = uTime*uFlowSpeed;
  float f1 = n2(vec2(p.x/7.0, p.y/110.0 + t*2.6)), f2 = n2(vec2(p.x/18.0 + 3.1, p.y/190.0 + t*1.7));
  float f3 = n2(vec2(p.x/4.0 + 7.7, p.y/60.0 + t*3.4));                      // мелкие быстрые струйки
  float fl = (f1*0.5 + f2*0.3 + f3*0.2) - 0.5;
  c *= 1.0 + uFlow*water*fl*2.2;
  c += vec3(0.6, 0.8, 1.0)*uFlow*water*(smoothstep(0.58, 0.85, f1)*0.55 + smoothstep(0.7, 0.92, f3)*0.35);   // блики в падающей воде
  c *= 1.0 + 0.07*uBokeh/0.12*rays*smoothstep(0.08, 0.35, lum)*sin(uTime*0.45 + p.x/60.0 - p.y/400.0);
  // 2. боке дышит: яркие пятна медленно светлеют и гаснут, у каждого места своя фаза
  float bk = smoothstep(0.25, 0.6, lum)*(1.0 - 0.6*water)*(1.0 - foregroundMask);
  float ph = n2(p/70.0 + vec2(t*0.05, 0.0));
  c *= 1.0 + uBokeh*bk*sin(uTime*0.7 + ph*12.0);
  // 3. искры на мокром полу и на диске: мелкие точки там, где фото светлое, каждая мерцает
  float floor_ = smoothstep(0.30, 0.22, q.y);
  vec2 cell = floor(p/7.0), fr = fract(p/7.0) - 0.5; vec2 hh = h22(cell);
  float spk = (1.0 - smoothstep(0.0, 0.18, length(fr - (hh - 0.5)*0.6))) * step(0.965, hh.x);
  float tw = pow(max(0.0, sin(uTime*(1.0 + 2.0*hh.y) + hh.x*60.0)), 6.0);
  c += vec3(0.85, 0.92, 1.0)*spk*tw*floor_*smoothstep(0.12, 0.45, lum)*uSparkle*2.2*(1.0 - foregroundMask);
  const vec3 glC = vec3(0.9, 0.95, 1.0);
  // 4. блики на хрустальном диске (06.10): звёздочки-лучики на кромке и блик, который медленно обходит диск
  if (uGlint > 0.0 && uPlateK == 0.0) {
    vec3 gl = vec3(0.0);
    for (int i = 0; i < 18; i++) {
      float fi = float(i); vec2 hs = h22(vec2(fi, 3.7));
      bool bottomEdge = i >= 12;                                                // 6 искр на нижней (передней) кромке
      float ang = bottomEdge ? mix(3.4, 6.0, hs.x) : hs.x*6.2832;               // нижняя кромка видна только спереди
      vec2 pc = uDisc.xy + vec2(cos(ang)*uDisc.z, sin(ang)*uDisc.w) - vec2(0.0, bottomEdge ? uDiscDy : 0.0);
      vec2 dd = p - pc; float tw = pow(max(0.0, sin(uTime*(0.35 + 0.9*hs.y) + fi*2.4)), 10.0);
      float core = exp(-dot(dd, dd)/(2.0*2.0*2.0));
      float rayH = exp(-abs(dd.y)/1.2)*exp(-abs(dd.x)/(14.0 + 10.0*hs.y));
      float rayV = exp(-abs(dd.x)/1.2)*exp(-abs(dd.y)/(9.0 + 6.0*hs.y));
      gl += glC*tw*(core*1.6 + (rayH + rayV)*0.9);
    }
    // блик, обходящий кромку по кругу за ~20 с (как отражение движущегося света)
    float ga = uTime*0.31; vec2 pg = uDisc.xy + vec2(cos(ga)*uDisc.z, sin(ga)*uDisc.w);
    vec2 dg = (p - pg)/vec2(38.0, 6.0); float front = 0.35 + 0.65*smoothstep(0.3, -0.6, sin(ga));
    gl += glC*exp(-dot(dg, dg))*0.55*front;
    vec2 pg2 = pg - vec2(0.0, uDiscDy); vec2 dg2 = (p - pg2)/vec2(30.0, 5.0);
    gl += glC*exp(-dot(dg2, dg2))*0.45*smoothstep(0.1, -0.5, sin(ga));
    c += gl*uGlint;
  }
  // 5а. 11.10: мокрый пол под куполом — отражение подставки и купола (зеркально от линии, где подставка стоит на полу),
  //      с рябью и вертикальным размытием; под подставкой гасим отражение хрустального диска с фото (диск теперь стоит на меди)
  if (uPlateK > 0.0 && uForestFloor < .5) {
    vec2 P = q*uImg; float u = (P.x - uPlG.x)/uPlG.z, su = sqrt(max(0.0, 1.0 - u*u));
    float yc = uPlG.y - uPlH.x - uPlG.w*su;                    // нижняя кромка подставки (передняя)
    float d = yc - P.y;
    float under = smoothstep(1.2, 1.0, abs(u))*smoothstep(-6.0, 4.0, d);
    c = mix(c, min(c, vec3(0.35))*vec3(0.22, 0.21, 0.22), under*uPlateK);   // яркие полосы от диска с фото под подставкой гасим целиком   // голубые полосы от диска — гаснут
    if (d > 0.0 && abs(u) < 1.15) {
      vec3 rf = vec3(0.0);
      for (int k = 0; k < 4; k++) {
        float fk = float(k), yy = d + fk*7.0;
        float jx = (n2(vec2(P.x/5.0, (P.y + fk*7.0)/55.0 + uTime*0.25)) - 0.5)*7.0 + (n2(vec2(P.x/31.0, P.y/140.0 - uTime*0.1)) - 0.5)*10.0;
        vec2 R2 = vec2(P.x + jx, yc + yy);
        if (uGeometryBase < 0.5) rf += plateTex(R2)*smoothstep(uPlH.x + 2.0, uPlH.x - 8.0, yy);   // только пояс подставки (верх с вырезом не отражается)
        float hh = yy - uPlH.x;   // высота над подставкой в отражении; растаявшая часть купола не отражается
        rf += domeTex((R2.x - uPlG.x)/uDomeR.x, hh)*1.4*smoothstep(-0.02, 0.03, hh/(uDomeR.y + uDomeR.z) - (uDomeDis*1.12 - 0.06));
      }
      rf *= 0.25*uPlH.y*exp(-d/240.0)*smoothstep(1.15, 0.95, abs(u));
      c += rf*vec3(1.0, 0.88, 0.75)*uPlateK;
    }
  }
  // 5. медная подставка купола (с референса): поверх фото и пола, под хрустальным диском; яркие блики на ней мерцают
  if (uPlateK > 0.0 && uGeometryBase < 0.5) {
    vec2 pt = (q*uImg - uPlateR.xy)/uPlateR.zw;
    if (pt.x > 0.0 && pt.x < 1.0 && pt.y > 0.0 && pt.y < 1.0) {
      vec4 pl = texture2D(uPlate, pt); vec3 pc = pow(pl.rgb, vec3(uPlateGam))*uPlateTone;   // tone/gamma — темнее и глубже медь
      // на верху подставки (с референса) есть свет от подножия купола — когда купол тает, он гаснет
      vec2 Pp = q*uImg; float rr = length(vec2((Pp.x - uPlG.x)/uPlG.z, (Pp.y - uPlG.y)/uPlG.w));
      float foot = smoothstep(0.74, 0.84, rr)*smoothstep(1.0, 0.96, rr)*smoothstep(0.0, 0.2, uDomeDis);
      pc = mix(pc, min(pc, vec3(0.3, 0.17, 0.08)), foot*0.85);
      float pL = dot(pc, vec3(0.299, 0.587, 0.114));
      vec2 pp = pt*uPlateR.zw; vec2 hc = h22(floor(pp/9.0));
      float tw2 = pow(max(0.0, sin(uTime*(0.8 + 2.2*hc.y) + hc.x*50.0)), 4.0);
      pc *= 1.0 + uPlateTw*smoothstep(0.55, 0.95, pL)*(tw2*0.9 - 0.25);
      pc += vec3(1.0, 0.75, 0.45)*uPlateTw*0.04*sin(uTime*0.5 + pp.x/90.0)*smoothstep(0.3, 0.8, pL);   // медленно бегущий блеск
      c = mix(c, pc, pl.a*uPlateK);
    }
  }
  if (uForestFloor > 0.0) {
    // A bank of low mist behind the plinth, mapped with the waterfall image.
    float x = (p.x - uPlG.x) / uPlG.z;
    vec2 drift = vec2(x * 2.4 - uTime * .045, qc.y * 68.0);
    float wisps = n2(drift) * .72 + n2(drift * 2.1 + 4.3) * .28;
    float height = .182 + .013 * n2(vec2(x * 3.1, .3));
    float dy = (qc.y - height) / .042;
    float bank = exp(-dy * dy);
    float opacity = bank * (1.0 - smoothstep(.76, 2.6, abs(x))) * (.22 + .52 * wisps);
    c = mix(c, vec3(.021, .049, .093), opacity);
  }
  // бока: уход в темноту
  c = mix(c, vec3(0.012, 0.018, 0.035), smoothstep(0.0, 0.08, side)*0.95);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

export async function createRoseWaterfall(THREE, { renderer, scene, camera, controls, root, base = '' }, opts = {}) {
  const C = { ...ROSE_WATERFALL, ...opts, light: { ...ROSE_WATERFALL.light, ...(opts.light || {}) }, live: { ...ROSE_WATERFALL.live, ...(opts.live || {}) } };
  const map = await new THREE.TextureLoader().loadAsync(base + C.image);
  map.colorSpace = THREE.SRGBColorSpace; map.minFilter = THREE.LinearFilter; map.generateMipmaps = false;
  const plateMap = C.plate ? await new THREE.TextureLoader().loadAsync(base + C.plate.image).catch(() => null) : null;
  if (plateMap) { plateMap.colorSpace = THREE.SRGBColorSpace; plateMap.minFilter = THREE.LinearFilter; plateMap.generateMipmaps = false; }

  // точка входа стебля во втулку
  const T = new THREE.Vector3(); {
    const stem = root.getObjectByName('stem'); const P = stem.geometry.getAttribute('position'); let n = 0;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (Math.abs(y - C.stemY) < 0.03) { T.x += P.getX(i); T.z += P.getZ(i); n++; } }
    T.x /= n; T.z /= n; T.y = C.stemY; stem.updateWorldMatrix(true, false); T.applyMatrix4(stem.matrixWorld);
  }
  const upQ = new THREE.Quaternion().fromArray(C.uprightQ).slerp(new THREE.Quaternion(), 1 - C.upright);

  const R = C.disc.r, k = 2 * R / C.topPx;                 // единиц розы на пиксель фото
  const hubR = C.hubPx.r * k, hubH = C.hubPx.h * k, drop = C.discPx.drop * k, discH = C.discPx.h * k;
  const group = new THREE.Group(); group.name = 'rose_waterfall'; group.position.copy(T); group.visible = false; scene.add(group);

  // живой фон: полноэкранный треугольник на дальней плоскости (попадает и в преломление стекла)
  const bgU = { uMap: { value: map }, uFit: { value: new THREE.Vector4(0, 0, 1, 1) }, uImg: { value: new THREE.Vector2(C.imgW, C.imgH) },
    uTime: { value: 0 }, uFlow: { value: C.live.flow }, uFlowSpeed: { value: C.live.flowSpeed }, uBokeh: { value: C.live.bokeh }, uSparkle: { value: C.live.sparkle },
    uPlate: { value: plateMap }, uPlateK: { value: 0 }, uPlateTw: { value: C.plate?.twinkle ?? 0 }, uPlateTone: { value: C.plate?.tone ?? 1 },
    uPlG: { value: C.plate ? new THREE.Vector4(C.plate.cx + (C.imgW - 1754) / 2, C.imgH - C.plate.cy, C.plate.a, C.plate.b) : new THREE.Vector4() },
    uPlH: { value: new THREE.Vector2(C.plate?.H ?? 0, C.plate?.refl ?? 0) }, uDomeG: { value: null }, uDomeR: { value: new THREE.Vector4(1, 1, 1, 0) }, uDomeDis: { value: 0 }, uPlateGam: { value: C.plate?.gamma ?? 1 },
    uPlateR: { value: C.plate ? new THREE.Vector4(C.plate.x0 + (C.imgW - 1754) / 2, C.imgH - C.plate.y0 - C.plate.h, C.plate.w, C.plate.h) : new THREE.Vector4() },
    uGeometryBase: { value: C.geometryBase ? 1 : 0 }, uForestFloor: { value: C.forestFloor ? 1 : 0 },
    uGlint: { value: C.live.glint }, uDiscDy: { value: C.discImg.bottomDy },
    uDisc: { value: new THREE.Vector4(C.discImg.cx + (C.imgW - 1754) / 2, C.imgH - C.discImg.cy, C.discImg.a, C.discImg.b) } };
  const bgGeo = new THREE.BufferGeometry();
  bgGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  bgGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const bg = new THREE.Mesh(bgGeo, new THREE.ShaderMaterial({ uniforms: bgU, vertexShader: BG_VERT, fragmentShader: BG_FRAG, depthWrite: false, depthTest: false, toneMapped: false }));
  bg.frustumCulled = false; bg.renderOrder = -100; bg.name = 'rose_waterfall_bg'; bg.visible = false; scene.add(bg);

  // невидимые двойники втулки и диска: только глубина (оба — на фото)
  const occM = new THREE.MeshBasicMaterial({ colorWrite: false });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hubR, hubR, hubH, 48), occM); hub.position.y = -hubH / 2 - 0.004; hub.renderOrder = -10; group.add(hub);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, discH, 96), occM); disc.position.y = -drop - discH / 2 - 0.004; disc.renderOrder = -10; group.add(disc);
  // тень розы на верхе диска (стекло — слабо)
  const shTop = new THREE.Mesh(new THREE.RingGeometry(hubR, R, 96), new THREE.ShadowMaterial({ opacity: C.shadow.top }));
  shTop.rotation.x = -Math.PI / 2; shTop.position.y = -drop + 0.001; shTop.receiveShadow = true; group.add(shTop);

  const plateFloorY = shTop.position.y - (C.discImg?.bottomDy ?? C.discPx.h) * k;
  const stemInset = .16;
  // The original socket is part of waterfall_bg.jpg. Project just its
  // dark steel barrel and cap onto a matching piece of 3D geometry.
  const bore = 0.039;
  const fittingProfile = [
    [bore, 0.002], [hubR * 0.97, 0.002], [hubR, hubH * 0.10],
    [hubR, hubH * 0.94], [hubR * 0.98, hubH],
    [bore, hubH], [bore, 0.002],
  ];
  const fitting = new THREE.Mesh(
    new THREE.LatheGeometry(fittingProfile.map(([r, y]) => new THREE.Vector2(r, y)), 64),
    new THREE.ShaderMaterial({
      uniforms: { uPhoto: { value: map }, uImg: { value: new THREE.Vector2(C.imgW, C.imgH) },
        uCenter: { value: (C.imgW - 1754) / 2 + 927 }, uRadius: { value: hubR }, uHeight: { value: hubH } },
      vertexShader: `
        varying vec3 vLocal, vLocalNormal;
        void main() {
          vLocal = position; vLocalNormal = normal;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 vLocal, vLocalNormal;
        uniform sampler2D uPhoto;
        uniform vec2 uImg;
        uniform float uCenter, uRadius, uHeight;
        vec3 originalMetal(vec2 p) {
          return texture2D(uPhoto,vec2(p.x/uImg.x,1.-p.y/uImg.y)).rgb;
        }
        void main() {
          vec2 q = vLocal.xz/uRadius;
          float x = clamp(q.x,-.94,.94);
          float h = clamp(vLocal.y/uHeight,0.,1.);
          float curve = sqrt(max(0.,1.-x*x));
          vec3 barrel = originalMetal(vec2(uCenter + 69.*x, mix(2245.,2210.,h)+22.*curve));
          vec3 cap = originalMetal(vec2(uCenter + 66.*x,2203.+14.*q.y));
          float lip = smoothstep(.06,.86,normalize(vLocalNormal).y);
          vec3 steel = mix(barrel,cap,lip);
          steel = mix(steel,vec3(dot(steel,vec3(.2126,.7152,.0722))),.50);
          gl_FragColor = vec4(steel,1.);
          #include <colorspace_fragment>
        }`,
      toneMapped: false,
    }),
  );
  fitting.name = 'stem_metal_socket';
  let floor = null;

  const lights = {};
  for (const [kk, L] of Object.entries(C.light)) {
    if (kk === 'env') continue;
    const l = new THREE.SpotLight(L.color, L.intensity, 0, L.angle, L.penumbra, 2);
    l.position.copy(T).add(new THREE.Vector3(...L.pos)); l.target.position.copy(T).add(new THREE.Vector3(...L.aim));
    l.visible = false; scene.add(l, l.target); lights[kk] = l;
  }
  const K = lights.key; K.castShadow = true; K.shadow.mapSize.set(2048, 2048); K.shadow.bias = -0.0005; K.shadow.normalBias = 0.03;
  K.shadow.radius = C.light.key.soft; K.shadow.blurSamples = 20; K.shadow.camera.near = 2; K.shadow.camera.far = 20;

  let enabled = false, saved = null, W = 1, H = 1;
  function layout(w, h) {
    W = w; H = h; if (!enabled) return;
    const s = h / C.imgH, dw = C.imgW * s, left = (w - dw) / 2;   // фото вписано по высоте, px экрана на px фото
    const lift = C.lift || 0;                              // 11.10: кадр сдвинут вверх на долю высоты — под подставкой больше места
    bgU.uFit.value.set(left / w, lift, dw / w, 1);
    const fx = (left + C.anchor.u * dw) / w, fy = C.anchor.vb + lift;
    const t2 = 2 * Math.tan(THREE.MathUtils.degToRad(C.fov) / 2);
    const D = 2 * R * h / (t2 * C.topPx * s);            // диск на экране = диск на фото
    camera.fov = C.fov; camera.aspect = w / h;
    camera.setViewOffset(w, h, (0.5 - fx) * w, (fy - 0.5) * h, w, h);
    camera.updateProjectionMatrix();
    controls.minDistance = controls.maxDistance = D;
    const off = camera.position.clone().sub(controls.target); if (off.lengthSq() < 1e-6) off.set(0, 0, 1);
    camera.position.copy(controls.target).add(off.setLength(D)); controls.update();
  }
  function setEnabled(on) {
    if (on === enabled) return; enabled = on;
    if (on) {
      saved = { bg: scene.background, env: scene.environmentIntensity, target: controls.target.clone(), pos: camera.position.clone(),
        minP: controls.minPolarAngle, maxP: controls.maxPolarAngle, minD: controls.minDistance, maxD: controls.maxDistance,
        zoom: controls.enableZoom, pan: controls.enablePan, fov: camera.fov, lights: [], rootQ: root.quaternion.clone(), rootP: root.position.clone() };
      scene.traverse((o) => { if (o.isLight && !Object.values(lights).includes(o)) { saved.lights.push([o, o.visible]); o.visible = false; } });
      scene.background = null; bg.visible = true; scene.userData.roseBackdrop = 'waterfall'; scene.environmentIntensity = C.light.env;
      root.quaternion.copy(upQ); root.position.copy(T).sub(T.clone().applyQuaternion(upQ));
      if (floor) root.position.y -= stemInset;
      root.updateMatrixWorld(true);
      Object.values(lights).forEach((l) => { l.visible = true; }); group.visible = true;
      controls.target.copy(T); controls.enableZoom = false; controls.enablePan = false;
      const p0 = THREE.MathUtils.degToRad(C.polar0);
      controls.minPolarAngle = C.lockTilt ? p0 : THREE.MathUtils.degToRad(C.polar[0]);
      controls.maxPolarAngle = C.lockTilt ? p0 : THREE.MathUtils.degToRad(C.polar[1]);
      camera.position.copy(T).add(new THREE.Vector3(0, Math.cos(p0), Math.sin(p0)));
      layout(W, H);
    } else {
      group.visible = false; bg.visible = false; Object.values(lights).forEach((l) => { l.visible = false; });
      saved.lights.forEach(([l, vis]) => { l.visible = vis; }); camera.clearViewOffset();
      root.quaternion.copy(saved.rootQ); root.position.copy(saved.rootP); root.updateMatrixWorld(true);
      scene.background = saved.bg; delete scene.userData.roseBackdrop; scene.environmentIntensity = saved.env;
      Object.assign(controls, { minPolarAngle: saved.minP, maxPolarAngle: saved.maxP, minDistance: saved.minD, maxDistance: saved.maxD, enableZoom: saved.zoom, enablePan: saved.pan });
      controls.target.copy(saved.target); camera.position.copy(saved.pos); camera.fov = saved.fov; camera.updateProjectionMatrix(); controls.update();
    }
  }
  function update(t) {
    bgU.uTime.value = t;
    if (floor) floor.userData.time.value = t;
    bgU.uFlow.value = C.live.flow; bgU.uFlowSpeed.value = C.live.flowSpeed; bgU.uBokeh.value = C.live.bokeh; bgU.uSparkle.value = C.live.sparkle; bgU.uGlint.value = C.live.glint;
  }
  return { group, bg, top: shTop, lights, target: T, upright: upQ, config: C, get enabled() { return enabled; }, setEnabled, layout, update,
    plateFloorY,
    get floorY() { return floor?.visible ? plateFloorY : shTop.position.y; },
    addDomeFloor(mesh) { if (!floor && enabled) { root.position.y -= stemInset; root.updateMatrixWorld(true); } floor = mesh; group.add(floor); floor.add(fitting); },
    setBloomFloorLight(color, intensity) {
      if (!floor) return;
      floor.userData.bloomColor.value.copy(color);
      floor.userData.bloomLight.value = intensity;
    },
    setPlate(k) {
      bgU.uPlateK.value = (plateMap || C.geometryBase) ? Math.max(0, Math.min(1, k)) : 0;
      const showFloor = !!floor && bgU.uPlateK.value > 0;
      if (floor) floor.visible = showFloor;
      hub.visible = disc.visible = shTop.visible = !showFloor;
    },
    // отражение купола на полу: tex — блики купола, R/стенка/свод — в единицах розы
    setDomeDis(x) { bgU.uDomeDis.value = x; },
    setDomeRefl(tex, R, hw, cap) { const kk = 2 * C.disc.r / C.topPx; bgU.uDomeG.value = tex; bgU.uDomeR.value.set(R / kk, hw / kk, cap / kk, tex ? 1 : 0); } };   // медная подставка купола: 0 — нет, 1 — видна
}
