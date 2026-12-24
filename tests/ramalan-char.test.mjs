import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { makeOyen, makeRamalanCharacter } from '../public/char/ramalan.js';
import { loadScenario } from '../src/config.js';

test('rig ramalan mendukung duduk, ekspresi, properti tangan, dan pelepasan geometri', () => {
  const viewer = { shirt:'#208b86', pants:'#315478', skin:'#e0ac69', hair:'#452429' };
  for (const look of [loadScenario('ramalan').npc.look, viewer, {...viewer,hat:'chef'}, {...viewer,hat:'cap',glasses:true}]) {
    const c = makeRamalanCharacter(look);
    assert.equal(c.arms.length,2);
    assert.equal(c.legs.length,2);
    for (const a of c.arms) assert.equal(a.prop.parent,a.hand);
    const bounds = new Box3().setFromObject(c.root);
    assert.ok(Math.abs(bounds.min.y)<.02 && bounds.max.y>2 && bounds.max.y<2.8);
    for (const l of c.legs) {
      l.hip.rotation.x=-Math.PI/2;
      l.knee.rotation.x=Math.PI/2;
    }
    const visible = () => {
      const ids=[];
      c.head.traverseVisible(m=>{ if(m.isMesh) ids.push(m.id); });
      return ids;
    };
    const neutral = visible();
    c.expression('normal','open');
    assert.notDeepEqual(visible(),neutral);
    c.expression('closed','smile');
    assert.notDeepEqual(visible(),neutral);
    let pending=0;
    c.root.traverse(m=>{
      if (!m.isMesh) return;
      pending++;
      m.geometry.addEventListener('dispose',()=>pending--);
    });
    c.dispose();
    assert.equal(pending,0);
  }
});

test('Oyen punya empat kaki, ekor, dan kepala yang bisa digerakkan', () => {
  const c = makeOyen();
  assert.equal(c.legs.length,4);
  assert.equal(c.tail.parent,c.root);
  assert.equal(c.head.parent,c.root);
  c.dispose();
});

test('pose ramalan berubah bertahap dengan durasi sama pada 30 dan 60 fps', () => {
  function sample(fps) {
    const c = makeRamalanCharacter(loadScenario('ramalan').npc.look);
    c.followPose(0,'normal','smile');
    const samples=[];
    for (let frame=1;frame<=fps/2;frame++) {
      c.root.position.y=-.3;
      c.head.rotation.y=.42;
      c.arms[0].sh.rotation.x=-2.9;
      c.legs[0].hip.rotation.x=-Math.PI/2;
      c.followPose(frame/fps,'wide','open');
      samples.push([c.root.position.y,c.head.rotation.y,c.arms[0].sh.rotation.x,c.legs[0].hip.rotation.x]);
      assert.equal(c.arms[0].prop.rotation.x,-c.arms[0].sh.rotation.x);
    }
    c.dispose();
    return samples;
  }
  const a=sample(30), b=sample(60);
  for (const [i,target] of [-.3,.42,-2.9,-Math.PI/2].entries()) {
    assert.ok(a[0][i]/target>0 && a[0][i]/target<.35);
    assert.ok(a.at(-1)[i]/target>.99);
    for (const [frame,pose] of a.entries()) {
      assert.ok(Math.abs(pose[i]-b[frame*2+1][i])<1e-6);
      if(frame) assert.ok(Math.abs(pose[i])>=Math.abs(a[frame-1][i]));
    }
  }
});
