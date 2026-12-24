// Karakter live mrnc: mainan vinyl berkepala kantong kraft (diporting dari block-avatar-motion-v3).
// Kepala kantong kertas kusut (mata X, mulut "mrnc"), hoodie hitam, manset strip oranye, tangan tanah liat,
// sneaker krem tebal. Di live dia jadi kasir: berdiri di belakang meja kasir mrnc, pakai celemek oranye. Semua prosedural (kanvas + RNG ber-seed), tanpa aset gambar.
// Bedanya dengan versi video: lengan punya siku, wajah jadi lapisan terpisah (ekspresi + mulut bicara),
// dan dikendalikan lewat API, bukan timeline.
//
// import { createMrncChar } from '/char/mrnc-char.js';
// const c = createMrncChar(document.querySelector('#stage'));
// c.act('wave'); c.talk(true); c.mood('happy', 3); c.look(-.3, .1, 1.5); c.glow(1, 3);
//
// Aksi: wave hormat think point peace jump(lompat kecil) dance inspect shocked slay pinggang sleep
//       kasir: scan ketik jempol tepuk kasih angguk geleng
// Kontrol tidak ada di halaman ini: nanti dipanggil dari admin lewat API di atas.
// Ekspresi: normal happy wow think sleep slay inspect
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const PI = Math.PI;

const ACTS = {
  wave: 2.6, hormat: 2.4, think: 3.2, point: 2.4, peace: 2.8, jump: 1.6, dance: 5,
  inspect: 4.5, shocked: 2, slay: 3, pinggang: 3.5, sleep: 6,
  scan: 3.2, ketik: 3, jempol: 2.4, tepuk: 2.4, kasih: 3.2, angguk: 1.6, geleng: 1.6,
};
const ACT_EXPR = {
  wave: 'happy', hormat: 'happy', think: 'think', point: 'normal', peace: 'happy', jump: 'happy', dance: 'happy',
  inspect: 'inspect', shocked: 'wow', slay: 'slay', pinggang: 'slay', sleep: 'sleep',
  scan: 'normal', ketik: 'think', jempol: 'happy', tepuk: 'happy', kasih: 'happy', angguk: 'happy', geleng: 'think',
};
// tekukan jari: [telunjuk, tengah, manis, kelingking, jempol], 0 = lurus, 1 = mengepal
const HP = {
  rest: [0.22, 0.28, 0.34, 0.4, 0.15], relax: [0.4, 0.48, 0.55, 0.62, 0.3], open: [0, 0, 0, 0, 0], fist: [1, 1, 1, 1, 0.85],
  point: [0, 1, 1, 1, 0.85], peace: [0, 0, 1, 1, 0.85], thumb: [1, 1, 1, 1, 0], grip: [0.78, 0.8, 0.82, 0.84, 0.55],
};
const HAND_BY_ACT = {
  wave: { R: 'open' }, hormat: { L: 'open', R: 'open' }, think: { R: 'fist' }, point: { R: 'point' }, peace: { R: 'peace' },
  jump: { L: 'open', R: 'open' }, dance: { L: 'open', R: 'open' }, inspect: { R: 'grip', L: 'fist' }, shocked: { L: 'open', R: 'open' },
  slay: { L: 'fist', R: 'fist' }, pinggang: { L: 'fist', R: 'fist' }, sleep: { L: 'relax', R: 'relax' },
  scan: { L: 'grip' }, ketik: { L: 'point' }, jempol: { R: 'thumb' }, tepuk: { L: 'open', R: 'open' }, kasih: { R: 'grip' },
};

export function createMrncChar(host, opts = {}) {
  const zoom = opts.zoom || 1;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(1.5, Math.max(1, devicePixelRatio || 1)));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();   // tanpa background: transparan, siap ditumpuk di overlay
  const camera = new THREE.PerspectiveCamera(26, 0.5625, 0.1, 80);

  scene.add(new THREE.HemisphereLight(0xfff1e6, 0xc9a58c, 1.35));
  const key = new THREE.DirectionalLight(0xfff0e0, 2.6); key.position.set(-5, 9, 8); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 8, bottom: -4, near: 1, far: 30 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 5; scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe2cc, 0.7); fill.position.set(6, 3, 5); scene.add(fill);

  // ---------- tekstur prosedural (RNG ber-seed: hasilnya selalu sama) ----------
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); } return t; };
  function kraft(seed) {
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const r = rng(seed);
    g.fillStyle = '#C99C68'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 5000; i++) { const x = r() * S, y = r() * S, l = 6 + r() * 26, a = r() * PI; g.strokeStyle = r() < 0.5 ? 'rgba(120,80,40,.10)' : 'rgba(255,230,190,.10)'; g.lineWidth = 1 + r() * 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,60,30' : '255,235,200'},${0.05 + r() * 0.07})`; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); }
    for (let i = 0; i < 14; i++) {
      const x = r() * S, y = r() * S, a = (r() - 0.5) * 1.4 + (r() < 0.5 ? 0 : PI / 2), l = 150 + r() * 320;
      g.strokeStyle = 'rgba(95,62,30,.16)'; g.lineWidth = 2 + r() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      g.strokeStyle = 'rgba(255,236,200,.14)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 3, y + 3); g.lineTo(x + Math.cos(a) * l + 3, y + Math.sin(a) * l + 3); g.stroke();
    }
    const vg = g.createRadialGradient(S / 2, S / 2, S * 0.35, S / 2, S / 2, S * 0.78); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(70,40,15,.28)'); g.fillStyle = vg; g.fillRect(0, 0, S, S);
    return tex(c);
  }
  function fabric() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const r = rng(3);
    g.fillStyle = '#262220'; g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 3) { g.fillStyle = `rgba(255,255,255,${0.025 + 0.02 * ((y / 3) % 2)})`; g.fillRect(0, y, S, 1); }
    for (let i = 0; i < 7000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + r() * 0.06})`; g.fillRect(r() * S, r() * S, 1, 1 + r() * 2); }
    return tex(c, 3);
  }

  // ---------- bahan ----------
  const M = o => new THREE.MeshStandardMaterial(o);
  const fab = fabric();
  const hoodie = M({ color: 0xffffff, map: fab, bumpMap: fab, bumpScale: 0.9, roughness: 0.97 });
  const rib = M({ color: '#161311', roughness: 0.95 });
  const clay = M({ color: '#D2AE86', roughness: 0.78 });
  const cream = M({ color: '#F2E8D2', roughness: 0.5 });
  const soleM = M({ color: '#E6DAC0', roughness: 0.6 });
  const orange = M({ color: '#F26A21', roughness: 0.55 });
  const ink = M({ color: '#141210', roughness: 0.7 });
  const steel = M({ color: '#B5B7B8', roughness: 0.4, metalness: 0.45 });
  const white = M({ color: '#F4EFE3', roughness: 0.85 });
  const bagFront = M({ map: kraft(7), roughness: 0.9, side: THREE.DoubleSide });
  const bagSide = M({ map: kraft(11), roughness: 0.9, side: THREE.DoubleSide });
  const hidden = M({ visible: false });

  const shadowAll = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  function limb(a, b, r, mat, parent) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 6, 16), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); parent.add(m); return m;
  }
  const ball = (r, mat, sx, sy, sz, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); parent.add(m); return m; };
  function sbox(sx, sy, sz, e, mat) {   // superellipsoid: kotak membulat untuk sepatu tebal
    const g = new THREE.SphereGeometry(1, 36, 26), p = g.attributes.position, f = v => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)) * sx, f(p.getY(i)) * sy, f(p.getZ(i)) * sz);
    g.computeVertexNormals(); return new THREE.Mesh(g, mat);
  }

  // ---------- rig ----------
  const toy = new THREE.Group(); scene.add(toy); toy.rotation.y = opts.turn ?? 0.35; toy.position.x = -0.4;   // geser ke kiri: meja yang diputar memanjang ke kanan
  const FOOT = -0.62;   // dulu berdiri di papan setinggi 0.62: sekarang sol sepatu langsung di lantai
  const rider = new THREE.Group(); rider.position.y = FOOT; toy.add(rider);

  // lantai: hanya bayangan (transparan)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -PI / 2; floor.receiveShadow = true; scene.add(floor);

  // kaki + sepatu (tertutup meja kasir, tapi tetap ada untuk bayangan dan kalau meja dimatikan)
  const legs = new THREE.Group(); rider.add(legs);
  function leg(hip, knee, ankle, fx) {
    limb(hip, knee, 0.31, ink, legs); limb(knee, ankle, 0.27, ink, legs);
    const lc = new THREE.CatmullRomCurve3([new THREE.Vector3(...hip), new THREE.Vector3(...knee), new THREE.Vector3(...ankle)]);
    legs.add(new THREE.Mesh(new THREE.TubeGeometry(lc, 24, 0.3, 18), ink));
    for (const f of [0.55, 0.72, 0.86]) { const c3 = lc.getPoint(f), tg = lc.getTangent(f); const rg = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 8, 24), ink); rg.position.copy(c3); rg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg); legs.add(rg); }
    const cf = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.34, 0.2, 28), rib); cf.position.set(ankle[0], ankle[1] - 0.1, ankle[2]); legs.add(cf);
    const s = new THREE.Group(); s.position.set(fx, 0.62, 0.04); legs.add(s);
    const put = (m, x, y, z) => { m.position.set(x, y, z); s.add(m); };
    put(sbox(0.37, 0.14, 0.64, 0.4, soleM), 0, 0.14, 0.08);
    put(sbox(0.355, 0.035, 0.62, 0.5, M({ color: '#B9A98A', roughness: 0.7 })), 0, 0.235, 0.08);
    for (const lz of [-0.08, 0.06, 0.2]) { const lace = sbox(0.19, 0.03, 0.035, 0.6, white); lace.position.set(0, 0.545, lz); lace.rotation.x = -0.25; s.add(lace); }
    put(sbox(0.3, 0.012, 0.3, 0.7, M({ color: '#D8CCB0', roughness: 0.7 })), 0, 0.15, 0.62 - 0.16);
    put(sbox(0.34, 0.21, 0.5, 0.6, cream), 0, 0.34, 0.02);
    put(sbox(0.31, 0.15, 0.22, 0.55, M({ color: '#FAF3E2', roughness: 0.45 })), 0, 0.28, 0.4);
    put(sbox(0.2, 0.1, 0.15, 0.7, cream), 0, 0.5, 0.14);
    put(sbox(0.2, 0.07, 0.12, 0.6, cream), 0, 0.46, -0.34);
    put(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.22), orange), 0, 0.58, -0.02);
    put(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.1, 0.07), ink), 0, 0.585, -0.02);
  }
  leg([-0.3, 2.15, -0.02], [-0.44, 1.62, 0.3], [-0.5, 1.18, 0.04], -0.5);
  leg([0.3, 2.15, -0.02], [0.44, 1.62, 0.33], [0.52, 1.18, 0.06], 0.52);
  shadowAll(legs);

  // badan atas: berporos di pinggul
  const H = 1.85, UPPER_Y = H + 0.27;
  const upper = new THREE.Group(); upper.position.y = UPPER_Y; rider.add(upper);
  const inner = new THREE.Group(); inner.position.y = -H; upper.add(inner);
  const prof = [[1.76, 0], [1.78, 0.45], [1.86, 0.58], [2.1, 0.62], [2.5, 0.6], [2.8, 0.52], [2.95, 0.4], [3.05, 0.2], [3.08, 0]];
  const rAt = y => { if (y <= prof[0][0]) return 0; for (let i = 1; i < prof.length; i++) { if (y <= prof[i][0]) { const a = prof[i - 1], b = prof[i], k = (y - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * k; } } return 0; };
  const SX = 1.15, SZ = 0.9;
  const torso = new THREE.Mesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[1], p[0])), 48), hoodie); torso.scale.set(SX, 1, SZ); inner.add(torso);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.1, 14, 48), rib); hem.rotation.x = PI / 2; hem.scale.set(SX, SZ, 1); hem.position.y = 1.86; inner.add(hem);
  const surf = (x, y, off) => SZ * Math.sqrt(Math.max(0, Math.pow(rAt(y), 2) - Math.pow(x / SX, 2))) + off;
  function panel(w0, w1, y0, y1, off, mat, cx = 0) {
    const g = new THREE.PlaneGeometry(1, 1, 16, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5; const y = y0 + (y1 - y0) * v, w = w0 + (w1 - w0) * v, x = cx + (u - 0.5) * w; p.setXYZ(i, x, y, surf(x, y, off)); }
    g.computeVertexNormals(); return new THREE.Mesh(g, mat);
  }
  // celemek kasir oranye + tali leher, saku, dan papan nama
  const apron = M({ color: '#F47A2E', roughness: 0.85, bumpMap: fab, bumpScale: 0.5 });   // tanpa map: tekstur kain gelap akan menghitamkan oranye
  inner.add(panel(1.0, 0.62, 1.8, 2.74, 0.05, apron));
  for (const sx of [-0.27, 0.27]) inner.add(panel(0.07, 0.07, 2.72, 2.97, 0.05, apron, sx));
  inner.add(panel(0.56, 0.56, 2.02, 2.28, 0.075, M({ color: '#d95a1a', roughness: 0.85 })));
  const tagC = document.createElement('canvas'); tagC.width = 256; tagC.height = 128;
  const tagTex = tex(tagC); const tagMat = M({ map: tagTex, roughness: 0.5 });
  inner.add(panel(0.28, 0.28, 2.42, 2.56, 0.08, tagMat, -0.42));
  const hoodRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.2, 16, 40), hoodie); hoodRing.rotation.x = PI / 2; hoodRing.scale.set(1.2, 0.9, 1); hoodRing.position.y = 3.0; inner.add(hoodRing);
  ball(0.62, hoodie, 1.25, 0.85, 0.8, 0, 3.12, -0.28, inner);   // tudung
  for (const s of [-1, 1]) {
    ball(0.3, hoodie, 1.2, 0.8, 1, s * 0.62, 3.05, 0.12, inner); ball(0.2, hoodie, 1, 0.8, 1, s * 0.5, 3.0, 0.34, inner);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.014, 8, 16), steel); eye.position.set(s * 0.17, 2.9, 0.37); eye.rotation.x = 0.5; inner.add(eye);
  }
  const seam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), rib); seam.position.set(0, 2.2, surf(0, 2.2, 0.045)); inner.add(seam);
  const cords = [];   // tali hoodie: ikut bergoyang
  for (const s of [-1, 1]) {
    const cg = new THREE.Group(); cg.position.set(s * 0.17, 2.92, 0.33); inner.add(cg);
    const pts = [[0, 0, 0], [s * 0.01, -0.2, 0.17], [s * 0.02, -0.42, 0.25], [s * 0.02, -0.62, 0.27]].map(a => new THREE.Vector3(...a));
    cg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.032, 8), white));
    ball(0.05, white, 1, 1, 1, s * 0.02, -0.62, 0.27, cg);
    cords.push(cg);
  }

  // lengan dengan siku
  const arms = {};
  // badan diputar ke kanan, jadi lengan sisi -x yang dekat kamera: itu 'R' (lengan gestur utama),
  // sudut z dicerminkan di update() supaya pose tetap ditulis dengan laz negatif / raz positif
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.72, 2.8, 0); inner.add(sh);
    ball(0.3, hoodie, 1, 1, 1, 0, 0, 0, sh);
    limb([0, 0, 0], [0, -0.5, 0], 0.26, hoodie, sh);
    for (const y of [-0.22, -0.38]) { const wr = new THREE.Mesh(new THREE.TorusGeometry(0.262, 0.025, 8, 24), hoodie); wr.position.y = y; wr.rotation.x = PI / 2; sh.add(wr); }
    const el = new THREE.Group(); el.position.set(0, -0.5, 0); sh.add(el);
    ball(0.255, hoodie, 1, 1, 1, 0, 0, 0, el);
    limb([0, 0, 0], [0, -0.42, 0], 0.25, hoodie, el);
    { const wr = new THREE.Mesh(new THREE.TorusGeometry(0.252, 0.025, 8, 24), hoodie); wr.position.y = -0.14; wr.rotation.x = PI / 2; el.add(wr); }
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.11, 24), orange); band.position.y = -0.24; el.add(band);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.265, 0.22, 24), rib); cuff.position.y = -0.42; el.add(cuff);
    // tangan kartun: telapak + 4 jari dua ruas + jempol. Telapak menghadap -z lokal, jempol di sisi dalam (tx).
    const tx = -s;
    const hand = new THREE.Group(); hand.position.set(0, -0.56, 0); el.add(hand);
    const palm = sbox(0.2, 0.17, 0.105, 0.55, clay); palm.position.y = -0.1; hand.add(palm);
    const fingers = [];
    [[0.125, 0.15, 0.058], [0.045, 0.17, 0.06], [-0.04, 0.155, 0.056], [-0.12, 0.12, 0.05]].forEach(([fx, len, r]) => {
      const f = new THREE.Group(); f.position.set(tx * fx, -0.24, 0); f.rotation.z = tx * fx * 0.45; hand.add(f);
      const a1 = new THREE.Mesh(new THREE.CapsuleGeometry(r, len * 0.55, 4, 10), clay); a1.position.y = -len * 0.45; f.add(a1);
      const j = new THREE.Group(); j.position.y = -len * 0.9; f.add(j);
      const a2 = new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.94, len * 0.42, 4, 10), clay); a2.position.y = -len * 0.38; j.add(a2);
      fingers.push({ f, j });
    });
    const th = new THREE.Group(); th.position.set(tx * 0.17, -0.05, -0.03); hand.add(th);
    { const t1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.066, 0.09, 4, 10), clay); t1.position.y = -0.07; th.add(t1);
      const tj = new THREE.Group(); tj.position.y = -0.15; th.add(tj); th.userData.j = tj;
      const t2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.07, 4, 10), clay); t2.position.y = -0.06; tj.add(t2); }
    arms[side] = { sh, el, hand, fingers, th, tx, curl: [...HP.rest], s };
  }

  // kepala: kantong kraft kusut, bawahnya terbuka
  const head = new THREE.Group(); head.position.set(0, 3.95, 0); inner.add(head);
  const faceMat = M({ transparent: true, roughness: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  {
    const g = new THREE.BoxGeometry(2, 2, 1.7, 18, 18, 14), p = g.attributes.position;
    const ridge = v => 1 - 2 * Math.abs(Math.sin(v));
    const tri = v => 2 * Math.abs(v - Math.floor(v) - 0.5);   // gigi gergaji rapi untuk sobekan bawah
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.05 * y; x *= k; z *= k;
      // kerut tipis saja: kantong tetap terbaca sebagai kotak rapi
      const n = 0.016 * Math.sin(x * 2.6 + z * 2.1 + 1.2) * Math.sin(y * 2.2 - x * 1.7)
        + 0.01 * ridge(x * 2.2 + y * 1.1 + z * 0.6) * Math.cos(y * 1.5)
        - (x < -0.85 ? 0.06 * Math.exp(-Math.pow((y - 0.25) / 0.45, 2)) : 0);
      const dl = Math.hypot(x, y * 0.5, z) || 1; x += x / dl * n; y += y * 0.5 / dl * n; z += z / dl * n;
      const w = Math.max(0, (-0.75 - y) / 0.25); y += w * (0.075 * tri((x + z) * 2.4) - 0.03);
      if (y > 0.85) { const f = (y - 0.85) / 0.15; z -= Math.sign(z) * f * f * 0.1; }   // lipatan atas lurus
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    head.add(new THREE.Mesh(g, [bagSide, bagSide, bagSide, hidden, bagFront, bagSide]));
    // wajah: geometri yang sama persis, hanya sisi depan, bahan transparan -> menempel di kertas kusut
    const faceMesh = new THREE.Mesh(g, [hidden, hidden, hidden, hidden, faceMat, hidden]); faceMesh.receiveShadow = true; head.add(faceMesh);
  }
  shadowAll(upper);

  // ---------- meja kasir (di depan, menutupi kaki) ----------
  const counter = new THREE.Group(); toy.add(counter); counter.visible = opts.counter ?? true;
  const signC = document.createElement('canvas'); signC.width = 1024; signC.height = 256;
  const signTex = tex(signC);
  let regGlass, regTop;
  {
    const W = 4.0, Hc = 1.55, Z = 1.35, Dp = 1.0;
    const wood = M({ color: '#EFE4CF', roughness: 0.7 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(W, Hc - 0.14, Dp), wood); box.position.set(0, (Hc - 0.14) / 2, Z); counter.add(box);
    const top = sbox(W / 2 + 0.1, 0.07, Dp / 2 + 0.12, 0.2, ink); top.position.set(0, Hc - 0.07, Z + 0.04); counter.add(top);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(W - 0.1, 0.16, Dp + 0.02), ink); kick.position.set(0, 0.08, Z - 0.02); counter.add(kick);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.01, 0.1, Dp + 0.01), orange); stripe.position.set(0, Hc - 0.3, Z); counter.add(stripe);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, (W - 0.5) / 4), M({ map: signTex, roughness: 0.6, transparent: true }));
    sign.position.set(0, 0.8, Z + Dp / 2 + 0.006); counter.add(sign);
    // mesin kasir di sisi jauh (supaya tidak menutupi lengan gestur)
    const reg = new THREE.Group(); reg.position.set(1.4, Hc, Z + 0.05); reg.rotation.y = -0.35; counter.add(reg);
    const rb = sbox(0.48, 0.16, 0.36, 0.3, ink); rb.position.y = 0.16; reg.add(rb);
    const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.02), orange); drawer.position.set(0, 0.12, 0.37); reg.add(drawer);
    const keys = sbox(0.3, 0.03, 0.16, 0.4, M({ color: '#3a3633', roughness: 0.6 })); keys.position.set(-0.1, 0.34, 0.12); keys.rotation.x = 0.25; reg.add(keys);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 10), steel); stem.position.set(0, 0.48, -0.15); reg.add(stem);
    const scr = sbox(0.36, 0.22, 0.04, 0.3, ink); scr.position.set(0, 0.74, -0.15); scr.rotation.x = -0.2; reg.add(scr);
    const scrC = document.createElement('canvas'); scrC.width = 256; scrC.height = 150; { const g = scrC.getContext('2d');
      g.fillStyle = '#1d1b19'; g.fillRect(0, 0, 256, 150); g.fillStyle = '#ff8a3c'; g.font = '800 54px sans-serif'; g.fillText('Rp', 18, 62);
      for (let i = 0; i < 3; i++) g.fillRect(18, 84 + i * 20, 220 - i * 60, 9); }
    const scrTex = tex(scrC);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.36), M({ color: '#000000', emissive: '#ffffff', emissiveMap: scrTex, emissiveIntensity: 0.9, roughness: 0.3 }));
    glass.position.set(0, 0.74, -0.105); glass.rotation.x = -0.2; reg.add(glass); regGlass = glass.material;
    regTop = new THREE.Object3D(); regTop.position.set(0, 0.45, 0.05); reg.add(regTop);   // titik tuju tangan waktu scan
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 14), white); roll.rotation.z = PI / 2; roll.position.set(0.25, 0.4, -0.05); reg.add(roll);
    // cermin kecil di sisi dekat: properti cek outfit
    const mir = new THREE.Group(); mir.position.set(-1.6, Hc, Z + 0.25); mir.rotation.y = 0.6; mir.scale.setScalar(0.85); counter.add(mir);
    const mf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 10, 36), orange); mf.scale.y = 1.3; mf.position.y = 0.62; mir.add(mf);
    const mg = new THREE.Mesh(new THREE.CircleGeometry(0.29, 36), M({ color: '#d4e3e6', roughness: 0.12, emissive: '#6d8790', emissiveIntensity: 0.25 })); mg.scale.y = 1.3; mg.position.set(0, 0.62, -0.005); mir.add(mg);
    for (const [gx, gy, gw] of [[-0.08, 0.78, 0.05], [0.02, 0.84, 0.03]]) { const gl = new THREE.Mesh(new THREE.PlaneGeometry(gw, 0.28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })); gl.position.set(gx, gy, 0.002); gl.rotation.z = -0.6; mir.add(gl); }
    const ms = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8), ink); ms.position.y = 0.15; mir.add(ms);
    const mb = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 20), ink); mb.position.y = 0.02; mir.add(mb);
    shadowAll(counter);
  }

  // kaos terlipat yang di-scan (dipegang tangan kiri) dan tas belanja kraft (diserahkan tangan kanan)
  const tee = new THREE.Group(); arms.L.hand.add(tee); tee.position.set(0, -0.26, -0.16); tee.visible = false;
  { const b = sbox(0.24, 0.05, 0.19, 0.35, M({ color: '#F4EFE3', roughness: 0.9 })); tee.add(b);
    const st2 = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.02, 0.06), orange); st2.position.set(0, 0.045, 0.05); tee.add(st2);
    const tg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 0.1), ink); tg.position.set(0.14, 0.05, -0.1); tee.add(tg); shadowAll(tee); }
  let bagLabel;
  const bag = new THREE.Group(); scene.add(bag); bag.visible = false;
  { const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.58, 0.2), bagSide); b.position.y = -0.36; bag.add(b);
    for (const z of [-0.07, 0.07]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.016, 8, 20, PI), ink); h.position.set(0, -0.07, z); bag.add(h); }
    const lc = document.createElement('canvas'); lc.width = 256; lc.height = 128; bagLabel = lc;
    const lb = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.18), M({ map: tex(lc), transparent: true, roughness: 0.8 })); lb.position.set(0, -0.34, 0.102); bag.add(lb);
    shadowAll(bag); }

  // kaca pembesar (ikut tangan kanan)
  const mag = new THREE.Group(); scene.add(mag); mag.visible = false;
  const lensMat = M({ color: 0xbfe6ff, transparent: true, opacity: 0.32, roughness: 0.05, depthWrite: false });
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 14, 40), M({ color: '#24221f', roughness: 0.3, metalness: 0.6 })); mag.add(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.34, 40), lensMat); lens.position.z = 0.01; mag.add(lens);
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })); glint.position.set(-0.12, 0.14, 0.02); glint.rotation.z = 0.7; mag.add(glint);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.55, 14), orange); handle.position.set(0.3, -0.45, 0); handle.rotation.z = 0.55; mag.add(handle);
    shadowAll(mag);
  }
  const glowRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, depthWrite: false }));
  mag.add(glowRing);

  // ---------- wajah: tinta di kantong (mata berganti, mulut "mrnc" membuka waktu bicara) ----------
  let fontReady = false;
  try {
    const ff = new FontFace('DMmrnc', `url(${new URL('./DMSans.ttf', import.meta.url)})`, { weight: '100 1000' });
    ff.load().then(f => { document.fonts.add(f); fontReady = true; faceCache.forEach(t => t.dispose()); faceCache.clear(); faceKey = ''; drawSigns(); }).catch(() => {});
  } catch { /* font gagal: pakai font cadangan */ }
  const faceCache = new Map(); let faceKey = '';
  const fontName = () => fontReady ? 'DMmrnc' : '"Arial Black", sans-serif';
  function drawSigns() {
    let g = signC.getContext('2d'); g.clearRect(0, 0, 1024, 256);
    g.fillStyle = '#161412'; g.beginPath(); g.ellipse(512, 128, 470, 112, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#F3E9D8'; g.font = `800 150px ${fontName()}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('mrnc', 400, 132);
    g.fillStyle = '#ff8a3c'; g.font = `800 54px ${fontName()}`; g.fillText('STORE', 760, 136);
    signTex.needsUpdate = true;
    g = tagC.getContext('2d'); g.fillStyle = '#F3E9D8'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#161412'; g.fillRect(0, 0, 256, 34);
    g.fillStyle = '#F3E9D8'; g.font = `800 24px ${fontName()}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('mrnc', 128, 18);
    g.fillStyle = '#161412'; g.font = `800 46px ${fontName()}`; g.fillText('KASIR', 128, 84);
    tagTex.needsUpdate = true;
    g = bagLabel.getContext('2d'); g.clearRect(0, 0, 256, 128); g.fillStyle = '#161412'; g.beginPath(); g.ellipse(128, 64, 120, 52, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#F3E9D8'; g.font = `800 66px ${fontName()}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('mrnc', 128, 66);
    bag.children.forEach(m => { if (m.material?.map) m.material.map.needsUpdate = true; });
  }
  function drawFace(expr, mouth, blink) {
    const S = 1024, c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.scale(0.5, 0.5);
    g.fillStyle = '#161412'; g.strokeStyle = '#161412';
    const X = (u, v, s, a) => { g.save(); g.translate(u * S, v * S); for (const k of [PI / 4, -PI / 4]) { g.save(); g.rotate(a + k); g.fillRect(-s / 2, -s * 0.135, s, s * 0.27); g.restore(); } g.restore(); };
    const D = (u, v, l, a, t = 24) => { g.save(); g.translate(u * S, v * S); g.rotate(a); g.fillRect(-l / 2, -t / 2, l, t); g.restore(); };
    const ring = (u, v, r, lw = 46) => { g.lineWidth = lw; g.beginPath(); g.arc(u * S, v * S, r, 0, PI * 2); g.stroke(); };
    const dot = (u, v, r) => { g.beginPath(); g.arc(u * S, v * S, r, 0, PI * 2); g.fill(); };
    const arc = (u, v, r) => { g.lineWidth = 52; g.lineCap = 'butt'; g.beginPath(); g.arc(u * S, v * S + r * 0.45, r, PI * 1.12, PI * 1.88); g.stroke(); };
    const star = (u, v, R) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, r = i % 2 ? R * 0.45 : R; g.lineTo(u * S + Math.cos(a) * r, v * S + Math.sin(a) * r); } g.closePath(); g.fill(); };
    const E = [[0.30, 0.36, -0.05], [0.72, 0.33, 0.12]];   // posisi dua mata
    switch (expr) {
      case 'happy': for (const [u, v] of E) arc(u, v, 100); break;
      case 'wow': for (const [u, v] of E) { ring(u, v, 98); dot(u + 0.01, v + 0.01, 34); } break;
      case 'think': for (const [u, v] of E) dot(u - 0.03, v - 0.04, 46); D(0.74, 0.17, 170, -0.25, 30); break;
      case 'sleep': for (const [u, v, a] of E) D(u, v + 0.03, 210, a, 36); g.font = `800 150px ${fontReady ? 'DMmrnc' : 'Arial Black'}`; g.fillText('z', 0.84 * S, 0.17 * S); g.font = `800 100px ${fontReady ? 'DMmrnc' : 'Arial Black'}`; g.fillText('z', 0.93 * S, 0.08 * S); break;
      case 'slay': for (const [u, v] of E) star(u, v, 125); break;
      case 'inspect': D(0.30, 0.37, 200, -0.05, 36); ring(0.72, 0.33, 138, 44); dot(0.735, 0.34, 46); break;
      default:
        if (blink) for (const [u, v, a] of E) D(u, v, 210, a, 36);
        else for (const [u, v, a] of E) X(u, v, 235, a);
    }
    // coretan khas (selalu ada)
    D(0.19, 0.13, 96, -0.35); D(0.31, 0.08, 96, 1.42); D(0.9, 0.86, 80, 1.5);
    g.lineWidth = 26; g.lineJoin = 'miter'; g.lineCap = 'butt'; g.beginPath(); g.moveTo(0.23 * S, 0.74 * S); g.lineTo(0.12 * S, 0.8 * S); g.lineTo(0.23 * S, 0.87 * S); g.stroke();
    // mulut oval "mrnc": membuka sesuai level bicara
    const open = [1, 1.35, 1.7][mouth] * (expr === 'wow' ? 1.2 : expr === 'sleep' ? 0.8 : 1);
    g.save(); g.translate(0.52 * S, 0.72 * S); g.rotate(-0.04); g.beginPath(); g.ellipse(0, 0, 0.31 * S, 0.115 * S * open, 0, 0, PI * 2); g.fill(); g.restore();
    g.font = `800 205px ${fontReady ? 'DMmrnc' : '"Arial Black", sans-serif'}`; g.textAlign = 'center'; g.fillStyle = '#F3E9D8'; g.fillText('mrnc', 0.52 * S, 0.72 * S + 70, 0.5 * S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function setFace(expr, mouth, blink) {
    const k = `${expr}|${mouth}|${blink ? 1 : 0}`; if (k === faceKey) return; faceKey = k;
    let t = faceCache.get(k); if (!t) { t = drawFace(expr, mouth, blink); faceCache.set(k, t); }
    faceMat.map = t; faceMat.needsUpdate = true;
  }

  // ---------- animasi ----------
  const KEYS = ['by', 'bx', 'bz', 'yaw', 'hx', 'hy', 'hz', 'lax', 'laz', 'lex', 'lez', 'lhy', 'rax', 'raz', 'rex', 'rez', 'rhy', 'mag'];
  // diam: kedua tangan bertumpu di meja kasir
  const REST = { by: 0, bx: 0.1, bz: 0, yaw: 0, hx: -0.04, hy: 0, hz: 0, lax: -0.75, laz: -0.3, lex: -0.55, lez: 0, lhy: 0, rax: -0.75, raz: 0.3, rex: -0.55, rez: 0, rhy: 0, mag: 0 };
  const cur = { ...REST };
  const st = { action: 'idle', t0: 0, until: 0, expr: 'normal', exprUntil: 0, talking: false, mouth: 0, mouthT: 0, busyUntil: 0, nextIdle: 3,
    lookX: 0, lookY: 0, lookUntil: 0, glowI: 0, glowUntil: 0, glowT0: 0, blinkUntil: 0, nextBlink: 2.5, beepAt: -9 };
  let clockT = 0;

  function pose(name, a) {   // a = detik sejak aksi mulai
    const sw = Math.sin;
    switch (name) {
      case 'wave': return { raz: 2.55, rax: -0.1, rex: -0.2, rez: sw(a * 11) * 0.55, rhy: PI, bz: -0.05, hz: 0.08 };
      case 'hormat': { const k = sw(clamp(a / 2.2, 0, 1) * PI); return { bx: 0.16 + 0.35 * k, hx: 0.25 * k, lax: -0.9, laz: 0.4, lex: -1.5, rax: -0.9, raz: -0.4, rex: -1.5 }; }
      case 'think': return { rax: -0.75, raz: 0.25, rex: -2.2, lax: -0.1, laz: -0.75, lex: -1.1, hz: 0.12, hy: -0.15 };
      case 'point': return { raz: 1.5, rax: -0.55, rex: -0.05, hy: 0.2, bz: -0.04 };
      case 'peace': return { raz: 1.25, rax: -0.1, rex: -0.1, rez: 1.35, rhy: PI, hz: -0.1, bz: 0.04 };
      case 'jump': {   // lompat kecil kegirangan di belakang meja
        const u = (a % 0.8) / 0.8, s = Math.max(0, sw(PI * u));
        return { by: s * 0.45, bx: 0.1 - 0.08 * s, hx: -0.04 - 0.1 * s, lax: -0.3, rax: -0.3, laz: -0.9 - 1.2 * s, raz: 0.9 + 1.2 * s, lex: -0.2, rex: -0.2 };
      }
      case 'dance': {
        const b = a * 6.6, h = Math.abs(sw(b));
        return { by: h * 0.12, bz: sw(b) * 0.1, hz: -sw(b) * 0.1, yaw: sw(b * 0.5) * 0.3, lax: -0.2, rax: -0.2, lex: -0.3, rex: -0.3,
          laz: -1.0 - 1.0 * (0.5 + 0.5 * sw(b)), raz: 1.0 + 1.0 * (0.5 - 0.5 * sw(b)), lez: sw(b * 2) * 0.4, rez: -sw(b * 2) * 0.4 };
      }
      case 'inspect': return { bx: 0.26, hy: sw(a * 1.7) * 0.28, hz: 0.06, rax: -1.15 + sw(a * 1.7) * 0.08, raz: 0.45, rex: -0.9, mag: 1, laz: -0.8, lez: 1.2, lex: -0.3 };
      case 'shocked': { const k = clamp(1 - a * 2.2, 0, 1); return { by: 0.14 * k, lax: -0.4, rax: -0.4, laz: -1.4, raz: 1.4, lex: -0.3, rex: -0.3, bx: 0.05, hx: -0.15 }; }
      case 'slay': return { lax: -0.15, rax: -0.15, laz: -0.75, lez: 1.35, lex: -0.2, raz: 0.75, rez: -1.35, rex: -0.2, bz: sw(a * 4) * 0.07, by: Math.abs(sw(a * 4)) * 0.06, hz: sw(a * 4) * 0.07 };
      case 'pinggang': return { lax: -0.15, rax: -0.15, laz: -0.75, lez: 1.35, lex: -0.2, raz: 0.75, rez: -1.35, rex: -0.2, bz: 0.04, hz: -0.06 };
      // --- interaksi kasir ---
      case 'scan': {   // gesek kaos di atas mesin kasir, tiap lewat bunyi "bip"
        const k = sw(a * 4.2);
        return { lax: -1.0, laz: -0.55 - 0.22 * k, lex: -0.55, lez: 0.15, lhy: 0.4, yaw: -0.18, hy: -0.35, hx: 0.12, bx: 0.14 };
      }
      case 'ketik': return { lax: -1.05, laz: -0.5, lex: -0.45 - 0.12 * Math.abs(sw(a * 13)), yaw: -0.15, hy: -0.3, hx: 0.15, bx: 0.14 };
      case 'jempol': return { rax: -1.05, raz: 0.3, rex: -0.55, rhy: -PI / 2, hz: -0.08, bz: 0.03, by: Math.abs(sw(a * 3)) * 0.04 };
      case 'tepuk': { const k = 0.5 + 0.5 * sw(a * 15); return { lax: -1.15, rax: -1.15, lex: -0.35, rex: -0.35, laz: 0.1 + 0.28 * k, raz: -0.1 - 0.28 * k, lhy: PI / 2, rhy: -PI / 2, by: 0.03 * k }; }
      case 'kasih': { const k = clamp(a * 2, 0, 1); return { rax: -0.75 - 0.85 * k, raz: 0.22, rex: -0.55 + 0.5 * k, bx: 0.1 + 0.1 * k, hx: 0.06 }; }
      case 'angguk': return { hx: -0.04 + 0.2 * Math.max(0, sw(a * 9)) * clamp(1.6 - a, 0, 1) };
      case 'geleng': return { hy: 0.32 * sw(a * 10) * clamp(1.6 - a, 0, 1), hz: 0.04 };
      case 'sleep': return { bx: 0.3, hz: 0.3, hx: 0.3, lax: -0.95, rax: -0.95, lex: -0.8, rex: -0.8 };   // ketiduran bertopang di meja
    }
    return {};
  }
  // napas, goyang kecil, lengan berayun pelan (sama seperti di video)
  const idleDrift = t => ({
    bx: 0.1 + 0.02 * Math.sin(t * 1.6), yaw: 0.04 * Math.sin(t * 0.7), bz: 0.025 * Math.sin(t * 0.9),
    hx: -0.04 + 0.03 * Math.sin(t * 2.3), hy: 0.08 * Math.sin(t * 1.1), hz: 0.045 * Math.sin(t * 2.7),
    raz: 0.3 + 0.04 * Math.sin(t * 1.5), laz: -0.3 - 0.04 * Math.sin(t * 1.5 + 1.6),
  });
  const RATE = { by: 26, hx: 18, hy: 18, lax: 16, laz: 18, lex: 22, lez: 16, rax: 16, raz: 16, rex: 16, rez: 22, lhy: 12, rhy: 12 };

  // ---------- API ----------
  let alive = true;
  const api = {
    ACTS: Object.keys(ACTS), EXPRS: ['normal', 'happy', 'wow', 'think', 'sleep', 'slay', 'inspect'],
    act(name, sec) {
      if (!(name in ACTS)) return false;
      st.action = name; st.t0 = clockT; st.until = clockT + (sec ?? ACTS[name]);
      st.exprUntil = 0; st.expr = ACT_EXPR[name] || 'normal';
      return true;
    },
    mood(expr, sec = 2) { st.expr = expr; st.exprUntil = clockT + sec; },
    talk(on) { st.talking = !!on; },
    look(x = 0, y = 0, sec = 1.2) { st.lookX = x; st.lookY = y; st.lookUntil = clockT + sec; },
    busy(sec = 8) { st.busyUntil = clockT + sec; },
    glow(i = 1, sec = 2) { st.glowI = i; st.glowT0 = clockT; st.glowUntil = clockT + sec; },
    advance(sec) { for (let i = 0; i < sec * 30; i++) update(1 / 30); },   // majukan animasi tanpa render (uji/screenshot)
    resize() {
      const w = host.clientWidth || 720, h = host.clientHeight || 1280;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      camera.position.set(-0.3, 3.4, 19 / zoom); camera.lookAt(0.05, 2.3, 0); camera.updateProjectionMatrix();
    },
    dispose() { alive = false; removeEventListener('resize', api.resize); renderer.dispose(); renderer.domElement.remove(); },
    get action() { return st.action; },
  };

  let last = performance.now();
  function frame(now) {
    if (!alive) return;
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;   // jangan pernah negatif: peredam gerak bisa meledak
    update(dt); renderer.render(scene, camera);
  }
  function update(dt) {
    clockT += dt; const t = clockT;
    if (st.action !== 'idle' && t > st.until) st.action = 'idle';
    if (st.action === 'idle' && t > st.busyUntil && t > st.nextIdle) {   // gerakan iseng kalau sepi
      st.nextIdle = t + 5 + Math.random() * 7;
      if (Math.random() < 0.7) api.act(['wave', 'think', 'peace', 'ketik', 'inspect', 'angguk'][Math.floor(Math.random() * 6)], 2.4);
    }
    const target = { ...REST, ...idleDrift(t), ...(st.action === 'idle' ? {} : pose(st.action, t - st.t0)) };
    if (t < st.lookUntil) { target.hy += st.lookX; target.hx -= st.lookY * 0.6; }
    if (st.talking) { target.hx += 0.03 * Math.sin(t * 12.5); target.hz += 0.025 * Math.sin(t * 6.3); }
    for (const k of KEYS) cur[k] += (target[k] - cur[k]) * (1 - Math.exp(-dt * (RATE[k] || 10)));

    rider.position.y = FOOT + cur.by;
    upper.rotation.set(cur.bx, cur.yaw, cur.bz); upper.position.y = UPPER_Y + 0.02 * Math.sin(t * 1.6);   // napas
    head.rotation.set(cur.hx, cur.hy, cur.hz);
    arms.L.sh.rotation.set(cur.lax, 0, -cur.laz); arms.L.el.rotation.set(cur.lex, 0, -cur.lez); arms.L.hand.rotation.y = cur.lhy;
    arms.R.sh.rotation.set(cur.rax, 0, -cur.raz); arms.R.el.rotation.set(cur.rex, 0, -cur.rez); arms.R.hand.rotation.y = cur.rhy;
    const handMap = st.action === 'idle' ? {} : (HAND_BY_ACT[st.action] || {});
    const tapping = st.action === 'idle' && Math.sin(t * 0.45) > 0.55;   // iseng mengetuk-ngetuk meja
    for (const sd of ['L', 'R']) {
      const A = arms[sd], tg = [...HP[handMap[sd] || 'rest']];
      if (tapping && sd === 'R') tg[0] = 0.05 + 0.45 * Math.max(0, Math.sin(t * 9));
      for (let i = 0; i < 5; i++) A.curl[i] += (tg[i] - A.curl[i]) * (1 - Math.exp(-dt * 16));
      A.fingers.forEach(({ f, j }, i) => { f.rotation.x = A.curl[i] * 1.35; j.rotation.x = A.curl[i] * 1.55; });
      const c = A.curl[4]; A.th.rotation.set(c * 0.8, 0, A.tx * (0.75 - 0.45 * c)); A.th.userData.j.rotation.x = c * 0.9;
    }
    // properti kasir
    tee.visible = st.action === 'scan';
    if (st.action === 'scan') {
      const k = Math.sin((t - st.t0) * 4.2);
      if (k > 0.92 && t - st.beepAt > 0.5) { st.beepAt = t; }
    }
    const beep = clamp(1 - (t - st.beepAt) / 0.35, 0, 1);
    regGlass.emissiveIntensity = 0.9 + beep * 1.6;
    bag.visible = st.action === 'kasih';
    if (bag.visible) { arms.R.hand.getWorldPosition(bag.position); bag.position.y -= 0.05; bag.position.z += 0.1; bag.rotation.set(0, toy.rotation.y, Math.sin(t * 3) * 0.06); bag.scale.setScalar(clamp((t - st.t0) * 3, 0.01, 1)); }
    for (const c of cords) c.rotation.x = -cur.bx * 0.8 + 0.06 * Math.sin(t * 3.2);   // tali hoodie menggantung

    const magOn = cur.mag > 0.03; mag.visible = magOn;
    if (magOn) {
      arms.R.hand.getWorldPosition(mag.position); mag.position.x -= 0.25; mag.position.y += 0.62; mag.position.z += 0.4;
      mag.scale.setScalar(clamp(cur.mag, 0, 1)); mag.rotation.z = Math.sin(t * 1.7) * 0.08;
    }
    if (t < st.glowUntil) {
      const k = Math.sin(clamp((t - st.glowT0) / (st.glowUntil - st.glowT0), 0, 1) * PI) * st.glowI;
      glowRing.material.opacity = clamp(k * 0.8, 0, 0.9); glowRing.scale.setScalar(1 + k * 0.25);
      lensMat.opacity = 0.32 + clamp(k * 0.3, 0, 0.5); lensMat.color.setHex(0xfff3a0);
      if (!magOn) { mag.visible = true; mag.scale.setScalar(clamp(k, 0, 1)); mag.position.set(0.4, 4.0, 1.6); mag.rotation.z = 0; }
    } else { glowRing.material.opacity = 0; lensMat.opacity = 0.32; lensMat.color.setHex(0xbfe6ff); }

    if (st.exprUntil && t > st.exprUntil) { st.exprUntil = 0; st.expr = ACT_EXPR[st.action] || 'normal'; }
    if (t > st.nextBlink) { st.blinkUntil = t + 0.13; st.nextBlink = t + 2.4 + Math.random() * 3; }
    if (st.talking) { if (t > st.mouthT) { st.mouth = [0, 1, 2, 1, 2][Math.floor(Math.random() * 5)]; st.mouthT = t + 0.09 + Math.random() * 0.07; } } else st.mouth = 0;
    setFace(st.expr, st.mouth, t < st.blinkUntil);
  }

  drawSigns();
  api.resize();
  addEventListener('resize', api.resize);
  requestAnimationFrame(frame);
  return api;
}
