import test from 'node:test';
import assert from 'node:assert/strict';
import {createLake,gradeIndex} from '../src/lake.js';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

test('duplicate chat, pending casts, Rose inventory, record and round rollover',t=>{
 const dir=mkdtempSync(join(tmpdir(),'galatama-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'test.db');
 let now=0,state;
 const open=()=>createLake(file,m=>state=m,()=>{},()=>.1,()=>now);
 let lake=open();
 const chat={uid:'42',name:'Ayu',kind:'chat',text:'!kolam 4'};
 lake.receive(chat);lake.receive(chat);lake.tick();
 assert.equal(state.counts[3],1);
 lake.receive({...chat,kind:'gift',gift:'Rose',count:2});lake.tick();lake.close();
 lake=open();now=8000;lake.tick();
 assert.equal(state.highlight.tier,2);
 assert.equal(state.highlight.pond,3);
 lake.receive(chat);lake.tick();assert.equal(state.angler.roses,1);
 now+=8000;lake.tick();lake.receive(chat);lake.tick();
 assert.equal(state.angler.roses,0);
 now+=8000;lake.tick();assert.equal(state.highlight.tier,1);
 now=300000;lake.tick();assert.equal(state.top.length,0);assert.equal(state.best.name,'Ayu');
 lake.receive({...chat,text:'!riwayat'});lake.tick();
 assert.match(state.notice,/Baung Batu/);assert.match(state.notice,/Mahseer/);
 lake.close();
 const db=new DatabaseSync(file);
 assert.equal(db.prepare('SELECT count(*) n FROM catches').get().n,3);db.close();
});
test('moderator controls and simultaneous players',()=>{
 let now=0,state,voices=[];
 const lake=createLake(':memory:',m=>state=m,v=>voices.push(v),Math.random,()=>now);
 lake.receive({kind:'chat',uid:'mod',name:'Joni',text:'!mc gas',moderator:true});
 for(let i=0;i<2000;i++)lake.receive({kind:'chat',uid:String(i),name:'P'+i,text:'hai'});
 lake.tick();assert.match(voices[0],/Joni/);
 assert.equal(state.counts.reduce((a,b)=>a+b),2000);
 now=12000;for(let i=0;i<4;i++)lake.tick();
 assert.ok(state.best);assert.ok(!state.angler);lake.close();
});

test('joins get separate seats even for duplicate names and rotate in turn',()=>{
 let now=0,state;
 const lake=createLake(':memory:',m=>state=m,()=>{},()=>.3,()=>now);
 const join=i=>lake.receive({kind:'join',uid:'user-'+i,name:'Rio'});
 for(let i=0;i<10;i++)join(i);
 join(0);lake.tick();
 assert.equal(state.counts.reduce((a,b)=>a+b),10);
 assert.equal(state.seats.filter(Boolean).length,10);
 assert.equal(state.camera,0);
 assert.ok(!JSON.stringify(state).includes('user-'));
 const seen=new Set();
 for(let i=0;i<11;i++){
   now=i*4500;lake.tick();
   const s=state.seats[state.camera];seen.add(s.number);
   if(i>=2)assert.ok(s.result);
 }
 assert.equal(seen.size,10);
 now=80000;lake.tick();assert.equal(state.camera,-1);
 lake.close();
});

test('seven grades, one hundred simultaneous anglers, complete catch feed',()=>{
 const rolls=[.99,.29,.13,.045,.004,.0008,.0001];
 assert.deepEqual(rolls.map(r=>gradeIndex(r,false)),[0,1,2,3,4,5,6]);
 assert.equal(gradeIndex(.002,true),6);
 let now=0,state;
 const lake=createLake(':memory:',m=>state=m,()=>{},()=>.0001,()=>now);
 for(let i=0;i<100;i++)lake.receive({kind:'chat',uid:'u'+i,name:'N'+i,text:'gas'});
 lake.tick();
 assert.equal(state.seats.filter(Boolean).length,100);
 now=12000;lake.tick();
 assert.equal(new Set(state.landed.map(p=>p.name)).size,100);
 assert.equal(state.landed[0].label,'SR++');
 assert.equal(state.landed[0].fish,'Naga Surya');
 lake.tick();assert.equal(state.landed.length,0);
 lake.close();
});

test('all 10000 equally likely slots match the published bait odds',()=>{
 for(const [boost,expected] of [[false,[7000,1600,900,450,40,8,2]],[true,[2500,2800,2200,2100,270,100,30]]]){
   const tally=Array(7).fill(0);
   for(let i=0;i<10000;i++)tally[gradeIndex((i+.5)/10000,boost)]++;
   assert.deepEqual(tally,expected);
 }
 for(const value of [-1,1,NaN])assert.throws(()=>gradeIndex(value,false),RangeError);
});

test('Rose arriving in the catch tick applies once and only to its owner',()=>{
 let now=0,state;
 const lake=createLake(':memory:',m=>state=m,()=>{},()=>.1,()=>now);
 const a={kind:'chat',uid:'a',name:'Ayu',text:'gas'};
 lake.receive(a);lake.receive({...a,uid:'b',name:'Budi'});lake.tick();
 now=6000;
 lake.receive({...a,kind:'gift',gift:'Rose',count:1});lake.tick();
 assert.deepEqual(Object.fromEntries(state.landed.map(r=>[r.name,r.label])),{Ayu:'R',Budi:'A'});
 assert.equal(state.seats.find(p=>p?.name==='Ayu').roses,0);
 lake.receive(a);lake.tick();now+=6000;lake.tick();
 assert.equal(state.landed[0].label,'A');
 lake.close();
});
