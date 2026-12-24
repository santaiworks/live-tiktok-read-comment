import { randomInt } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const ponds=['Bambu','Teratai','Cemara','Batu Hijau','Senja','Kabut'];
const species=[
 ['Nila','Gurame','Mas Kaca','Koi Kohaku','Arwana Emas','Koi Aurora','Naga Surya'],
 ['Mujair','Patin','Gurame Biru','Koi Tancho','Belida Perak','Koi Sakura','Naga Bulan'],
 ['Tawes','Bawal','Patin Hijau','Baung','Toman Bara','Toman Petir','Leviatan Api'],
 ['Lele','Gabus','Baung Batu','Mahseer','Patin Albino','Mahseer Giok','Raja Obsidian'],
 ['Mas','Jelawat','Nila Jingga','Koi Sanke','Arwana Merah','Arwana Senja','Naga Fajar'],
 ['Sepat','Betutu','Mas Salju','Toman','Gabus Emas','Belida Nebula','Raja Bintang']
];
const grades=['C','B','A','R','SR','SR+','SR++'];
// Slots per 10,000 casts, ordered C, B, A, R, SR, SR+, SR++.
const odds=[
  [7000,1600,900,450,40,8,2],
  [2500,2800,2200,2100,270,100,30]
];
for(const row of odds){
  if(row.length!==grades.length||row.some(n=>!Number.isInteger(n)||n<0)||row.reduce((a,b)=>a+b,0)!==10000)
    throw new Error('Invalid Galatama odds');
}

function fromSlot(slot,boost){
  const row=odds[boost?1:0];
  for(let rank=row.length-1;rank>=0;rank--){
    if(slot<row[rank])return rank;
    slot-=row[rank];
  }
  throw new RangeError('Invalid fishing roll');
}

// Live draws use an unbiased integer. Tests may inject a roll in [0,1).
export function gradeIndex(roll,boost){
  if(roll===undefined)return fromSlot(randomInt(10000),boost);
  if(!Number.isFinite(roll)||roll<0||roll>=1)throw new RangeError('Invalid fishing roll');
  return fromSlot(Math.floor(roll*10000),boost);
}
const weights=[150,1200,2600,4200,10500,16000,22000,35000];
const roundMs=300000;
export function createLake(file,send,say,random=undefined,clock=Date.now){
  const draw=max=>random ? Math.floor(random()*max) : randomInt(max);
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS players(uid TEXT PRIMARY KEY,name TEXT,pond INTEGER,roses INTEGER DEFAULT 0,due INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS waiting ON players(due) WHERE due>0;
    CREATE TABLE IF NOT EXISTS catches(id INTEGER PRIMARY KEY,uid TEXT,name TEXT,pond INTEGER,fish TEXT,tier INTEGER,g INTEGER,boost INTEGER,at INTEGER,round INTEGER);
    CREATE INDEX IF NOT EXISTS leaders ON catches(round,g DESC);
    CREATE INDEX IF NOT EXISTS recent ON catches(uid,id DESC);
    CREATE INDEX IF NOT EXISTS personal ON catches(uid,g DESC);
    CREATE INDEX IF NOT EXISTS records ON catches(g DESC);`);
  if(!db.prepare('PRAGMA table_info(catches)').all().some(c=>c.name==='grade')){
    db.exec('ALTER TABLE catches ADD COLUMN grade TEXT');
  }
  const stmt=q=>db.prepare(q);
  const join=stmt('INSERT INTO players(uid,name,pond) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name');
  const cast=stmt('UPDATE players SET due=? WHERE uid=? AND due=0');
  const move=stmt('UPDATE players SET pond=? WHERE uid=? AND due=0');
  const rose=stmt('UPDATE players SET roses=roses+? WHERE uid=?');
  const ready=stmt('SELECT * FROM players WHERE due>0 AND due<=? ORDER BY due LIMIT 500');
  const finish=stmt('UPDATE players SET due=0, roses=roses-? WHERE uid=?');
  const save=stmt('INSERT INTO catches(uid,name,pond,fish,tier,g,boost,at,round,grade) VALUES(?,?,?,?,?,?,?,?,?,?)');
  const top=stmt('SELECT name,fish,g,pond,grade FROM catches WHERE round=? ORDER BY g DESC,id LIMIT 3');
  const best=stmt('SELECT name,fish,g FROM catches ORDER BY g DESC LIMIT 1');
  const recent=stmt('SELECT fish,g,grade FROM catches WHERE uid=? ORDER BY id DESC LIMIT 3');
  const mine=stmt('SELECT fish,g FROM catches WHERE uid=? ORDER BY g DESC LIMIT 1');
  const active=stmt('SELECT pond,count(*) n FROM players WHERE due>0 GROUP BY pond');
  const focus=stmt('SELECT name,pond,roses,due FROM players WHERE due>0 ORDER BY due LIMIT 1');

  let round=Math.floor(clock()/roundMs),lastVoice=-Infinity,notice='',until=0,highlight=null;
  // Public seat IDs stay local to this process. Never send TikTok IDs to the overlay.
  const inbox=new Map(), seats=Array(100).fill(null), waiting=new Map();
  const player=stmt('SELECT name,pond,roses,due FROM players WHERE uid=?');
  let cursor=-1, start=-Infinity, serial=0;
  function stage(uid,p,now,result=null){
    let view=seats.find(s=>s?.uid===uid)||waiting.get(uid);
    if(!view){
      view={uid,number:++serial,visits:0};
      waiting.set(uid,view);
      if(waiting.size>256)waiting.delete(waiting.keys().next().value);
    }
    Object.assign(view,{name:p.name,pond:p.pond,roses:p.roses,due:p.due,result,screened:false,expires:now+60000});
  }
  for(const p of db.prepare('SELECT * FROM players WHERE due>0 ORDER BY due LIMIT 256').all())stage(p.uid,p,clock());
  function direct(now){
    for(const [id,p] of waiting)if(now>=p.expires)waiting.delete(id);
    const advance=now-start>=4500;
    if(advance && seats[cursor]){
      const s=seats[cursor];
      s.visits++;
      if(waiting.size && !s.due)seats[cursor]=null;
    }
    for(let i=0;i<seats.length;i++){
      if(seats[i]?.expires<=now)seats[i]=null;
      if(!seats[i]&&waiting.size){
        const s=waiting.values().next().value;
        seats[i]=s;waiting.delete(s.uid);
      }
    }
    if(advance||!seats[cursor]){
      const first=seats.findIndex(s=>s&&s.visits===0);
      let next=-1;
      for(let j=1;j<=seats.length;j++){
        const i=(cursor+j)%seats.length;
        if(seats[i] && (first<0||!seats[i].visits)){next=i;break}
      }
      // Show the rarest unseen catch before continuing the rotation.
      for(let i=0;i<seats.length;i++){
        const a=seats[i];
        if(a?.result?.rank>=3&&!a.screened&&
          (seats[next]?.screened||a.result.rank>(seats[next]?.result?.rank??-1)))next=i;
      }
      cursor=next;start=now;
      if(seats[next]?.result)seats[next].screened=true;
    }
    return {seats:seats.map(s=>s&&({number:s.number,name:s.name,pond:s.pond,roses:s.roses,
      active:!!s.due,result:s.result})),camera:cursor,shotAge:now-start};
  }
  function receive(m){
    if(!m.uid||m.uid==='unknown')return;
    const gift=m.kind==='gift' && /^(rose|mawar)$/i.test(m.gift);
    if(!gift && m.kind!=='chat' && m.kind!=='join')return;
    const item=inbox.get(m.uid)||{name:m.name,roses:0};
    if(m.kind==='join')item.cast=true;
    else if(gift)item.roses+=Math.max(1,Math.trunc(Number(m.count)||1));
    else{
      const text=m.text.trim().toLowerCase();
      const pond=text.match(/^!(?:kolam|spot)\s*([1-6])$/);
      if(pond)item.pond=Number(pond[1])-1;
      if(text==='!history'||text==='!riwayat')item.history=true;
      else if(text==='!rekor')item.record=true;
      else if(m.moderator && /^!mc (gas|waktu|juara)$/.test(text))item.mc=text.slice(4);
      else item.cast=true;
    }
    inbox.set(m.uid,item);
  }
  function tick(){
    const now=clock(),next=Math.floor(now/roundMs),seconds=Math.ceil(((next+1)*roundMs-now)/1000);
    let voice='',winner=null,featured=null,note='';
    if(next!==round && next===round+1)winner=top.get(round);
    const kg=g=>(g/1000).toFixed(2).replace('.',',');
    const leader=p=>p?p.name+' memimpin dengan '+p.fish+' seberat '+kg(p.g)+' kilo!':'Posisi pertama masih kosong. Siapa duluan?';
    const batch=ready.all(now),changes=new Map(),landed=[];
    if(inbox.size||batch.length){
      db.exec('BEGIN IMMEDIATE');
      try{
        for(const [uid,m] of inbox){
          join.run(uid,m.name,draw(species.length));
          if(m.pond!=null)move.run(m.pond,uid);
          if(m.roses){
            rose.run(m.roses,uid);
            note='🌹 '+m.name+' · +'+m.roses+' umpan spesial';
          }
          if(m.cast||m.roses)cast.run(now+5000+draw(6000),uid);
          if(m.history){
            const history=recent.all(uid).map(r=>(r.grade?r.grade+' ':'')+r.fish+' '+kg(r.g)+' kg');
            note=m.name+' · '+(history.join(' / ')||'Belum ada tangkapan');
          }
          if(m.cast||m.roses)changes.set(uid,{p:player.get(uid)});
          if(m.record){
            const r=mine.get(uid);
            note=m.name+' · '+(r?r.fish+' '+kg(r.g)+' kg':'Belum ada tangkapan');
          }
          if(m.mc)voice=m.name+' bilang, '+({gas:'Ayo, gulung terus! Mana suara pemancing kita?',waktu:'Sisa '+seconds+' detik, gas!',juara:leader(top.get(next))})[m.mc];
        }
        for(const row of batch){
          // Include gifts already received in this transaction before resolving the cast.
          const p=changes.has(row.uid)?{...row,...changes.get(row.uid).p}:row;
          const boost=Number(p.roses>0),r=random?.();
          const rank=gradeIndex(r,boost),label=grades[rank];
          const tier=[0,1,1,2,3,3,3][rank]; // retained for older statistics
          const g=weights[rank]+draw(weights[rank+1]-weights[rank]);
          const fish=species[p.pond][rank];
          const {lastInsertRowid:id}=save.run(p.uid,p.name,p.pond,fish,tier,g,boost,now,next,label);
          finish.run(boost,p.uid);
          const result={id,name:p.name,pond:p.pond,fish,g,tier,rank,label,boost,at:now};
          landed.push({id,name:p.name,fish,g,label,rank});
          changes.set(p.uid,{p:{...p,due:0,roses:p.roses-boost},result});
          if(!featured||featured.g<g)featured=result;
        }
        db.exec('COMMIT');
        for(const [uid,{p,result}] of changes)stage(uid,p,now,result);
        inbox.clear();
      }catch(e){db.exec('ROLLBACK');throw e}
    }
    round=next;
    if(winner)note=voice='Juara ronde tadi, '+winner.name+'! '+winner.fish+', '+kg(winner.g)+' kilo!';
    if(note){notice=note;until=now+4000}
    if(featured&&(!highlight||now-highlight.at>=3000||featured.tier>highlight.tier))highlight=featured;
    if(highlight&&now-highlight.at>=3500)highlight=null;
    const counts=ponds.map(()=>0);
    for(const p of active.all())counts[p.pond]=p.n;
    const angler=focus.get();
    if(!voice && now-lastVoice>=7500){
      if(featured)voice='Strike! '+featured.name+' dapat '+featured.fish+', tier '+featured.label+', '+kg(featured.g)+' kilo! '+(featured.tier>=2?'Mantap, ikan langka!':'Siapa bisa salip?');
      else if(angler&&now-lastVoice>=16000)voice='Pelampung '+angler.name+' mulai goyang. Siap tarik!';
    }
    if(voice && (winner || now-lastVoice>=2000)){say(voice,true);lastVoice=now}
    send({type:'lake',...direct(now),landed,ponds,counts,angler,seconds,highlight,top:top.all(next),best:best.get(),notice:until>now?notice:''});
  }
  return {receive,tick,close:()=>db.close()};
}
