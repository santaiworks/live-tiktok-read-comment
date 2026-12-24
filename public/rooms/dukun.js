// Ruangan dukun (scene.room = "dukun"): dimuat & dibangun cuma kalau skenario memakainya.
// Lampu lilin berkedip, asap dupa, bola kristal, roda zodiak. Dipanggil dari overlay.html lewat build(kit).
export function build(kit) {
  const { THREE, world, desk, M, mat, geo, boxG, cylG, sphG, canvasTex, drawStar, starryTex, WALL_Z, rnd, PI, hrd } = kit;

  function softTex(inner, outer = '#ffffff00', size = 64) {
    return canvasTex(size, size, (x) => {
      const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, inner); g.addColorStop(1, outer);
      x.fillStyle = g; x.fillRect(0, 0, size, size);
    });
  }
  const glowTex = softTex('#ffffffff');
  const smokeTex = canvasTex(64, 64, (x) => { // gumpalan asap lembut (beberapa bulatan)
    for (const [cx, cy, r, a] of [[32, 34, 26, 0.55], [22, 28, 14, 0.35], [42, 26, 15, 0.35], [30, 42, 13, 0.3]]) {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    }
  });
  function glow(color, scale, x, y, z, parent) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex.tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(x, y, z); sp.scale.setScalar(scale); sp.base = scale;
    parent.add(sp);
    return sp;
  }

  let ballCore = null; // bola kristalnya (buat posisi zoom kamera)
  const dukunRoom = new THREE.Group();
  dukunRoom.visible = false;
  world.add(dukunRoom);
  {
    const D = dukunRoom;
    // lantai papan kayu gelap + karpet bundar di bawah meja
    const planks = canvasTex(256, 256, (x) => {
      for (let i = 0; i < 8; i++) {
        x.fillStyle = i % 2 ? '#3a2416' : '#432a1a'; x.fillRect(0, i * 32, 256, 32);
        x.fillStyle = '#24150c'; x.fillRect(0, i * 32, 256, 2); x.fillRect(((i * 97) % 200) + 20, i * 32, 2, 32);
      }
    });
    planks.tex.wrapS = planks.tex.wrapT = THREE.RepeatWrapping; planks.tex.repeat.set(6, 5);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshLambertMaterial({ map: planks.tex }));
    fl.rotation.x = -PI / 2; fl.position.z = 3; D.add(fl);
    const rugT = canvasTex(256, 256, (x) => {
      const rings = ['#3d1a5c', '#d4a017', '#5a2380', '#2a1040', '#d4a017', '#6b2d91', '#3d1a5c'];
      rings.forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(128, 128, 128 - i * 17, 0, PI * 2); x.fill(); });
      x.fillStyle = '#d4a017';
      for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; drawStar(x, 128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100, 7); }
      drawStar(x, 128, 128, 22);
    });
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.7, 40), new THREE.MeshLambertMaterial({ map: rugT.tex }));
    rug.rotation.x = -PI / 2; rug.position.set(0.3, 0.008, 0.35); D.add(rug);

    // dinding batu ungu gelap
    const stone = canvasTex(256, 256, (x) => {
      x.fillStyle = '#2b1a3d'; x.fillRect(0, 0, 256, 256);
      for (let row = 0; row < 8; row++) {
        for (let col = -1; col < 5; col++) {
          const bx = col * 64 + (row % 2) * 32, by = row * 32;
          x.fillStyle = ['#33204a', '#2e1c42', '#382552', '#291838'][(row * 3 + col * 7 + 8) % 4];
          x.fillRect(bx + 2, by + 2, 60, 28);
        }
      }
    });
    stone.tex.wrapS = stone.tex.wrapT = THREE.RepeatWrapping; stone.tex.repeat.set(7, 5);
    const stoneM = new THREE.MeshLambertMaterial({ map: stone.tex });
    M(new THREE.PlaneGeometry(20, 14), stoneM, 0, 7, WALL_Z, D);
    for (const sx of [-1, 1]) { const side = M(new THREE.PlaneGeometry(14, 14), stoneM, sx * 7, 7, 3, D); side.rotation.y = -sx * PI / 2; }

    // tirai beludru di kiri-kanan dinding belakang
    for (const [cx, n] of [[-6.1, 6], [5.4, 5]]) {
      for (let i = 0; i < n; i++) M(cylG(0.13, 0.16, 4.6, 8), mat(i % 2 ? '#6a1b3d' : '#7d2149', true), cx + i * 0.2, 2.3, WALL_Z + 0.2 + (i % 2) * 0.06, D);
      M(boxG(n * 0.2 + 0.3, 0.12, 0.12), '#d4a017', cx + (n - 1) * 0.1, 4.62, WALL_Z + 0.25, D);
    }

    // roda zodiak di belakang kepala dukun (berputar pelan, kayak lingkaran sakti)
    const zod = canvasTex(512, 512, (x) => {
      const C = 256, gold = '#e8b84a';
      x.fillStyle = '#1b1030ee'; x.beginPath(); x.arc(C, C, 250, 0, PI * 2); x.fill();
      x.strokeStyle = gold; x.lineWidth = 6;
      for (const r of [248, 196, 120]) { x.beginPath(); x.arc(C, C, r, 0, PI * 2); x.stroke(); }
      x.lineWidth = 3;
      const glyphs = ['♈', '♉', '♊', '♋', '♌', '♍', '♎', '♏', '♐', '♑', '♒', '♓'];
      x.fillStyle = gold; x.font = '44px "Segoe UI Symbol", "Noto Sans Symbols", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      glyphs.forEach((gl, i) => {
        const a = (i / 12) * PI * 2;
        x.beginPath(); x.moveTo(C + Math.cos(a) * 196, C + Math.sin(a) * 196); x.lineTo(C + Math.cos(a) * 248, C + Math.sin(a) * 248); x.stroke();
        const m = a + PI / 12;
        x.fillText(gl, C + Math.cos(m) * 222, C + Math.sin(m) * 222);
      });
      for (let i = 0; i < 24; i++) { const a = (i / 24) * PI * 2; drawStar(x, C + Math.cos(a) * 158, C + Math.sin(a) * 158, i % 2 ? 6 : 10); }
      x.beginPath(); for (let i = 0; i <= 6; i++) { const a = (i / 6) * PI * 2 - PI / 2; x.lineTo(C + Math.cos(a) * 110, C + Math.sin(a) * 110); } x.stroke();
      drawStar(x, C, C, 60, 0.4);
    });
    const wheel = new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), new THREE.MeshBasicMaterial({ map: zod.tex, transparent: true, color: '#c9b4ff' }));
    wheel.position.set(0, 2.55, WALL_Z + 0.06); D.add(wheel);
    D.userData.wheel = wheel;
    D.userData.wheelGlow = glow('#7b4dff', 2.6, 0, 2.55, WALL_Z + 0.05, D);

    // bintang-bintang emas nempel di dinding (kelap-kelip)
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2 + PI / 2, rr = i % 2 ? 0.045 : 0.1; i ? starShape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : starShape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const starGeo = new THREE.ShapeGeometry(starShape);
    const starMat = new THREE.MeshBasicMaterial({ color: '#ffd166' });
    D.userData.stars = [[-3.9, 3.6], [-2.6, 3.75], [-0.9, 3.85], [1.0, 3.7], [2.9, 3.55], [4.6, 3.7], [-4.8, 2.4], [4.9, 2.5], [1.35, 1.55], [-1.3, 1.45]]
      .map(([sx, sy], i) => { const st = M(starGeo, starMat, sx, sy, WALL_Z + 0.05, D); st.ph = i * 1.7; st.base = 0.8 + (i % 3) * 0.25; return st; });
    // bulan sabit besar
    const moonT = canvasTex(128, 128, (x) => { x.fillStyle = '#ffe9a8'; x.beginPath(); x.arc(64, 64, 56, 0, PI * 2); x.fill(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(88, 50, 50, 0, PI * 2); x.fill(); });
    const moon = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: moonT.tex, transparent: true }));
    moon.position.set(-4.3, 3.0, WALL_Z + 0.05); D.add(moon);
    glow('#ffe9a8', 1.3, -4.3, 3.0, WALL_Z + 0.04, D);

    // rak ramuan (di tempat jendela kantor)
    const shelf = new THREE.Group(); shelf.position.set(1.95, 0, WALL_Z + 0.2); D.add(shelf);
    for (const sy of [1.45, 2.05]) M(boxG(1.5, 0.06, 0.32), '#4a2c1a', 0, sy, 0, shelf);
    const potion = (px, py, color, h = 0.22) => {
      const pm = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.55, transparent: true, opacity: 0.88 });
      M(cylG(0.07, 0.08, h, 10), pm, px, py + h / 2 + 0.03, 0, shelf);
      M(cylG(0.025, 0.03, 0.08, 8), pm, px, py + h + 0.07, 0, shelf);
      M(cylG(0.03, 0.03, 0.03, 8), '#8b5a2b', px, py + h + 0.12, 0, shelf);
    };
    potion(-0.55, 1.48, '#3ee8a0'); potion(-0.3, 1.48, '#ff5fa2', 0.16); potion(0.05, 1.48, '#5fb8ff', 0.26);
    potion(-0.45, 2.08, '#c77dff', 0.18); potion(0.45, 2.08, '#ffd166', 0.2);
    M(sphG(0.11), mat('#e8dcc8', true), 0.15, 2.2, 0, shelf); // toples bulat
    // buku tebal tumpuk
    [['#7b241c', 0.06], ['#1e5631', 0.13], ['#2c3e94', 0.2]].forEach(([c, y]) => M(boxG(0.32, 0.06, 0.22), c, 0.45, 1.48 + y - 0.03, 0, shelf));

    // ---------- lilin (berkedip) ----------
    D.userData.flames = [];
    function candle(x, y, z, h, parent = D) {
      M(cylG(0.035, 0.04, h, 10), '#f3e6c8', x, y + h / 2, z, parent);
      const flame = M(geo('flame', () => new THREE.ConeGeometry(0.022, 0.075, 8)), new THREE.MeshBasicMaterial({ color: '#ffcf6b' }), x, y + h + 0.045, z, parent);
      const gl = glow('#ff9a3c', 0.32, x, y + h + 0.05, z, parent);
      D.userData.flames.push({ flame, gl, ph: Math.random() * 10 });
    }
    // kandil berdiri kiri-kanan ruangan
    for (const [cx, cz] of [[-5.5, -3.2], [5.6, -2.6]]) {
      M(cylG(0.03, 0.05, 1.5, 8), '#b8860b', cx, 0.75, cz, D);
      M(cylG(0.25, 0.25, 0.04, 12), '#b8860b', cx, 0.02, cz, D);
      M(boxG(0.7, 0.04, 0.04), '#b8860b', cx, 1.5, cz, D);
      for (const dx of [-0.32, 0, 0.32]) candle(cx + dx, 1.52, cz, dx ? 0.18 : 0.26);
    }
    candle(1.45, 2.08, WALL_Z + 0.2, 0.16); candle(2.55, 1.48, WALL_Z + 0.2, 0.22);

    // ---------- meja dukun: taplak beludru bintang ----------
    const cloth = starryTex('#2a0f45', '#e8b84a', 128, 10, 7);
    cloth.tex.wrapS = cloth.tex.wrapT = THREE.RepeatWrapping; cloth.tex.repeat.set(3, 1.2);
    const clothM = new THREE.MeshLambertMaterial({ map: cloth.tex });
    M(boxG(2.5, 0.03, 1.08), clothM, 0, 0.845, 0, desk).userData.dukun = true;
    M(boxG(2.5, 0.72, 0.02), clothM, 0, 0.48, 0.545, desk).userData.dukun = true;
    for (const sx of [-1, 1]) M(boxG(0.02, 0.72, 1.06), clothM, sx * 1.25, 0.48, 0, desk).userData.dukun = true;
    M(boxG(2.5, 0.05, 0.03), '#d4a017', 0, 0.13, 0.56, desk).userData.dukun = true; // rumbai emas

    // bola kristal (berdenyut ungu)
    const ball = new THREE.Group(); ball.position.set(0.48, 0.86, 0.12); desk.add(ball); ball.userData.dukun = true;
    M(cylG(0.09, 0.13, 0.07, 14), '#b8860b', 0, 0.035, 0, ball);
    const crystalM = new THREE.MeshLambertMaterial({ color: '#cbb2ff', emissive: '#8a4dff', emissiveIntensity: 0.6, transparent: true, opacity: 0.82 });
    ballCore = M(new THREE.SphereGeometry(0.15, 20, 16), crystalM, 0, 0.21, 0, ball);
    D.userData.crystal = { m: crystalM, gl: glow('#a46bff', 0.7, 0, 0.21, 0, ball), boost: 0 };

    // ---------- kendi dupa di depan dukun (asap ngebul) ----------
    const kendi = new THREE.Group(); kendi.position.set(-0.5, 0.86, 0.22); desk.add(kendi); kendi.userData.dukun = true;
    const prof = [[0, 0], [0.08, 0], [0.12, 0.04], [0.145, 0.1], [0.13, 0.16], [0.08, 0.2], [0.055, 0.23], [0.06, 0.27], [0.075, 0.29]].map(([a, b]) => new THREE.Vector2(a, b));
    M(new THREE.LatheGeometry(prof, 16), mat('#a0522d'), 0, 0, 0, kendi);
    M(new THREE.TorusGeometry(0.135, 0.012, 6, 20), '#d4a017', 0, 0.1, 0, kendi).rotation.x = PI / 2;
    M(cylG(0.11, 0.11, 0.008, 12), '#2b1a12', 0, 0.28, 0, kendi); // abu di mulut kendi
    D.userData.tips = [];
    for (const [ix, rz] of [[-0.025, 0.12], [0.015, -0.05], [0.04, -0.16]]) {
      const st = new THREE.Group(); st.position.set(ix, 0.27, 0); st.rotation.z = rz; kendi.add(st);
      M(cylG(0.005, 0.005, 0.3, 5), '#6b3d1f', 0, 0.15, 0, st);
      M(sphG(0.011), new THREE.MeshBasicMaterial({ color: '#ff5a1f' }), 0, 0.3, 0, st);
      D.userData.tips.push(glow('#ff6a2a', 0.09, 0, 0.3, 0, st));
    }
    // anglo/pedupaan berdiri di lantai, kiri depan meja
    const anglo = new THREE.Group(); anglo.position.set(-1.45, 0, 0.6); D.add(anglo);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2; const leg = M(cylG(0.018, 0.018, 0.75, 5), '#5a3a22', Math.cos(a) * 0.12, 0.37, Math.sin(a) * 0.12, anglo); leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); }
    M(new THREE.SphereGeometry(0.2, 14, 8, 0, PI * 2, PI / 2, PI / 2), mat('#b87333'), 0, 0.92, 0, anglo);
    M(cylG(0.19, 0.19, 0.02, 14), '#3a0d05', 0, 0.9, 0, anglo);
    D.userData.ember = glow('#ff5a1f', 0.55, 0, 0.95, 0, anglo);

    // ---------- asap: partikel sprite (1 tekstur, dipakai ulang) ----------
    D.userData.emitters = [
      { x: -0.5, y: 1.42, z: 0.22, every: 0.16, acc: 0, size: 1 }, // kendi di meja
      { x: -1.45, y: 0.98, z: 0.6, every: 0.22, acc: 0, size: 1.5 }, // anglo di lantai
    ];
    D.userData.smoke = Array.from({ length: 44 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex.tex, color: '#d6c4ff', transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false; D.add(s);
      return { s, life: 0, max: 1, vx: 0, vz: 0, ph: 0, size: 1 };
    });

    // ---------- debu ajaib melayang ----------
    const N = 70, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = rnd(-5, 5); pos[i * 3 + 1] = rnd(0.2, 3.8); pos[i * 3 + 2] = rnd(-3.6, 1.8); }
    const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: '#ffd98a', size: 0.035, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
    D.add(dust);
    D.userData.dust = dust;

    // ---------- lampu: lilin (oranye, dari bawah), kristal (ungu), sorot atas ----------
    const candleLight = new THREE.PointLight('#ff9a3c', 3.2, 7, 1.6); candleLight.position.set(-0.35, 1.2, 0.75); D.add(candleLight);
    const crystalLight = new THREE.PointLight('#a970ff', 2.2, 5, 1.6); crystalLight.position.set(0.48, 1.1, 0.3); D.add(crystalLight);
    const shelfLight = new THREE.PointLight('#ff8c42', 2.5, 6, 1.6); shelfLight.position.set(2.0, 2.0, WALL_Z + 0.8); D.add(shelfLight);
    const spot = new THREE.SpotLight('#ffd9a8', 14, 9, 0.42, 0.7, 1.4); spot.position.set(0, 4.6, 1.6); D.add(spot);
    spot.target.position.set(0, 1.1, -0.6); D.add(spot.target);
    Object.assign(D.userData, { candleLight, crystalLight, shelfLight });
  }
  const deskItems = desk.children.filter((o) => o.userData.dukun);
  const purple = new THREE.Color('#a46bff');

  // asap + kedip lilin + kristal, dipanggil tiap frame (cuma kalau ruangan dukun)
  let energy = 0, glowLevel = 0;
  function onLike() { energy = 1; }
  function updateDukun(dt, t) {
    const U = dukunRoom.userData;
    // lilin berkedip: tiap api beda fase, lampu ikut naik-turun
    const flick = (ph, k = 1) => 0.85 + Math.sin(t * 9 * k + ph) * 0.045 + Math.sin(t * 5.3 * k + ph * 2) * 0.06;
    for (const f of U.flames) { const v = flick(f.ph); f.flame.scale.set(1, v * 1.1, 1); f.gl.scale.setScalar(f.gl.base * v); }
    U.candleLight.intensity = 1.9 * flick(1.3, 0.8);
    U.shelfLight.intensity = 2.5 * flick(4.1, 0.9);
    for (const [i, tp] of U.tips.entries()) tp.scale.setScalar(tp.base * (0.1 + flick(i, 0.7)));
    U.ember.scale.setScalar(U.ember.base * flick(2.2, 0.5));
    // kristal: denyut pelan, makin terang kalau lagi diterawang / hasil keluar
    const cr = U.crystal;
    cr.boost = Math.max(hrd.gag === 'gaze' ? 0.6 : 0, cr.boost - dt * 0.8);
    if (cr.boost < 0.3) { cr.m.emissive.lerp(crystalBase, Math.min(1, dt * 0.8)); cr.gl.material.color.lerp(purple, Math.min(1, dt * 0.8)); }
    energy *= Math.exp(-dt * 1.6);
    glowLevel += (energy - glowLevel) * (1 - Math.exp(-dt * 7));
    const pulse = 0.5 + Math.sin(t * 2.2) * 0.2 + cr.boost + glowLevel * 0.85;
    cr.m.emissiveIntensity = Math.min(1.3,pulse);
    // Saat close-up, sprite aditif memenuhi layar. Redupkan agar wajah tetap terlihat.
    const close = THREE.MathUtils.smoothstep(1.9-kit.camera.position.distanceTo(orbPos),0,1);
    cr.gl.material.opacity = .78 - close*.62;
    cr.gl.scale.setScalar(.53 + Math.min(1.65,pulse) * .44);
    U.crystalLight.intensity = .65 + Math.min(1.9,pulse) * .93;
    U.wheel.rotation.z -= dt * 0.05;
    U.wheelGlow.material.opacity = 0.35 + Math.sin(t * 0.9) * 0.12 + cr.boost * 0.3;
    for (const st of U.stars) st.scale.setScalar(st.base * (0.75 + 0.35 * Math.abs(Math.sin(t * 1.3 + st.ph))));
    // debu ajaib naik pelan, balik ke bawah kalau sudah di atas
    const p = U.dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * 0.08;
      if (y > 3.9) y = 0.2;
      p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * 0.6 + i) * dt * 0.05);
    }
    p.needsUpdate = true;
    // asap dupa
    for (const e of U.emitters) {
      e.acc += dt;
      while (e.acc > e.every) { e.acc -= e.every; puff(e, 1); }
    }
    for (const q of U.smoke) {
      if (!q.s.visible) continue;
      q.life += dt;
      const k = q.life / q.max;
      if (k >= 1) { q.s.visible = false; continue; }
      q.s.position.x += (q.vx + Math.sin(q.life * 2.2 + q.ph) * 0.09) * dt;
      q.s.position.z += q.vz * dt;
      q.s.position.y += (0.34 - k * 0.12) * dt;
      q.s.scale.setScalar((0.1 + k * 0.6) * q.size);
      q.s.material.opacity = (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * 0.33;
      q.s.material.rotation += dt * 0.3;
    }
  }
  // keluarin gumpalan asap dari satu titik (n > 1 = ngebul banyak, buat efek hasil ramalan)
  function puff(e, n, strong = false, tint = '#c9a6ff') {
    for (const q of dukunRoom.userData.smoke) {
      if (!n) break;
      if (q.s.visible) continue;
      n--;
      q.s.visible = true;
      q.s.position.set(e.x + rnd(-0.02, 0.02), e.y, e.z + rnd(-0.02, 0.02));
      q.life = 0; q.max = rnd(2.4, 3.4) * (strong ? 0.8 : 1); q.ph = rnd(0, 6);
      q.vx = strong ? rnd(-0.35, 0.35) : rnd(-0.03, 0.03); q.vz = strong ? rnd(0, 0.3) : rnd(-0.02, 0.04);
      q.size = e.size * (strong ? 1.6 : 1);
      q.s.material.color.set(strong ? tint : '#d6c4ff');
    }
  }

  // warna asap & kristal ikut topik ramalan (tag TOPIK dari AI): jodoh pink, rezeki emas, karier hijau, solusi biru, nasib oranye
  const TOPIC_TINT = { jodoh: '#ff8fc8', rezeki: '#ffd166', karier: '#7ee0a8', khodam: '#c9a6ff', solusi: '#7fd1ff', nasib: '#ffb36b' };
  const crystalBase = dukunRoom.userData.crystal.m.emissive.clone();
  // hasil ramalan keluar: kristal nyala terang + asap ngebul dari kendi
  function topicTint(tags) {
    return TOPIC_TINT[String(tags?.topik || '').toLowerCase()] || '#c9a6ff';
  }
  function onStamp(approved, reason, tags) {
    const tint = topicTint(tags);
    const cr = dukunRoom.userData.crystal;
    cr.boost = 2.2;
    cr.m.emissive.set(tint === '#c9a6ff' ? crystalBase : tint);
    cr.gl.material.color.set(tint === '#c9a6ff' ? '#a46bff' : tint);
    puff({ x: -0.5, y: 1.2, z: 0.22, size: 1 }, 12, true, tint);
    puff({ x: 0.48, y: 1.15, z: 0.12, size: 0.8 }, 8, true, tint);
  }
  // titik tengah bola kristal (koordinat dunia) + shot kamera zoom ke bola, dipakai overlay
  // waktu hasil ramalan dibacakan: foto profil penonton muncul di dalam bola.
  const orbPos = new THREE.Vector3();
  desk.updateMatrixWorld(true);
  ballCore.getWorldPosition(orbPos);
  const o = orbPos.toArray();
  const shots = {
    ball: { p: [o[0] + 0.06, o[1] + 0.2, o[2] + 0.78], t: [o[0], o[1] + 0.01, o[2]] },
    // Sisakan ruang di atas penanya untuk balon, Mbah tetap terlihat di kiri.
    ask: { p: [.91,1.91,3.82], t: [.91,1.8,-.15] },
  };
  return { group: dukunRoom, deskItems, update: updateDukun, onLike, onStamp, topicTint, orb: { pos: orbPos, r: 0.15 }, shots };
}
