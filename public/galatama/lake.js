import {makePortrait} from './portrait.js';
import * as T from '/vendor/three.module.js';
const el=id=>document.getElementById(id);
function put(id,text){if(el(id).textContent!==text)el(id).textContent=text}
const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true});
const scene=new T.Scene(),cam=new T.PerspectiveCamera(49,9/16,.1,100);
cam.position.set(0,3.65,7.36);cam.lookAt(0,.65,-1);
function resize(){
 const w=Math.min(720,Math.ceil(document.querySelector('main').clientWidth*devicePixelRatio));
 renderer.setSize(w,w*16/9,false);
}
resize();window.onresize=resize;
scene.background=new T.Color(0xffe4ac);scene.fog=new T.FogExp2(0xc7e6d9,.009);
scene.add(new T.HemisphereLight(0xfff4de,0x6099a0,1.72));
const sun=new T.DirectionalLight(0xffe4ad,2.15);sun.position.set(5,9,3);scene.add(sun);
function group(parent,x=0,y=0,z=0){
 const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
}
const ball=new T.SphereGeometry(1,16,12),box=new T.BoxGeometry(),pole=new T.CylinderGeometry(1,1,1,10),cone=new T.ConeGeometry(1,1,9),rock=new T.DodecahedronGeometry(1);
const mats=new Map();
function mat(color){
 if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.78}));
 return mats.get(color);
}
function part(parent,geo,c,x,y,z,w,h,d){
 const m=new T.Mesh(geo,typeof c==='object'?c:mat(c));parent.add(m);m.position.set(x,y,z);m.scale.set(w,h,d);return m;
}
function oval(p,c,...v){return part(p,ball,c,...v)}
function beam(p,c,a,b,r){
 const v=new T.Vector3(...a),end=new T.Vector3(...b),mid=v.clone().lerp(end,.5);
 const m=part(p,pole,c,...mid.toArray(),r,v.distanceTo(end),r);
 m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(v).normalize());return m;
}
// Batch stationary scenery by geometry and material.
const land=group(scene);
function batch(root){
 root.updateMatrixWorld(true);
 const sets=new Map();
 root.traverse(m=>{
   if(!m.isMesh)return;
   const k=m.geometry.id+'-'+m.material.id;
   if(!sets.has(k))sets.set(k,[]);
   sets.get(k).push(m);
 });
 for(const list of sets.values()){
   const inst=new T.InstancedMesh(list[0].geometry,list[0].material,list.length);
   list.forEach((m,i)=>inst.setMatrixAt(i,m.matrixWorld));scene.add(inst);
 }
 scene.remove(root);
}
let seed=913;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
for(let i=0;i<16;i++)part(land,rock,i%2?0x538787:0x649497,rand()*48-24,-1,-19-rand()*12,5,4+rand()*7,5);
for(let i=0;i<95;i++){
 const x=rand()*32-16,z=-16-rand()*6,h=1+rand()*4;
 part(land,rock,0x506f55,x,-.4,z,2,1.35,2);
 part(land,pole,0x624234,x,h*.4,z,.1,h*.8,.1);
 for(let j=0;j<3;j++)part(land,cone,[0x154745,0x237061,0x48945b][j],x,h*(.5+j*.21),z,h*(.28-j*.04),h*.65,h*(.28-j*.04));
}
for(let j=0;j<75;j++){
 const x=rand()*18-9;
 part(land,rock,[0x33794e,0x7baf42,0x448642][j%3],x,.55+rand()*.5,-15-rand(),.8,.42+rand()*.56,.78);
}
const wood=0x955536,ink=0x122e3c,cream=0xffe6b7,orange=0xf66c28;
function deck(x,z,w,n){
 for(let i=0;i<n;i++)part(land,box,i%3?wood:0xb9794a,x,.13,z+i*.29,w,.16,.275);
 for(const side of [-1,1]){
   const a=x+side*(w/2-.12);
   part(land,pole,0x583523,a,.16,z,.093,1,.093);
   part(land,pole,cream,a,.55,z,.1,.095,.1);
 }
}
// Two banks and a double-sided pier in one connected pond.
const marks=Array.from({length:100},(_,i)=>{
 const row=i%4,side=[-1,1,-1,1][row];
 const line=Math.floor(i/4);
 const z=(line%2?-1:1)*Math.ceil(line/2)*.94;
 return {x:[-8.6,-1.2,1.2,8.6][row],z,side};
});
deck(0,-12,3.38,84);
for(const s of [-1,1]){
 deck(9.24*s,-12,2.46,84);
 for(let j=0;j<72;j++){
   const z=rand()*30-15;
   part(land,rock,0x526947,s*(11+rand()),.1,z,.84,.51,.95);
   part(land,rock,j%2?0x528230:0x85a83c,s*(11+rand()),.47,z,.57,.69,.64);
   if(j%3===0)part(land,cone,0x26705d,s*12,1.3,z,1.12,3+rand()*2,1.12);
 }
 for(let j=0;j<40;j++){
   const x=s*(2+rand()*5.8),z=(rand()-.5)*26;
   part(land,pole,0x80b84c,x,.02,z,.18,.023,.15);
   if(j%4===0)part(land,rock,0xff9693,x,.09,z,.08,.09,.08);
 }
}
batch(land);
const water=new T.ShaderMaterial({uniforms:{time:{value:0},tint:{value:new T.Color()}},
 vertexShader:`varying vec3 p;
 void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
 fragmentShader:`varying vec3 p;uniform float time;uniform vec3 tint;
 void main(){
 float t=time*.8;float x=p.x;float z=p.z;
 float f=sin(z*28.+t+sin(x*4.+t))+sin(z*13.-t+sin(x*6.))+sin(z*52.+x*3.+t);
 float bank=smoothstep(12.,17.,-z+.3*f);
 vec3 col=mix(tint*(.94+.055*f),vec3(.025,.16,.14),bank);
 col+=vec3(.75,.85,.7)*smoothstep(2.55,2.88,f);
 col+=vec3(.24,.29,.19)*smoothstep(1.,2.6,f)*exp(-abs(x-1.4));
 col*=.72+.28*smoothstep(0.,1.,min(abs(x)-1.7,8.-abs(x)));
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`});
part(scene,new T.PlaneGeometry(60,50),water,0,0,0,1,1,1).rotation.x=-Math.PI/2;
// Local +X faces the float. The shoulders and rod pivot together on a strike.
function buildRig({x,z,side},i){
const hero=new T.Group();hero.position.set(x,.22,z);
hero.rotation.y=side<0 ? .19:Math.PI-.19;
oval(hero,0x49302b,0,.005,0,.46,.012,.36);

const coat=new T.MeshStandardMaterial({color:orange}),skin=0xbf7249;
for(const s of [-1,1]){
 const z=s*.154;
 beam(hero,ink,[0,.84,z],[.08*s,.25,z],.115);
 oval(hero,0x402f2b,.07+.08*s,.12,z,.19,.122,.135);
 oval(hero,0xd3a15e,.07+.08*s,.045,z,.195,.045,.14);
 part(hero,pole,0x3b5862,.08*s,.31,z,.123,.1,.123);
}
const torso=group(hero,0,.81,0);
oval(torso,ink,0,.23,0,.244,.41,.34);
oval(torso,coat,0,.34,0,.251,.355,.365);
oval(torso,ink,-.205,.31,0,.172,.31,.274);
oval(torso,0x347572,-.3,.29,0,.115,.22,.205);
part(torso,box,cream,-.41,.31,0,.02,.055,.21);
for(const s of [-1,1]){
 beam(torso,ink,[-.17,.48,.27*s],[.136,.19,.31*s],.036);
 oval(torso,cream,-.013,.344,.348*s,.06,.06,.018);
 oval(torso,0x203f39,-.003,.35,.36*s,.039,.039,.016);
}
const face=group(torso,0,.84,0);
oval(face,skin,.04,0,0,.255,.29,.249);
oval(face,0x272129,-.063,.07,0,.25,.277,.27);
oval(face,skin,.279,-.032,0,.058,.049,.05);
oval(face,0x35212a,.11,-.164,0,.179,.118,.209);
for(const s of [-1,1]){
 oval(face,skin,-.01,-.032,s*.236,.061,.086,.041);
 oval(face,ink,.216,.021,s*.135,.078,.079,.132);
 oval(face,0x337c8a,.234,.03,s*.14,.068,.053,.118);
 beam(face,ink,[0,.051,s*.25],[.21,.03,s*.21],.019);
}
oval(face,ink,0,.2,0,.312,.192,.304);
oval(face,cream,.04,.135,0,.429,.039,.39);
oval(face,coat,0,.19,0,.323,.056,.322);
oval(torso,0xfcc348,0,.606,0,.29,.111,.326);
const arms=group(torso,0,.47,0);
for(const s of [-1,1]){
 const z=s*.32;
 beam(arms,coat,[0,0,z],[.21,-.23,z],.111);
 oval(arms,coat,.21,-.23,z,.113,.11,.11);
 beam(arms,ink,[.21,-.23,z],[.48,-.115,s*.056],.078);
 oval(arms,skin,.49,-.108,s*.055,.08,.075,.066);
}
beam(arms,ink,[.29,-.19,0],[1.24,.23,0],.032);
beam(arms,0x332939,[1.24,.23,0],[2.13,.51,0],.017);
const tip=group(arms,2.13,.51,0);
oval(arms,orange,.59,-.15,.08,.091,.087,.041);
const float=group(scene,side*.55,0,z-.61);
oval(float,0xff3921,0,.065,0,.052,.1,.052);
oval(float,cream,0,.045,0,.055,.026,.055);
const ripple=part(scene,new T.RingGeometry(.97,1,48),new T.MeshBasicMaterial({color:0xd2fff5,transparent:true}),float.position.x,.018,float.position.z,1,1,1);
ripple.rotation.x=-Math.PI/2;
const line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]),new T.LineBasicMaterial({color:0xfff9d9,transparent:true,opacity:.8}));
line.frustumCulled=false;scene.add(line);
const tag=el('labels').appendChild(document.createElement('div'));
tag.className='tag';
return {hero,torso,arms,tip,face,coat,float,ripple,line,tag,x,z,side,i};
}
const primary=buildRig(marks[0],0),rigs=[primary];
// Distant players share geometry, including the rod and bobber.
const crowd=new T.InstancedMesh(new T.SphereGeometry(1,8,6),mat(0xffffff),1000);
const rods=new T.InstancedMesh(box,mat(0xffffff),200);
crowd.frustumCulled=rods.frustumCulled=false;
scene.add(crowd,rods);
let roster=[],population=0,populationForView=0;
const tint=new T.Color();
function pack(mesh,color,x,y,z,w,h,d,angle=0){
 temp.position.set(x,y,z);temp.rotation.set(0,0,angle);
 temp.scale.set(w,h,d);temp.updateMatrix();
 mesh.setMatrixAt(mesh.count,temp.matrix);
 mesh.setColorAt(mesh.count++,tint.set(color));
}
function fillCrowd(t,zoom){
 crowd.count=rods.count=0;
 for(let i=0;i<roster.length;i++){
   const p=roster[i];if(!p||i===selected?.i)continue;
   const {x,z,side:s}=marks[i];
   if(zoom>.72&&selected&&Math.abs(x-selected.x)<1&&Math.abs(z-selected.z)<1.7)continue;
   const color=gear[(p.number*7+Math.floor(i/4))%gear.length],bob=.06*Math.sin(t*2+i);
   pack(crowd,0x603a28,x,.24,z,.39,.018,.35);
   pack(crowd,ink,x,.63,z,.21,.44,.29);
   pack(crowd,color,x,1.19,z,.32,.39,.38);
   pack(crowd,ink,x+.23*s,1.15,z,.21,.29,.26);
   pack(crowd,0xbf7249,x,1.65,z,.28,.29,.26);
   pack(crowd,cream,x,1.82,z,.415,.055,.38);
   pack(crowd,color,x,1.89,z,.313,.175,.3);
   pack(crowd,color,x-.31*s,1.22+bob,z,.29,.128,.23);
   pack(rods,ink,x-1.39*s,1.57+bob,z,2.17,.046,.046,-s*(.31+bob));
   pack(rods,cream,x-2.65*s,1+bob,z,.017,2,.017,-s*.25);
   pack(crowd,p.roses?0xffd538:0xff5739,x-2.9*s,.095+bob,z,.095,.13,.095);
 }
 for(const mesh of [crowd,rods]){
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
 }
}
// Pack every articulated part by geometry. Pose on the CPU, upload only transforms.
const batches=[ball,pole,box].map(geo=>{
 const parts=[];
 for(const rig of rigs)rig.hero.traverse(o=>{if(o.geometry===geo)parts.push({rig,o})});
 const mesh=new T.InstancedMesh(geo,mat(0xffffff),parts.length);
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 mesh.frustumCulled=false;
 scene.add(mesh);
 return {mesh,parts};
});
function syncPlayers(){
 for(const {mesh,parts} of batches){
   let n=0;
   for(const {rig,o} of parts)if(rig.player && rig.shown){
     mesh.setMatrixAt(n,o.matrixWorld);
     mesh.setColorAt(n++,o.material.color);
   }
   mesh.count=n;
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
 }
}
const fish=group(scene),scales=new T.MeshStandardMaterial({metalness:.25,roughness:.33});
oval(fish,scales,0,0,0,.51,.226,.167);
oval(fish,cream,-.04,-.09,0,.407,.14,.153);
for(const s of [-1,1]){
 oval(fish,orange,.53,.097*s,0,.209,.088,.045).rotation.z=s*.58;
 oval(fish,cream,-.333,.051,s*.125,.06,.06,.032);
 oval(fish,ink,-.35,.055,s*.145,.034,.034,.02);
 oval(fish,orange,-.048,-.054,s*.144,.128,.048,.036).rotation.z=-.42;
}
oval(fish,scales,.054,.189,0,.201,.101,.039);
const hues=['#d1e4ea','#68f2ae','#60c6ff','#cf98ff','#ffcb56','#ff82b5','#fff298'];
const fins=new T.MeshStandardMaterial({color:orange});
const dorsal=part(fish,cone,fins,.06,.21,0,.11,.18,.04);
dorsal.rotation.z=-.53;
const stripes=[],whiskers=[],streamers=[];
for(const side of [-1,1]){
 for(let j=0;j<5;j++){
   const x=(j-2)*.133;
   stripes.push(oval(fish,fins,x,.045,side*(.164-.32*x*x),.033,.086,.013));
 }
 whiskers.push(beam(fish,cream,[-.46,-.035,side*.045],[-.29,-.24,side*.23],.009));
 streamers.push(oval(fish,fins,.71,.15*side,0,.32,.035,.025));
}
function styleFish(h){
 const variant=h.pond,rank=h.rank;
 scales.color.set(hues[rank]).offsetHSL((variant-2)*.024,.09,-.18);
 scales.metalness=rank>3 ? .6:.22;
 scales.emissive.copy(scales.color).multiplyScalar(rank>=4 ? .3:.04);
 fins.color.set([0xfa973b,0x3182ce,0xf46a47,0xffc744,0xef4457,0x4cdaef][variant]);
 dorsal.scale.y=.15+rank*.038;
 whiskers.forEach(o=>o.visible=variant===3||rank===6);
 streamers.forEach((o,i)=>{o.visible=rank>=4;o.rotation.z=i ? .42:-.42});
 stripes.forEach((o,i)=>{
   o.visible=rank>=2||variant%2===0;
   o.scale.y=[.04,.072,.11][variant%3];o.rotation.z=variant%2 ? .46:-.26;
 });
 const size=.8+rank*.088;
 fish.scale.set(size*(variant===2 ? .91:1),size*(.84+variant%3*.14),size);
}
const drops=new T.InstancedMesh(ball,mat(0xb5faff),22);
const temp=new T.Object3D();scene.add(drops);
const colors=[0x179897,0x43856e,0x2385a5,0x3c9384,0x577791,0x47869b];
const gear=[orange,0x1da691,0xe8b133,0x417ad9,0xd54348,0x896dc6];
water.uniforms.tint.value.set(colors[0]);
const pending=[];
let received=0,rareUntil=0,rareRank=0;
function catchFeed(items){
 if(!items?.length)return;
 received+=items.length;
 put('total',received+' ikan');
 pending.push(...items);
 if(pending.length>400)pending.splice(0,pending.length-400);
 const a=items.reduce((best,p)=>p.rank>best.rank?p:best);
 if(a.rank>=3&&(performance.now()>rareUntil||a.rank>rareRank)){
   const badge=el('rare');badge.hidden=false;
   badge.style.color=hues[a.rank];
   badge.textContent='✦ STRIKE '+a.label+'  ·  '+a.name+'  /  '+a.fish+'  '+weight(a);
   rareUntil=performance.now()+3200;rareRank=a.rank;
 }
}
function weight(p){return (p.g/1000).toFixed(2).replace('.',',')+' kg'}
setInterval(()=>{
 if(performance.now()>rareUntil)el('rare').hidden=true;
 if(!pending.length)return;
 const p=pending.shift(),row=document.createElement('div');
 row.className='catch';row.style.setProperty('--hue',hues[p.rank]);
 for(const [tag,text] of [['b',p.label],['span',p.name],['strong',p.fish],['i',weight(p)]]){
   const cell=document.createElement(tag);cell.textContent=text;row.append(cell);
 }
 const feed=el('feed');feed.prepend(row);
 if(feed.childElementCount>4)feed.lastChild.remove();
},650);
const prize=el('prize'),main=document.querySelector('main');
const portrait=makePortrait(renderer,el('portrait'));
const shownCards=new Set();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let cardTimer,spots=[];
function showCard(h){
 if(shownCards.has(h.id)||!prize.hidden)return;
 shownCards.add(h.id);
 if(shownCards.size>256)shownCards.delete(shownCards.values().next().value);
 const color=hues[h.rank];
 prize.style.setProperty('--foil',color);
 prize.classList.toggle('rare',h.rank>=3);
 put('serial','GALA SANTAI  /  #'+String(h.id).padStart(5,'0'));
 put('species',h.fish);put('grade',h.label);
 put('mass',(h.g/1000).toLocaleString('id-ID',{minimumFractionDigits:3})+' kg');
 put('spot',spots[h.pond]);put('bait',h.boost?'Rose':'Cacing');put('owner',h.name);
 portrait(h,color);
 prize.hidden=false;main.classList.add('reward');
 const life=h.rank>=3?2950:2700;
 if(!reduced.matches)prize.animate([
  {opacity:0,transform:'perspective(700px) rotateY(-50deg) scale(.65) translateY(10%)'},
  {opacity:1,transform:'perspective(700px) rotateY(4deg) scale(1.035)',offset:.11},
  {transform:'scale(1)',offset:.17},
  {transform:'scale(1)',opacity:1,offset:.92},
  {opacity:0,transform:'scale(.87) translateY(-6%)'}
 ],{duration:life,easing:'linear'});
 clearTimeout(cardTimer);
 cardTimer=setTimeout(()=>{prize.hidden=true;main.classList.remove('reward')},life);
}
let shotStart=0,shotKey='',spoken=0,selected=null;
function render(m){
 const p=m.seats[m.camera],h=p?.result,k=p?.pond??0;
 const keyShot=(p?.number||0)+'/'+m.camera;
 if(keyShot!==shotKey||Math.abs(performance.now()-shotStart-m.shotAge)>800){
   shotStart=performance.now()-m.shotAge;shotKey=keyShot;
 }
 spots=m.ponds;roster=m.seats;population=roster.filter(Boolean).length;
 const lastSeat=roster.findLastIndex(Boolean);
 if(lastSeat>=36)populationForView=100;else populationForView=population;
 selected=p?primary:null;
 primary.player=p;
 if(p){
   const {x,z,side}=marks[m.camera];
   Object.assign(primary,{x,z,side,i:m.camera});
   primary.hero.position.set(x,.22,z);
   primary.hero.rotation.y=side<0 ? .19:Math.PI-.19;
   primary.float.position.set(x-side*2.68,0,z-.61);
   primary.ripple.position.set(x-side*2.68,.018,z-.61);
   primary.tag.textContent=p.name;
   primary.tag.classList.add('focus');
   primary.coat.color.set(gear[(p.number*7+Math.floor(m.camera/4))%gear.length]);
   if(h)styleFish(h);
 }else{
   primary.tag.hidden=true;
   primary.line.visible=primary.ripple.visible=primary.float.visible=false;
 }
 catchFeed(m.landed);
 put('timer',String(Math.floor(m.seconds/60)).padStart(2,'0')+':'+String(m.seconds%60).padStart(2,'0'));
 put('place',population+' pemancing  /  '+m.counts.reduce((a,b)=>a+b,0)+' kail aktif');
 put('news',m.notice);
 if(prize.hidden)put('name',p?'▶  '+p.name:'Ayo lempar kail!');
 if(prize.hidden)put('result',h?'Sorotan · '+h.label+' • '+h.fish+'  /  '+weight(h)+(h.boost?' 🌹':''):p?'Menunggu sambaran  ·  '+(p.roses?'🌹 Spesial ×'+p.roses:'Umpan cacing'):'Masuk live atau komen untuk mancing');
 if(performance.now()>spoken)put('mc','Bang Jalu  /  Komen untuk mancing • Ikan terberat juara!');
 const best=m.top[0];
 put('record',best?'♛  '+best.name+' · '+(best.grade||'')+' '+best.fish+' · '+weight(best):m.best?'Rekor  /  '+m.best.name+' · '+weight(m.best):'Siapa yang pertama strike?');
}
function connect(){
 const ws=new WebSocket((location.protocol==='https:'?'wss':'ws')+'://'+location.host+'/ws?role=game');
 ws.onclose=()=>{put('place','Menyambung ulang…');setTimeout(connect,1500)};
 ws.onmessage=e=>{
   const m=JSON.parse(e.data);
   if(m.type==='lake')render(m);
   if(m.type==='speak'&&m.phase==='game'){spoken=performance.now()+6000;put('mc','Bang Jalu  /  '+m.text)}
 };
}
connect();
const point=new T.Vector3(),look=new T.Vector3(),overview=new T.Vector3(0,53.6,12);
const smooth=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
let prev=-100;
function animate(ms){
 requestAnimationFrame(animate);
 if(ms-prev<32||document.hidden)return;
 prev=ms;
 const t=ms*.001,age=(ms-shotStart)*.001;
 water.uniforms.time.value=t;
 const density=Math.min(1,populationForView/36);
 overview.set(0,34+19.6*density,9+3*density);
 const zoom=selected?smooth(1.08,2.1,age)*(1-smooth(3.38,4.45,age)):0;
 const focus=selected||rigs[0],side=focus.side;
 look.set((focus.x-1.13*side)*zoom,.85*zoom,(3+1.95*density)*(1-zoom)+(focus.z+.53)*zoom);
 cam.position.copy(overview).lerp(point.set(focus.x-1.43*side,5.94,focus.z+5.32),zoom);
 cam.lookAt(look);cam.updateMatrixWorld();
 fish.visible=drops.visible=false;
 for(const r of rigs){
   if(!r.player)continue;
   const {i,tip,line,hero,arms,torso,face,float,ripple,tag,x,z,side:s}=r;
   r.shown=true;
   line.visible=r.shown;
   if(!r.shown){tag.hidden=true;float.visible=ripple.visible=false;continue}
   const time=t+i*1.67;
   const strike=r===selected&&r.player.result;
   const lift=strike?smooth(1.65,2.15,age)*(1-smooth(3.4,3.95,age)):0;
   torso.rotation.z=.028*Math.sin(time*3)+lift*.19;
   arms.rotation.z=.054*Math.sin(time*2)+lift*.48;
   face.rotation.y=s*(.32+.12*Math.sin(time));
   hero.updateMatrixWorld();
   float.visible=ripple.visible=!lift;
   float.position.y=.033*Math.sin(time*5);
   const phase=time%1;
   ripple.scale.setScalar(.08+phase*.37);ripple.material.opacity=1-phase;
   if(lift){
     fish.visible=true;
     fish.position.set(float.position.x+lift*.91*s,lift*(1.33+.07*Math.sin(t*8))-.06,float.position.z+lift*.77);
     fish.rotation.set(.15*Math.sin(t*14),-.19,-1.12+.21*Math.sin(t*11));
     const a=age-1.65;
     drops.visible=a<.83;
     if(drops.visible){
       for(let j=0;j<22;j++){
         const angle=j*2.4,d=a*(.7+j%4*.28);
         temp.position.set(float.position.x+d*Math.cos(angle),a*(2.2+j%6*.36-4.9*a),float.position.z+d*Math.sin(angle));
         temp.scale.set(.022,.048,.022);temp.rotation.z=angle;temp.updateMatrix();drops.setMatrixAt(j,temp.matrix);
       }
       drops.instanceMatrix.needsUpdate=true;
     }
   }
   point.setFromMatrixPosition(tip.matrixWorld);
   const pos=line.geometry.attributes.position;
   pos.setXYZ(0,point.x,point.y,point.z);
   const end=lift?fish.position:float.position;
   pos.setXYZ(1,end.x-(lift ? .18:0),end.y+(lift ? .4:.08),end.z);pos.needsUpdate=true;
   point.set(x,2.17,z-.13).project(cam);
   const u=(1+point.x)*50,v=(1-point.y)*50;
   tag.hidden=point.z>1||v<18||v>68||u<3||u>97||(zoom>.45&&r!==selected);
   if(!tag.hidden){
     tag.style.left=Math.max(13,Math.min(87,u))+'%';tag.style.top=Math.max(22.6,v)+'%';
     tag.style.transform='translate(-50%,-100%)';
   }
 }
 fillCrowd(t,zoom);
 syncPlayers();
 if(age>=2.88 && selected?.player?.result)showCard(selected.player.result);
 renderer.render(scene,cam);
}
requestAnimationFrame(animate);
