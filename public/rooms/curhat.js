// Teras rumah malam hari (scene.room = "curhat"). Dua kursi rotan, kopi untuk dua orang, hujan di halaman.
// Hujan turun selama cerita didengarkan, lalu reda begitu Om Sans selesai menanggapi (onStamp).
export const HOST_TURN = 0.38; // Om Sans serong ke arah tamu

export function build(kit) {
  const { THREE, world, M, mat, boxG, cylG, sphG, canvasTex, rnd, PI, HRD_POS, VCHAIR } = kit;
  const group = new THREE.Group();
  group.name = 'Teras curhat';
  group.visible = false;
  world.add(group);

  const EDGE = -3.3; // tepi teras, di belakangnya halaman
  const basic = (opts) => new THREE.MeshBasicMaterial(opts);

  // ---------- halaman malam ----------
  const night = canvasTex(256, 512, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#0d2233'); g.addColorStop(0.6, '#1d4657'); g.addColorStop(1, '#3b6f76');
    x.fillStyle = g; x.fillRect(0, 0, 256, 512);
  });
  M(new THREE.PlaneGeometry(34, 17), basic({ map: night.tex }), 0, 6, -12, group);
  const yard = M(new THREE.PlaneGeometry(34, 10), '#1f4038', 0, -0.16, EDGE - 5, group);
  yard.rotation.x = -PI / 2;

  // bulan dan bintang, terlihat jelas saat hujan reda
  const clear = [];
  const skyMat = (color) => { const m = basic({ color, transparent: true, opacity: 0, depthWrite: false }); clear.push(m); return m; };
  M(new THREE.CircleGeometry(0.62, 32), skyMat('#fff0c9'), -0.35, 7.75, -11.6, group); // pas di atas kartu pada shot 'sky'
  const starM = skyMat('#e6f3ee');
  for (const [x, y, r] of [[-4.2, 5.1, 0.05], [-3.1, 4.3, 0.04], [0.3, 5.2, 0.05], [1.9, 4.6, 0.04], [2.9, 5.1, 0.05], [3.7, 4.2, 0.04], [5.4, 4.9, 0.05], [-2.2, 5.3, 0.04],
    [-1.9, 8.6, 0.05], [-1.5, 6.9, 0.03], [0.9, 8.9, 0.04], [1.7, 7.9, 0.055], [2.3, 6.7, 0.035], [-2.4, 7.6, 0.04], [0.5, 6.4, 0.03], [2.8, 8.7, 0.04], [-0.9, 9.3, 0.04], [1.4, 9.7, 0.05], [-2.1, 9.9, 0.035]])
    M(new THREE.CircleGeometry(r, 8), starM, x, y, -11.5, group);

  // rumah tetangga: siluet atap dan jendela yang masih menyala
  const roofG = new THREE.ConeGeometry(2.5, 1.35, 4);
  for (const [x, z, s, lit] of [[-3.7, -10, 1.05, 0], [1.2, -10.6, 1, 1], [6, -9.6, 1.1, 0]]) {
    M(boxG(3, 2.2, 1.6), '#17343d', x, 0.95 * s, z, group).scale.setScalar(s);
    const roof = M(roofG, '#112a33', x, 2.72 * s, z, group);
    roof.rotation.y = PI / 4; roof.scale.set(s, s, s * 0.7);
    M(boxG(0.55, 0.62, 0.04), basic({ color: lit ? '#ffcf7d' : '#3f6b6d' }), x + 0.5, 1.25 * s, z + 0.9 * s, group);
  }
  // pagar bambu
  for (let i = 0; i < 34; i++) M(cylG(0.055, 0.055, 1.05 + (i % 3) * 0.07, 6), i % 2 ? '#31584b' : '#294c42', -7.5 + i * 0.46, 0.36, -7.2, group);
  M(boxG(16, 0.06, 0.05), '#3d6a58', 0, 0.55, -7.13, group);

  // pohon pisang
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(0.32, 0.7, 0, 1.6); leafShape.quadraticCurveTo(-0.32, 0.7, 0, 0);
  const leafG = new THREE.ShapeGeometry(leafShape, 8);
  const leafM = [0, 1].map((i) => new THREE.MeshLambertMaterial({ color: i ? '#3e7f5e' : '#2f684f', side: THREE.DoubleSide }));
  const leaves = [];
  for (const [x, z, s] of [[-2.7, -5.6, 1.1], [4.9, -5.2, 1.25], [2.2, -6.5, 0.8]]) {
    const tree = new THREE.Group(); tree.position.set(x, -0.15, z); tree.scale.setScalar(s); group.add(tree);
    M(cylG(0.09, 0.14, 1.7, 8), '#4b6d4f', 0, 0.85, 0, tree);
    for (let i = 0; i < 7; i++) {
      const leaf = M(leafG, leafM[i % 2], 0, 1.62, 0.02 * i, tree);
      leaf.rotation.set(-0.25 + (i % 3) * 0.22, 0, -1.5 + i * 0.5);
      leaf.userData.z = leaf.rotation.z;
      leaves.push(leaf);
    }
  }

  // ---------- lantai tegel kunci ----------
  const tile = canvasTex(256, 256, (x) => {
    x.fillStyle = '#b3bfae'; x.fillRect(0, 0, 256, 256);
    const corners = [[0, 0], [256, 0], [0, 256], [256, 256]];
    for (const [color, r] of [['#2f6468', 78], ['#b3bfae', 52]]) {
      x.fillStyle = color;
      for (const [cx, cy] of corners) { x.beginPath(); x.arc(cx, cy, r, 0, PI * 2); x.fill(); }
    }
    x.save(); x.translate(128, 128);
    for (let i = 0; i < 8; i++) {
      x.rotate(PI / 4);
      x.fillStyle = i % 2 ? '#8f5049' : '#2f6468';
      x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(26, -42, 0, -88); x.quadraticCurveTo(-26, -42, 0, 0); x.fill();
    }
    x.fillStyle = '#c79a52'; x.beginPath(); x.arc(0, 0, 15, 0, PI * 2); x.fill();
    x.restore();
    x.strokeStyle = '#8b9c8c'; x.lineWidth = 3; x.strokeRect(0, 0, 256, 256);
  });
  tile.tex.wrapS = tile.tex.wrapT = THREE.RepeatWrapping;
  tile.tex.repeat.set(38, 32);
  const floor = M(new THREE.PlaneGeometry(16, 13.5), new THREE.MeshLambertMaterial({ map: tile.tex, color: '#8fa09b' }), 0, 0, EDGE + 6.75, group);
  floor.rotation.x = -PI / 2;
  M(boxG(16, 0.2, 0.14), '#80948b', 0, -0.09, EDGE - 0.05, group);

  // ---------- tiang, pagar teras, atap ----------
  const wood = '#6d4635', woodDark = '#4e3229';
  for (const x of [-4.9, -1.55, 2.75, 4.35]) {
    M(boxG(0.16, 3.5, 0.16), wood, x, 1.75, EDGE + 0.08, group);
    M(boxG(0.25, 0.22, 0.25), '#80948b', x, 0.11, EDGE + 0.08, group);
  }
  for (const y of [0.24, 0.8]) M(boxG(9.8, 0.08, 0.1), wood, -2.15, y, EDGE + 0.08, group);
  for (let i = 0; i < 27; i++) M(boxG(0.05, 0.52, 0.04), woodDark, -6.9 + i * 0.36, 0.52, EDGE + 0.08, group);
  M(boxG(16, 0.2, 0.18), woodDark, 0, 3.45, EDGE + 0.08, group);
  const ceiling = M(boxG(16, 0.06, 7), '#5b3b30', 0, 3.98, EDGE + 3.4, group);
  ceiling.rotation.x = -0.13;
  for (let i = 0; i < 9; i++) M(boxG(0.09, 0.11, 7), woodDark, -5.6 + i * 1.45, 3.89, EDGE + 3.4, group).rotation.x = -0.13;

  // ---------- kursi rotan ----------
  const weave = canvasTex(64, 64, (x) => {
    x.fillStyle = '#a56f3f'; x.fillRect(0, 0, 64, 64);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const over = (r + c) % 2;
      x.fillStyle = over ? '#d29b5c' : '#bd8348';
      if (over) x.fillRect(c * 16, r * 16 + 3, 16, 10);
      else x.fillRect(c * 16 + 3, r * 16, 10, 16);
    }
  });
  weave.tex.wrapS = weave.tex.wrapT = THREE.RepeatWrapping; weave.tex.repeat.set(8, 3);
  const rattan = new THREE.MeshLambertMaterial({ map: weave.tex, side: THREE.DoubleSide });
  const backG = new THREE.CylinderGeometry(0.52, 0.42, 0.7, 20, 1, true, PI * 0.56, PI * 0.88);
  const rimG = new THREE.TorusGeometry(0.52, 0.035, 8, 24, PI * 0.88);
  const softG = new THREE.PlaneGeometry(1.7, 1.7);
  const softT = canvasTex(64, 64, (x) => {
    const g = x.createRadialGradient(32, 32, 3, 32, 32, 32);
    g.addColorStop(0, '#06181b99'); g.addColorStop(1, '#06181b00');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  });
  const softM = basic({ map: softT.tex, transparent: true, depthWrite: false });
  function ground(x, z, s = 1) {
    const p = M(softG, softM, x, 0.01, z, group);
    p.rotation.x = -PI / 2; p.scale.setScalar(s);
  }
  function chair(x, z, turn, cushion) {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = turn; group.add(c);
    M(cylG(0.42, 0.38, 0.09, 20), rattan, 0, 0.26, 0.02, c);
    M(cylG(0.37, 0.39, 0.06, 20), cushion, 0, 0.325, 0.02, c);
    M(backG, rattan, 0, 0.62, 0.04, c);
    // busur torus (bidang XY) direbahkan supaya mengikuti bibir sandaran di belakang
    const rim = M(rimG, '#8b572f', 0, 0.97, 0.04, c);
    rim.rotation.set(-PI / 2, 0, PI * 0.06);
    for (const [lx, lz] of [[-0.28, -0.24], [0.28, -0.24], [-0.28, 0.27], [0.28, 0.27]]) M(cylG(0.03, 0.025, 0.24, 8), '#8b572f', lx, 0.12, lz, c);
    ground(x, z);
  }
  chair(HRD_POS.x, HRD_POS.z, HOST_TURN, '#a94f45');
  chair(VCHAIR.x, VCHAIR.z, VCHAIR.rot, '#2f6468');

  // ---------- meja kecil: dua kopi tubruk, pisang goreng, radio ----------
  const table = new THREE.Group(); table.position.set(0.83, 0, -0.72); group.add(table);
  M(cylG(0.4, 0.4, 0.05, 24), wood, 0, 0.52, 0, table);
  M(cylG(0.05, 0.05, 0.5, 10), woodDark, 0, 0.26, 0, table);
  M(cylG(0.24, 0.27, 0.04, 18), woodDark, 0, 0.03, 0, table);
  ground(0.83, -0.72, 0.75);
  const glass = new THREE.MeshLambertMaterial({ color: '#d9f0ec', transparent: true, opacity: 0.42, depthWrite: false });
  const steam = [];
  const steamT = canvasTex(32, 32, (x) => {
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, '#ffffffaa'); g.addColorStop(1, '#ffffff00');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  });
  for (const [x, z] of [[-0.2, 0.17], [0.24, 0.12]]) {
    M(cylG(0.075, 0.075, 0.012, 16), '#f1eee0', x, 0.552, z, table);
    M(cylG(0.043, 0.037, 0.09, 12), '#3c211b', x, 0.605, z, table);
    M(cylG(0.049, 0.042, 0.135, 12), glass, x, 0.626, z, table);
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamT.tex, transparent: true, opacity: 0, depthWrite: false }));
      s.userData = { x, z, phase: i / 3 }; table.add(s); steam.push(s);
    }
  }
  M(cylG(0.13, 0.1, 0.022, 18), '#e8eee4', 0.02, 0.557, 0.235, table);
  for (const [x, z, r] of [[-0.035, 0.22, 0.3], [0.05, 0.24, -0.4], [0.01, 0.265, 0.1]]) {
    const b = M(sphG(0.045), '#dc983d', x, 0.59, z, table); b.scale.set(1.5, 0.65, 0.75); b.rotation.y = r;
  }
  const radio = new THREE.Group(); radio.position.set(0.02, 0.66, -0.17); table.add(radio);
  M(boxG(0.34, 0.22, 0.12), '#a94f45', 0, 0, 0, radio);
  M(cylG(0.075, 0.075, 0.012, 18), '#e8d6ad', -0.075, 0, 0.064, radio).rotation.x = PI / 2;
  M(boxG(0.11, 0.045, 0.012), basic({ color: '#ffda8c' }), 0.09, 0.045, 0.063, radio);
  M(cylG(0.018, 0.018, 0.02, 10), '#e8d6ad', 0.09, -0.045, 0.066, radio).rotation.x = PI / 2;
  const antenna = M(cylG(0.005, 0.005, 0.38, 5), '#c4d2cf', 0.2, 0.26, 0, radio); antenna.rotation.z = -0.35;

  // ---------- lampu gantung enamel ----------
  const lamp = new THREE.Group(); lamp.position.set(0.83, 3.72, -1.15); group.add(lamp);
  M(cylG(0.012, 0.012, 0.8, 6), '#1d2b2d', 0, -0.4, 0, lamp);
  M(new THREE.CylinderGeometry(0.07, 0.34, 0.2, 24, 1, true), new THREE.MeshLambertMaterial({ color: '#3f7c78', side: THREE.DoubleSide }), 0, -0.86, 0, lamp);
  M(sphG(0.09), basic({ color: '#fff0bd' }), 0, -0.93, 0, lamp);
  const haloT = canvasTex(64, 64, (x) => {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#ffd98aaa'); g.addColorStop(1, '#ffd98a00');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  });
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloT.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.y = -0.93; halo.scale.setScalar(1.7); lamp.add(halo);
  const lampLight = new THREE.PointLight('#ffc36e', 11, 9, 1.5);
  lampLight.position.set(0.83, 2.65, 0.35); group.add(lampLight);

  // ---------- tanaman dalam kaleng, payung, sandal ----------
  const bushG = new THREE.IcosahedronGeometry(0.17, 0);
  for (const [x, c, s] of [[-3.4, '#a94f45', 1], [-2.45, '#d2a044', 0.85], [0.1, '#e1e5d4', 0.9], [1.95, '#a94f45', 1]]) {
    const pot = new THREE.Group(); pot.position.set(x, 0.84, EDGE + 0.09); pot.scale.setScalar(s); group.add(pot);
    M(cylG(0.13, 0.13, 0.23, 14), c, 0, 0.115, 0, pot);
    for (const [px, py, pz] of [[0, 0.38, 0], [-0.13, 0.3, 0.03], [0.13, 0.31, -0.02]]) M(bushG, mat(px ? '#4c8a62' : '#65a072', true), px, py, pz, pot);
  }
  const umbrella = new THREE.Group(); umbrella.position.set(2.52, 0, EDGE + 0.42); umbrella.rotation.z = -0.17; group.add(umbrella);
  M(new THREE.ConeGeometry(0.13, 0.85, 10), '#d2a044', 0, 0.5, 0, umbrella).rotation.x = PI;
  M(cylG(0.014, 0.014, 0.35, 6), woodDark, 0, 1.06, 0, umbrella);
  for (const x of [3.12, 3.31]) M(boxG(0.13, 0.035, 0.3), '#2f6468', x, 0.02, EDGE + 0.65, group);

  // ---------- hujan ----------
  const DROPS = 300;
  const drops = new Float32Array(DROPS * 6);
  function drop(i, y = 6.2) {
    const x = rnd(-7, 8), z = rnd(-9, EDGE - 0.25);
    drops.set([x, y, z, x - 0.035, y + 0.3, z], i * 6);
  }
  for (let i = 0; i < DROPS; i++) drop(i, rnd(0, 6.2));
  const rainG = new THREE.BufferGeometry();
  const rainPos = new THREE.BufferAttribute(drops, 3).setUsage(THREE.DynamicDrawUsage);
  rainG.setAttribute('position', rainPos);
  const rainM = new THREE.LineBasicMaterial({ color: '#b9dbe0', transparent: true, opacity: 0.55, depthWrite: false });
  const rain = new THREE.LineSegments(rainG, rainM);
  rain.name = 'Hujan'; rain.frustumCulled = false; group.add(rain);

  // ---------- lampion semangat ----------
  // Posisi dihitung dari shot 'sky': x dan y = pecahan setengah layar, supaya selalu tampil di atas kartu.
  const SKY = { p: [0.6, 2.05, -2.6], t: [0.6, 3.7, -7] };
  const eye = new THREE.Vector3(...SKY.p);
  const fwd = new THREE.Vector3(...SKY.t).sub(eye).normalize();
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize();
  const SLOTS = [[-0.24, 0.52], [0.24, 0.5], [-0.7, 0.47], [0.62, 0.53], [0.02, 0.7], [-0.44, 0.69], [0.46, 0.71], [-0.47, 0.35], [0.44, 0.34], [-0.02, 0.34], [-0.86, 0.33]];
  const paperT = canvasTex(64, 96, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 96);
    g.addColorStop(0, '#d9652f'); g.addColorStop(0.55, '#ffab4a'); g.addColorStop(1, '#fff0b0');
    x.fillStyle = g; x.fillRect(0, 0, 64, 96);
    x.fillStyle = '#a94f4555';
    for (let i = 0; i < 4; i++) x.fillRect(i * 16, 0, 1.5, 96);
  });
  const paperM = basic({ map: paperT.tex }), rimM = basic({ color: '#7b3f2b' });
  const paperG = new THREE.CylinderGeometry(0.125, 0.085, 0.24, 14), paperTop = new THREE.SphereGeometry(0.125, 14, 6, 0, PI * 2, 0, PI / 2), ringG = new THREE.CylinderGeometry(0.088, 0.088, 0.018, 14);
  const lanterns = [];
  let flown = 0;
  function launch() { // -> nomor lampion, atau -1 kalau langitnya sudah penuh
    if (flown >= SLOTS.length) return -1;
    let l = lanterns[flown];
    if (!l) {
      const g = new THREE.Group(); group.add(g);
      M(paperG, paperM, 0, 0, 0, g);
      M(paperTop, paperM, 0, 0.12, 0, g).scale.y = 0.45;
      M(ringG, rimM, 0, -0.125, 0, g);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloT.tex, transparent: true, depthWrite: false, opacity: 0.6, blending: THREE.AdditiveBlending }));
      glow.scale.setScalar(0.7); g.add(glow);
      l = lanterns[flown] = { g, age: 0 };
    }
    l.age = 0; l.g.visible = true;
    placeLantern(l, flown, 0);
    return flown++;
  }
  function clearLanterns() { flown = 0; for (const l of lanterns) l.g.visible = false; }
  function placeLantern(l, i, t) {
    const [sx, sy] = SLOTS[i], d = 5 + (i % 3) * 0.25;
    const k = 1 - Math.pow(1 - Math.min(1, l.age / 2.4), 3); // naik cepat dari balik kartu, lalu melayang pelan
    const y = -0.25 + (sy + 0.25) * k + l.age * 0.006;
    l.g.position.copy(eye).addScaledVector(fwd, d).addScaledVector(up, y * 0.43 * d);
    l.g.position.x += (sx * (0.55 + 0.45 * k) + Math.sin(t * 0.9 + i * 1.7) * 0.02) * 0.36 * d;
    l.g.rotation.z = Math.sin(t * 1.1 + i) * 0.06;
  }

  let wet = 1, heard = false, guest = null;
  function onStamp() { heard = true; }
  function update(dt, t, { visitor = null } = {}) {
    if (visitor !== guest) { guest = visitor; heard = false; }
    wet += ((heard ? 0.04 : 1) - wet) * (1 - Math.exp(-dt * (heard ? 0.9 : 0.35)));
    const count = Math.round(DROPS * wet);
    const fall = Math.min(dt, 0.1) * 7.5;
    for (let i = 0; i < count; i++) {
      const y = drops[i * 6 + 1] - fall;
      if (y < -0.15) drop(i, 6.2 + (y % 1));
      else { drops[i * 6 + 1] = y; drops[i * 6 + 4] = y + 0.3; }
    }
    rainPos.needsUpdate = true;
    rainG.setDrawRange(0, count * 2);
    rainM.opacity = 0.2 + wet * 0.35;
    for (const m of clear) m.opacity = (1 - wet) * 0.95;
    lampLight.intensity = 11 + (1 - wet) * 4;
    lamp.rotation.z = Math.sin(t * 0.8) * 0.025 * (0.3 + wet);
    leaves.forEach((l, i) => { l.rotation.z = l.userData.z + Math.sin(t * 1.3 + i) * 0.035 * (0.35 + wet); });
    for (let i = 0; i < flown; i++) { lanterns[i].age += dt; placeLantern(lanterns[i], i, t); }
    for (const s of steam) {
      const k = (t * 0.28 + s.userData.phase) % 1;
      s.position.set(s.userData.x + Math.sin(t + k * 5) * 0.02, 0.7 + k * 0.34, s.userData.z);
      s.scale.setScalar(0.06 + k * 0.13);
      s.material.opacity = Math.sin(k * PI) * 0.32;
    }
  }
  const shots = {
    // setelah jawaban selesai: kamera meluncur ke tepi teras lalu mendongak, di bawah lampu dan di antara dua kursi
    sky: SKY,
    hrd: { p: [0.2, 1.8, 4.1], t: [0.2, 1.0, -0.6] },
    duo: { p: [0.98, 1.9, 4.7], t: [0.98, 1.56, -0.4] },
    room: { p: [0.5, 2.3, 6.3], t: [0.5, 1.15, -1.2] },
  };
  return { group, deskItems: [], update, onStamp, shots, launch, clearLanterns, lanternAt: (i) => lanterns[i].g.position, get wet() { return wet; } };
}
