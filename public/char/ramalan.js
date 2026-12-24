import * as T from 'three';

// One vertex-coloured mesh per rigid part. Only joints and expressions move.
const clay = new T.MeshStandardMaterial({ vertexColors: true, roughness: .78 });
// More segments on silhouettes, fewer on details smaller than an eye.
const detail = new T.SphereGeometry(1, 12, 8);
const sphere = new T.SphereGeometry(1, 20, 14);
const large = new T.SphereGeometry(1, 32, 22);
const hoop = new T.TorusGeometry(1, .074, 8, 48);
const smallDetail = new T.SphereGeometry(1, 8, 6);
const smallHoop = new T.TorusGeometry(1, .074, 6, 24);
const profiles = new Map();
function roundedProfile(profile, compact) {
  const key = (compact ? 'small:' : '') + JSON.stringify(profile);
  if (profiles.has(key)) return profiles.get(key);
  // Cut the corners of each meridian, preserving the ends of open cuffs and bands.
  const points = [];
  for (let i=1; i<profile.length; i++) {
    const [y,r] = profile[i-1], [y1,r1] = profile[i];
    for (const t of [i===1 ? 0 : .2, i===profile.length-1 ? 1 : .8])
      points.push(new T.Vector2(r+(r1-r)*t, y+(y1-y)*t));
  }
  const sides = profile.some(([,r])=>r>.21) ? 48 : 24;
  const geometry = new T.LatheGeometry(points, compact ? sides/2 : sides);
  profiles.set(key,geometry);
  return geometry;
}
const gold = '#ffc65b', ink = '#291928', ivory = '#fff3db';
const sides = [-1, 1];
function joint(parent, x=0, y=0, z=0) {
  const g = new T.Group();
  g.userData.compact = parent.userData.compact;
  g.position.set(x,y,z);
  parent.add(g);
  return g;
}
function sculpt(parent, draw) {
  const compact = parent.userData.compact;
  // Size the typed buffers once instead of growing temporary arrays during a live entrance.
  const parts=[];
  let vertices=0, indexCount=0;
  function part(geometry, ...params) {
    vertices+=geometry.attributes.position.count;
    indexCount+=geometry.index.count;
    parts.push([geometry,...params]);
  }
  function oval(color,x,y,z,w,h,d,...angles) {
    const extent=Math.max(w,h,d);
    const geometry = compact ? (extent>.17 ? sphere : extent>.05 ? detail : smallDetail)
      : (extent>.17 ? large : extent>.05 ? sphere : detail);
    part(geometry,color,x,y,z,w,h,d,...angles);
  }
  const ring = (...args) => part(compact ? smallHoop : hoop,...args);
  function lathe(color, profile, depth=1, z=0, tint) {
    part(roundedProfile(profile,compact),color,0,0,z,1,1,depth,0,0,0,tint);
  }
  draw(oval,ring,lathe);
  const pos=new Float32Array(vertices*3), norm=new Float32Array(pos.length), colors=new Float32Array(pos.length);
  const indices=vertices>65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  const v = new T.Vector3(), transform = new T.Object3D(), normal = new T.Matrix3();
  let offset=0, cursor=0;
  for (const [geometry,color,x,y,z,w,h,d,roll=0,pitch=0,yaw=0,tint] of parts) {
    transform.position.set(x,y,z);
    transform.rotation.set(pitch,yaw,roll);
    transform.scale.set(w,h,d);
    transform.updateMatrix();
    normal.getNormalMatrix(transform.matrix);
    const rgb = new T.Color(color), shaded = new T.Color();
    const {position, normal:n} = geometry.attributes;
    for (let k=0; k<position.count; k++) {
      const i = (offset+k)*3;
      v.fromBufferAttribute(position,k).applyMatrix4(transform.matrix).toArray(pos,i);
      if (tint) tint(shaded.copy(rgb),v).toArray(colors,i);
      else rgb.toArray(colors,i);
      v.fromBufferAttribute(n,k).applyNormalMatrix(normal).toArray(norm,i);
    }
    for (const i of geometry.index.array) indices[cursor++]=offset+i;
    offset+=position.count;
  }
  const g = new T.BufferGeometry();
  for (const [name,data] of [['position',pos],['normal',norm],['color',colors]])
    g.setAttribute(name,new T.BufferAttribute(data,3));
  g.setIndex(new T.BufferAttribute(indices,1));
  const mesh = new T.Mesh(g,clay);
  parent.add(mesh);
  return mesh;
}

function wizardHat(hat) {
  sculpt(hat,(o,ring,lathe)=>{
    lathe('#3d2469',[[.193,0],[.198,.47],[.217,.575],[.242,.582],[.255,.49],[.265,.37],[.39,.319],[.56,.225],[.71,.139],[.78,0]],.88);
    ring(gold,0,.229,0,.566,.493,.18,0,Math.PI/2);
    lathe('#a45156',[[.265,.382],[.358,.342]],.89);
    ring(gold,0,.354,0,.34,.30,.14,0,Math.PI/2);
    // Folded velvet tip with a dangling brass bead.
    o('#3d2469',.09,.715,0,.225,.124,.14,.31);
    o('#3d2469',.284,.71,0,.139,.083,.087,-.62);
    o(gold,.385,.617,0,.047,.052,.047);
    o(gold,0,.32,.332,.092,.092,.032);
    o('#61e0d0',0,.32,.364,.058,.058,.024);
    for (const [x,y,z,r] of [[-.136,.47,.222,.049],[.106,.56,.182,.037],[.023,.665,.14,.026],[.219,.411,.183,.028]]) {
      o(gold,x,y,z,r*.31,r,.013);
      o(gold,x,y,z,r*.83,r*.29,.013);
    }
  });
}

function styleHair(hat,L) {
  const h = L.hat, tone = L.hatColor || '#bc4965';
  if (h==='wizard') return wizardHat(hat);
  sculpt(hat,(o,ring,lathe)=>{
    if (h==='peci') {
      lathe(tone,[[.156,0],[.156,.395],[.194,.396],[.419,.346],[.45,.31],[.451,0]],.91);
      lathe('#3e3845',[[.166,.397],[.21,.395]],.915);
      o(gold,.217,.193,.303,.024,.024,.014,0,0,.55);
    } else if (h==='chef') {
      lathe(ivory,[[.162,0],[.162,.39],[.339,.377],[.38,0]],.99);
      for(const i of [-1,0,1]) o(ivory,i*.205,.4-Math.abs(i)*.032,0,.202,.178,.292);
      ring('#dc6247',0,.205,0,.371,.37,.21,0,Math.PI/2);
    } else if (h==='cap' || h==='bucket' || h==='straw' || h==='cowboy') {
      lathe(tone,[[.165,.382],[.24,.37],[.325,.31],[.395,.19],[.424,0]],.93);
      if (h==='cap') o(tone,0,.182,.315,.306,.033,.211,0,.09);
      else o(tone,0,.182,0,.494,.046,.455);
      o(ivory,0,.29,.309,.057,.052,.018,0,-.55);
      o(tone,0,.423,0,.048,.027,.048);
    } else if (h==='beanie' || h==='party') {
      lathe(tone,[[.173,.374],[.27,.38],[.41,.265],[.468,.1],[.47,0]],.92);
      ring(tone,0,.21,0,.363,.337,.68,0,Math.PI/2);
      o(ivory,0,.49,0,.085,.085,.085);
    } else if (L.bow || h==='headband' || L.long) {
      for (const s of sides) o(tone,.227+s*.071,.282,.203,.098,.067,.043,s*.39);
      o(gold,.227,.282,.248,.044,.043,.036);
    } else {
      o(L.hair,.096,.296,0,.204,.116,.18,.5);
    }
  });
}

function face(head,L) {
  const elder = L.hat==='wizard', hair = elder ? '#fff2dc' : L.hair;
  const skin = elder ? '#dd975e' : L.skin;
  const rose = new T.Color('#e45c56');
  const freckles = new T.Color(skin).lerp(rose,.44);
  function skinTone(color, {x,y,z}) {
    const dx = (Math.abs(x)-.218)/.087, dy = (y+.123)/.052;
    const cheek = z>0 ? Math.exp(-dx*dx-dy*dy) : 0;
    const shade = T.MathUtils.smoothstep(y,.06,.25) + T.MathUtils.smoothstep(-y,.17,.32);
    return color.lerp(rose,.58*cheek).multiplyScalar(1-.21*shade);
  }
  sculpt(head,(o,ring,lathe)=>{
    // Broad cheekbones narrow into the chin. The face points towards +Z.
    lathe(skin,[[-.323,0],[-.313,.095],[-.283,.185],[-.233,.263],[-.169,.323],[-.125,.343],[-.092,.352],[-.054,.359],[.015,.362],[.138,.344],[.23,.299],[.308,.187],[.347,0]],.91,0,skinTone);
    o(hair,0,.1,-.089,.381,.291,.315);
    if (L.long && !elder) o(hair,0,-.128,-.206,.351,.425,.168);
    for (const s of sides) {
      o(skin,s*.351,-.072,0,.073,.092,.063);
      o(freckles,s*.382,-.067,.043,.032,.052,.025);
      if (L.long) o(gold,s*.378,-.163,.048,.027,.042,.027);
      o(hair,s*.321,.098,.091,.062,.159,.097,s*.17);
      if (L.long || elder) {
        o(hair,s*.302,-.119,-.101,.099,.29,.138,s*.13);
        o(hair,s*.324,-.34,-.114,.112,.181,.149,s*.38);
      }
      if (elder) {
        o(hair,s*.193,-.254,.155,.111,.18,.112,-s*.48);
        o(hair,s*.104,-.324,.18,.121,.21,.117,-s*.26);
        o(hair,s*.105,-.148,.305,.118,.043,.042,-s*.27);
      } else if (L.mustache) o(L.mustache,s*.064,-.147,.292,.076,.022,.026,-s*.25);
    }
    if (elder) o(hair,0,-.4,.216,.11,.207,.09,.14);
    else if (!['peci','chef','cap','beanie','bucket','cowboy','straw','party'].includes(L.hat)) {
      o(hair,-.122,.209,.224,.23,.09,.09,.37);
      o(hair,.188,.21,.194,.157,.078,.087,-.59);
      o(hair,-.237,.159,.151,.128,.069,.107,.84);
    }
    o(L.nose ? '#ee4644' : skin,0,-.093,.315,elder?.069:.041,elder?.055:.031,elder?.074:.039);
    if (L.glasses) {
      for (const s of sides) ring('#4b3448',s*.139,-.024,.343,.117,.103,.119,0,0,s*.25);
      o('#4b3448',0,-.017,.367,.04,.01,.01);
    }
  });
  const eyes = joint(head,0,-.03,.304);
  sculpt(eyes,o=>{
    for(const s of sides) {
      o(ink,s*.14,0,0,.055,.072,.034,0,0,s*.39);
      o('#965045',s*.14,-.031,.024,.032,.022,.009,0,0,s*.39);
      o('#ffffff',s*.14-.014,.028,.031,.018,.019,.009);
      o('#fff7ec',s*.14+.016,-.021,.032,.008,.008,.006);
    }
  });
  const lids = sculpt(head,o=>{
    for (const s of sides) for (const k of sides)
      o(ink,s*.14+k*.027,-.032,.309-s*k*.012,.038,.012,.011,-k*.42,0,s*.35);
  });
  const brows = sides.map(s=>{
    const g=joint(head,s*.145,.085,.302);
    sculpt(g,o=>o(elder?hair:ink,0,0,0,.077,elder?.024:.014,.023,0,0,s*.39));
    return g;
  });
  const mouth = joint(head,0,elder?-.213:-.187,elder?.294:.277);
  const smile = sculpt(mouth,o=>{
    for (const s of sides) o('#662436',s*.029,0,.002,.036,.011,.013,s*.31);
  });
  const open = sculpt(mouth,o=>{
    o('#531c30',0,0,0,.058,.042,.018);
    o('#ff8180',0,-.018,.015,.036,.015,.008);
  });
  let aperture=0;
  return (mood, lips, dt=1) => {
    const shut = mood==='closed' || mood==='happy' || mood==='squint';
    eyes.scale.y = T.MathUtils.damp(eyes.scale.y,shut ? .04 : mood==='wide' ? 1.27 : 1,shut ? 33 : 22,dt);
    lids.visible = eyes.scale.y < .17;
    eyes.visible = !lids.visible;
    brows.forEach((b,i)=>{
      const angle = sides[i] * (mood==='sad' ? -.35 : mood==='squint' ? .36 : -.09);
      b.rotation.z = T.MathUtils.damp(b.rotation.z,angle,16,dt);
      b.position.y = T.MathUtils.damp(b.position.y,mood==='wide' ? .11 : .085,16,dt);
    });
    aperture = T.MathUtils.damp(aperture,lips==='open' ? 1 : 0,22,dt);
    open.scale.set(1-.12*aperture,.17+.83*aperture,1);
    open.visible = aperture>.16;
    smile.visible = !open.visible;
    smile.rotation.z = lips==='frown' ? Math.PI : 0;
  };
}

// Follow pose targets with critically damped joints. The exact time step keeps
// transitions comparable when OBS delivers 30 instead of 60 frames a second.
function followPose(rig) {
  const channels = [];
  function track(obj,key,rate) { channels.push({obj,key,rate,value:0,speed:0}); }
  track(rig.root.position,'y',17);
  track(rig.body.position,'y',26);
  track(rig.body.rotation,'z',20);
  track(rig.head.rotation,'x',20);
  track(rig.head.rotation,'y',15);
  for (const {hip,knee} of rig.legs) {
    track(hip.rotation,'x',32);
    track(knee.rotation,'x',32);
  }
  for (const {sh} of rig.arms) {
    track(sh.rotation,'x',18);
    track(sh.rotation,'z',18);
  }
  let last;
  return (t, eyes, mouth) => {
    const first = last === undefined;
    const dt = first ? 1 : Math.min(.1,Math.max(0,t-last));
    last = t;
    for (const ch of channels) {
      const {obj,key,rate}=ch;
      const target=obj[key];
      if (first) ch.value=target;
      const delta=ch.value-target, decay=Math.exp(-rate*dt);
      const step=(ch.speed+rate*delta)*dt;
      ch.speed=(ch.speed-rate*step)*decay;
      obj[key]=ch.value=target+(delta+step)*decay;
    }
    for (const {prop,sh} of rig.arms) prop.rotation.x = -sh.rotation.x;
    rig.expression(eyes,mouth,dt);
  };
}

export function makeRamalanCharacter(L, { compact = false } = {}) {
  const root = new T.Group();
  root.userData.compact = compact;
  const body = joint(root), head = joint(body,0,1.8,0);
  const elder = L.hat==='wizard', chef = L.hat==='chef';
  const coat = elder ? '#552c85' : L.shirt, trim = elder ? gold : chef ? '#d44e38' : ivory;
  const dark = new T.Color(coat).multiplyScalar(.59);
  const legs = sides.map(s=>{
    const hip=joint(body,s*.122,.75), knee=joint(hip,0,-.36);
    sculpt(hip, (o,ring,lathe)=>lathe(L.pants,[[-.411,0],[-.367,.091],[-.235,.108],[-.045,.123],[.047,.102],[.092,0]],.99));
    sculpt(knee,(o,ring,lathe)=>{
      lathe(L.pants,[[-.318,0],[-.297,.087],[-.22,.088],[-.046,.101],[.019,.097],[.072,0]]);
      o(elder?'#563339':'#383044',0,-.307,.048,.104,.072,.162);
      o(elder?'#b77839':ivory,0,-.348,.057,.111,.031,.168);
      o(trim,0,-.262,.1,.073,.019,.033,0,.16);
    });
    return { hip,knee };
  });
  sculpt(body,(o,ring,lathe)=>{
    lathe(coat,[[.694,0],[.71,.256],[.743,.287],[.794,.286],[.942,.248],[1.119,.23],[1.312,.283],[1.375,.267],[1.433,.174],[1.459,.104],[1.46,0]],.77);
    ring(dark,0,.775,0,.269,.21,.375,0,Math.PI/2);
    o(L.skin,0,1.463,0,.107,.127,.1);
    for (const s of sides) {
      o(trim,s*.076,1.36,.19,.055,.112,.035,-s*.68);
      if (elder) o('#351d58',s*.229,1.324,0,.129,.135,.217,s*.33);
    }
    if (L.cashier) {
      const apron = '#146050';
      lathe(apron,[[.633,.291],[.736,.305],[.831,.297],[1.025,.255]],.82);
      o(apron,0,1.111,.183,.177,.208,.052);
      for (const s of sides) {
        o(apron,s*.144,1.308,.161,.025,.144,.036,-s*.26);
        o(gold,s*.116,1.245,.207,.019,.019,.015);
      }
      o('#0c483e',0,.864,.22,.14,.085,.024);
      o(ivory,0,.913,.242,.119,.012,.009);
      o(gold,0,1.144,.236,.075,.047,.012);
    } else if (chef) {
      lathe('#ba4232',[[.765,.306],[.89,.275],[1.11,.24],[1.194,.259]],.8);
      o('#ba4232',0,1.2,.186,.152,.112,.034);
      o(ivory,0,.955,.206,.104,.05,.017);
    } else if (elder) {
      ring(gold,0,.963,0,.247,.19,.39,0,Math.PI/2);
      o(gold,0,1.036,.21,.08,.09,.036);
      o('#40bfb4',0,1.038,.245,.046,.057,.018);
    } else {
      for (let i=0;i<3;i++) o(trim,0,1.209-i*.117,.19,.016,.016,.012);
      o(trim,.143,1.15,.143,.058,.013,.015,.05,0,.45);
      if(L.bag) o(L.bag,0,1.12,-.219,.212,.258,.109);
    }
  });
  const arms = sides.map(s=>{
    const sh=joint(body,s*.303,1.342), hand=joint(sh,0,-.471,.018), prop=joint(hand,0,-.06,.06);
    sculpt(sh,(o,ring,lathe)=>{
      lathe(coat,[[-.409,0],[-.403,.094],[-.363,elder?.134:.101],[-.239,.084],[-.174,.088],[-.067,.107],[.015,.098],[.069,.061],[.082,0]]);
      ring(trim,0,-.373,0,elder?.126:.097,elder?.126:.097,.23,0,Math.PI/2);
      o(elder?'#dd975e':L.skin,0,-.461,.014,.082,.093,.075);
      o(elder?'#dd975e':L.skin,-s*.056,-.452,.064,.036,.048,.038,s*.5);
    });
    return {sh,hand,prop,s};
  });
  const expression=face(head,L);
  expression('normal','smile');
  const hatG=joint(head);
  styleHair(hatG,L);
  const crown = sculpt(head,(o,ring,lathe)=>{
    lathe(gold,[[.29,.231],[.357,.254],[.404,.268]]);
    for (let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      o(gold,.25*Math.sin(a),.398,.25*Math.cos(a),.047,.086,.047);
    }
    o('#f05661',0,.365,.262,.038,.046,.022);
  });
  crown.visible=false;
  function dispose() { root.traverse(m=>{ if (m.material===clay) m.geometry.dispose(); }); }
  const rig = {root,body,head,legs,arms,hatG,crown,expression,dispose,look:L,face:'',props:{},phase:0,seed:Math.random()*10,path:[],targetRot:0};
  rig.followPose = followPose(rig);
  return rig;
}

export function makeOyen() {
  const root=new T.Group(), head=joint(root,0,.44,.27), tail=joint(root,0,.31,-.235);
  const orange='#f79839', stripe='#ac4b28';
  sculpt(root,(o,ring)=>{
    o(orange,0,.268,0,.166,.16,.294);
    o(ivory,0,.237,.145,.143,.14,.181);
    ring('#137d7c',0,.346,.22,.154,.14,.31,0,Math.PI/2);
    o(gold,0,.292,.358,.033,.036,.032);
  });
  sculpt(head,(o,ring,lathe)=>{
    o(orange,0,0,0,.218,.179,.168);
    for(const s of sides) {
      o(orange,s*.139,.129,0,.069,.129,.061,-s*.34);
      o('#fc9988',s*.148,.152,.046,.034,.063,.022,-s*.34);
      o(ivory,s*.052,-.062,.131,.084,.064,.041);
      o(ink,s*.088,.006,.15,.029,.043,.016);
      o('#ffffff',s*.087-.008,.02,.167,.009,.011,.004);
      o(stripe,s*.178,-.018,.097,.037,.01,.009,s*.28,0,s*.7);
    }
    for(const k of [-1,0,1]) o(stripe,k*.048,.126,.113,.013,.053,.011,-k*.19,-.79);
    o('#76352c',0,-.05,.175,.024,.016,.014);
  });
  sculpt(tail,o=>{
    o(orange,0,.139,0,.041,.18,.041);
    o(ivory,0,.292,.012,.042,.064,.042,0,.39);
  });
  const legs = sides.flatMap(s=>sides.map(t=>{
    const g=joint(root,s*.088,.208,t*.153);
    sculpt(g,o=>{
      o(orange,0,-.075,0,.049,.115,.053);
      o(ivory,0,-.166,.012,.058,.043,.069);
    });
    return g;
  }));
  root.scale.setScalar(1.6);
  return {root,head,tail,legs,cat:true,phase:0,seed:Math.random()*10,path:[],targetRot:0,
    dispose(){root.traverse(m=>{if(m.material===clay)m.geometry.dispose();});}};
}
