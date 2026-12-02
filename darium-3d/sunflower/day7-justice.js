export function createShellHalf(source, step) {
  const side = step === 1 ? 'Ближняя' : 'Дальняя';
  const half = source.clone(false);
  const materials = new Map();
  for (const child of source.children.filter(node => node.name.startsWith(side))) {
    const piece = child.clone(true);
    piece.traverse(part => {
      if (!part.isMesh) return;
      // Each half gets its finish once. The glTF shares its materials between both castings.
      if (!materials.has(part.material)) materials.set(part.material, part.material.clone());
      part.material = materials.get(part.material);
    });
    half.add(piece);
  }
  return half;
}

export function createAmberCenter(THREE) {
  const center = new THREE.Group();
  function addSetting(name, profile, material) {
    const points = profile.map(([radius, height]) => new THREE.Vector2(radius, height));
    const geometry = new THREE.LatheGeometry(points, 64);
    const vertices = geometry.attributes.position;
    for (let i=0; i<vertices.count; i++) {
      vertices.setZ(i, vertices.getZ(i)*(1-.26*vertices.getX(i)));
    }
    geometry.computeVertexNormals();
    const piece = new THREE.Mesh(geometry, material);
    piece.name = name;
    piece.scale.set(.146, 1, .084);
    center.add(piece);
  }
  const bronze = new THREE.MeshStandardMaterial({name:'Бронза · гнездо янтаря',
    color:'#826347', metalness:.68, roughness:.45});
  addSetting('Оправа', [[0,.01],[.77,.01],[.97,.026],[1,.039],[.95,.047],[.83,.047],[.80,.041]], bronze);
  const amber = new THREE.MeshPhysicalMaterial({name:'Медовая сердцевина', color:'#cb7d22',
    roughness:.26, metalness:.06, clearcoat:.40, clearcoatRoughness:.23, transmission:.25,
    thickness:.085, ior:1.50, attenuationColor:'#b46b2c', attenuationDistance:.18});
  addSetting('Кабошон', [[.81,.039],[.87,.044],[.84,.055],[.74,.077],[.48,.104],[.24,.116],[0,.120]], amber);
  return center;
}

export function positionShell(THREE, pieces, base) {
  const rotation = THREE.MathUtils.degToRad(base.angle);
  const step = pieces.length;
  const hinge = -.32*pieces[0].root.scale.x;
  const angles = [[0],[-12,17],[-21,28]][step-1];
  for (const [index, degrees] of angles.entries()) {
    const root = pieces[index].root;
    const angle = rotation + THREE.MathUtils.degToRad(degrees);
    root.rotation.y = angle;
    root.position.x = base.x + hinge*(Math.cos(rotation)-Math.cos(angle));
    root.position.z = base.z - hinge*(Math.sin(rotation)-Math.sin(angle));
  }
  if (step === 3) {
    const root = pieces[2].root;
    root.rotation.y = rotation+.055;
    root.position.x = base.x+.133*Math.cos(rotation);
    root.position.z = base.z-.133*Math.sin(rotation);
  }
}
