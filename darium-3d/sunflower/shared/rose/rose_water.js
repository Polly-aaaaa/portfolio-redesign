import {createRainSurface} from './rose_water_surface.js?v=tender134';
import {createWaterBeads} from './rose_water_beads.js?v=qa70';
// rose_water.js — полив сверху, «как из душа» (11.10, v2): из света над розой (лейки нет, источник за верхним краем кадра)
// падают несколько тонких струй-нитей из капель. Струи, попавшие на бутон, разбиваются о лепестки брызгами и стекают,
// остальные пролетают мимо и падают на хрустальный диск — брызги и круги на стекле.
//
//   const water = createRoseWater(THREE, { scene, stage, root });
//   water.play();                 // запустить полив (после растворения купола)
//   water.update(t, dt);          // в цикле, dt — секунды кадра
//   water.seek(sec);              // для проверки: состояние ровно через sec секунд после play (детерминированно)
//
// Координаты — относительно верха втулки (stage.target). Единица ≈ 10 см (роза ≈ 4.45 над втулкой).

export const ROSE_WATER = {
  shower: { y: 6.4, r: 1.95, jets: 13, cx: 0.0, cz: 0.15, v: 2.0, wob: 0.03, sub: 3, subR: 0.04, fan: 0.05 },   // «душ» над кадром: высота, радиус, число струй, центр, начальная скорость вниз, покачивание струй
  t: { rise: 0.65, pour: 1.7, fall: 0.65 },   // всего 3 с;   // струи набирают силу, льют, стихают (с)
  g: 14,                    // «гравитация» (чуть медленнее настоящей — струи видно)
  rate: 240,                 // всего капель в секунду
  drop: { size: 0.034, color: '#dcecff', warm: '#ffe2b8', k: 0.88, streak: 0.009 },
  splash: { n: 5, speed: 0.38, up: 0.78, size: 0.010, life: 0.65 },
  ring: { life: 0.9, r: 0.24, k: 0.38 },
  max: 1600,
};

export function createRoseWater(THREE, { scene, stage, root }, opts = {}) {
  const C = { ...ROSE_WATER, ...opts };
  const surface=opts.surface ?? createRainSurface(THREE,root);
  const stats={hits:0,petalHits:0,leafHits:0,drips:0,rings:0};
  const drainDuration = 1.8;
  let finalDrops = 0, nextFinalDrop = 0;
  const beads = createWaterBeads(THREE, root, surface, (world, size, host) => {
    if (tl < 0) {
      const age = drainDuration - tail;
      if (tail <= 0 || age > .65 || age < nextFinalDrop || finalDrops >= 3) return;
      finalDrops++;
      nextFinalDrop = age + .16;
    }
    stats.drips++;
    const i = spawn(world.clone().sub(stage.target), new THREE.Vector3(.04, -.32, 0), size * .62, .85, 2);
    blockedHost[i] = host.id;
    blockedTime[i] = .16;
  });
  const T = stage.target.clone();
  const discR = stage.config.disc.r, kpx = 2 * discR / stage.config.topPx;
  const discTop = stage.top.position.y + stage.group.position.y - T.y;       // верх диска (отн. втулки)
  const plateTop = discTop - (stage.config.discImg?.bottomDy ?? stage.config.discPx.h) * kpx;
  const plateR = (stage.config.plate?.a ?? 665) * kpx;
  const group = new THREE.Group(); group.name = 'rose_water'; group.position.copy(T); scene.add(group);
  const col = (h) => new THREE.Color(h);
  const V = (a) => new THREE.Vector3(...a);

  // ── капли: инстансы-«чёрточки» вдоль скорости (размытие движения), аддитивно
  const N = C.max;
  const P = new Float32Array(N * 3), Vv = new Float32Array(N * 3), S = new Float32Array(N * 2);   // позиция, скорость, (размер, яркость)
  const blockedHost=new Int32Array(N),blockedTime=new Float32Array(N);
  const life = new Float32Array(N), kind = new Uint8Array(N); let head0 = 0;
  const qg = new THREE.InstancedBufferGeometry(); qg.instanceCount = 0;
  qg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); qg.setIndex([0, 1, 2, 0, 2, 3]);
  const aP = new THREE.InstancedBufferAttribute(P, 3), aV = new THREE.InstancedBufferAttribute(Vv, 3), aS = new THREE.InstancedBufferAttribute(S, 2);
  [aP, aV, aS].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
  qg.setAttribute('iP', aP); qg.setAttribute('iV', aV); qg.setAttribute('iS', aS);
  const dropM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.NormalBlending, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uC: { value: col(C.drop.color) }, uW: { value: col(C.drop.warm) }, uK: { value: C.drop.k }, uStreak: { value: C.drop.streak } },
    vertexShader: /* glsl */`attribute vec3 iP, iV; attribute vec2 iS; uniform float uStreak; varying vec2 vQ; varying float vA, vL;
      void main(){ vec4 c = modelViewMatrix*vec4(iP, 1.0); vec3 vv = (modelViewMatrix*vec4(iV, 0.0)).xyz;
        vec2 d = vv.xy; float sp = length(d); d = sp > 1e-4 ? d/sp : vec2(0.0, 1.0); vec2 n = vec2(-d.y, d.x);
        float L = iS.x + sp*uStreak; vL = L/max(iS.x,0.00001);
        c.xy += d*position.y*L + n*position.x*iS.x; vQ = position.xy; vA = iS.y;
        gl_Position = projectionMatrix*c; }`,
    fragmentShader: /* glsl */`uniform vec3 uC, uW; uniform float uK; varying vec2 vQ; varying float vA, vL;
      void main(){ vec2 q = vec2(vQ.x, vQ.y); float r = length(vec2(q.x, q.y*min(vL, 3.0)/max(vL, 1.0)));
        float moving = smoothstep(1.7, 3.2, vL);
        float taper = mix(1.0, 0.45 + 0.55*smoothstep(-1.0, 0.25, q.y), moving);
        vec2 silhouette = vec2(q.x / taper, q.y);
        float body = 1.0-smoothstep(0.65, 1.0, length(silhouette)); if (body <= 0.0) discard;
        float rim = smoothstep(0.35, 0.85, abs(q.x))*body;                 // кромка капли ярче — как преломление
        float hi = exp(-dot(q - vec2(-0.25, 0.35), q - vec2(-0.25, 0.35))*14.0); // блик
        vec3 c = uC*(0.06*body + mix(0.55,0.38,moving)*rim) + mix(uC, uW, 0.35)*hi*mix(2.2,1.35,moving);
        gl_FragColor = vec4(c, body*clamp((0.13 + rim*0.8 + hi)*vA*uK,0.0,0.9)); }` });
  const drops = new THREE.Mesh(qg, dropM); drops.frustumCulled = false; drops.renderOrder = 40; group.add(drops);

  // ── круги на стекле от падения
  const NR = 400, RP = new Float32Array(NR * 3), RA = new Float32Array(NR * 2), rLife = new Float32Array(NR); let rHead = 0;
  const rg = new THREE.InstancedBufferGeometry(); rg.instanceCount = 0;
  rg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); rg.setIndex([0, 2, 1, 0, 3, 2]);
  const rP = new THREE.InstancedBufferAttribute(RP, 3), rA = new THREE.InstancedBufferAttribute(RA, 2);
  [rP, rA].forEach((a) => a.setUsage(THREE.DynamicDrawUsage)); rg.setAttribute('iP', rP); rg.setAttribute('iA', rA);
  const ringM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
    uniforms: { uC: { value: col('#e8f4ff') }, uK: { value: C.ring.k } },
    vertexShader: /* glsl */`attribute vec3 iP; attribute vec2 iA; varying vec2 vQ; varying float vA;
      void main(){ vQ = position.xz; vA = iA.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(iP + position*iA.x, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uC; uniform float uK; varying vec2 vQ; varying float vA;
      void main(){ float r = length(vQ); float ring = exp(-pow((r - 0.8)/0.09, 2.0)) + 0.4*exp(-pow((r - 0.55)/0.07, 2.0));
        if (r > 1.0) discard; gl_FragColor = vec4(uC*ring*vA*uK, 1.0); }` });
  const rings = new THREE.Mesh(rg, ringM); rings.frustumCulled = false; rings.renderOrder = 39; group.add(rings);

  // ── детерминированный случайный поток
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // поверхность, о которую разбивается капля: диск → медь → пол
  const surf = (x, z) => { const r = Math.hypot(x, z); return r < discR ? (stage.floorY ?? discTop) : r < plateR ? plateTop : plateTop - 0.37; };

  const g = C.g, Tm = C.t, T1 = Tm.rise, T2 = T1 + Tm.pour, T3 = T2 + Tm.fall, TEND = T3 + 2.4;
  const coverTime = TEND - .6; // The last settling droplets can finish under the returning glass.
  const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
  // струи: точки «душа» (подсолнечная раскладка), у каждой своя скорость, фаза покачивания
  const jets = []; { let q = 5; const r2 = () => ((q = (q * 16807) % 2147483647) / 2147483647); const Sh = C.shower;
    for (let i = 0; i < Sh.jets; i++) { const a = i * 2.39996 + 0.7, r = Sh.r * Math.sqrt((i + 0.6) / Sh.jets);
      jets.push({ x0: Sh.cx + Math.cos(a) * r, z0: Sh.cz + Math.sin(a) * r * 0.8, x: 0, z: 0, v: Sh.v * (0.85 + 0.3 * r2()), ph: r2() * 6.28, f: 0.7 + 0.8 * r2(), k: 0.7 + 0.3 * r2() }); } }
  // бутон — эллипсоид по вершинам цветка выше листьев (пересчитывается при play — форма зависит от генов)
  const bud = { c: new THREE.Vector3(0, 3.0, 0), r: new THREE.Vector3(1.4, 0.8, 1.4) };
  function fitBud() {
    root.updateMatrixWorld(true); const v = new THREE.Vector3(), mn = new THREE.Vector3(1e9, 1e9, 1e9), mx = new THREE.Vector3(-1e9, -1e9, -1e9);
    root.traverse((o) => { if (!o.isMesh || !visible(o) || o.material?.userData?.rose?.kind !== 'petal' || !o.geometry?.attributes?.position) return; const Pp = o.geometry.attributes.position, st = Math.max(1, Math.floor(Pp.count / 3000));
      for (let i = 0; i < Pp.count; i += st) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).sub(stage.target); if (v.y < 2.15) continue; mn.min(v); mx.max(v); } });
    if (mx.x > mn.x) { bud.c.copy(mn).add(mx).multiplyScalar(0.5); bud.r.copy(mx).sub(mn).multiplyScalar(0.5); bud.r.x *= 1.02; bud.r.z *= 1.02; bud.r.y *= 1.1; }
    // струи не должны чиркать по краю бутона: либо явно на бутон, либо явно мимо
    for (const J of jets) { const dx = (J.x0 - bud.c.x) / bud.r.x, dz = (J.z0 - bud.c.z) / bud.r.z, rr = Math.hypot(dx, dz) || 1;
      let ux = dx / rr, uz = dz / rr; const t = rr < 0.9 ? Math.min(rr, 0.68) : 1.04;
      if (rr >= 0.9 && uz > -0.45) { uz = -0.45; ux = Math.sign(ux || 1) * Math.sqrt(1 - uz * uz); }   // мимо бутона — только позади-сбоку: из-за бутона падает к диску
      J.x = bud.c.x + ux * t * bud.r.x; J.z = bud.c.z + uz * t * bud.r.z; }
  }
  // Small damped deflections are temporary shader offsets; the gene meshes stay intact.
  let receivers = [], leafReceivers = [], petalReceivers = [];
  const down = new THREE.Vector3(0, -1, 0), point = new THREE.Vector3();
  function visible(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
  function clearResponse() {
    root.traverse(o => { const U = o.material?.userData?.roseU; if (U?.uWaterRotation) { U.uWaterRotation.value.set(0, 0, 0); U.uWaterWet.value = 0; } });
    for (const r of receivers) r.angle = r.velocity = r.force = r.wet = 0;
  }
  function fitReceivers() {
    clearResponse(); receivers = []; root.updateMatrixWorld(true);
    const stems = [];
    root.traverse(o => {
      const U = o.material?.userData?.roseU, type = o.material?.userData?.rose?.kind;
      if (!o.isMesh || !visible(o) || !U?.uWaterRotation) return;
      if (type === 'stem' && U.uWindMode.value === 2) { stems.push(o); return; }
      if (type !== 'leaf' && type !== 'petal') return;
      const box = new THREE.Box3(), position = o.geometry.getAttribute('position'), stride = Math.max(1, Math.floor(position.count / 500));
      box.makeEmpty(); for (let i = 0; i < position.count; i += stride) box.expandByPoint(o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld));
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3()).sub(T), radius = box.getSize(new THREE.Vector3()).multiplyScalar(.5);
      const pivot = U.uAnc.value.clone().applyMatrix4(o.matrixWorld), arm = center.clone().add(T).sub(pivot);
      const axis = arm.clone().cross(down); if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0); axis.normalize();
      const dy = Math.max(0, C.shower.y - center.y), delay = (-C.shower.v + Math.sqrt(C.shower.v**2 + 2*g*dy)) / g;
      let coverage = 0; for (const J of jets) { const dx = (J.x-center.x)/Math.max(.14,radius.x), dz = (J.z-center.z)/Math.max(.14,radius.z); coverage = Math.max(coverage, Math.exp(-.5*(dx*dx+dz*dz))); }
      const runoff = type === 'leaf' && Math.hypot((center.x-bud.c.x)/bud.r.x, (center.z-bud.c.z)/bud.r.z) < 1.2 ? .22 : 0;
      receivers.push({type, center, radius, pivot, axis, members:[o], seed:U.uWindSeed.value, delay, exposure:Math.min(1, coverage+runoff), angle:0, velocity:0, force:0, wet:0});
    });
    for (const r of receivers) {
      if (r.type === 'leaf') for (const o of stems) {
        const U = o.material.userData.roseU, pivot = U.uAnc.value.clone().applyMatrix4(o.matrixWorld);
        if (U.uWindSeed.value === r.seed && pivot.distanceTo(r.pivot) < .02) r.members.push(o);
      }
      r.members = r.members.map(o => { const inverse = o.matrixWorld.clone().invert(), U = o.material.userData.roseU;
        U.uWaterPivot.value.copy(r.pivot).applyMatrix4(inverse);
        return {o, U, axis:r.axis.clone().transformDirection(inverse)};
      });
    }
    leafReceivers = receivers.filter(r => r.type === 'leaf'); petalReceivers = receivers.filter(r => r.type === 'petal');
  }
  function respond(dt, tt) {
    const h = Math.min(dt, 1/120), n = Math.ceil(dt/h), d = dt/n;
    for (const r of receivers) {
      const local = tt-r.delay, rain = ease(local/T1)*(1-ease((local-T2)/Tm.fall))*r.exposure;
      for (let i=0;i<n;i++) {
        const leaf = r.type === 'leaf', rate = leaf ? 6.5+1.5*r.seed : 10+2*r.seed;
        const target = rain*(leaf?.010:.003) + r.force*(leaf?.022:.008);
        r.velocity += (rate*rate*(target-r.angle)-2*.78*rate*r.velocity)*d;
        r.angle += r.velocity*d; r.angle=Math.max(-.008,Math.min(leaf?.045:.020,r.angle));
        r.force *= Math.exp(-d/.13);
        r.wet += (Math.min(1,rain+r.force*.4)-r.wet)*(1-Math.exp(-d/(rain>r.wet?.35:1.5)));
      }
      const fade=1-ease((tt-(TEND-.7))/.7);
      for (const m of r.members) { m.U.uWaterRotation.value.copy(m.axis).multiplyScalar(r.angle*fade); m.U.uWaterWet.value=r.wet*fade; }
    }
  }

  let tl = -1, acc = 0, tail = 0, prepared = false, preparing = null, revision = 0;   // время с начала полива (-1 — не идёт)
  let finished = false;
  const tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), hp = new THREE.Vector3(), hd = new THREE.Vector3();

  function emit(dt, tt) {
    const k=ease(tt/T1)*(1-ease((tt-T2)/Tm.fall));
    acc+=dt*C.rate*k;const count=Math.floor(acc);acc-=count;
    for(let j=0;j<count;j++){
      const a=rnd()*Math.PI*2,r=C.shower.r*Math.sqrt(rnd());
      const sweep=.24*Math.sin(1.1*tt-.8);
      hp.set(bud.c.x+Math.cos(a)*r-.48+sweep,C.shower.y,bud.c.z+Math.sin(a)*r*.8);
      hd.set(.66+.25*rnd(),-C.shower.v*(.85+.3*rnd()),.08);
      spawn(hp,hd,C.drop.size*(.65+.7*rnd()),.45+.5*rnd(),0,rnd()*dt);
    }
  }
  function spawn(p, v, size, br, kd, pre = 0) {
    const i = head0; head0 = (head0 + 1) % N;
    P[i * 3] = p.x + v.x * pre; P[i * 3 + 1] = p.y + v.y * pre; P[i * 3 + 2] = p.z + v.z * pre;
    Vv[i * 3] = v.x; Vv[i * 3 + 1] = v.y; Vv[i * 3 + 2] = v.z; S[i * 2] = size; S[i * 2 + 1] = br; life[i] = kd===1 ? C.splash.life : 9; kind[i] = kd; blockedHost[i]=0;blockedTime[i]=0;return i;
  }
  function ring(x, y, z) { if(Math.hypot(x,z) > 1.65-C.ring.r) return; stats.rings++; const i = rHead; rHead = (rHead + 1) % NR; RP.set([x, y + 0.002, z], i * 3); rLife[i] = C.ring.life * (0.7 + 0.6 * rnd()); RA[i * 2] = 0; RA[i * 2 + 1] = 0; }
  function step(dt,contact=true) {
    let alive = 0; if(contact)surface.refresh(dt);
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) { S[i * 2] = 0; S[i * 2 + 1] = 0; continue; }
      life[i] -= dt;blockedTime[i]-=dt; const previous=new THREE.Vector3(P[i*3],P[i*3+1],P[i*3+2]).add(T);
      Vv[i * 3 + 1] -= g * dt;
      P[i * 3] += Vv[i * 3] * dt; P[i * 3 + 1] += Vv[i * 3 + 1] * dt; P[i * 3 + 2] += Vv[i * 3 + 2] * dt;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], sy = surf(x, z);
      if(contact&&(kind[i]!==1 || Vv[i*3+1]<-.3)){
        const hit=surface.hit(previous,new THREE.Vector3(x,y,z).add(T),blockedTime[i]>0?blockedHost[i]:0,S[i*2]);
        if(hit){
          stats.hits++;const petal=hit.host.material.userData.rose.kind==='petal';stats[petal?'petalHits':'leafHits']++;
          const receiver=receivers.find(r=>r.members.some(m=>m.o===hit.host));if(receiver)receiver.force=Math.min(1,receiver.force+.22);
          beads.impact(hit,S[i*2]);
          const impact=hit.point.clone().sub(T).addScaledVector(hit.n,.014);
          const tangent=new THREE.Vector3().crossVectors(hit.n,new THREE.Vector3(1,0,0)).normalize(),side=new THREE.Vector3().crossVectors(hit.n,tangent);
          for(let j=0;j<(kind[i]===1?0:C.splash.n);j++){const a=j/C.splash.n*Math.PI*2+rnd()*.4;const v=hit.n.clone().multiplyScalar(C.splash.up*(.65+.45*rnd())).addScaledVector(tangent,Math.cos(a)*C.splash.speed).addScaledVector(side,Math.sin(a)*C.splash.speed);spawn(impact,v,C.splash.size*(.7+.6*rnd()),.8,1);}
          life[i]=0;S[i*2]=S[i*2+1]=0;continue;
        }
      }
      if (y <= sy) {
        if (kind[i] !== 1) {   // капля струи разбилась: брызги + круг
          for (let s = 0; s < C.splash.n; s++) if (rnd() < 0.7) { const a = rnd() * 6.283, sp = C.splash.speed * (0.4 + rnd());
            tmpV.set(Math.cos(a) * sp, C.splash.up * (0.5 + 0.7 * rnd()), Math.sin(a) * sp); hp.set(x, sy + 0.005, z);
            spawn(hp, tmpV, C.splash.size * (0.6 + 0.8 * rnd()), 0.7 * S[i * 2 + 1], 1); }
          if (rnd() < 0.48) ring(x, sy, z);
        }
        life[i] = 0; S[i * 2] = 0; S[i * 2 + 1] = 0; continue;
      }
      if (kind[i] === 1) S[i * 2 + 1] *= Math.pow(0.2, dt / C.splash.life);
      alive++;
    }
    for (let i = 0; i < NR; i++) { if (rLife[i] <= 0) { RA[i * 2 + 1] = 0; continue; } const k = 1 - rLife[i] / C.ring.life; rLife[i] -= dt;
      RA[i * 2] = C.ring.r * (0.25 + 0.75 * Math.sqrt(Math.max(0, k))); RA[i * 2 + 1] = Math.max(0, 1 - k) ** 1.5; }
    return alive;
  }
  function flush() { qg.instanceCount = tl >= 0 || tail>0 ? N : 0; rg.instanceCount = tl >= 0 || tail>0 ? NR : 0; aP.needsUpdate = aV.needsUpdate = aS.needsUpdate = true; rP.needsUpdate = rA.needsUpdate = true; }
  function reset() { finished = false; beads.clear(); clearResponse(); life.fill(0); S.fill(0); rLife.fill(0); RA.fill(0); head0 = rHead = 0; acc = 0; seed = 7; for(const k in stats)stats[k]=0; }

  const api = { group, beads, surface, stats, config: C, get playing() { return tl >= 0; }, duration: TEND,
    get readyToCover() { return tl >= coverTime; },
    get finished() { return finished; },
    get ready(){return prepared;},
    async prepare(){if(tl>=0)return false;if(prepared)return true;if(preparing)return preparing;const rev=revision;
      preparing=(async()=>{tail=0;reset();fitBud();fitReceivers();const ok=await surface.prepare(()=>rev===revision);if(!ok)return false;beads.play();prepared=true;return true;})().finally(()=>{if(rev===revision)preparing=null;});return preparing;
    },
    play() { if(!prepared){reset();fitBud();fitReceivers();surface.build();beads.play();}beads.begin();tail=0;tl=0;prepared=false; },
    drain() {
      beads.drain();
      tail = drainDuration;
      finalDrops = 0;
      nextFinalDrop = 0;
      life.fill(0); S.fill(0);
      rLife.fill(0); RA.fill(0);
    },
    stop() { revision++;preparing=null;prepared=false;tail=0;tl = -1; reset(); flush(); },
    seek(sec) { reset(); fitBud(); fitReceivers(); surface.build(); beads.play(); tl = 0; const dt = 1 / 60; for (let s = 0; s < sec; s += dt) { emit(dt, tl); step(dt); respond(dt, tl); beads.update(dt); tl += dt; } if (tl > TEND) { tl = -1; clearResponse(); } flush(); },
    update(t, dt) {
      group.position.copy(stage.target);
      if (tl < 0) {const d=Math.min(dt || 1/60,1/20);if(!prepared)beads.update(d);if(tail>0){tail=Math.max(0,tail-d);step(d,false);flush();}return;}
      dt = Math.min(dt || 1 / 60, 1 / 20);
      emit(dt, tl); step(dt); respond(dt, tl); beads.update(dt); flush(); tl += dt;
      if (tl > TEND) { tl = -1; finished = true; clearResponse(); flush(); }
    } };
  return api;
}
