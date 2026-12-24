import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeRamalanCharacter } from '../public/char/ramalan.js';
import { counter, line, faceNext, leaveShop, serveStanding, shopShots, orderPages } from '../public/rooms/warungFlow.js';
import { build } from '../public/rooms/warung.js';

test('Warung mereset barang, kardus dan partikel setelah tiap transaksi', () => {
  const world = new THREE.Scene();
  const desk = new THREE.Group();
  world.add(desk);
  const mat = color => new THREE.MeshLambertMaterial({ color });
  function M(geo, material, x, y, z, parent) {
    const mesh = new THREE.Mesh(geo, typeof material === 'string' ? mat(material) : material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  // Jalankan rig Three.js tanpa WebGL. Canvas hanya dipakai untuk label.
  const labels = [], screen = [];
  function canvasTex(w, h, draw) {
    const ctx = new Proxy({ fillText: text => (w === 512 && h === 180 ? screen : labels).push(text), measureText: () => ({ width: 90 }), createRadialGradient: () => ({ addColorStop() {} }) }, {
      get: (obj, key) => obj[key] ?? (() => {}),
    });
    draw?.(ctx);
    return { tex: new THREE.Texture(), ctx, w, h };
  }
  const room = build({
    THREE, world, desk, M, mat, canvasTex,
    boxG: (...args) => new THREE.BoxGeometry(...args),
    cylG: (...args) => new THREE.CylinderGeometry(...args),
    sphG: r => new THREE.SphereGeometry(r),
    texPlane: (w,h,t,...args) => M(new THREE.PlaneGeometry(w,h), mat('#fff'), ...args),
    WALL_Z: -4,
    rnd: (a,b) => (a+b)/2, PI: Math.PI,
  });
  for (const name of ['Mesin kasir', 'QRIS Demo']) {
    const prop = desk.getObjectByName(name);
    assert.ok(room.deskItems.includes(prop));
    assert.equal(prop.position.y, .83);
  }
  assert.ok(labels.includes('QRIS') && labels.includes('DEMO'));
  const active = () => room.fx.children.filter(o => o.isGroup && o.visible);
  const models = new Set();
  for (const [approved, barang] of [[true, 'galon'], [false, 'galon'], [true, 'pesawat']]) {
    room.onStamp(approved, '', { barang, harga: 'Rp12.000' });
    assert.equal(screen.at(-1), approved ? 'Rp12.000' : 'HABIS');
    room.update(0.4, 1);
    assert.equal(active().length, 1);
    models.add(active()[0]);
    assert.ok(active()[0].scale.x > 0.9);
    for (let i = 0; i < 90; i++) room.update(1/30, 1 + i/30);
    assert.equal(screen.at(-1), 'BUKA');
    assert.equal(active().length, 0);
    assert.ok(room.fx.children.every(o => o.isLight ? o.intensity === 0 : !o.visible));
  }
  assert.equal(models.size, 3);
});

test('Pembeli berdiri menghadap kasir dan keluar ke kiri, antrean maju dari kanan', () => {
  const cashier = { x: 0, z: -.75 };
  const c = makeRamalanCharacter({ hair: '#322', shirt: '#f75', skin: '#da8', pants: '#333', hat: 'cap' });
  serveStanding(c, cashier, true);
  assert.equal(c.state, 'counter');
  assert.deepEqual(c.root.position.toArray(), [counter[0], 0, counter[1]]);
  const toCashier = new THREE.Vector3(cashier.x, 0, cashier.z).sub(c.root.position).normalize();
  assert.ok(c.root.getWorldDirection(new THREE.Vector3()).dot(toCashier) > .999);
  for (const [x,z] of leaveShop(c)) assert.ok(x < counter[0] && z > 1);
  line.forEach(([x,z], i) => {
    const [tx,tz] = i ? line[i-1] : counter;
    assert.ok(x > tx && z > tz && Math.hypot(x-tx,z-tz) > .92);
    assert.equal(faceNext(i), Math.atan2(tx-x, tz-z));
  });
  c.dispose();
});

test('Kamera vertikal memuat kasir, pembeli dan antrean sesuai sudut', () => {
  const aspect = 9/16;
  const fov = Math.atan(Math.tan(19*Math.PI/180)*1.2/aspect)*360/Math.PI;
  const camera = new THREE.PerspectiveCamera(fov,aspect,.1,60);
  camera.setViewOffset(1080,1920,0,106,1080,1920);
  for (const [shot, count] of [['duo',0],['line',2],['room',4]]) {
    camera.position.set(...shopShots[shot].p);
    camera.lookAt(...shopShots[shot].t);
    camera.updateMatrixWorld();
    let last = -Infinity;
    for (const [x,z] of [[0,-.75],counter,...line.slice(0,count)]) {
      const head = new THREE.Vector3(x,1.8,z).project(camera);
      assert.ok(Math.abs(head.x)<.89 && head.y<.45 && head.y>0, shot);
      assert.ok(head.x-last>.21, shot);
      last = head.x;
    }
  }
});


test('Komentar panjang berpindah halaman tanpa memotong kata atau emoji gabungan', () => {
  const order = 'Mang tolong bawakan dua kopi susu dan sebungkus mi instan untuk adik saya';
  const pages = orderPages(order, text => text.length <= 23);
  assert.equal(pages.join(' '), order);
  assert.ok(pages.every(page => page.length <= 23));
  const emoji = '👩🏽‍🍳';
  const items = orderPages(emoji.repeat(14), text => text.length <= 3*emoji.length);
  assert.equal(items.length, 5);
  assert.equal(items.join(''), emoji.repeat(14));
  assert.ok(items.every(page => page.length % emoji.length === 0));
  assert.deepEqual(orderPages('Kopi', () => true), ['Kopi']);
});

test('Model pembeli hemat geometri dan tetap punya sendi animasi', () => {
  const look = { hair: '#322', shirt: '#f75', skin: '#da8', pants: '#333', hat: 'cap', glasses: true };
  const triangles = [false,true].map(compact => {
    const c = makeRamalanCharacter(look,{compact});
    c.followPose(0,'normal','smile');
    assert.equal(c.arms.length, 2);
    assert.equal(c.legs.length, 2);
    let n = 0;
    c.root.traverseVisible(o => { if (o.isMesh) n += o.geometry.index.count/3; });
    c.dispose();
    return n;
  });
  assert.ok(triangles[1] < triangles[0] * .5);
});
