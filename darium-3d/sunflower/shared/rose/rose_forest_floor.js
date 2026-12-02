export function createForestFloor(THREE, radius, groundY, { bodyIn, bodyOut }) {
  const floor = new THREE.Group();
  floor.name = 'rose_forest_floor_preview';
  floor.position.y = groundY;

  let seed = 512;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const clamp = THREE.MathUtils.clamp;
  const scatter = new THREE.Object3D();
  const color = new THREE.Color();
  const patches = [
    [2.46, .13, .27], [2.84, .32, .22], [2.99, .15, .22],
    [.31, .24, .26], [.48, .09, .23], [.79, .23, .18],
    [3.45, .15, .20], [5.84, .23, .22],
  ];
  const tufts = 96;
  const moss = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshPhysicalMaterial({ roughness: .86, specularIntensity: .16, envMapIntensity: .58 }),
    patches.length * tufts);
  moss.name = 'moss_tufts';
  const leafInterior = new THREE.Color(bodyIn);
  const leafEdge = new THREE.Color(bodyOut);

  const clusters = patches.map(([angle, offset, spread]) => new THREE.Vector3(
    Math.cos(angle) * (radius + offset), Math.sin(angle) * (radius + offset), spread
  ));
  const groundSpan = 2 * (radius + 1.25);
  const contact = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: {
      uClusters: { value: clusters }, uRadius: { value: radius }, uSpan: { value: groundSpan },
      uMoss: { value: leafInterior.clone().lerp(leafEdge, .1).multiplyScalar(.35) },
    },
    vertexShader: `uniform float uSpan; varying vec2 vGround; void main() {
      vGround = vec2(position.x, -position.y) * uSpan;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
    fragmentShader: `
    uniform vec3 uClusters[${clusters.length}], uMoss;
    uniform float uRadius;
    varying vec2 vGround;
    float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
    }
    void main() {
      float grain = noise(vGround * 33.);
      float contour = noise(vGround * 10.) * .32 + grain * .14;
      float coverage = 0.;
      for (int i = 0; i < ${clusters.length}; i++) {
        vec3 cluster = uClusters[i];
        float d = length((vGround - cluster.xy) / vec2(1.48,1.15)) / cluster.z;
        coverage = max(coverage, 1.-smoothstep(.22,1.65,d+contour));
      }
      float edge = smoothstep(uRadius+.035,uRadius+.19,length(vGround));
      vec3 soil = mix(vec3(.002,.004,.006),uMoss,coverage * (.25 + .65 * grain));
      gl_FragColor = vec4(soil, coverage * edge * (.50 + .27 * grain));
      #include <colorspace_fragment>
    }`,
  });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), contact);
  bed.name = 'moss_bed';
  bed.position.y = -.006;
  bed.rotation.x = -Math.PI / 2;
  bed.scale.setScalar(groundSpan);
  floor.add(bed);

  clusters.forEach(({ x, y: z, z: spread }, patch) => {
    for (let i = 0; i < tufts; i++) {
      const direction = random() * Math.PI * 2;
      const d = random() ** .67;
      const mx = x + Math.cos(direction) * d * spread * 1.78;
      const mz = z + Math.sin(direction) * d * spread * 1.34;
      const r = Math.hypot(mx, mz);
      const outside = Math.max(r, radius + .067 + random() * .034) / r;
      const atEdge = THREE.MathUtils.smoothstep(d, .33, 1);
      const nearPlate = 1 - THREE.MathUtils.smoothstep(r, radius + .04, radius + .21);
      const fade = (1 - .77 * atEdge) * (1 - .64 * nearPlate);
      const width = (.018 + .022 * random()) * (.35 + .65 * fade);
      const height = (.014 + .041 * random()) * fade;
      scatter.position.set(mx * outside, height * .17, mz * outside);
      scatter.rotation.set((random() - .5) * .75, direction, (random() - .5) * .75);
      scatter.scale.set(width, height, width * (.62 + random() * .55));
      scatter.updateMatrix();
      const id = patch * tufts + i;
      moss.setMatrixAt(id, scatter.matrix);
      // Keep the untreated leaf hue and let the ground cover read in shadow.
      const shade = random();
      color.copy(leafInterior).lerp(leafEdge, shade * .20)
        .multiplyScalar((.44 + shade * .23) * (.55 + .45 * fade));
      moss.setColorAt(id, color);
    }
  });
  floor.add(moss);

  const leafMaterial = new THREE.MeshPhysicalMaterial({
    side: THREE.DoubleSide, roughness: .68, specularIntensity: .12,
    specularColor: 0xb29068, clearcoat: .028, clearcoatRoughness: .49, envMapIntensity: .46,
    vertexColors: true,
  });
  const leafSpecs = [
    // Ground angle, offset from base, heading, length, width, and tip rise.
    [2.49, .50, 2.16, .48, .27, .120],
    [2.82, .64, .57, .42, .21, .035],
    [2.05, .59, .9, .38, .18, .046],
    [.42, .56, 1.10, .52, .28, .06],
    [.25, .81, -1.26, .36, .18, .044],
    [.92, .42, 2.75, .31, .155, .029],
  ];
  const leafVein = new THREE.Color('#63462b');
  const segments = 22;
  leafSpecs.forEach(([angle, offset, heading, length, width, rise], leafIndex) => {
    const rows = 8;
    const positions = [], colors = [], indices = [];
    const pigment = new THREE.Color(leafIndex % 3 === 0 ? '#52301d' : '#3c291a');
    const phase = random() * 6;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const blade = Math.max(.009, Math.sin(Math.PI * t) ** .82);
      const serration = 1 - .12 * (i % 2);
      for (let j = 0; j <= rows; j++) {
        const v = j / rows * 2 - 1;
        const edge = Math.abs(v);
        const x = width * (.5 * v * blade * serration + .09 * Math.sin(t * 4 + phase) * t);
        const y = .011 + rise * t ** 2.3 + blade * (.026 * (1 - edge) + .02 * v)
          + .013 * blade * edge * Math.sin(t * 13 + v * 2 + phase);
        positions.push(x, y, length * t);

        const vein = Math.abs(Math.sin((t - edge * .12) * 31)) < .22 ? .20 : 0;
        color.copy(pigment).multiplyScalar(clamp(.52 + .62 * random() + .15 * blade, .4, 1.3));
        color.lerp(leafVein, j === rows / 2 ? .45 : vein);
        colors.push(color.r, color.g, color.b);
        if (i < segments && j < rows) {
          const a = i * (rows + 1) + j;
          indices.push(a, a + rows + 1, a + 1, a + 1, a + rows + 1, a + rows + 2);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const leaf = new THREE.Mesh(geometry, leafMaterial);
    leaf.name = 'wet_forest_leaf_' + leafIndex;
    leaf.position.set(Math.cos(angle) * (radius + offset), 0, Math.sin(angle) * (radius + offset));
    leaf.rotation.y = heading;
    floor.add(leaf);
  });
  return floor;
}
