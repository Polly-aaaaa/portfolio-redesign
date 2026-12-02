const yaw = Math.PI / 10;
const location = [.904, .002, -.205];

export const placements = {
  honesty: {x: .906, z: -.195, angle: -134},
  justice: {x: .925, z: -.242, angle: 31},
  freedom: {x: .96, z: -.29, angle: 44},
  closeness: {x: .98, z: -.016, angle: 24, contacts: [[-.24, .12, .24, .095], [.19, .085, .17, .10]]},
  meaning: {x: .892, z: -.280, angle: -10, contacts: [[0, .014, .29, .24]]},
};
export const companionPlacements = {
  honesty: [{x: .58, z: -.48, angle: -111}, {x: 1.02, z: -.64, angle: -73}],
  justice: [{x: .63, z: -.74, angle: 54}, {x: 1.21, z: -.73, angle: 127}],
  freedom: [{x: .52, z: -.61, angle: 70}, {x: .71, z: -.86, angle: 38}],
  closeness: [{x: .085, z: -.535, angle: 1}, {x: .48, z: -1.21, angle: 1}],
  meaning: [{x: .48, z: -.51, angle: 58}, {x: .77, z: -.86, angle: -48}],
};
export const stageRimColors = {
  honesty: ['#6d8286', '#598790', '#3e8c9a'],
  justice: ['#8b8170', '#938156', '#9c803a'],
  freedom: ['#767e6d', '#71825e', '#6d864e'],
  closeness: ['#927a75', '#a67268', '#b9685a'],
  meaning: ['#7e6b77', '#8b647e', '#985c85'],
};

const patinaPosition = 'varying vec3 vPatinaPosition;\n';
const patinaNoise = `
  float ornamentNoise(vec3 point) {
    vec3 cell = floor(point);
    vec3 blend = fract(point);
    blend = blend * blend * (3.0 - 2.0 * blend);
    float base = dot(cell, vec3(1.0, 57.0, 137.0));
    vec4 offsets = vec4(0.0, 1.0, 57.0, 58.0);
    vec4 lower = fract(sin(base + offsets) * 43758.5453);
    vec4 upper = fract(sin(base + 137.0 + offsets) * 43758.5453);
    vec4 layer = mix(lower, upper, blend.z);
    return mix(mix(layer.x, layer.y, blend.x), mix(layer.z, layer.w, blend.x), blend.y);
  }
`;

function contactHull(points) {
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  function edge(sequence) {
    const side = [];
    for (const p of sequence) {
      while (side.length >= 2) {
        const a = side[side.length - 2], b = side[side.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        side.pop();
      }
      side.push(p);
    }
    return side.slice(0, -1);
  }
  return [...edge(points), ...edge(points.reverse())];
}

function addFloorFootprint(THREE, root, model, box) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const transform = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const near = [];
  const low = [];
  model.traverse(part => {
    if (!part.isMesh) return;
    const positions = part.geometry.attributes.position;
    transform.multiplyMatrices(inverse, part.matrixWorld);
    const stride = Math.max(1, Math.floor(positions.count / 2800));
    for (let index = 0; index < positions.count; index += stride) {
      point.fromBufferAttribute(positions, index).applyMatrix4(transform);
      if (point.y < .036) near.push([point.x, point.z]);
      if (point.y < .091) low.push([point.x, point.z]);
    }
  });
  if (near.length < 3 && low.length < 3) return;

  const pad = .075;
  const width = box.max.x - box.min.x + 2*pad;
  const depth = box.max.z - box.min.z + 2*pad;
  const origin = [box.min.x - pad, box.min.z - pad];
  const mask = document.createElement('canvas');
  mask.width = mask.height = 192;
  const ctx = mask.getContext('2d');
  for (const [points, alpha, blur] of [[low, .20, 6], [near, .48, 2.5]]) {
    if (points.length < 3) continue;
    const hull = contactHull(points);
    if (hull.length < 3) continue;
    ctx.beginPath();
    for (const [index, [x, z]] of hull.entries()) {
      const u = (x - origin[0]) * 192 / width;
      const v = (z - origin[1]) * 192 / depth;
      if (index) ctx.lineTo(u, v);
      else ctx.moveTo(u, v);
    }
    ctx.closePath();
    ctx.filter = `blur(${blur}px)`;
    ctx.fillStyle = `rgba(10, 6, 4, ${alpha})`;
    ctx.fill();
  }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(mask), transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(origin[0] + width*.5, .0019, origin[1] + depth*.5);
  root.add(shadow);
}

function bronzeSurface(shader, companion, staged, recess) {
  shader.vertexShader = patinaPosition + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vPatinaPosition = position;
  `);
  shader.fragmentShader = patinaPosition + patinaNoise + shader.fragmentShader
    .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float mottling = ornamentNoise(vPatinaPosition * 28.0);
      float grain = ornamentNoise(vPatinaPosition * 158.0);
      ${staged ? `
        float oxidation = smoothstep(.39,.78,mottling);
        float wear = smoothstep(.035,.146,vPatinaPosition.y);
        float polish = ${recess ? '0.0' : 'wear'};
        diffuseColor.rgb *= (.91 + .09 * grain) * mix(.79,.99,wear);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.73,.89,.83), oxidation * .36);
        roughnessFactor += .075 * oxidation - .055 * wear - .029 * polish;
      ` : 'diffuseColor.rgb *= .85 + .22 * mottling + .08 * grain;'}
      roughnessFactor = clamp(roughnessFactor + .08 * (.60 - grain), 0.0, 1.0);
    `)
    .replace('vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;', `
      vec3 totalSpecular = ${staged ? '(.84 + .14*polish)' : companion ? '.56' : '.67'} * reflectedLight.directSpecular +
        ${staged ? '(.82 + .07*polish)' : companion ? '.46' : '.54'} * reflectedLight.indirectSpecular;
    `);
  if (staged) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec3 surfaceX = dFdx(-vViewPosition);
      vec3 surfaceY = dFdy(-vViewPosition);
      vec3 sampleX = cross(surfaceY, normal);
      vec3 sampleY = cross(normal, surfaceX);
      float surfaceDet = dot(surfaceX, sampleX);
      float grainHeight = ${companion ? '.00120' : '.00085'} * ornamentNoise(vPatinaPosition * 117.0);
      float grainFootprint = 117.0 * max(length(dFdx(vPatinaPosition)),length(dFdy(vPatinaPosition)));
      vec3 grainSlope = (1.0-smoothstep(.35,1.4,grainFootprint)) * sign(surfaceDet) * (dFdx(grainHeight) * sampleX + dFdy(grainHeight) * sampleY);
      normal = normalize(max(abs(surfaceDet), 1e-8) * normal - grainSlope);
    `);
  }
}

// Polished areas follow the cast relief in object space. Their highlights come from the scene lights.
const tooling = {
  shellRib: {
    mask: `
      float t = clamp((position.x + .416) / .840, 0., 1.);
      float arch = sin(3.14159 * t);
      float width = max(.02, pow(max(0.,arch), .75));
      float seam = .015 * width + .013 * arch * (t - .36);
      float midline = .056 * (t-.45)*(t-.45) + .011 * sin(6.28318*t);
      float crossSection = (abs(-position.z-midline)-seam) / (.187 * width * (1.19-.52*t));
      float crown = .67 - .045 * sin(6.28318*t);
      float along = smoothstep(.08,.24,t) * (1.-smoothstep(.78,.97,t));
      vTooling = along * (1.-smoothstep(.035,.16,abs(crossSection-crown))) * smoothstep(.05,.62,normal.y);
    `,
    color: 'vec3(.43,.236,.082)', roughness: .38,
  },
  wingEdge: {
    mask: `
      float t = clamp((position.x + .406) / .836, 0., 1.);
      float arch = max(0.,sin(3.14159*t));
      float fan = max(.015,pow(arch,.77)*(1.20-.57*t));
      float edge = -(-.039+.032*t+.101*arch-.121*t*t*t-.249*.49*fan);
      vTooling = smoothstep(edge-.022,edge-.002,position.z) * smoothstep(.15,.31,t)
        * (1.-smoothstep(.91,1.,t));
    `,
    color: 'vec3(.36,.203,.105)', roughness: .42,
  },
  roseArc: {
    mask: 'vTooling = smoothstep(.66,.98, dot(normal,normalize(vec3(.12,.89,.43))));',
    color: 'vec3(.48,.32,.225)', roughness: .34,
  },
  seedRelief: {
    // The face is tilted in its mount. Only the sloped walls inside the field take the polish.
    mask: `
      float face = dot(normal,normalize(vec3(.088,1.,.178)));
      float radius = length(position.xz / vec2(.297,.252));
      vTooling = (1.-smoothstep(.72,.975,face)) * smoothstep(.12,.58,face)
        * (1.-smoothstep(.79,.94,radius));
    `,
    color: 'vec3(.226,.121,.147)', roughness: .39,
  },
};

function applyTooling(shader, profile) {
  const varying = 'varying float vTooling;\n';
  shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n{' + profile.mask + '}');
  shader.fragmentShader = varying + shader.fragmentShader
    .replace('float grainHeight = ', 'float grainHeight = (1. - .78*vTooling) * ')
    .replace('#include <metalnessmap_fragment>', `
    #include <metalnessmap_fragment>
    diffuseColor.rgb = mix(diffuseColor.rgb, ${profile.color}, vTooling);
    roughnessFactor = mix(roughnessFactor, ${profile.roughness} - .035, vTooling);
  `);
}

function finishCasting(id, material, companion) {
  const name = material.name;
  if (id === 'honesty') {
    if (material.transmission > 0) {
      material.color.set(companion ? '#627e84' : '#66878d');
      material.roughness = .27;
      material.transmission = companion ? .46 : .52;
      material.ior = 1.49;
      material.thickness = companion ? .058 : .087;
      material.attenuationDistance = .24;
      material.attenuationColor.set('#557987');
      return 'lens';
    }
    if (name.includes('подложка')) material.color.set('#30474e');
  } else if (id === 'justice') {
    if (/янтар/i.test(name)) {
      material.color.set(companion ? '#a57840' : '#a77c45');
      material.roughness = .43;
    } else if (name.includes('тёмное литьё')) {
      material.color.set('#78634e');
      material.roughness = .61;
      if (!companion) return 'shellRib';
    }
  } else if (id === 'freedom') {
    if (name.includes('зелёная патина')) {
      material.color.set('#52645a');
      if (!companion) return 'wingEdge';
    } else if (name.includes('коричневая патина')) {
      material.color.set('#977754');
      material.roughness = .45;
    }
  } else if (id === 'closeness') {
    if (name.includes('розовое сатиновое литьё')) {
      material.color.set('#967968');
      return 'roseArc';
    }
    if (name.includes('перламутр')) {
      material.color.set(companion ? '#b79997' : '#d1b4ac');
      material.roughness = companion ? .39 : .30;
      material.specularIntensity = .57;
      material.iridescence = .26;
      material.iridescenceThicknessRange = [230, 315];
    }
  } else if (id === 'meaning') {
    if (name.includes('сливовый рельеф')) {
      material.color.set('#593c48');
      material.roughness = .61;
      return 'seedRelief';
    }
    if (name.includes('сливовое поле')) material.color.set('#51404b');
    if (name.includes('лавандовая эмаль')) material.color.lerp(material.color.clone().set('#705463'), .36);
  }
  return '';
}

function finishGlass(shader, geometry) {
  geometry.computeBoundingBox();
  const {min, max} = geometry.boundingBox;
  shader.uniforms.uLensBounds = {value: [(max.x+min.x)/2, (max.z+min.z)/2, (max.x-min.x)/2, (max.z-min.z)/2]};
  const varying = 'varying float vLensEdge;\n';
  shader.vertexShader = 'uniform vec4 uLensBounds;\n' + varying + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec2 lensUV = (position.xz - uLensBounds.xy) / uLensBounds.zw;
    vLensEdge = smoothstep(.45,1.02,length(lensUV));
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    diffuseColor.rgb *= mix(vec3(.65,.76,.82),vec3(1.02,1.09,1.12),vLensEdge);
  `);
}

export function prepareAsset(THREE, model, contactSource, id, placement, {staged = false, companion = false, patina = true} = {}) {
  const bronzeTone = patina ? 'vec3(.68,.63,.58)' : 'vec3(.53,.47,.42)';
  const enamelTone = patina ? 'vec3(.68,.68,.67)' : 'vec3(.73,.68,.64)';
  const root = new THREE.Group();
  root.name = `day7_${id}`;
  root.position.set(placement?.x ?? location[0], location[1], placement?.z ?? location[2]);
  root.rotation.y = placement ? THREE.MathUtils.degToRad(placement.angle) : yaw;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const dimensions = box.getSize(new THREE.Vector3());
  model.position.y -= box.min.y;
  root.add(model);
  const finishes = new Set();
  let meshes = 0;
  model.traverse(part => {
    if (!part.isMesh) return;
    meshes++;
    part.layers.enable(30);
    part.castShadow = true;
    part.receiveShadow = true;
    const material = part.material;
    if (finishes.has(material)) return;
    finishes.add(material);
    const oxidized = patina && material.name.startsWith('Бронза');
    const recess = /углубления|подложка|сливовое поле/i.test(material.name);
    let tone = oxidized || material.metalness > .6 ? bronzeTone : enamelTone;
    if (companion && !oxidized) tone = 'vec3(.61,.61,.63)';
    if (staged && oxidized) {
      tone = 'vec3(.65,.63,.59)';
      // Exposed bronze catches the same environment as the rim. Recesses keep their darker patina.
      material.metalness = Math.min(.84, material.metalness + (recess ? .04 : .19));
      material.roughness = Math.max(.40, material.roughness - (recess ? 0 : .055));
    }
    if (placement && id === 'honesty' && material.transmission > 0) {
      material.envMapIntensity *= companion ? .60 : .78;
      tone = companion ? 'vec3(.51,.55,.60)' : 'vec3(.57,.60,.64)';
      if (staged) {
        material.clearcoatRoughness = .29;
        material.roughness = .32;
        material.transmission = Math.max(.29, material.transmission);
        tone = companion ? 'vec3(.49,.54,.57)' : 'vec3(.53,.59,.62)';
      }
    }
    if (staged && !oxidized) {
      if (material.name.includes('перламутр')) {
        material.iridescence = .19;
        material.iridescenceThicknessRange = [190, 270];
        material.roughness = .38;
      } else if (/эмаль|Янтарь/.test(material.name)) {
        material.roughness = Math.max(.36, material.roughness - .065);
        material.clearcoat = Math.max(.16, material.clearcoat);
        material.clearcoatRoughness = .30;
      }
    }
    const toolingKey = staged ? finishCasting(id, material, companion) : '';
    material.customProgramCacheKey = () => `day7-ornament-${tone}-${oxidized}-${Boolean(placement)}-${staged}-${companion}-${toolingKey}-${recess}`;
    material.onBeforeCompile = shader => {
      if (oxidized) bronzeSurface(shader, companion, staged, recess);
      if (toolingKey === 'lens') finishGlass(shader, part.geometry);
      else if (toolingKey) applyTooling(shader, tooling[toolingKey]);
      if (staged && !oxidized) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;',
          recess ? 'vec3 totalSpecular = .82 * reflectedLight.directSpecular + .83 * reflectedLight.indirectSpecular;'
            : 'vec3 totalSpecular = .94 * reflectedLight.directSpecular + .89 * reflectedLight.indirectSpecular;'
        );
      }
      const waterReflection = oxidized && placement && !staged ? `
        vec3 waterDirection = normalize((viewMatrix * vec4(.88,.28,-.39,0.0)).xyz);
        float waterFacing = smoothstep(.18,.83,dot(normal,waterDirection));
        float grazing = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),1.5);
        outgoingLight += waterFacing * grazing * vec3(.014,.030,.040);
      ` : '';
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight *= ${tone};
        ${waterReflection}
        #include <opaque_fragment>
      `);
    };
  });
  const contact = contactSource.clone();
  contact.position.set(0, .0017, -.015);
  contact.scale.set(dimensions.x * .54, 1, dimensions.z * .52);
  root.add(contact);
  if (companion) contact.position.set((box.min.x + box.max.x) * .5, .0017, (box.min.z + box.max.z) * .5);
  if (placement?.contacts) {
    for (const [x, z, width, depth] of placement.contacts) {
      const foot = contactSource.clone();
      foot.position.set(x, .0018, z);
      foot.scale.set(width, 1, depth);
      root.add(foot);
    }
  }
  if (staged) addFloorFootprint(THREE, root, model, box);
  // Scale the casting and its contact shadows together, about the point where it rests on the base.
  if (staged && !companion) {
    const scale = id === 'meaning' ? .89 : id === 'justice' ? .93 : 1;
    root.scale.setScalar(scale);
    dimensions.multiplyScalar(scale);
  }
  return {root, dimensions: dimensions.toArray(), meshes};
}
