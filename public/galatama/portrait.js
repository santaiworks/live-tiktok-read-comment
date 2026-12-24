import * as T from '/vendor/three.module.js';

// One reusable studio, drawn only on reveal, using the pond's WebGL context.
export function makePortrait(renderer,canvas){
 const studio=new T.Scene(), lens=new T.OrthographicCamera(-2,2,1.035,-1.035,.05,20);
 lens.position.z=6;
 const body=new T.Group();studio.add(body);
 const key=new T.DirectionalLight(0xfff5df,2.15);key.position.set(-3,6,4);
 studio.add(key,new T.HemisphereLight(0xe2fcff,0x91b3cf,1.7));
 const backdrop=new T.ShaderMaterial({
   uniforms:{aura:{value:new T.Color()}},
   vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 v;uniform vec3 aura;
   float noise(vec2 p){return fract(sin(dot(p,vec2(32.11,47.7)))*2321.37);}
   void main(){
    vec2 uv=v-.5;float d=length(uv*vec2(1.45,1.));
    vec3 c=mix(vec3(.003,.023,.055),aura*.22+vec3(.012,.15,.19),1.-smoothstep(.0,.78,d));
    float s=v.x-.23*v.y;
    float rays=pow(.5+.5*sin(46.*s+.8*sin(106.*s)),6.)*.1;
    c+=vec3(.58,1.,1.)*(rays+.08)*pow(v.y,3.);
    for(int i=0;i<2;i++){
      vec2 g=v*vec2(26.,13.)+float(i)*4.75;
      float f=noise(floor(g));
      float r=length(fract(g)-vec2(f,.25+f*.5));
      c+=(aura+.35)*smoothstep(.85,1.,f)*(1.-smoothstep(.01,.12,r));
    }
    c+=aura*.33*(1.-smoothstep(.001,.004,abs(length(uv*vec2(1.94,1.))-.43)));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
   }`});
 const sky=new T.Mesh(new T.PlaneGeometry(4.01,2.08),backdrop);sky.position.z=-2;studio.add(sky);
 const skin=document.createElement('canvas');skin.width=768;skin.height=320;
 const ctx=skin.getContext('2d'),tex=new T.CanvasTexture(skin);tex.colorSpace=T.SRGBColorSpace;
 const shell=new T.MeshStandardMaterial({map:tex,metalness:.21,roughness:.41});
 const fin=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.58});
 const edge=new T.MeshBasicMaterial({color:0xffeda3});
 const white=new T.MeshBasicMaterial({color:0xfffbef});
 const black=new T.MeshBasicMaterial({color:0x061a29});
 const sphere=new T.SphereGeometry(1,24,16);
 function oval(material,x,y,z,w,h,d){
  const mesh=new T.Mesh(sphere,material);mesh.scale.set(w,h,d);mesh.position.set(x,y,z);body.add(mesh);return mesh;
 }
 // Horizontal rings taper from mouth to tail, with UVs running down the flank.
 const geo=new T.PlaneGeometry(1,1,48,40);
 const pos=geo.attributes.position;
 for(let j=0;j<=40;j++)for(let i=0;i<=48;i++){
   const u=i/48,theta=Math.PI*j/40;
   const r=Math.pow(Math.max(0,Math.sin(u*Math.PI)),.64)*(1.23-.72*u)+u*.12;
   pos.setXYZ(j*49+i,-1.47+2.45*u,.57*r*Math.cos(theta),.42*r*Math.sin(theta));
 }
 geo.computeVertexNormals();
 body.add(new T.Mesh(geo,shell));
 function blade(coords,z,material=fin){
   const shape=new T.Shape(coords.map(([x,y])=>new T.Vector2(x,y)));
   const mesh=new T.Mesh(new T.ShapeGeometry(shape),material);
   mesh.position.z=z;body.add(mesh);return mesh;
 }
 blade([[.86,.14],[1.16,.28],[1.61,.61],[1.52,.2],[1.36,.01],[1.57,-.27],[1.61,-.59],[1.18,-.32],[.86,-.12]],-.01);
 blade([[-.65,.41],[-.28,.81],[-.22,.71],[.03,.78],[.35,.38],[.63,.21]],-.03);
 blade([[.06,-.3],[.62,-.62],[.5,-.24]],-.04);
 blade([[-.66,-.13],[-.26,-.1],[.07,-.39],[-.17,-.46],[-.48,-.35]],.465);
 blade([[-.65,-.13],[-.3,-.15],[-.01,-.365]],.47,edge);
 const barbels=[];
 for(const dir of [-1,1]){
   const curve=new T.QuadraticBezierCurve3(new T.Vector3(-1.41,-.06,.17),new T.Vector3(-1.89,-.26,.23),new T.Vector3(-1.03+dir*.22,-.51+dir*.12,.43));
   const whisker=new T.Mesh(new T.TubeGeometry(curve,14,.012,6,false),edge);
   barbels.push(whisker);body.add(whisker);
 }
 const ribbons=[1,-1].map(s=>blade([[1.08,s*.23],[1.6,s*.61],[1.84,s*.65],[1.52,s*.46]],-.05,edge));
 const crest=blade([[-1.32,.19],[-1.03,.6],[-.96,.4],[-.67,.74],[-.75,.31]],-.02,edge);
 oval(edge,-1.09,.095,.332,.143,.146,.048);
 oval(black,-1.09,.095,.364,.112,.117,.045);
 oval(white,-1.12,.143,.409,.039,.039,.012);
 oval(black,-1.361,-.064,.203,.102,.015,.009).rotation.z=.13;
 const output=canvas.getContext('2d');
 return (h,hue)=>{
   const n=h.rank,v=h.pond;
   const base=new T.Color(hue).offsetHSL((v-2)*.025,.1,-.13);
   const koi=/Koi/.test(h.fish),cat=/Lele|Baung|Patin/.test(h.fish);
   const long=/Naga|Arwana|Gabus|Toman|Belida/.test(h.fish);
   const disk=/Gurame|Bawal|Nila|Mujair/.test(h.fish);
   barbels.forEach(b=>b.visible=cat||n===6);
   let accent=['#ff8043','#3979ec','#f3492e','#ffc04b','#f34259','#47f0df'][v];
   if(koi)accent='#ed4921';
   if(cat)accent='#ed9c47';
   if(long&&n>=4)accent=n===6?'#ffa431':'#ed5c26';
   backdrop.uniforms.aura.value.set(hue);fin.color.set(accent);
   edge.color.set(n===6?'#fff5cf':hue);
   crest.visible=n===6;ribbons.forEach(o=>o.visible=n>=4);
   const gradient=ctx.createLinearGradient(0,0,0,320);
   gradient.addColorStop(0,'#092738');gradient.addColorStop(.25,base.getStyle());
   gradient.addColorStop(.58,hue);gradient.addColorStop(.87,'#fff3cf');gradient.addColorStop(1,'#adcccd');
   ctx.fillStyle=gradient;ctx.fillRect(0,0,768,320);
   if(koi||cat){
     const coat=ctx.createLinearGradient(0,0,0,320);
     coat.addColorStop(0,koi?'#8d9abb':'#102539');
     coat.addColorStop(.48,koi?'#faf4e7':'#63878d');
     coat.addColorStop(1,'#fff2cc');
     ctx.fillStyle=coat;ctx.fillRect(0,0,768,320);
   }
   if(koi){
     const patches=h.fish==='Koi Tancho'?1:6;
     for(let i=0;i<patches;i++){
       ctx.fillStyle=h.fish==='Koi Sanke'&&i%3===1?'#172430':'#ec341a';
       const x=i?148+i*91:133,y=i?102+30*Math.cos(i*4+v):64;
       for(let j=0;j<3;j++){
         ctx.beginPath();ctx.ellipse(x+j*13,y+14*Math.sin(i+j),34,36,(j-1)*.6,0,Math.PI*2);ctx.fill();
       }
     }
   }else if(!cat)for(let i=0;i<7;i++){
     ctx.fillStyle=accent;ctx.globalAlpha=.72;
     ctx.beginPath();ctx.ellipse(275+i*75,100+38*Math.sin(i*3+v),v%2?15:29,n<2?21:68,.32,0,Math.PI*2);ctx.fill();
   }
   ctx.globalAlpha=1;
   if(!cat)for(let j=1;j<16;j++)for(let i=0;i<21;i++){
     const x=208+i*28+(j%2)*14,y=j*19;
     ctx.beginPath();ctx.arc(x,y,15,-.81,.81);ctx.lineWidth=3;ctx.strokeStyle='#07253442';ctx.stroke();
     ctx.beginPath();ctx.arc(x+3,y,15,-.81,.29);ctx.lineWidth=2;ctx.strokeStyle='#ffffff81';ctx.stroke();
   }
   ctx.beginPath();ctx.ellipse(148,156,48,66,0,-1.24,1.27);ctx.strokeStyle='#061f3266';ctx.lineWidth=6;ctx.stroke();
   tex.needsUpdate=true;
   body.rotation.set(-.12,.15,.11);
   body.scale.set(n===6?1:1.06,cat ? .76:long ? .79:disk?1.18:koi ? .94:1,1);
   const w=renderer.domElement.width,hh=Math.round(w*canvas.height/canvas.width);
   renderer.setViewport(0,0,w,hh);
   renderer.render(studio,lens);
   output.drawImage(renderer.domElement,0,renderer.domElement.height-hh,w,hh,0,0,canvas.width,canvas.height);
   renderer.setViewport(0,0,w,renderer.domElement.height);
 };
}
