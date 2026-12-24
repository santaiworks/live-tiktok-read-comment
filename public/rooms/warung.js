// Ruangan warung (scene.room = "warung"): dimuat & dibangun cuma kalau skenario memakainya.
// Dipanggil dari overlay.html lewat build(kit).
import { makeBlackBag } from './blackBag.js';

export function build(kit) {
  const { THREE, world, desk, M, mat, boxG, cylG, sphG, canvasTex, texPlane, WALL_Z, rnd, PI } = kit;

  // =====================================================================
  //  RUANGAN WARUNG (scene.room = "warung"): warung kelontong 25 jam.
  //  Spanduk, rak sachet renteng, etalase kaca, galon, gas melon, bensin botolan.
  // =====================================================================
  const warungRoom = new THREE.Group();
  warungRoom.visible = false;
  world.add(warungRoom);
  // palet bungkus sachet/jajanan (dipakai ulang biar ringan)
  let displayTotal;
  const SNACK = ['#e63946', '#ffbe0b', '#06d6a0', '#3a86ff', '#fb5607', '#8338ec', '#ff006e', '#2a9d8f', '#f4a261', '#118ab2'];
  {
    const W = warungRoom;
    let seed = 11;
    const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    // lantai keramik putih-abu
    const tiles = canvasTex(128, 128, (x) => {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#e9e6dc' : '#f6f3ea'; x.fillRect(i * 64, j * 64, 64, 64); }
      x.strokeStyle = '#cfcabb'; x.lineWidth = 2; x.strokeRect(0, 0, 128, 128); x.beginPath(); x.moveTo(64, 0); x.lineTo(64, 128); x.moveTo(0, 64); x.lineTo(128, 64); x.stroke();
    });
    // toko: lantai keramik cuma di dalam (z WALL_Z..FRONT_Z), depannya trotoar + jalan aspal
    const FRONT_Z = 1.3, HALF_W = 4.3, SHOP_D = FRONT_Z - WALL_Z;
    tiles.tex.wrapS = tiles.tex.wrapT = THREE.RepeatWrapping; tiles.tex.repeat.set(HALF_W, SHOP_D / 2);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, SHOP_D), new THREE.MeshLambertMaterial({ map: tiles.tex }));
    fl.rotation.x = -PI / 2; fl.position.set(0, 0.01, (WALL_Z + FRONT_Z) / 2); W.add(fl);
    // dinding cat hijau toska + list bawah keramik
    const wallM = mat('#387765');
    M(new THREE.PlaneGeometry(HALF_W * 2, 4.2), wallM, 0, 2.1, WALL_Z, W);
    for (const sx of [-1, 1]) { const side = M(new THREE.PlaneGeometry(SHOP_D, 4.2), wallM, sx * HALF_W, 2.1, (WALL_Z + FRONT_Z) / 2, W); side.rotation.y = -sx * PI / 2; }
    M(boxG(HALF_W * 2, 0.9, 0.03), '#d9d4c5', 0, 0.45, WALL_Z + 0.02, W);

    // ---------- muka toko: tiang, balok atas, tenda terpal belang ----------
    for (const sx of [-1, 1]) M(boxG(0.3, 4.8, 0.3), '#743e29', sx * HALF_W, 2.4, FRONT_Z, W);
    M(boxG(HALF_W * 2 + 0.3, 0.7, 0.3), '#743e29', 0, 4.45, FRONT_Z, W);
    M(new THREE.PlaneGeometry(HALF_W * 2, 0.8), wallM, 0, 4.6, WALL_Z, W); // tembok belakang disambung ke atas
    const awn = canvasTex(256, 32, (x) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#ffecb6' : '#cc4229'; x.fillRect(i * 16, 0, 16, 32); } });
    const awnM = new THREE.MeshLambertMaterial({ map: awn.tex, side: THREE.DoubleSide });
    const awning = M(new THREE.PlaneGeometry(HALF_W * 2 + 0.6, 1.5), awnM, 0, 3.78, FRONT_Z + 0.65, W);
    awning.rotation.x = -PI / 2 + 0.55; // miring ke arah jalan
    const fringe = canvasTex(256, 32, (x) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#ffecb6' : '#cc4229'; x.beginPath(); x.moveTo(i * 16, 0); x.lineTo(i * 16 + 16, 0); x.lineTo(i * 16 + 8, 28); x.fill(); } });
    texPlane(HALF_W * 2 + 0.6, 0.22, fringe, 0, 3.28, FRONT_Z + 1.3, W).material.alphaTest = 0.5; // rumbai tenda

    // ---------- luar: trotoar, jalan aspal bermarka, toko tetangga, lampu jalan, motor parkir ----------
    const paving = canvasTex(64, 64, (x) => { x.fillStyle = '#a7a39a'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#8e8a81'; x.lineWidth = 2; x.strokeRect(1, 1, 62, 62); x.beginPath(); x.moveTo(32, 0); x.lineTo(32, 64); x.stroke(); });
    paving.tex.wrapS = paving.tex.wrapT = THREE.RepeatWrapping; paving.tex.repeat.set(100, 5.5);
    const walk = new THREE.Mesh(new THREE.BoxGeometry(40, 0.14, 2.2), new THREE.MeshLambertMaterial({ map: paving.tex }));
    walk.position.set(0, -0.06, FRONT_Z + 1.1); W.add(walk);
    M(boxG(40, 0.16, 0.18), '#e9e9e9', 0, -0.07, FRONT_Z + 2.25, W); // kanstin
    const road = canvasTex(256, 256, (x) => {
      x.fillStyle = '#3b3f45'; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 400; i++) { x.fillStyle = Math.random() < 0.5 ? '#44484f' : '#33363b'; x.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
      x.fillStyle = '#f2f2f2'; x.fillRect(0, 120, 120, 14); // marka putus-putus
    });
    road.tex.wrapS = road.tex.wrapT = THREE.RepeatWrapping; road.tex.repeat.set(10, 1);
    const rd = new THREE.Mesh(new THREE.PlaneGeometry(40, 8), new THREE.MeshLambertMaterial({ map: road.tex }));
    rd.rotation.x = -PI / 2; rd.position.set(0, 0, FRONT_Z + 2.34 + 4); W.add(rd);
    // toko tetangga kiri-kanan (kotak + jendela/rolling door)
    for (const [sx, c, door] of [[-1, '#f3d9a4', '#8d99ae'], [1, '#f6c1c1', '#5c677d']]) {
      const cx = sx * (HALF_W + 2.75);
      M(boxG(5.2, 4.6, SHOP_D + 0.4), c, cx, 2.3, (WALL_Z + FRONT_Z) / 2 - 0.2, W);
      M(boxG(3.6, 2.6, 0.04), door, cx, 1.3, FRONT_Z + 0.03, W); // rolling door
      for (let k = 0; k < 8; k++) M(boxG(3.6, 0.02, 0.05), '#c7cdd6', cx, 0.2 + k * 0.32, FRONT_Z + 0.06, W);
      M(boxG(4.4, 0.55, 0.06), sx < 0 ? '#2a9d8f' : '#e76f51', cx, 3.4, FRONT_Z + 0.04, W); // papan nama
    }
    // awan lucu: gumpalan bola putih, geser pelan ke kanan (balik lagi dari kiri)
    const cloudM = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#dfeefa' });
    const puffG = new THREE.SphereGeometry(1, 12, 10);
    W.userData.clouds = [];
    for (const [cx, cy, cz, s] of [[-4.5, 7.4, -2.5, 1.0], [-0.8, 8.0, -4, 1.3], [3.0, 7.2, -2.5, 0.9], [6.8, 7.8, -4, 1.2], [-8.5, 7.6, -3.5, 1.1]]) {
      const c = new THREE.Group(); c.position.set(cx, cy, cz); c.scale.setScalar(s); W.add(c);
      for (const [px, py, pr] of [[0, 0, 0.75], [-0.8, -0.2, 0.55], [0.8, -0.15, 0.6], [0.35, 0.4, 0.55], [-0.4, 0.3, 0.5]]) {
        const p = new THREE.Mesh(puffG, cloudM); p.position.set(px, py, 0); p.scale.set(pr, pr * 0.85, pr * 0.7); c.add(p);
      }
      W.userData.clouds.push(c);
    }

    // lampu jalan di trotoar kiri
    const lamp = new THREE.Group(); lamp.position.set(-4.9, 0, FRONT_Z + 1.9); W.add(lamp);
    M(cylG(0.06, 0.08, 4.6, 8), '#5b6470', 0, 2.3, 0, lamp);
    M(boxG(1.0, 0.06, 0.08), '#5b6470', 0.45, 4.55, 0, lamp);
    M(boxG(0.36, 0.1, 0.2), '#3d434b', 0.9, 4.48, 0, lamp);
    M(boxG(0.3, 0.03, 0.16), new THREE.MeshBasicMaterial({ color: '#fff6cf' }), 0.9, 4.42, 0, lamp);
    // motor parkir di luar jalur pulang
    const moto = new THREE.Group(); moto.position.set(-3.7, 0.01, FRONT_Z + 0.75); moto.rotation.y = 0.6; W.add(moto);
    for (const wx of [-0.55, 0.55]) { const wh = M(new THREE.TorusGeometry(0.22, 0.07, 6, 14), '#1b1b1f', wx, 0.29, 0, moto); wh.rotation.y = 0; }
    M(boxG(0.9, 0.28, 0.3), '#d62828', 0, 0.55, 0, moto); // bodi
    M(boxG(0.55, 0.1, 0.28), '#222', -0.15, 0.74, 0, moto); // jok
    M(boxG(0.1, 0.55, 0.2), '#d62828', 0.48, 0.75, 0, moto); // batang depan
    M(boxG(0.06, 0.06, 0.6), '#333', 0.5, 1.05, 0, moto); // setang
    M(sphG(0.08), '#fff6cf', 0.56, 0.92, 0, moto); // lampu depan

    // Papan enamel dan lis kayu. Label dicetak sekali ke tekstur saat ruangan dibuat.
    const cream = '#fff0c2', pine = '#103f36', red = '#c33622', wood = '#87442b';
    function label(ctx, text, x, y, size, color, width) {
      ctx.fillStyle = color;
      ctx.font = '900 ' + size + 'px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y, width);
    }
    M(boxG(HALF_W * 2, 0.12, SHOP_D), '#d5a769', 0, 4.14, (WALL_Z + FRONT_Z) / 2, W);
    const bulb = new THREE.MeshBasicMaterial({ color: '#fff2ae' });
    for (const sx of [-1, 1]) {
      const px = sx * 1.43;
      M(cylG(0.014, 0.014, 0.88, 6), pine, px, 3.68, -0.42, W);
      M(cylG(0.07, 0.26, 0.18, 20), red, px, 3.16, -0.42, W);
      M(cylG(0.26, 0.26, 0.03, 20), cream, px, 3.07, -0.42, W);
      M(sphG(0.095), bulb, px, 3.04, -0.42, W);
    }
    // Bayangan kontak statis, tanpa shadow map tambahan.
    const shade = canvasTex(128, 128, x => {
      const gradient = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, '#351b10a6');
      gradient.addColorStop(1, '#351b1000');
      x.fillStyle = gradient; x.fillRect(0, 0, 128, 128);
    });
    const shadow = new THREE.MeshBasicMaterial({ map: shade.tex, transparent: true, depthWrite: false });
    M(new THREE.PlaneGeometry(3.8, 2.1), shadow, 0, 0.015, 0, W).rotation.x = -PI / 2;
    const banner = canvasTex(1280, 352, x => {
      x.fillStyle = cream; x.fillRect(0, 0, 1280, 352);
      x.strokeStyle = red; x.lineWidth = 10;
      x.beginPath(); x.roundRect(18, 18, 1244, 316, 40); x.stroke();
      label(x, 'WARUNG SANTAI', 640, 135, 166, pine, 1140);
      x.fillStyle = red; x.fillRect(24, 232, 1232, 64);
      label(x, '★    BUKA 25 JAM    •    MANG USEP    ★', 640, 261, 52, cream, 1160);
    });
    M(boxG(3.54, 1.02, 0.14), wood, 0, 2.96, -2.95, W);
    texPlane(3.46, 0.95, banner, 0, 2.96, -2.87, W);
    for (const sx of [-1, 1]) {
      M(boxG(0.08, 1.3, 0.08), wood, sx * 1.42, 3.96, -2.96, W);
      M(boxG(0.12, 4, 0.12), wood, sx * 1.83, 2, WALL_Z + 0.1, W);
    }
    // Produk berulang berbagi geometri dan material, termasuk di etalase.
    const packs = ['Mie', 'Susu', 'Teh', 'Kopi', 'Roti', 'Sari'].map((name, i) => {
      const t = canvasTex(128, 160, x => {
        const color = [red, '#2374ad', '#44884b', '#532d23', '#e47b22', '#ac3750'][i];
        x.fillStyle = color; x.fillRect(0, 0, 128, 160);
        x.fillStyle = '#ffce57'; x.fillRect(0, 10, 128, 10); x.fillRect(0, 140, 128, 10);
        x.fillStyle = cream; x.beginPath(); x.ellipse(64, 70, 60, 35, -0.12, 0, 2 * PI); x.fill();
        label(x, name, 64, 68, 42, color, 102);
        label(x, '★ ★ ★', 64, 121, 20, cream, 88);
      });
      return new THREE.MeshLambertMaterial({ map: t.tex });
    });
    const packG = boxG(0.21, 0.27, 0.12);
    // Rak di belakang kasir memberi kedalaman di antara dua lemari.
    M(boxG(1.85, 2.35, 0.12), '#46291e', -0.64, 1.18, -3.85, W);
    for (const [row, y] of [1.02, 1.46, 1.9].entries()) {
      M(boxG(1.88, 0.07, 0.42), wood, -0.64, y, -3.61, W);
      for (let i = 0; i < 8; i++) M(packG, packs[(row * 2 + (i >> 1)) % 6], -1.43 + i * 0.225, y + 0.17, -3.57, W);
    }

    // ---------- rak belakang penuh barang ----------
    function shelfUnit(cx, w) {
      const g = new THREE.Group(); g.position.set(cx, 0, WALL_Z + 0.3); W.add(g);
      for (const sy of [0.05, 0.6, 1.15, 1.7, 2.25]) M(boxG(w, 0.04, 0.45), '#995536', 0, sy, 0, g);
      for (const sx of [-w / 2, w / 2]) M(boxG(0.04, 2.3, 0.45), '#583321', sx, 1.15, 0, g);
      for (const sy of [0.07, 0.62, 1.17, 1.72]) {
        let px = -w / 2 + 0.08;
        while (px < w / 2 - 0.12) {
          const bw = 0.1 + r() * 0.14, bh = 0.18 + r() * 0.26;
          if (r() < 0.35) M(cylG(bw * 0.4, bw * 0.4, bh, 8), SNACK[(r() * 10) | 0], px + bw / 2, sy + bh / 2 + 0.02, 0.05, g); // botol/kaleng
          else M(boxG(bw, bh, 0.22), SNACK[(r() * 10) | 0], px + bw / 2, sy + bh / 2 + 0.02, 0.05, g); // dus
          px += bw + 0.02;
        }
      }
    }
    shelfUnit(-2.75, 1.7);
    shelfUnit(2.65, 1.5);

    // ---------- sachet renteng gantung (kopi, sampo, deterjen) ----------
    const strips = ['#5a3a22', '#1d3557', '#e63946', '#ffbe0b', '#06d6a0', '#3a86ff', '#ff006e', '#6d4c41'].map((c, i) => canvasTex(32, 192, (x) => {
      for (let k = 0; k < 6; k++) {
        x.fillStyle = c; x.fillRect(2, k * 32 + 2, 28, 28);
        x.fillStyle = '#ffffffaa'; x.fillRect(6, k * 32 + 10, 20, 6);
        x.fillStyle = i % 2 ? '#ffd166' : '#ffffff'; x.beginPath(); x.arc(16, k * 32 + 23, 4, 0, PI * 2); x.fill();
      }
    }));
    const hangM = strips.map((t) => new THREE.MeshLambertMaterial({ map: t.tex, side: THREE.DoubleSide, transparent: true }));
    const stripGeo = new THREE.PlaneGeometry(0.16, 0.96);
    W.userData.strips = [];
    for (const [x0, x1, z] of [[-2.5, -1.6, -1.7], [1.7, 2.6, -1.7]]) {
      M(cylG(0.015, 0.015, x1 - x0 + 0.2, 6), '#9aa3ad', (x0 + x1) / 2, 2.62, z, W).rotation.z = PI / 2;
      for (let i = 0, px = x0; px <= x1 + 0.001; i++, px += 0.18) {
        const s = M(stripGeo, hangM[(i * 3 + (x0 < 0 ? 0 : 1)) % hangM.length], px, 2.12, z + (i % 2) * 0.04, W);
        s.userData.sway = r() * 6;
        W.userData.strips.push(s);
      }
    }

    // ---------- kulkas minuman (pintu kaca, nyala) ----------
    const fridge = new THREE.Group(); fridge.position.set(1.0, 0, WALL_Z + 0.45); W.add(fridge);
    M(boxG(0.95, 2.0, 0.7), '#e8edf3', 0, 1.0, 0, fridge);
    M(boxG(0.95, 0.3, 0.71), '#d62828', 0, 1.88, 0, fridge);
    const drinks = canvasTex(512, 112, x => {
      x.fillStyle = red; x.fillRect(0, 0, 512, 112);
      label(x, 'ES DINGIN', 256, 53, 78, cream, 476);
    });
    texPlane(0.94, 0.26, drinks, 0, 1.88, 0.36, fridge);
    M(boxG(0.8, 1.45, 0.02), new THREE.MeshBasicMaterial({ color: '#dff3ff' }), 0, 0.92, 0.34, fridge);
    [0.3, 0.75, 1.2].forEach((sy, row) => { for (let i = 0; i < 5; i++) M(cylG(0.045, 0.045, 0.26, 8), SNACK[(i * 3 + row * 4) % 10], -0.3 + i * 0.15, sy + 0.13, 0.37, fridge); });
    M(boxG(0.82, 1.48, 0.01), new THREE.MeshLambertMaterial({ color: '#cfefff', transparent: true, opacity: 0.25 }), 0, 0.92, 0.37, fridge);

    // ---------- galon + gas melon di kanan, bensin botolan & karung beras di kiri ----------
    const galonM = new THREE.MeshLambertMaterial({ color: '#7ec8f0', transparent: true, opacity: 0.8 });
    for (const [gx, gz, gy] of [[3.0, -1.6, 0], [3.45, -1.75, 0], [3.2, -1.65, 0.5]]) {
      M(cylG(0.17, 0.17, 0.48, 12), galonM, gx, gy + 0.24, gz, W);
      M(cylG(0.06, 0.06, 0.06, 8), '#1e6fd9', gx, gy + 0.51, gz, W);
    }
    for (const [gx, gz] of [[2.35, -1.3], [2.65, -1.05], [2.3, -0.85]]) { // tabung gas 3 kg hijau
      M(cylG(0.15, 0.15, 0.36, 12), '#3fae49', gx, 0.22, gz, W);
      M(sphG(0.15), '#3fae49', gx, 0.4, gz, W).scale.y = 0.5;
      M(cylG(0.04, 0.04, 0.08, 8), '#cccccc', gx, 0.5, gz, W);
      M(cylG(0.12, 0.13, 0.06, 12), '#2f8a38', gx, 0.03, gz, W);
    }
    const bensinRack = new THREE.Group(); bensinRack.position.set(-2.6, 0, -1.2); bensinRack.rotation.y = 0.35; W.add(bensinRack);
    for (const sy of [0.45, 0.85]) M(boxG(0.8, 0.03, 0.25), '#6d4c41', 0, sy, 0, bensinRack);
    for (const sx of [-0.4, 0.4]) M(boxG(0.03, 0.9, 0.25), '#5d4037', sx, 0.45, 0, bensinRack);
    const fuel = new THREE.MeshLambertMaterial({ color: '#ffc300', emissive: '#7a5600', transparent: true, opacity: 0.85 });
    for (const sy of [0.47, 0.87]) for (let i = 0; i < 4; i++) {
      M(cylG(0.05, 0.05, 0.22, 8), fuel, -0.27 + i * 0.18, sy + 0.12, 0, bensinRack);
      M(cylG(0.02, 0.025, 0.06, 6), fuel, -0.27 + i * 0.18, sy + 0.26, 0, bensinRack);
    }
    const fuelSign = canvasTex(160, 48, (x) => { x.fillStyle = '#d62828'; x.fillRect(0, 0, 160, 48); x.fillStyle = '#fff'; x.font = '900 28px Segoe UI, sans-serif'; x.textAlign = 'center'; x.fillText('BENSIN', 80, 34); });
    texPlane(0.6, 0.18, fuelSign, 0, 1.1, 0.01, bensinRack);
    for (const [kx, kz, ky, rot] of [[-3.4, -0.9, 0, 0.2], [-3.75, -1.3, 0, -0.1], [-3.55, -1.1, 0.42, 0.4]]) { // karung beras
      const k = M(new THREE.SphereGeometry(0.3, 10, 8), mat('#efe9d8'), kx, ky + 0.25, kz, W);
      k.scale.set(1.05, 0.75, 0.8); k.rotation.y = rot;
      M(boxG(0.3, 0.12, 0.01), '#2a9d8f', kx, ky + 0.3, kz + 0.24, W).rotation.y = rot;
    }

    // ---------- kipas angin dinding (muter) ----------
    const fan = new THREE.Group(); fan.position.set(-2.2, 2.9, WALL_Z + 0.25); W.add(fan);
    M(cylG(0.08, 0.1, 0.12, 10), '#e8e8e8', 0, 0, -0.08, fan).rotation.x = PI / 2;
    const blades = new THREE.Group(); blades.position.z = 0.02; fan.add(blades);
    for (let i = 0; i < 3; i++) { const p = new THREE.Group(); p.rotation.z = (i / 3) * PI * 2; blades.add(p); M(boxG(0.09, 0.32, 0.01), '#7ec8f0', 0, 0.16, 0, p); }
    M(new THREE.TorusGeometry(0.36, 0.01, 4, 24), '#cccccc', 0, 0, 0.04, fan);
    W.userData.blades = blades;

    // Papan dagangan pada dinding yang terlihat dari samping kasir.
    const menu = canvasTex(512, 620, x => {
      x.fillStyle = cream; x.fillRect(0, 0, 512, 620);
      x.fillStyle = red; x.fillRect(0, 0, 512, 130);
      label(x, 'SEDIA', 256, 64, 90, cream, 450);
      ['KOPI SEDUH', 'MI INSTAN', 'GAS • GALON', 'PULSA'].forEach((item,i) => {
        label(x,item,256,206+i*110,63,pine,450);
      });
    });
    const poster = texPlane(1.24,1.5,menu,HALF_W-.02,2.18,-1.4,W);
    poster.rotation.y = -PI/2;

    // ---------- etalase kaca (menutup meja) ----------
    const glassM = new THREE.MeshLambertMaterial({ color: '#d7f0ff', transparent: true, opacity: 0.12, depthWrite: false });
    const alu = pine;
    const front = [];
    front.push(M(boxG(2.5, 0.74, 0.02), '#613822', 0, 0.42, 0.47, desk)); // dinding belakang isi etalase
    for (let i = 0; i < 16; i++) { // jajanan & rokok dalam etalase (dua baris)
      const row = i < 8 ? 0 : 1, col = i % 8;
      front.push(M(packG, packs[(row * 3 + (col >> 1)) % 6], -1.02 + col * 0.29, 0.23 + row * 0.34, 0.515, desk));
    }
    front.push(M(boxG(2.5, 0.74, 0.01), glassM, 0, 0.42, 0.58, desk));
    front.push(M(boxG(2.54, 0.04, 0.16), alu, 0, 0.81, 0.52, desk));
    front.push(M(boxG(2.54, 0.05, 0.16), alu, 0, 0.04, 0.52, desk));
    front.push(M(boxG(2.5, 0.035, 0.14), wood, 0, 0.405, 0.53, desk));
    for (const sx of [-1.26, 0, 1.26]) front.push(M(boxG(0.03, 0.76, 0.03), alu, sx, 0.42, 0.585, desk));
    for (const [tx, c] of [[0.69, '#f4d35e'], [0.95, '#f95738']]) { // toples kerupuk
      const tp = new THREE.Group(); tp.position.set(tx, 0.83, 0.25); desk.add(tp); front.push(tp);
      M(cylG(0.1, 0.1, 0.24, 12), glassM, 0, 0.12, 0, tp);
      M(cylG(0.085, 0.085, 0.17, 10), c, 0, 0.09, 0, tp);
      M(cylG(0.105, 0.105, 0.04, 12), '#d62828', 0, 0.26, 0, tp);
    }
    // Mesin kasir: tombol menghadap Mang Usep, layar harga menghadap pembeli.
    const register = new THREE.Group();
    register.name = 'Mesin kasir';
    register.position.set(-0.67, 0.83, -0.205);
    register.rotation.y = -0.22;
    desk.add(register); front.push(register);
    const ink = '#212c35';
    M(boxG(.61,.13,.47), ink, 0,.065,0,register);
    M(boxG(.55,.086,.018), '#495867', 0,.068,.24,register);
    M(boxG(.19,.021,.027), cream, 0,.075,.256,register);
    M(boxG(.57,.085,.43), '#e5dbc2', 0,.17,0,register);
    const keys = canvasTex(320,160,x => {
      x.fillStyle = ink; x.fillRect(0,0,320,160);
      for (let row=0;row<4;row++) for (let col=0;col<8;col++) {
        x.fillStyle = col === 0 ? red : col === 1 ? '#5fb99a' : cream;
        x.fillRect(col*40+4,row*40+4,32,32);
      }
    });
    texPlane(.47,.22,keys,0,.214,-.07,register).rotation.x = -PI/2;
    M(boxG(.064,.18,.064), ink, 0,.29,.13,register);
    M(boxG(.56,.225,.085), ink, 0,.445,.13,register);
    const display = canvasTex(512,180,null);
    const screen = texPlane(.515,.176,display,0,.445,.174,register);
    screen.material.emissiveMap = display.tex;
    screen.material.emissive.setHex(0x666666);
    displayTotal = (text, color = '#a5ffac') => {
      display.ctx.fillStyle = '#052a26';
      display.ctx.fillRect(0,0,512,180);
      label(display.ctx,text,256,88,110,color,484);
      display.tex.needsUpdate = true;
    };
    displayTotal('BUKA');
    // Ilustrasi QRIS untuk adegan live. Motif dekoratif tanpa data transaksi.
    const qr = new THREE.Group();
    qr.name = 'QRIS Demo';
    qr.position.set(-.33,.83,.35);
    qr.rotation.y = -.39;
    desk.add(qr); front.push(qr);
    M(boxG(.42,.032,.18),red,0,.016,0,qr);
    const board = new THREE.Group(); qr.add(board);
    board.position.y = .314; board.rotation.x = -.11;
    M(boxG(.395,.59,.034),cream,0,0,0,board);
    const print = canvasTex(320,480,x => {
      x.fillStyle = '#fff'; x.fillRect(0,0,320,480);
      x.fillStyle = red; x.fillRect(0,0,320,14); x.fillRect(0,407,320,73);
      label(x,'QRIS',160,58,76,ink,258);
      label(x,'WARUNG SANTAI',160,115,27,ink,290);
      label(x,'DEMO',160,440,46,'#fff',262);
      x.fillStyle = ink;
      for (let j=0;j<25;j++) for (let i=0;i<25;i++) {
        const corner = (i<8 && j<8) || (i>16 && j<8) || (i<8 && j>16);
        if (!corner && (i*13+j*7+i*j*5)%17<8) x.fillRect(35+i*10,143+j*10,10,10);
      }
      for (const [a,b] of [[35,143],[215,143],[35,323]]) {
        x.fillStyle=ink; x.fillRect(a,b,70,70);
        x.fillStyle='#fff'; x.fillRect(a+10,b+10,50,50);
        x.fillStyle=ink; x.fillRect(a+20,b+20,30,30);
      }
    });
    texPlane(.38,.57,print,0,0,.018,board);
    const packedBag = makeBlackBag();
    packedBag.position.set(.38, .83, -.25);
    packedBag.scale.setScalar(.8);
    packedBag.rotation.y = .27;
    desk.add(packedBag);
    front.push(packedBag);

    // Stok kresek kosong digantung pada kait di sisi depan etalase,
    // dengan pegangan tetap terbuka agar mudah diambil oleh penjaga warung.
    const bagStock = new THREE.Group();
    bagStock.name = 'Stok kresek hitam gantung';
    bagStock.position.set(-1.02, .79, .64);
    M(boxG(.13, .035, .10), '#b4b9b4', 0, .005, -.06, bagStock);
    const hook = M(new THREE.TorusGeometry(.042, .009, 6, 12, PI * 1.5),
      '#b4b9b4', 0, -.025, .005, bagStock);
    hook.rotation.y = PI / 2;
    for (let i = 0; i < 4; i++) {
      const emptyBag = makeBlackBag();
      const size = .96 + i * .025;
      emptyBag.scale.set(size, size, .12);
      emptyBag.position.set(.025 + i * .009, -.405 * size, .025 + i * .018);
      emptyBag.rotation.z = (i - 1.5) * .045;
      bagStock.add(emptyBag);
    }
    desk.add(bagStock);
    front.push(bagStock);
    for (const o of front) o.userData.warung = true;

    // ---------- lampu neon putih (sesekali kedip) ----------
    const tubeM = new THREE.MeshBasicMaterial({ color: '#f4fbff' });
    for (const tx of [-1.6, 1.6]) M(cylG(0.03, 0.03, 1.4, 8), tubeM, tx, 3.95, -1.2, W).rotation.z = PI / 2;
    const neon = new THREE.PointLight('#f2f8ff', 6, 10, 1.4); neon.position.set(0, 3.6, 0.4); W.add(neon);
    const fillL = new THREE.PointLight('#fff3d6', 2.5, 7, 1.5); fillL.position.set(0, 2.2, 2.2); W.add(fillL);
    Object.assign(W.userData, { neon, tubeM, flickerAt: 0, flickEnd: 0 });
  }
  const deskWarung = desk.children.filter((o) => o.userData.warung);
  const deskItems = deskWarung;

  // ---------- efek "cek rak" (kayak bola kristal di ruangan dukun) ----------
  // ADA: barang dagangan nongol dari etalase, muter melayang + koin muncrat + cahaya kuning.
  // HABIS: kardus kosong jatuh goyang + debu ngebul. Semua dibangun sekali lalu dipakai ulang.
  const fx = new THREE.Group(); fx.position.set(0.45, 0.86, 0.35); desk.add(fx);
  // tiap barang punya pola kata kunci: barang yang nongol = yang dipesan penonton
  const goods = [];
  const good = (re, build) => { const g = new THREE.Group(); g.visible = false; g.userData.re = re; build(g); fx.add(g); goods.push(g); };
  good(/\b(indo)?mie?\b|mi ?instan|sarimi|supermi|mie?\s?goreng|mie?\s?rebus/i, (g) => { // mi instan
    M(boxG(0.3, 0.05, 0.2), '#ffd60a', 0, 0, 0, g);
    M(boxG(0.22, 0.052, 0.08), '#e63946', 0, 0, 0.02, g);
  });
  good(/\bgas\b|elpiji|lpg|melon/i, (g) => { // gas melon
    M(cylG(0.1, 0.1, 0.18, 16), '#3fa34d', 0, 0, 0, g);
    M(sphG(0.1), '#3fa34d', 0, 0.08, 0, g).scale.set(1, 0.45, 1);
    M(cylG(0.03, 0.03, 0.06, 8), '#9aa4ad', 0, 0.14, 0, g);
    M(cylG(0.1, 0.1, 0.02, 16), '#2d7a38', 0, -0.09, 0, g);
  });
  good(/galon|aqua|air (putih|mineral|minum)/i, (g) => { // galon
    M(cylG(0.11, 0.11, 0.3, 16), new THREE.MeshLambertMaterial({ color: '#7cc6ff', transparent: true, opacity: 0.75 }), 0, 0, 0, g);
    M(cylG(0.05, 0.11, 0.06, 16), '#7cc6ff', 0, 0.18, 0, g);
    M(cylG(0.04, 0.04, 0.04, 10), '#1d4ed8', 0, 0.23, 0, g);
  });
  good(/kopi|sachet|renteng|good ?day|kapal ?api|torabika|luwak/i, (g) => { // kopi sachet renteng
    for (let i = 0; i < 4; i++) M(boxG(0.08, 0.12, 0.01), i % 2 ? '#6b3f23' : '#8a5a36', -0.13 + i * 0.087, -i * 0.012, 0, g);
  });
  good(/\bteh\b|\bes\b|minum|jus|sirup|susu|soda|cola|pop ?ice/i, (g) => { // es teh plastik + sedotan
    M(cylG(0.07, 0.05, 0.18, 12), new THREE.MeshLambertMaterial({ color: '#c97b2a', transparent: true, opacity: 0.85 }), 0, 0, 0, g);
    M(cylG(0.008, 0.008, 0.16, 6), '#e63946', 0.02, 0.12, 0, g).rotation.z = 0.2;
  });
  good(/bensin|pertalite|pertamax|bbm|motor (saya )?mogok/i, (g) => { // bensin botolan
    const fm = new THREE.MeshLambertMaterial({ color: '#ffc300', emissive: '#7a5600', transparent: true, opacity: 0.85 });
    M(cylG(0.07, 0.07, 0.26, 12), fm, 0, 0, 0, g);
    M(cylG(0.03, 0.06, 0.07, 10), fm, 0, 0.16, 0, g);
    M(cylG(0.032, 0.032, 0.03, 8), '#d62828', 0, 0.21, 0, g);
  });
  // barang lain (nggak ada modelnya): kantong kresek hitam + label nama barang yang dipesan
  const kresekLabel = canvasTex(256, 96, null);
  const kresek = new THREE.Group(); kresek.visible = false; fx.add(kresek);
  {
    const bag = makeBlackBag();
    bag.position.y = -.145;
    kresek.add(bag);
    M(new THREE.PlaneGeometry(0.22, 0.085), new THREE.MeshBasicMaterial({ map: kresekLabel.tex, transparent: true }), 0, -.015, .128, kresek);
  }
  // ambil nama barang dari komen: buang kata pengantar ("mang beli ... dong")
  const FILLER = /\b(mang|kang|a|bang|kak|pak|mas|beli|mau|pesan|pesen|minta|ada|nggak|gak|ga|ngga|dong|ya|yah|sih|deh|nih|satu|dua|tiga|sama|yang|buat|aku|saya|gue|gw|tolong|sekalian|please|plis)\b|[!?.,]/gi;
  function itemName(reason) {
    if (/n?gutang|kasbon|bon dulu/i.test(reason)) return 'buku utang';
    const s = String(reason || '').replace(/\b(halo|hai|hi|hallo|permisi|punten|makasih|terima kasih|assalamualaikum|salam)\b/gi, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
    return (s.length > 16 ? s.slice(0, 15) + '…' : s) || 'pesanan';
  }
  function drawLabel(text) {
    const { ctx: x, w, h } = kresekLabel;
    x.clearRect(0, 0, w, h);
    x.fillStyle = '#fff8e1'; x.fillRect(4, 4, w - 8, h - 8);
    x.strokeStyle = '#d62828'; x.lineWidth = 4; x.strokeRect(4, 4, w - 8, h - 8);
    x.fillStyle = '#1d3557'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let size = 44;
    do x.font = `900 ${size--}px Segoe UI, sans-serif`; while (x.measureText(text).width > w - 24 && size > 14);
    x.fillText(text.toUpperCase(), w / 2, h / 2 + 2);
    kresekLabel.tex.needsUpdate = true;
  }
  const box = new THREE.Group(); box.visible = false; fx.add(box); // kardus kosong
  M(boxG(0.32, 0.03, 0.24), '#a8754a', 0, -0.1, 0, box);
  for (const [w, d, x, z] of [[0.32, 0.02, 0, 0.11], [0.32, 0.02, 0, -0.11], [0.02, 0.24, 0.15, 0], [0.02, 0.24, -0.15, 0]]) M(boxG(w, 0.2, d), '#b5835a', x, 0, z, box);
  const flapL = M(boxG(0.16, 0.01, 0.24), '#c4935f', -0.23, 0.1, 0, box); flapL.rotation.z = 0.5;
  const flapR = M(boxG(0.16, 0.01, 0.24), '#c4935f', 0.23, 0.1, 0, box); flapR.rotation.z = -0.5;
  const label = canvasTex(128, 48, (x) => { x.fillStyle = '#b5835a'; x.fillRect(0, 0, 128, 48); x.fillStyle = '#7a1f1f'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText('KOSONG', 64, 35); });
  M(new THREE.PlaneGeometry(0.26, 0.1), new THREE.MeshBasicMaterial({ map: label.tex }), 0, 0, 0.122, box);
  const coins = Array.from({ length: 10 }, () => { const c = M(cylG(0.03, 0.03, 0.008, 12), '#f7c948', 0, 0, 0, fx); c.visible = false; return c; });
  const dust = Array.from({ length: 8 }, () => { const d = M(sphG(0.06), new THREE.MeshBasicMaterial({ color: '#d9cbb0', transparent: true, opacity: 0, depthWrite: false }), 0, 0, 0, fx); d.visible = false; return d; });
  const glow = new THREE.PointLight('#ffd166', 0, 2.2, 1.6); glow.position.set(0, 0.75, 0.25); fx.add(glow);
  let shown = null; let at = -99; let ok = false; let clock = 0;

  function onStamp(approved, reason = '', tags = null) {
    if (shown) shown.visible = false;
    ok = Boolean(approved); at = clock;
    const price = Number(String(tags?.harga || '').replace(/\D/g, ''));
    displayTotal(ok ? (price ? 'Rp' + price.toLocaleString('id-ID') : 'ADA') : 'HABIS', ok ? '#a5ffac' : '#ff9686');
    if (ok) {
      // nama barang dari AI (tag BARANG) lebih akurat; kalau nggak ada, tebak dari komennya
      const item = tags?.barang || '';
      shown = goods.find((g) => g.userData.re.test(item)) || goods.find((g) => g.userData.re.test(reason));
      if (!shown) { drawLabel(item ? (item.length > 16 ? item.slice(0, 15) + '…' : item) : itemName(reason)); shown = kresek; }
    } else shown = box;
    shown.visible = true; shown.position.set(0, 0, 0); shown.rotation.set(0, 0, 0); shown.scale.setScalar(0.01);
    for (const c of coins) {
      c.visible = ok; c.position.set(0, 0.2, 0);
      c.userData.v = new THREE.Vector3(rnd(-0.9, 0.9), rnd(1.6, 2.6), rnd(-0.3, 0.6)); c.userData.spin = rnd(6, 14);
    }
    for (const d of dust) {
      d.visible = !ok; d.position.set(rnd(-0.12, 0.12), rnd(-0.05, 0.05), rnd(-0.08, 0.08));
      d.userData.v = new THREE.Vector3(rnd(-0.5, 0.5), rnd(0.15, 0.5), rnd(-0.2, 0.4)); d.scale.setScalar(rnd(0.6, 1)); d.material.opacity = 0.75;
    }
  }

  function updateFx(dt) {
    clock += dt;
    if (!shown) return;
    const e = clock - at;
    if (e > 3.2) { displayTotal('BUKA'); shown.visible = false; shown = null; glow.intensity = 0; for (const c of coins) c.visible = false; for (const d of dust) d.visible = false; return; }
    const pop = Math.min(1, e / 0.35); const ease = 1 - (1 - pop) ** 3;
    const out = e > 2.7 ? Math.max(0, 1 - (e - 2.7) / 0.5) : 1;
    if (ok) {
      shown.position.y = ease * 0.7 + Math.sin(e * 4) * 0.035;
      shown.rotation.y = e * 3.2;
      shown.scale.setScalar(Math.max(0.01, (ease + Math.sin(Math.min(e, 0.6) * 10) * 0.12 * (1 - pop)) * 2.3 * out));
      glow.intensity = (e < 0.3 ? e / 0.3 : 1) * out * (4 + Math.sin(e * 12) * 0.8);
      for (const c of coins) {
        if (!c.visible) continue;
        c.userData.v.y -= 5.5 * dt; c.position.addScaledVector(c.userData.v, dt); c.rotation.x += c.userData.spin * dt;
        if (c.position.y < -0.05) c.visible = false;
      }
    } else {
      // kardus jatuh dari atas, mantul, lalu goyang lesu
      const fall = Math.min(1, e / 0.3);
      shown.position.y = (1 - fall * fall) * 0.5 + (e > 0.3 && e < 0.5 ? Math.sin((e - 0.3) / 0.2 * Math.PI) * 0.05 : 0);
      shown.scale.setScalar(Math.max(0.01, 1.8 * out));
      shown.rotation.z = e > 0.5 ? Math.sin(e * 7) * 0.08 * Math.max(0, 1.6 - e) : 0;
      flapL.rotation.z = 0.5 + Math.sin(e * 9) * 0.15; flapR.rotation.z = -0.5 - Math.sin(e * 9 + 1) * 0.15;
      for (const d of dust) {
        if (!d.visible || e < 0.3) continue;
        d.position.addScaledVector(d.userData.v, dt); d.scale.multiplyScalar(1 + dt * 1.4);
        d.material.opacity = Math.max(0, d.material.opacity - dt * 0.45);
      }
    }
  }

  // warung: kipas muter, sachet goyang kena angin, neon sesekali kedip (dipanggil tiap frame kalau ruangan warung)
  function updateWarung(dt, t) {
    const U = warungRoom.userData;
    U.blades.rotation.z -= dt * 14;
    for (const c of U.clouds) { c.position.x += dt * 0.12; if (c.position.x > 11) c.position.x = -11; }
    for (const s of U.strips) s.rotation.y = Math.sin(t * 1.6 + s.userData.sway) * 0.18;
    if (t > U.flickerAt) { U.flickerAt = t + rnd(6, 14); U.flickEnd = t + 0.35; }
    const off = t < U.flickEnd && Math.sin(t * 60) > 0.2;
    U.neon.intensity = off ? 2 : 6;
    U.tubeM.color.set(off ? '#9aa4ad' : '#f4fbff');
    updateFx(dt);
  }
  return { group: warungRoom, deskItems, update: updateWarung, onStamp, fx };
}
