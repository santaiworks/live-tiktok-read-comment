// Ruangan detektif fashion mrnc (scene.room = "detektif"): dimuat & dibangun cuma kalau skenario memakainya.
// Gaya comic pop-art (garis hitam tebal, titik halftone, hitam / off-white / oranye-merah #FF3B1F).
// NPC-nya bukan karakter 3D biasa, tapi maskot kotak susu mrnc (gambar 2D) yang ganti pose sesuai momen.
// Aset di /rooms/detektif/*.webp (dikecilkan dari brand-src mrncstore).
export function build(kit) {
  const { THREE, world, desk, M, mat, boxG, cylG, canvasTex, WALL_Z, HRD_POS, rnd, PI, hrd, camera } = kit;
  const BASE = '/rooms/detektif/';
  const RED = '#ff3b1f', INK = '#111111', CREAM = '#f4ecd8';

  const room = new THREE.Group();
  room.visible = false;
  world.add(room);
  const deskItems = [];
  const onDesk = (o) => { deskItems.push(o); return o; };

  // ---------- helper ----------
  const imgCache = {};
  function loadImg(name) {
    imgCache[name] ||= new Promise((ok, fail) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => fail(new Error(`aset ${name} gagal dimuat`));
      im.src = `${BASE}${name}.webp`;
    });
    return imgCache[name];
  }
  // stiker (gambar transparan) di bidang datar; lebar w, tinggi ikut rasio gambar
  function sticker(name, w, x, y, z, parent = room, rotZ = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.35, visible: false }));
    m.position.set(x, y, z); m.rotation.z = rotZ; m.scale.set(w, w, 1);
    parent.add(m);
    loadImg(name).then((im) => {
      const tex = new THREE.Texture(im); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
      m.material.map = tex; m.material.visible = true; m.material.needsUpdate = true;
      m.scale.set(w, (w * im.height) / im.width, 1);
    }).catch((e) => console.warn(e.message));
    return m;
  }
  const basic = (color) => new THREE.MeshBasicMaterial({ color });
  // titik halftone (ben-day): dipakai di dinding, lantai, panel meja
  function dots(x, w, h, color, step, rMin, rMax, fade = 'none') {
    x.fillStyle = color;
    for (let yy = 0, row = 0; yy < h + step; yy += step * 0.866, row++) {
      for (let xx = row % 2 ? step / 2 : 0; xx < w + step; xx += step) {
        const k = fade === 'down' ? yy / h : fade === 'up' ? 1 - yy / h : 1;
        const r = rMin + (rMax - rMin) * k;
        if (r <= 0.2) continue;
        x.beginPath(); x.arc(xx, yy, r, 0, PI * 2); x.fill();
      }
    }
  }
  // teks gaya komik: isi warna + outline hitam tebal
  function comicText(x, text, cx, cy, size, fill, stroke = INK, lw = size * 0.16) {
    x.font = `900 ${size}px "Arial Black", Impact, "Segoe UI", sans-serif`;
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = lw; x.strokeStyle = stroke; x.strokeText(text, cx, cy);
    x.fillStyle = fill; x.fillText(text, cx, cy);
  }

  // =====================================================================
  //  RUANGAN
  // =====================================================================
  {
    const R = room;
    // lantai kotak-kotak hitam & krem (vibe skate) + titik halftone tipis
    const floorT = canvasTex(128, 128, (x) => {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#1c1c1f' : '#efe6d2'; x.fillRect(i * 64, j * 64, 64, 64); }
      x.globalAlpha = 0.12; dots(x, 128, 128, '#000', 8, 1.3, 1.3); x.globalAlpha = 1;
    });
    floorT.tex.wrapS = floorT.tex.wrapT = THREE.RepeatWrapping; floorT.tex.repeat.set(10, 7);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), new THREE.MeshLambertMaterial({ map: floorT.tex }));
    fl.rotation.x = -PI / 2; fl.position.z = 3; R.add(fl);

    // dinding belakang krem, titik merah makin padat ke bawah
    const wallT = canvasTex(256, 512, (x, w, h) => {
      x.fillStyle = CREAM; x.fillRect(0, 0, w, h);
      dots(x, w, h, '#f2b8a6', 14, 0.5, 4.2, 'down');
    });
    wallT.tex.wrapS = THREE.RepeatWrapping; wallT.tex.repeat.set(8, 1);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 5.2), new THREE.MeshLambertMaterial({ map: wallT.tex }));
    wall.position.set(0, 2.6, WALL_Z); R.add(wall);
    M(new THREE.PlaneGeometry(20, 9), CREAM, 0, 9.7, WALL_Z, R); // sisa dinding atas (polos)
    M(boxG(20, 0.5, 0.06), INK, 0, 0.25, WALL_Z + 0.03, R); // plint hitam tebal
    M(boxG(20, 0.06, 0.07), RED, 0, 0.53, WALL_Z + 0.035, R);
    // dinding samping oranye-merah ber-halftone
    const sideT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = RED; x.fillRect(0, 0, w, h); dots(x, w, h, '#c92a12', 16, 2.2, 2.2); });
    sideT.tex.wrapS = sideT.tex.wrapT = THREE.RepeatWrapping; sideT.tex.repeat.set(6, 6);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshLambertMaterial({ map: sideT.tex }));
      side.position.set(sx * 7, 7, 3); side.rotation.y = -sx * PI / 2; R.add(side);
    }

    // ---------- jendela ke jalanan (di belakang detektif) + tirai ala film noir ----------
    const WIN = { x: 0, y: 2.55, w: 2.3, h: 1.5 };
    const winZ = WALL_Z + 0.03;
    sticker('street', WIN.w, WIN.x, WIN.y, winZ, R); // tinggi ikut rasio, dipotong bingkai
    const fr = (w, h, x, y) => M(boxG(w, h, 0.12), INK, x, y, winZ + 0.04, R);
    fr(WIN.w + 0.24, 0.14, WIN.x, WIN.y + WIN.h / 2 + 0.05);
    fr(WIN.w + 0.24, 0.2, WIN.x, WIN.y - WIN.h / 2 - 0.08);
    fr(0.14, WIN.h + 0.3, WIN.x - WIN.w / 2 - 0.05, WIN.y);
    fr(0.14, WIN.h + 0.3, WIN.x + WIN.w / 2 + 0.05, WIN.y);
    fr(0.07, WIN.h, WIN.x, WIN.y);
    // tutup bagian street.webp yang keluar bingkai (atas & bawah) pakai dinding krem
    M(new THREE.PlaneGeometry(WIN.w + 0.1, 1.2), CREAM, WIN.x, WIN.y + WIN.h / 2 + 0.7, winZ + 0.005, R);
    M(new THREE.PlaneGeometry(WIN.w + 0.1, 1.2), CREAM, WIN.x, WIN.y - WIN.h / 2 - 0.7, winZ + 0.005, R);
    const blinds = new THREE.Group(); blinds.position.set(WIN.x, WIN.y + WIN.h / 2 - 0.05, winZ + 0.1); R.add(blinds);
    const slatM = mat('#e9dfc7');
    for (let i = 0; i < 7; i++) { const s = M(boxG(WIN.w - 0.05, 0.07, 0.02), slatM, 0, -i * 0.1, 0, blinds); s.rotation.x = -0.6; }
    M(cylG(0.006, 0.006, 0.8, 4), INK, WIN.w / 2 - 0.25, -0.35, 0.02, blinds);

    // neon "mrnc" di atas jendela (kedip sesekali)
    const neonT = canvasTex(512, 160, (x, w, h) => {
      x.shadowColor = RED; x.shadowBlur = 26;
      comicText(x, 'mrnc', w / 2, h / 2 + 4, 120, '#ffe1d6', RED, 10);
    });
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.47), new THREE.MeshBasicMaterial({ map: neonT.tex, transparent: true, depthWrite: false }));
    neon.position.set(WIN.x, WIN.y + WIN.h / 2 + 0.48, winZ + 0.02); R.add(neon);
    const neonL = new THREE.PointLight(RED, 3, 4, 1.6); neonL.position.set(WIN.x, WIN.y + 1.2, winZ + 0.6); R.add(neonL);

    // ---------- papan bukti (gabus) di kanan jendela: foto outfit + benang merah ----------
    const EB = { x: 2.15, y: 2.45, w: 1.45, h: 1.25 };
    const corkT = canvasTex(256, 224, (x, w, h) => {
      x.fillStyle = '#c99a5e'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { x.fillStyle = i % 3 ? '#b4834a' : '#ddb27a'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      comicText(x, 'BUKTI', w / 2, 22, 26, '#ffd60a', INK, 6);
    });
    const eb = new THREE.Group(); eb.position.set(EB.x, EB.y, WALL_Z + 0.04); R.add(eb);
    M(boxG(EB.w + 0.12, EB.h + 0.12, 0.05), INK, 0, 0, 0, eb);
    const cork = new THREE.Mesh(new THREE.PlaneGeometry(EB.w, EB.h), new THREE.MeshLambertMaterial({ map: corkT.tex })); cork.position.z = 0.03; eb.add(cork);
    const polaroid = (name, px, py, rot) => {
      const g = new THREE.Group(); g.position.set(px, py, 0.04); g.rotation.z = rot; eb.add(g);
      M(new THREE.PlaneGeometry(0.42, 0.48), basic('#fbfaf5'), 0, 0, 0, g);
      M(new THREE.PlaneGeometry(0.36, 0.34), basic('#ffd9cf'), 0, 0.035, 0.002, g);
      sticker(name, 0.32, 0, 0.035, 0.004, g);
      return g;
    };
    const pins = [
      polaroid('tshirt_white', -0.45, 0.22, 0.08), polaroid('tshirt_black', 0.38, 0.25, -0.1),
      polaroid('cardigan_front', -0.36, -0.33, -0.06), polaroid('tshirt', 0.42, -0.3, 0.09),
    ].map((g) => g.position.clone().add(new THREE.Vector3(0, 0.2, 0.02)));
    sticker('sunglasses', 0.34, 0.0, -0.05, 0.07, eb, 0.2);
    const pinM = basic(RED), strM = basic('#d81b1b');
    for (const p of pins) { const pin = M(cylG(0.025, 0.025, 0.03, 8), pinM, p.x, p.y, 0.06, eb); pin.rotation.x = PI / 2; }
    const string = (a, b) => { // benang merah = kotak tipis dari pin ke pin
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const s = M(boxG(d, 0.012, 0.004), strM, (a.x + b.x) / 2, (a.y + b.y) / 2, 0.075, eb);
      s.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    };
    string(pins[0], pins[3]); string(pins[1], pins[2]); string(pins[0], pins[1]);

    // ---------- stiker dinding (sticker-bomb) ----------
    sticker('star', 0.42, -1.55, 3.55, WALL_Z + 0.03, R, 0.2);
    sticker('sun', 0.48, 1.45, 3.6, WALL_Z + 0.03, R, -0.1);
    sticker('wave', 0.5, 3.0, 1.15, WALL_Z + 0.03, R, 0);
    sticker('palm', 0.55, -1.45, 1.05, WALL_Z + 0.03, R, 0.05);
    sticker('m_head', 0.5, 4.75, 3.0, WALL_Z + 0.03, R, -0.15);

    // ---------- rak baju (kiri depan) ----------
    const rack = new THREE.Group(); rack.position.set(-3.35, 0, -2.3); rack.rotation.y = 0.35; R.add(rack);
    for (const sx of [-0.85, 0.85]) { M(cylG(0.025, 0.025, 1.9, 8), INK, sx, 0.95, 0, rack); M(boxG(0.4, 0.04, 0.4), INK, sx, 0.02, 0, rack); }
    M(cylG(0.022, 0.022, 1.8, 8), '#cfcfcf', 0, 1.88, 0, rack).rotation.z = PI / 2;
    rack.userData.items = [];
    [['tshirt_white', -0.55], ['tshirt', -0.12], ['tshirt_black', 0.3], ['cardigan_front', 0.68]].forEach(([n, hx], i) => {
      M(cylG(0.006, 0.006, 0.14, 4), INK, hx, 1.8, 0.01 * i, rack);
      const s = sticker(n, 0.62, hx, 1.43, 0.02 + 0.012 * i, rack, (i % 2 ? 1 : -1) * 0.03);
      s.userData.sway = i * 1.3;
      rack.userData.items.push(s);
    });
    sticker('skateboard', 0.75, -2.15, 0.45, -1.55, R, -1.2);
    sticker('surfboard', 0.75, 4.1, 0.55, -3.3, R, PI / 2 - 0.08);

    // ---------- lampu gantung + berkas cahaya (noir) ----------
    const lamp = new THREE.Group(); lamp.position.set(0.55, 3.55, -0.35); R.add(lamp);
    M(cylG(0.008, 0.008, 1.2, 4), INK, 0, 0.6, 0, lamp);
    M(new THREE.CylinderGeometry(0.08, 0.32, 0.26, 16, 1, true), new THREE.MeshLambertMaterial({ color: INK, side: THREE.DoubleSide }), 0, 0, 0, lamp);
    M(new THREE.SphereGeometry(0.07, 10, 8), basic('#fff6cf'), 0, -0.1, 0, lamp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.7, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.set(0, -1.45, 0); lamp.add(beam);
    const lampL = new THREE.PointLight('#fff0c8', 5, 6, 1.4); lampL.position.set(0, -0.25, 0); lamp.add(lampL);
    Object.assign(R.userData, { neon, neonL, flickerAt: 0, flickEnd: 0, lamp, beam, rack });
  }

  // =====================================================================
  //  MEJA DETEKTIF (nutup meja kayu kantor)
  // =====================================================================
  {
    onDesk(M(boxG(2.36, 0.04, 1.0), '#17171a', 0, 0.845, 0, desk));
    const frontT = canvasTex(1024, 320, (x, w, h) => {
      x.fillStyle = CREAM; x.fillRect(0, 0, w, h);
      dots(x, w, h, '#ffb3a1', 18, 1, 5, 'down');
      x.fillStyle = RED; x.fillRect(0, h - 56, w, 56);
      x.lineWidth = 14; x.strokeStyle = INK; x.strokeRect(7, 7, w - 14, h - 14);
      comicText(x, 'DETEKTIF FASHION', w / 2, 104, 92, '#ffd60a', INK, 18);
      x.font = '800 30px "Segoe UI", sans-serif'; x.fillStyle = '#fff'; x.textAlign = 'center';
      x.fillText('segala gaya, satu kotak susu', w / 2, h - 28);
    });
    const front = onDesk(new THREE.Mesh(new THREE.PlaneGeometry(2.36, 0.74), new THREE.MeshLambertMaterial({ map: frontT.tex })));
    front.position.set(0, 0.44, 0.475); desk.add(front);
    onDesk(sticker('m_head', 0.3, -0.92, 0.5, 0.48, desk, -0.12));
    onDesk(sticker('shopping_bag', 0.34, 0.92, 1.03, 0.05, desk, 0.05));
    // map kasus: tumpukan folder krem bertanda merah
    const folders = new THREE.Group(); folders.position.set(-0.62, 0.87, 0.12); folders.rotation.y = 0.25; desk.add(folders); onDesk(folders);
    for (let i = 0; i < 3; i++) M(boxG(0.42, 0.025, 0.3), i % 2 ? '#e8cf8f' : '#f1dca2', rnd(-0.02, 0.02), i * 0.027, rnd(-0.02, 0.02), folders).rotation.y = rnd(-0.12, 0.12);
    M(boxG(0.1, 0.003, 0.06), RED, 0.08, 0.08, 0.05, folders);
    onDesk(sticker('coconut', 0.24, 0.62, 0.98, 0.2, desk, 0)); // minum es kelapa sambil nyelidik
    for (const o of deskItems) o.userData.detektif = true;
  }

  // =====================================================================
  //  NPC: maskot kotak susu mrnc pakai topi detektif (gambar 2D, ganti pose)
  // =====================================================================
  // posisi puncak kotak susu tiap pose (rasio gambar): u = tengah-x, v = atas, w = lebar kotak, r = miring (rad)
  const POSES = {
    cool: { img: 'm_cardigan_cool', u: 0.47, v: 0.035, w: 0.56, r: -0.04 },
    wave: { img: 'm_wave', u: 0.43, v: 0.03, w: 0.52, r: -0.05 },
    jump: { img: 'm_jump', u: 0.45, v: 0.15, w: 0.42, r: 0.12 },
    shocked: { img: 'm_shocked', u: 0.44, v: 0.035, w: 0.68, r: -0.03 },
    chill: { img: 'm_chill', u: 0.47, v: 0.025, w: 0.58, r: -0.03 },
    peace: { img: 'm_peace', u: 0.45, v: 0.06, w: 0.55, r: 0.03 },
    surfing: { img: 'm_surfing', u: 0.46, v: 0.03, w: 0.38, r: 0.02 },
  };
  // topi detektif (deerstalker) kotak-kotak, digambar sekali
  const hatCanvas = document.createElement('canvas');
  {
    hatCanvas.width = 300; hatCanvas.height = 170;
    const x = hatCanvas.getContext('2d');
    x.lineJoin = 'round'; x.lineCap = 'round';
    const tile = document.createElement('canvas'); tile.width = tile.height = 36;
    const p = tile.getContext('2d');
    p.fillStyle = '#b8743a'; p.fillRect(0, 0, 36, 36);
    p.fillStyle = '#8e5425'; p.fillRect(0, 14, 36, 8); p.fillRect(14, 0, 8, 36);
    p.fillStyle = '#d9995a'; p.fillRect(0, 3, 36, 2); p.fillRect(3, 0, 2, 36);
    const plaid = x.createPattern(tile, 'repeat');
    const shape = (fn) => { x.beginPath(); fn(); x.closePath(); x.fillStyle = plaid; x.fill(); x.lineWidth = 9; x.strokeStyle = INK; x.stroke(); };
    shape(() => { x.moveTo(18, 128); x.quadraticCurveTo(10, 150, 62, 150); x.lineTo(110, 132); }); // pinggir depan
    shape(() => { x.moveTo(282, 128); x.quadraticCurveTo(290, 150, 238, 150); x.lineTo(190, 132); }); // pinggir belakang
    shape(() => { x.moveTo(40, 135); x.bezierCurveTo(40, 20, 260, 20, 260, 135); x.quadraticCurveTo(150, 150, 40, 135); }); // kubah
    x.lineWidth = 6; x.strokeStyle = INK; x.beginPath(); x.moveTo(150, 40); x.lineTo(150, 138); x.stroke(); // jahitan tengah
    x.fillStyle = INK; x.beginPath(); x.arc(150, 38, 11, 0, PI * 2); x.fill(); // kancing atas
    x.fillStyle = RED; x.fillRect(46, 112, 208, 14); x.lineWidth = 5; x.strokeRect(46, 112, 208, 14); // pita merah
  }
  const HAT_PAD = 0.24; // ruang di atas gambar buat topi (rasio tinggi)
  const poseTex = {};
  function composePose(key) {
    const P = POSES[key];
    return loadImg(P.img).then((im) => {
      const c = document.createElement('canvas');
      const pad = Math.round(im.height * HAT_PAD);
      c.width = im.width; c.height = im.height + pad;
      const x = c.getContext('2d');
      x.drawImage(im, 0, pad);
      const hw = im.width * P.w * 1.25, hh = (hw * hatCanvas.height) / hatCanvas.width;
      x.save();
      x.translate(im.width * P.u, pad + im.height * P.v + hh * 0.12);
      x.rotate(P.r);
      x.drawImage(hatCanvas, -hw / 2, -hh * 0.82, hw, hh);
      x.restore();
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      poseTex[key] = { tex, aspect: c.width / c.height };
      return poseTex[key];
    });
  }
  // look maskot dikunci satu (cardigan + kacamata + papan) biar penonton nggak bingung bajunya gonta-ganti.
  // reaksi tetap kelihatan lewat gerak (mantul, goyang, miring), kaca pembesar & ledakan komik.
  const LOCK_POSE = 'cool';
  composePose(LOCK_POSE).catch((e) => console.warn(e.message));

  const NPC_H = 2.05; // tinggi gambar (termasuk topi) di dunia 3D
  const npc = new THREE.Group(); npc.position.set(HRD_POS.x, 0, HRD_POS.z + 0.05); room.add(npc);
  const body = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.35, visible: false }));
  npc.add(body);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -PI / 2; shadow.position.y = 0.012; npc.add(shadow);
  let curPose = '';
  function setPose(key) {
    if (key === curPose || !poseTex[key]) return;
    curPose = key;
    const p = poseTex[key];
    body.material.map = p.tex; body.material.visible = true; body.material.needsUpdate = true;
    body.userData.w = NPC_H * p.aspect;
  }

  // kaca pembesar (dipegang waktu nyelidik)
  const magT = canvasTex(256, 256, (x) => {
    x.lineCap = 'round';
    x.strokeStyle = INK; x.lineWidth = 34; x.beginPath(); x.moveTo(150, 150); x.lineTo(238, 238); x.stroke();
    x.strokeStyle = '#6b3d1f'; x.lineWidth = 20; x.beginPath(); x.moveTo(162, 162); x.lineTo(232, 232); x.stroke();
    x.fillStyle = '#bfe8ffcc'; x.beginPath(); x.arc(100, 100, 74, 0, PI * 2); x.fill();
    x.save(); x.clip(); dots(x, 200, 200, '#ffffff88', 12, 0.5, 3.5, 'up'); x.restore();
    x.strokeStyle = INK; x.lineWidth = 16; x.beginPath(); x.arc(100, 100, 76, 0, PI * 2); x.stroke();
    x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(100, 100, 50, PI * 1.1, PI * 1.45); x.stroke();
  });
  const mag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: magT.tex, transparent: true, alphaTest: 0.2 }));
  mag.visible = false; npc.add(mag);

  // ledakan komik waktu hasil cek outfit ("SLAY!" / "UPGRADE!")
  const burstT = canvasTex(512, 384);
  const burstM = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.975), new THREE.MeshBasicMaterial({ map: burstT.tex, transparent: true, depthWrite: false }));
  burstM.position.set(-0.62, 2.2, HRD_POS.z + 0.45); burstM.visible = false; room.add(burstM);
  function drawBurst(word, ok) {
    const x = burstT.ctx, w = 512, h = 384;
    x.clearRect(0, 0, w, h);
    const spikes = 14;
    x.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * PI * 2, rr = i % 2 ? 0.7 : 1;
      x.lineTo(w / 2 + Math.cos(a) * (w * 0.47) * rr, h / 2 + Math.sin(a) * (h * 0.47) * rr);
    }
    x.closePath(); x.fillStyle = ok ? '#ffd60a' : RED; x.fill();
    x.save(); x.clip(); dots(x, w, h, ok ? '#ffb703' : '#c92a12', 16, 1, 5, 'down'); x.restore();
    x.lineWidth = 12; x.strokeStyle = INK; x.stroke();
    let size = 96; // kecilkan sampai muat di tengah ledakan
    do { size -= 4; x.font = `900 ${size}px "Arial Black", Impact, "Segoe UI", sans-serif`; } while (size > 30 && x.measureText(word).width > w * 0.62);
    comicText(x, word, w / 2, h / 2 + 6, size, ok ? '#fff' : '#ffd60a', INK, size * 0.18);
    burstT.tex.needsUpdate = true;
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  let burstAt = -1e9;

  // =====================================================================
  //  ANIMASI (dipanggil tiap frame kalau ruangan detektif aktif)
  // =====================================================================
  const camDir = new THREE.Vector3();
  function update(dt, t, ctx = {}) {
    const U = room.userData;
    const now = ctx.now ?? performance.now();
    const act = ctx.act, visitor = ctx.visitor;
    // neon mrnc kedip-kedip ala tanda toko malam
    if (t > U.flickerAt) { U.flickerAt = t + rnd(5, 12); U.flickEnd = t + 0.4; }
    const off = t < U.flickEnd && Math.sin(t * 55) > 0.1;
    U.neon.material.opacity = off ? 0.35 : 1; U.neonL.intensity = off ? 0.6 : 3;
    U.lamp.rotation.z = Math.sin(t * 0.9) * 0.035; // lampu gantung goyang pelan
    U.beam.material.opacity = 0.07 + Math.sin(t * 2.3) * 0.012;
    for (const s of U.rack.userData.items) s.rotation.z = Math.sin(t * 1.3 + s.userData.sway) * 0.05;

    // ---- pilih pose maskot ----
    const sinceStamp = hrd.stamp ? now - hrd.stamp : -1;
    const judging = hrd.stamp && !hrd.stampDone;
    let pose = 'cool', bounce = 0, shake = 0, lean = 0, magOn = false;
    if (act && (act.kind === 'joget' || act.kind === 'party')) { pose = 'jump'; bounce = Math.abs(Math.sin(t * 7)) * 0.18; lean = Math.sin(t * 7) * 0.08; }
    else if (act && act.kind === 'love') { pose = 'peace'; bounce = Math.abs(Math.sin(t * 4)) * 0.05; }
    else if (act && act.kind === 'nod') { pose = 'peace'; lean = Math.sin(t * 8) * 0.04; }
    else if (judging) { pose = 'cool'; magOn = true; lean = Math.sin(t * 3) * 0.03; }
    else if (hrd.stampDone && sinceStamp >= 0 && sinceStamp < 2600) {
      if (hrd.approved) { pose = 'jump'; bounce = Math.max(0, Math.sin((sinceStamp / 1000) * 9)) * 0.22; }
      else { pose = 'shocked'; shake = Math.max(0, 1 - sinceStamp / 900) * 0.05; }
    } else if (visitor && visitor.state !== 'seated' && visitor.state !== 'standing' && !hrd.talking) pose = 'wave';
    else if (hrd.talking) { pose = hrd.stampDone && hrd.approved ? 'peace' : 'cool'; bounce = Math.abs(Math.sin(t * 9)) * 0.025; }
    else if (hrd.gag === 'sleep') pose = 'surfing';
    else if (hrd.gag === 'boba') pose = 'chill';
    else if (hrd.gag === 'lup' || hrd.gag === 'glare') magOn = true;
    else if (hrd.gag === 'kepo') pose = 'peace';
    setPose(LOCK_POSE);
    if (!curPose) return; // gambar pose belum selesai dimuat

    // ---- gerak badan: napas, mantul, goyang ----
    const breathe = 1 + Math.sin(t * 2.2) * 0.012;
    const talkSquash = hrd.talking ? Math.sin(t * 18) * 0.02 : 0;
    const w = body.userData.w;
    body.scale.set(w * (1 - talkSquash * 0.5), NPC_H * breathe * (1 + talkSquash), 1);
    body.position.set(shake ? Math.sin(t * 70) * shake : 0, 0.12 + (NPC_H * breathe) / 2 + bounce, 0);
    body.rotation.z = lean;
    // menghadap kamera (sebagian), biar nggak kelihatan tipis waktu kamera geser
    if (camera) { camDir.subVectors(camera.position, npc.position); npc.rotation.y = Math.atan2(camDir.x, camDir.z) * 0.85; }
    shadow.scale.setScalar(1 - bounce * 1.5);

    // kaca pembesar: mutar-mutar "nyelidik"
    mag.visible = magOn;
    if (magOn) {
      mag.position.set(0.62 + Math.cos(t * 2.6) * 0.12, 1.55 + Math.sin(t * 3.4) * 0.1, 0.12);
      mag.rotation.z = Math.sin(t * 2) * 0.15;
    }

    // ledakan komik: muncul pop, lalu memudar
    const bt = (now - burstAt) / 1000;
    burstM.visible = bt < 2.2;
    if (burstM.visible) {
      const pop = bt < 0.18 ? (bt / 0.18) * 1.2 : bt < 0.3 ? 1.2 - ((bt - 0.18) / 0.12) * 0.2 : 1;
      burstM.scale.setScalar(Math.max(0.01, pop));
      burstM.rotation.z = -0.12 + Math.sin(bt * 6) * 0.03;
      burstM.material.opacity = bt > 1.7 ? Math.max(0, 1 - (bt - 1.7) / 0.5) : 1;
      if (camera) { camDir.subVectors(camera.position, burstM.position); burstM.rotation.y = Math.atan2(camDir.x, camDir.z) * 0.8; }
    }
  }
  function onStamp(approved) {
    drawBurst(approved ? pick(['SLAY!', 'ON POINT!', 'KECE!', 'FIX STYLISH!']) : pick(['UPGRADE!', 'GANTI DIKIT!', 'LEVEL UP!', 'MIX & MATCH!']), approved);
    burstAt = performance.now();
  }

  // spriteNpc: overlay menyembunyikan karakter 3D NPC & kursinya di ruangan ini
  return { group: room, deskItems, update, onStamp, spriteNpc: true };
}
