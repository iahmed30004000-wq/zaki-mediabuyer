/* ───── عالم الشركة ثلاثي الأبعاد (three.js r128) فوق حالة الخريطة MAP ───── */
let W3=null;
const U=0.1;/* بكسل الخريطة ← وحدة */
const wx=x=>(x-MW/2)*U, wz=y=>y*U;
function w3Mat(c,o){o=Object.assign({roughness:.62,metalness:.04},o||{});if(o.emissive)o.emissive=new THREE.Color(o.emissive).convertSRGBToLinear();const m=new THREE.MeshStandardMaterial(o);m.color=new THREE.Color(c).convertSRGBToLinear();return m}
function w3Box(w,h,d,m,x,y,z,cast){const g=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);g.position.set(x,y,z);g.castShadow=cast!==false;g.receiveShadow=true;return g}
function w3Cyl(rt,rb,h,m,x,y,z,seg){const g=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg||20),m);g.position.set(x,y,z);g.castShadow=true;g.receiveShadow=true;return g}
function w3Sph(r,m,x,y,z,ws,hs){const g=new THREE.Mesh(new THREE.SphereGeometry(r,ws||24,hs||18),m);g.position.set(x,y,z);g.castShadow=true;return g}
function mix(a,b,t){const A=new THREE.Color(a),B=new THREE.Color(b);return A.lerp(B,t)}
function iconImg(ic,col){return new Promise(res=>{const sym=document.getElementById('i-'+ic);if(!sym)return res(null);
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="${col}">${sym.innerHTML}</svg>`;const im=new Image();im.onload=()=>res(im);im.onerror=()=>res(null);im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)})}
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function textSprite(txt,o){o=Object.assign({fs:44,bg:'#ffffff',fg:'#171A2B',pad:22,h:.9},o);const c=document.createElement('canvas'),ctx=c.getContext('2d');
 ctx.font=`800 ${o.fs}px "Baloo Bhaijaan 2","Noto Kufi Arabic",sans-serif`;const tw=Math.ceil(ctx.measureText(txt).width)+o.pad*2+(o.icon?o.fs+10:0);c.width=tw;c.height=o.fs*1.7;
 ctx.font=`800 ${o.fs}px "Baloo Bhaijaan 2","Noto Kufi Arabic",sans-serif`;ctx.direction='rtl';rr(ctx,2,2,c.width-4,c.height-4,c.height/2-2);ctx.fillStyle=o.bg;ctx.fill();
 if(o.icon)ctx.drawImage(o.icon,o.pad-4,(c.height-o.fs)/2,o.fs,o.fs);
 ctx.fillStyle=o.fg;ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillText(txt,c.width-o.pad,c.height/2+3);
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;t.encoding=THREE.sRGBEncoding;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:true,transparent:true}));s.scale.set(o.h*c.width/c.height,o.h,1);s.renderOrder=5;return s}
async function signTex(k){const s=S[k],col=SCOL[k]||'#7A8197',c=document.createElement('canvas');c.width=512;c.height=150;const ctx=c.getContext('2d');
 rr(ctx,4,4,504,142,30);ctx.fillStyle='#ffffff';ctx.fill();ctx.lineWidth=6;ctx.strokeStyle=col;ctx.stroke();
 const lg=await logoImg(k);ctx.beginPath();ctx.arc(436,75,46,0,7);ctx.fillStyle=lg?'#ffffff':col;ctx.fill();if(lg){ctx.save();ctx.clip();ctx.drawImage(lg,394,33,84,84);ctx.restore();ctx.lineWidth=4;ctx.strokeStyle=col;ctx.stroke()}else{const im=await iconImg(s.ic,'#ffffff');if(im)ctx.drawImage(im,404,43,64,64)}
 ctx.font='800 50px "Baloo Bhaijaan 2","Noto Kufi Arabic",sans-serif';ctx.direction='rtl';ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillStyle='#171A2B';
 let n=s.n;while(ctx.measureText(n).width>330&&n.length>4)n=n.slice(0,-1);ctx.fillText(n===s.n?n:n+'…',372,80);
 const t=new THREE.CanvasTexture(c);t.anisotropy=4;t.encoding=THREE.sRGBEncoding;return t}

function w3Room(k,r,scene){const col=SCOL[k]||'#7A8197',g=new THREE.Group(),x=wx(r.x+r.w/2),z=wz(r.y+r.h/2),w=r.w*U,d=r.h*U;
 g.add(w3Box(w,.3,d,w3Mat(mix(col,'#ffffff',.55)),x,.15,z,false));
 const wall=w3Mat(mix(col,'#ffffff',.25));
 g.add(w3Box(w,1.3,.18,wall,x,.95,z-d/2+.09));g.add(w3Box(.18,1.3,d,wall,x-w/2+.09,.95,z));g.add(w3Box(.18,1.3,d,wall,x+w/2-.09,.95,z));
 g.add(w3Box(w,.12,.24,w3Mat(col),x,1.66,z-d/2+.1));
 const desk=w3Mat('#F3F1EC'),leg=w3Mat('#B9C3CE');
 g.add(w3Box(2.4,.12,1,desk,x+w/2-2,1.02,z-d/2+1));[[-1.1,-.4],[1.1,-.4],[-1.1,.4],[1.1,.4]].forEach(([a,b])=>g.add(w3Box(.08,.72,.08,leg,x+w/2-2+a,.66,z-d/2+1+b)));
 g.add(w3Box(1.2,.75,.08,w3Mat('#2A2F48'),x+w/2-2,1.55,z-d/2+.75));
 const scr=new THREE.Mesh(new THREE.PlaneGeometry(1.06,.62),new THREE.MeshBasicMaterial({color:col}));scr.position.set(x+w/2-2,1.55,z-d/2+.795);g.add(scr);
 g.add(w3Cyl(.26,.2,.36,w3Mat('#E07B4C'),x-w/2+.7,.48,z-d/2+.7,14));const lf=w3Mat('#36A26A');
 [[0,.9,0,.42],[.18,.75,.1,.3],[-.16,.8,-.06,.32]].forEach(([a,b,c,s])=>{const m=w3Sph(s,lf,x-w/2+.7+a,b+.3,z-d/2+.7+c,10,8);m.scale.y=1.35;g.add(m)});
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(4,1.17),new THREE.MeshBasicMaterial({transparent:true}));(W3.signs=W3.signs||{})[k]=sign;sign.position.set(x-.3,2.6,z-d/2+.3);sign.rotation.x=-.5;g.add(sign);
 signTex(k).then(t=>{sign.material.map=t;sign.material.needsUpdate=true});
 g.add(w3Box(2.6,.06,.5,w3Mat(mix(col,'#ffffff',.3)),x,.33,z+d/2-.2,false));
 const hit=new THREE.Mesh(new THREE.BoxGeometry(w,2,d),new THREE.MeshBasicMaterial({visible:false}));hit.position.set(x,1,z);hit.userData={room:k};g.add(hit);W3.hits.push(hit);
 scene.add(g)}

function w3Home(r,scene){const g=new THREE.Group(),x=wx(r.x+r.w/2),z=wz(r.y+r.h/2),w=r.w*U,d=r.h*U;
 g.add(w3Box(w,.3,d,w3Mat('#D8B48A'),x,.15,z,false));
 for(let i=0;i<Math.floor(w/1.2);i++)g.add(w3Box(.04,.01,d-.2,w3Mat('#C49A6C'),x-w/2+.6+i*1.2,.31,z,false));
 const wall=w3Mat('#FFFFFF');g.add(w3Box(w,2,.22,wall,x,1.3,z-d/2+.11));g.add(w3Box(.22,2,d,wall,x-w/2+.11,1.3,z));g.add(w3Box(.22,2,d,wall,x+w/2-.11,1.3,z));
 for(let i=0;i<4;i++){const wx_=x-w/2+4+i*(w-8)/3;g.add(w3Box(3,1.2,.1,w3Mat('#9FD3FF',{emissive:'#5FA8E8',emissiveIntensity:.25}),wx_,1.4,z-d/2+.24))}
 const sofa=w3Mat('#5B6CF2');g.add(w3Box(4,.6,1.2,sofa,x+w/2-4,.6,z+d/2-1.4));g.add(w3Box(4,.9,.3,sofa,x+w/2-4,.95,z+d/2-.9));
 g.add(w3Box(1.8,.4,1,w3Mat('#C79A6A'),x+w/2-4,.5,z+d/2-3));
 g.add(w3Cyl(.6,.6,.08,w3Mat('#E5679A'),x-w/2+3,.36,z+d/2-2.4,32));
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.4,1.2),new THREE.MeshBasicMaterial({transparent:true}));sign.position.set(x,2.65,z-d/2+.24);g.add(sign);
 const c=document.createElement('canvas');c.width=640;c.height=140;const ctx=c.getContext('2d');rr(ctx,4,4,632,132,36);ctx.fillStyle='#171A2B';ctx.fill();ctx.font='800 70px "Baloo Bhaijaan 2",sans-serif';ctx.fillStyle='#7CF3FF';ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';ctx.fillText('المكتب',320,76);
 sign.material.map=new THREE.CanvasTexture(c);sign.material.needsUpdate=true;
 scene.add(g)}

function w3PersonP(k){const a=ST.A[k],h=hsh(k),L=look(k),m=L.m,g=new THREE.Group(),parts={};
 const skin=m['#B28B67']||'#D4A285',shirt=m['#FF4133']||'#5B6CF2',pants=k==='ahmad'?'#2A2D38':['#2B44FF','#2F3676','#3A3F5C'][(h>>10)%3];
 const legM=w3Mat(pants);parts.l1=w3Cyl(.13,.12,.8,legM,-.16,.4,0,10);parts.l2=w3Cyl(.13,.12,.8,legM,.16,.4,0,10);
 [parts.l1,parts.l2].forEach(l=>{l.geometry.translate(0,-.4,0);l.position.y=.8;g.add(l)});
 const body=w3Cyl(.36,.42,.95,w3Mat(shirt),0,1.25,0);g.add(body);
 const shoulder=w3Sph(.36,w3Mat(shirt),0,1.7,0,20,12);shoulder.scale.y=.55;g.add(shoulder);
 const armM=w3Mat(shirt);parts.a1=w3Cyl(.1,.09,.75,armM,-.46,1.65,0,10);parts.a2=w3Cyl(.1,.09,.75,armM,.46,1.65,0,10);
 [parts.a1,parts.a2].forEach(a_=>{a_.geometry.translate(0,-.37,0);g.add(a_)});
 g.add(w3Cyl(.12,.12,.2,w3Mat(skin),0,1.9,0,10));
 const head=new THREE.Group();head.position.y=2.25;g.add(head);parts.head=head;
 head.add(w3Sph(.36,w3Mat(skin),0,0,0));
 const eye=w3Mat('#1C1A22');[-.13,.13].forEach(ex=>head.add(w3Sph(.045,eye,ex,.03,.33,10,8)));
 if(a.fem){const hj=w3Mat(m['#8991DC']||'#8991DC');const hood=w3Sph(.43,hj,0,.05,-.06);hood.scale.set(1,1.05,1);head.add(hood);
  const face=w3Sph(.3,w3Mat(skin),0,-.02,.14);face.scale.set(.95,1.05,.75);head.add(face);[-.11,.11].forEach(ex=>head.add(w3Sph(.042,eye,ex,.02,.37,10,8)));
  const drape=w3Cyl(.34,.5,.5,hj,0,-.38,-.02);head.add(drape)}
 else{const hair=w3Mat(m['#191847']||HAIR[(h>>3)%HAIR.length]);const cap=new THREE.Mesh(new THREE.SphereGeometry(.38,24,12,0,Math.PI*2,0,Math.PI*.5),hair);cap.position.y=.03;cap.rotation.x=-.25;cap.castShadow=true;head.add(cap);
  if(k==='ahmad'||L.head==='ShortBeard'){const beard=new THREE.Mesh(new THREE.SphereGeometry(.37,24,12,0,Math.PI*2,Math.PI*.55,Math.PI*.45),hair);beard.position.set(0,.02,.03);beard.scale.set(1,1.15,1);head.add(beard);
   const mo=w3Box(.2,.05,.05,hair,0,-.1,.35);head.add(mo)}}
 return {g,parts}}
function w3BotP(k){const a=ST.A[k],g=new THREE.Group(),parts={},c=a.off?'#AEB4C6':a.c,cd=mix(c,'#000000',.28);
 const legM=w3Mat(cd,{metalness:.3,roughness:.4});parts.l1=w3Cyl(.12,.12,.7,legM,-.17,.75,0,12);parts.l2=w3Cyl(.12,.12,.7,legM,.17,.75,0,12);
 [parts.l1,parts.l2].forEach(l=>{l.geometry.translate(0,-.35,0);g.add(l)});
 const body=w3Box(.86,.9,.6,w3Mat(c,{metalness:.25,roughness:.35}),0,1.25,0);g.add(body);
 const lamp=w3Sph(.09,new THREE.MeshStandardMaterial({color:'#5CFFC2',emissive:'#5CFFC2',emissiveIntensity:1.2}),0,1.3,.31,12,10);g.add(lamp);parts.lamp=lamp;
 const armM=w3Mat(cd,{metalness:.3,roughness:.4});parts.a1=w3Cyl(.09,.09,.7,armM,-.53,1.6,0,10);parts.a2=w3Cyl(.09,.09,.7,armM,.53,1.6,0,10);[parts.a1,parts.a2].forEach(x=>{x.geometry.translate(0,-.35,0);g.add(x)});
 const head=new THREE.Group();head.position.y=2.15;g.add(head);parts.head=head;
 head.add(w3Box(.9,.7,.7,w3Mat(c,{metalness:.25,roughness:.3}),0,0,0));
 head.add(w3Box(.7,.34,.05,w3Mat('#141726',{roughness:.15,metalness:.5}),0,.02,.36,false));
 const em=new THREE.MeshStandardMaterial({color:'#7CFFD4',emissive:'#7CFFD4',emissiveIntensity:1.4});parts.eyes=[w3Box(.1,.12,.02,em,-.15,.02,.39,false),w3Box(.1,.12,.02,em,.15,.02,.39,false)];parts.eyes.forEach(e=>head.add(e));parts.em=em;
 head.add(w3Cyl(.025,.025,.3,w3Mat('#555B75'),0,.5,0,8));const bulb=w3Sph(.08,new THREE.MeshStandardMaterial({color:'#FF5A5F',emissive:'#FF5A5F',emissiveIntensity:1.5}),0,.68,0,12,10);head.add(bulb);parts.bulb=bulb;
 [-.48,.48].forEach(x=>head.add(w3Box(.08,.3,.3,w3Mat(cd),x,0,0)));
 return {g,parts}}

async function w3Build(){const host=document.getElementById('w3d');if(!host||!window.THREE)return;
 if(W3&&W3.mapRef===MAP){host.appendChild(W3.renderer.domElement);w3Resize();return}
 if(W3){W3.renderer.dispose();cancelAnimationFrame(W3.raf)}
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 const scene=new THREE.Scene(),dark=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
 scene.background=skyTex(dark);scene.fog=new THREE.Fog(dark?'#1E2350':'#DCEBFF',55,110);
 const cam=new THREE.PerspectiveCamera(34,1,.5,300);
 scene.add(new THREE.HemisphereLight(dark?'#B8C4FF':'#FFFFFF',dark?'#2A2440':'#B9A792',dark?.7:.62));
 const sun=new THREE.DirectionalLight(dark?'#C9D4FF':'#FFF1DA',dark?.65:.78);sun.position.set(-18,40,22);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);const sc=sun.shadow.camera;sc.left=-30;sc.right=30;sc.top=40;sc.bottom=-40;sc.near=1;sc.far=120;sun.shadow.bias=-.0006;scene.add(sun);scene.add(sun.target);
 const L=MAP.L,H=L._H*U;
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(80,H+60),w3Mat(dark?'#253048':'#BFD9B4'));ground.rotation.x=-Math.PI/2;ground.position.set(0,0,H/2);ground.receiveShadow=true;scene.add(ground);
 const street=w3Mat(dark?'#3A4064':'#E4E1DA');Object.keys(L).forEach(k=>{const r=L[k];if(r&&r.cy!=null&&k!=='home')scene.add(w3Box(r.w*U+MGAP*U,.04,MCOR*U*.7,street,wx(r.x+r.w/2),.02,wz(r.cy),false))});
 W3={renderer,scene,cam,sun,hits:[],chars:{},bub:{},screens:{},mapRef:MAP,camZ:wz(L.home.y+L.home.h/2)+2,camX:0,zoom:1.75,t:0,raf:0,dark,rm:{},out:{},fix:{},pk:[],sway:[]};
 w3Home2(L.home,scene);MSEC.forEach(([t,ks])=>ks.forEach(k=>w3Room2(k,L[k],scene)));w3Poles(scene);W3.sparks=w3Sparks(scene);
 for(let zz=wz(L.home.y+L.home.h)+1.5;zz<L._H*U;zz+=7){w3Tree(scene,-MW*U/2-1.2,zz,1.1);w3Tree(scene,MW*U/2+1.2,zz+3,1);w3Lamp(scene,-MW*U/2+.2,zz+3.5);w3Lamp(scene,MW*U/2-.2,zz)}
 MSEC.forEach(([t])=>{const lb=L['_'+t],sp=textSprite(t,{fs:46,bg:dark?'#2A2F48':'#171A2B',fg:'#fff',h:1.2});sp.position.set(wx(MW-MG)-2.4,.9,wz(lb.y+12));scene.add(sp)});
 await document.fonts.ready;
 for(const k in ST.A){const a=ST.A[k],o=(await w3Model(k))||(a.k==='person'?w3PersonP(k):w3BotP(k));o.g.traverse(m=>{if(m.isMesh)m.userData={k}});const lgi=await logoImg(k),tag=textSprite(a.n,{fs:40,h:.5,bg:'rgba(255,255,255,.94)',icon:lgi});tag.position.y=3.15;o.g.add(tag);o.tag=tag;
  const hb=new THREE.Mesh(new THREE.CylinderGeometry(.6,.6,3,8),new THREE.MeshBasicMaterial({visible:false}));hb.position.y=1.5;hb.userData={k};o.g.add(hb);W3.hits.push(hb);
  if(!o.model)o.g.scale.setScalar(.82);else{tag.position.y=o.bill?(o.lift+o.H+.3):2.05;hb.scale.set(.6,.7,.6);hb.position.y=1}scene.add(o.g);W3.chars[k]=Object.assign(o,{px:0,pz:0,ph:0})}
 host.appendChild(renderer.domElement);w3Resize();w3Input(renderer.domElement);W3.raf=requestAnimationFrame(w3Loop)}
async function w3Tag(k){const c=W3.chars[k],a=ST.A[k];if(!c)return;const y=c.tag.position.y;c.g.remove(c.tag);const lgi=await logoImg(k);const t=textSprite(a.n,{fs:40,h:.5,bg:'rgba(255,255,255,.94)',icon:lgi});t.position.y=y;c.g.add(t);c.tag=t}
function w3Resize(){if(!W3)return;const host=document.getElementById('w3d');if(!host)return;const w=host.clientWidth,h=host.clientHeight;W3.renderer.setSize(w,h,false);W3.cam.aspect=w/h;W3.cam.updateProjectionMatrix()}
function w3Bubble(k,kind,ic,txt){if(!W3||!W3.chars[k])return;const c=W3.chars[k];if(c.bubble){c.g.remove(c.bubble);c.bubble=null}if(!kind)return;
 const make=im=>{const sp=textSprite(kind==='bad'?'مسكّر!':txt||'',{fs:42,h:.78,bg:kind==='bad'?'#E0383B':kind==='wait'?'#FFC533':'#ffffff',fg:kind==='bad'?'#fff':'#171A2B',icon:im});sp.position.y=c.model?2.6:4.05;if(c.model)sp.scale.multiplyScalar(.8);c.g.add(sp);c.bubble=sp};
 if(ic)iconImg(ic,kind==='bad'?'#ffffff':'#171A2B').then(make);else make(null)}
function w3Input(el){let down=null,moved=0;
 el.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,cx:W3.camX,cz:W3.camZ};moved=0;el.setPointerCapture(e.pointerId)});
 el.addEventListener('pointermove',e=>{if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;moved=Math.max(moved,Math.abs(dx)+Math.abs(dy));const k=.06/W3.zoom;W3.camX=Math.max(-14,Math.min(14,down.cx-dx*k));W3.camZ=Math.max(4,Math.min(MAP.L._H*U,down.cz-dy*k));W3.follow=null});
 el.addEventListener('pointerup',e=>{const was=down;down=null;if(!was||moved>8)return;const r=el.getBoundingClientRect(),m=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),rc=new THREE.Raycaster();rc.setFromCamera(m,W3.cam);
  const hit=rc.intersectObjects(W3.hits,false)[0];if(!hit)return;const u=hit.object.userData;if(u.k)deskSheet(u.k);else if(u.room)ACT.mroom({dataset:{s:u.room}})});
 el.addEventListener('wheel',e=>{e.preventDefault();W3.zoom=Math.max(.6,Math.min(3,W3.zoom*(e.deltaY<0?1.1:.9)))},{passive:false})}
function w3Loop(ts){if(!W3)return;W3.raf=requestAnimationFrame(w3Loop);const el=W3.renderer.domElement;if(!el.isConnected)return;
 const dt=W3.last?Math.min(.1,(ts-W3.last)/1000):0;W3.last=ts;W3.t+=dt;
 if(MAP&&!document.getElementById('mapsvg-live'))mapStep(dt);
 for(const k in W3.chars){const c=W3.chars[k],a=MAP.A[k];if(!a)continue;const ac=ST.A[k];c.g.visible=!ac.off||true;
  const x=wx(a.x),z=wz(a.y),dx=x-c.px,dz=z-c.pz;c.g.position.set(x,.3,z);
  const walking=a.ph==='walk';if(walking&&(Math.abs(dx)+Math.abs(dz))>1e-4){const ang=Math.atan2(dx,dz);let d=ang-c.g.rotation.y;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;c.g.rotation.y+=d*Math.min(1,dt*10)}
  else if(!walking){let d=(a.ph==='work'&&a.goal!=='home'?Math.PI:0)-c.g.rotation.y;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;c.g.rotation.y+=d*Math.min(1,dt*4)}
  c.px=x;c.pz=z;c.ph+=dt*(walking?9:a.ph==='work'?6:1.5);const p=c.parts,sw=walking?Math.sin(c.ph)*.6:0;
  if(c.model){c.mixer.update(dt);const want=walking?'walk':a.ph==='blocked'?'fail':(a.ph==='work'&&a.goal!=='home')?(c.isBot?'yes':'work'):'idle';if(c.curName!==want){if(want==='yes'&&c.lastDone&&W3.t-c.lastDone<.6){}else c.play(want)}if(want==='yes'&&c.cur&&!c.cur.isRunning()){c.cur.reset().play()}if(c.bill)w3BillStep(c,a,walking);c.g.position.y=.3;continue}
  if(p.l1){p.l1.rotation.x=sw;p.l2.rotation.x=-sw}
  if(p.a1){p.a1.rotation.x=walking?-sw*.8:(a.ph==='work'?-1.1+Math.sin(c.ph*2)*.15:0);p.a2.rotation.x=walking?sw*.8:(a.ph==='work'?-1.1-Math.sin(c.ph*2)*.15:0)}
  c.g.position.y=.3+(walking?Math.abs(Math.sin(c.ph))*.08:0);
  if(p.head)p.head.rotation.z=a.ph==='blocked'?Math.sin(W3.t*14)*.15:a.ph==='work'?Math.sin(c.ph*.5)*.06:0;
  if(p.bulb)p.bulb.material.emissiveIntensity=1+Math.sin(W3.t*(a.ph==='blocked'?14:3))*.6;
  if(p.em){const col=a.ph==='blocked'?'#FF5A5F':a.ph==='work'?'#7CFFD4':'#E8F4FF';p.em.color.set(col);p.em.emissive.set(col)}
  if(ac.off){c.g.scale.setScalar(.82);c.g.position.y=.3}}
 w3Fx(dt);
 const cam=W3.cam,dist=36/W3.zoom,dr=Math.sin(W3.t*.12)*1.2;cam.position.set(W3.camX+dr,dist*Math.max(.46,.86-.16*(W3.zoom-1)),W3.camZ+dist*.86);cam.lookAt(W3.camX+dr*.5,0,W3.camZ-1);
 W3.sun.position.set(W3.camX-18,40,W3.camZ+20);W3.sun.target.position.set(W3.camX,0,W3.camZ);
 W3.renderer.render(W3.scene,cam)}

/* ───── شخصيات حقيقية: Quaternius Ultimate Animated Characters + RobotExpressive (CC0) ───── */
const W3F=['Casual_Female','Casual2_Female','Suit_Female'],W3MM=['Casual_Male','Casual2_Male','Casual3_Male','Suit_Male'];
const W3G={};
function w3Load(name){if(W3G[name])return W3G[name];const L=new THREE.GLTFLoader();
 return W3G[name]=new Promise(res=>L.load('models/'+name+'.json',g=>{const b=new THREE.Box3().setFromObject(g.scene);g.h=b.max.y-b.min.y||1;res(g)},undefined,()=>res(null)))}
function w3Pick(k){const a=ST.A[k],h=hsh(k);if(a.k!=='person')return 'RobotExpressive';if(k==='ahmad')return 'Casual2_Male';return a.fem?W3F[(h>>3)%W3F.length]:W3MM[(h>>3)%W3MM.length]}
function w3Attach(bone,mesh,worldSize){const s=new THREE.Vector3();bone.updateWorldMatrix(true,false);bone.getWorldScale(s);mesh.scale.multiplyScalar(worldSize/s.x);bone.add(mesh)}
async function w3Bill(k){const a=ST.A[k],tex=await new Promise(r=>new THREE.TextureLoader().load(a.img,r,undefined,()=>r(null)));if(!tex)return null;tex.encoding=THREE.sRGBEncoding;
 const asp=tex.image.width/tex.image.height,round=asp>.95&&asp<1.05,g=new THREE.Group(),H=round?1.25:1.75,sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,alphaTest:.05}));sp.center.set(.5,0);sp.scale.set(H*asp,H,1);g.add(sp);
 const sh=new THREE.Mesh(new THREE.CircleGeometry(.42,24),new THREE.MeshBasicMaterial({color:'#000',transparent:true,opacity:.2,depthWrite:false}));sh.rotation.x=-Math.PI/2;sh.position.y=.03;g.add(sh);
 const o={g,parts:{},bill:sp,H,asp,lift:round?.55:.2,round,model:true,mixer:{update(){}},A:{},cur:null};o.play=n=>{o.curName=n};return o}
function w3BillStep(c,a,walking){const t=W3.t,sp=c.bill;let bob=0,tilt=0,sy=1;
 if(walking){bob=Math.abs(Math.sin(t*9))*.13;tilt=Math.sin(t*9)*.09}else if(a.ph==='blocked'){tilt=Math.sin(t*32)*.07}else if(a.ph==='work'&&a.goal!=='home'){bob=Math.abs(Math.sin(t*5))*.04;tilt=Math.sin(t*2.6)*.05}else{sy=1+Math.sin(t*2.1)*.018}
 sp.position.y=c.lift+bob+(c.round?Math.sin(t*2.2+c.H)*.08:0);sp.material.rotation=tilt;sp.scale.set(c.H*c.asp*(2-sy),c.H*sy,1);sp.material.color.set(a.ph==='blocked'?'#FF8F8F':'#ffffff')}
async function w3Model(k){if(ST.A[k].img)return w3Bill(k);if(!THREE.GLTFLoader||!THREE.SkeletonUtils)return null;const file=w3Pick(k),g=await w3Load(file);if(!g)return null;
 const a=ST.A[k],h=hsh(k),L=look(k),m=L.m,root=THREE.SkeletonUtils.clone(g.scene),grp=new THREE.Group();grp.add(root);
 const isBot=file==='RobotExpressive',H=isBot?1.55:1.7;root.scale.setScalar(H/g.h);
 const shirt=m['#FF4133']||a.c,skin=m['#B28B67']||'#D4A285',hair=a.fem?(m['#8991DC']||HJB[h%HJB.length]):(k==='ahmad'?'#17130F':HAIR[(h>>3)%HAIR.length]);
 const pants=k==='ahmad'?'#2A2D38':['#2B3A67','#3A3F5C','#55463A','#2F4F4F'][(h>>10)%4];
 root.traverse(o=>{if(!o.isMesh)return;o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;const mats=Array.isArray(o.material)?o.material:[o.material];
  const nm=mats.map(mt=>{const c=mt.clone();const n=(mt.name||'').toLowerCase();
   const S_=v=>c.color.set(v).convertSRGBToLinear();if(isBot){if(n==='main')S_(a.off?'#AEB4C6':a.c);if(n==='grey')S_('#E6E9F2')}
   else if(n==='shirt')S_(k==='ahmad'?'#45484F':shirt);else if(n==='pants'||n==='black')S_(pants);else if(n==='hair')S_(hair);else if(n==='skin')S_(skin);else if(n==='face')S_('#211B1B');
   c.roughness=.7;c.metalness=isBot?.2:0;return c});o.material=Array.isArray(o.material)?nm:nm[0]});
 const bones={};root.traverse(o=>{if(o.isBone)bones[o.name]=o});const head=bones.Head;
 if(head&&!isBot){root.updateMatrixWorld(true);const hs=new THREE.Vector3();head.getWorldScale(hs);
  const hq=new THREE.Quaternion();head.getWorldQuaternion(hq);hq.invert();const put=(mesh,wx_,wy,wz_,size)=>{mesh.scale.multiplyScalar(size/hs.x);head.add(mesh);mesh.position.copy(head.worldToLocal(new THREE.Vector3(wx_,wy,wz_)));mesh.quaternion.copy(hq);mesh.castShadow=true};
  if(a.fem){const hm=w3Mat(hair,{roughness:.85});const hood=new THREE.Mesh(new THREE.SphereGeometry(1,32,24,Math.PI/2+.85,Math.PI*2-1.7,0,Math.PI*.82),hm);hood.material.side=THREE.DoubleSide;put(hood,0,H*.77,-.01,H*.135);
   const drape=new THREE.Mesh(new THREE.CylinderGeometry(.75,1.15,1,32,1,true),hm.clone());drape.material.side=THREE.DoubleSide;put(drape,0,H*.6,-.01,H*.1)}
  if(k==='ahmad'){const bm=w3Mat('#17130F',{roughness:.95});const beard=new THREE.Mesh(new THREE.SphereGeometry(1,28,18,0,Math.PI*2,Math.PI*.42,Math.PI*.58),bm);put(beard,0,H*.72,.03,H*.115);beard.scale.z*=.9}}
 const mixer=new THREE.AnimationMixer(root),acts={};g.animations.forEach(cl=>{acts[cl.name]=mixer.clipAction(cl)});
 const pick=(...n)=>n.map(x=>acts[x]).find(Boolean);
 const A={idle:pick('Idle'),walk:pick('Walk','Walking'),work:isBot?pick('Sitting','Idle'):pick('Idle'),yes:pick('Yes','PickUp'),win:pick('Victory','ThumbsUp'),fail:pick('Defeat','No'),wave:pick('Wave','Victory')};
 [A.yes,A.win,A.fail,A.wave].forEach(x=>{if(x){x.setLoop(THREE.LoopOnce,1);x.clampWhenFinished=true}});
 const o={g:grp,parts:{},mixer,A,cur:null,isBot,model:true};
 o.play=(name,fade)=>{const n=A[name]||A.idle;if(!n||o.cur===n)return;n.reset();n.setEffectiveWeight(1);n.fadeIn(fade==null?.25:fade);n.play();if(o.cur)o.cur.fadeOut(fade==null?.25:fade);o.cur=n;o.curName=name};
 o.play('idle',0);mixer.update(Math.random()*2);return o}

/* ───── غرف وشوارع أحلى ───── */
function rbox(w,h,d,r,m,x,y,z){const G=THREE.RoundedBoxGeometry?new THREE.RoundedBoxGeometry(w,h,d,3,Math.min(r,w/2-.01,h/2-.01,d/2-.01)):new THREE.BoxGeometry(w,h,d);const g=new THREE.Mesh(G,m);g.position.set(x,y,z);g.castShadow=true;g.receiveShadow=true;return g}
function w3Plant(g,x,z,s){s=s||1;g.add(rbox(.5*s,.5*s,.5*s,.08,w3Mat('#E9E2D6'),x,.55*s,z));const lf=w3Mat('#3FAF6E',{roughness:.8}),lf2=w3Mat('#2E9358',{roughness:.8});
 for(let i=0;i<7;i++){const a=i/7*Math.PI*2,m=new THREE.Mesh(new THREE.SphereGeometry(.22*s,10,8),i%2?lf:lf2);m.scale.set(1,1.7,.55);m.position.set(x+Math.cos(a)*.16*s,(.95+(i%3)*.12)*s,z+Math.sin(a)*.16*s);m.rotation.set(Math.sin(a)*.5,a,Math.cos(a)*.5);m.castShadow=true;g.add(m)}}
function w3Desk(g,x,z,col,rotY){const d=new THREE.Group();d.position.set(x,0,z);d.rotation.y=rotY||0;
 d.add(rbox(1.9,.1,.9,.04,w3Mat('#F4F1EA'),0,1.02,0));[[-.85,-.35],[.85,-.35],[-.85,.35],[.85,.35]].forEach(([a,b])=>d.add(w3Cyl(.035,.035,.72,w3Mat('#9AA4B6'),a,.64,b,8)));
 d.add(rbox(1.1,.66,.06,.03,w3Mat('#23273A'),0,1.55,-.28));const scr=new THREE.Mesh(new THREE.PlaneGeometry(1,.56),new THREE.MeshBasicMaterial({color:col}));scr.position.set(0,1.55,-.245);d.add(scr);
 d.add(w3Cyl(.04,.04,.2,w3Mat('#23273A'),0,1.15,-.28,8));d.add(rbox(.5,.02,.18,.01,w3Mat('#D9DDE8'),0,1.08,.1));d.add(w3Cyl(.07,.06,.14,w3Mat('#ffffff'),.65,1.14,.15,12));
 const ch=w3Mat('#3B4262');d.add(rbox(.62,.1,.6,.05,ch,0,.62,.75));d.add(rbox(.62,.7,.1,.05,ch,0,1.02,1.02));d.add(w3Cyl(.04,.04,.5,w3Mat('#9AA4B6'),0,.34,.75,8));
 g.add(d);return scr}
function w3Room2(k,r,scene){const col=SCOL[k]||'#7A8197',g=new THREE.Group(),x=wx(r.x+r.w/2),z=wz(r.y+r.h/2),w=r.w*U,d=r.h*U;
 g.add(rbox(w,.36,d,.18,w3Mat(mix(col,'#ffffff',.72)),x,.18,z));
 const fm=w3Mat(mix(col,'#ffffff',.35));g.add(rbox(w-.9,.04,d-1.2,.4,fm,x,.38,z+.1));
 const wall=w3Mat('#FFFFFF');g.add(rbox(w,1.7,.2,.08,wall,x,1.2,z-d/2+.1));g.add(rbox(.2,1.7,d*.62,.08,wall,x-w/2+.1,1.2,z-d/2+d*.31));g.add(rbox(.2,1.7,d*.62,.08,wall,x+w/2-.1,1.2,z-d/2+d*.31));
 const bm=new THREE.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:.15,roughness:.3});g.add(rbox(w*.42,.9,.04,.02,bm,x-.1,1.35,z-d/2+.22));
 const scr=w3Desk(g,x+w/2-1.6,z-d/2+1.15,col),SS=w3Screen(col);scr.material=new THREE.MeshBasicMaterial({map:SS.tex});scrDraw(SS,'idle',0);W3.screens[k]=scr;w3RoomFx(k,g,x,z,w,d,col,fm,bm,SS);w3Plant(g,x-w/2+.6,z-d/2+.6,1);
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(4,1.17),new THREE.MeshBasicMaterial({transparent:true}));(W3.signs=W3.signs||{})[k]=sign;sign.position.set(x-.2,2.55,z-d/2+.25);sign.rotation.x=-.45;g.add(sign);signTex(k).then(t=>{sign.material.map=t;sign.material.needsUpdate=true});
 const hit=new THREE.Mesh(new THREE.BoxGeometry(w,2,d),new THREE.MeshBasicMaterial({visible:false}));hit.position.set(x,1,z);hit.userData={room:k};g.add(hit);W3.hits.push(hit);
 scene.add(g)}
function w3Home2(r,scene){W3.homeS=w3Screen('#4D6BDB',true);const g=new THREE.Group(),x=wx(r.x+r.w/2),z=wz(r.y+r.h/2),w=r.w*U,d=r.h*U;
 g.add(rbox(w,.36,d,.2,w3Mat('#E9DCC8'),x,.18,z));for(let i=0;i<Math.floor(w/1.4);i++)g.add(w3Box(.03,.01,d-.4,w3Mat('#D8C6AC'),x-w/2+.7+i*1.4,.37,z,false));
 const wall=w3Mat('#FFFFFF');g.add(rbox(w,2.4,.24,.1,wall,x,1.5,z-d/2+.12));
 g.add(rbox(w*.62,.02,d*.5,.6,w3Mat('#CFC3F7',{roughness:.95}),x,.375,z+.6));g.add(rbox(w*.56,.022,d*.42,.5,w3Mat('#B6A6F2',{roughness:.95}),x,.378,z+.6));
 const tvx=x-w/2+3+2*(w-6)/4;g.add(rbox(3.4,1.9,.12,.05,w3Mat('#1B1F33'),tvx,1.55,z-d/2+.3));const tv=new THREE.Mesh(new THREE.PlaneGeometry(3.2,1.72),new THREE.MeshBasicMaterial({map:W3.homeS?W3.homeS.tex:null}));tv.position.set(tvx,1.55,z-d/2+.37);g.add(tv);W3.homeTV=tv;
 [[x-w/2+1.2,z+d/2-3],[x+w/2-1.2,z+d/2-3.6]].forEach(([lx,lz])=>{g.add(w3Cyl(.04,.05,1.9,w3Mat('#2A2F48'),lx,1.3,lz,8));g.add(w3Cyl(.22,.3,.36,new THREE.MeshStandardMaterial({color:'#FFF1C2',emissive:'#FFD978',emissiveIntensity:.8,side:THREE.DoubleSide}),lx,2.3,lz,16))});
 for(let i=0;i<5;i++){if(i===2)continue;const px=x-w/2+3+i*(w-6)/4;g.add(rbox(3,1.4,.06,.04,new THREE.MeshStandardMaterial({color:'#A9D6FF',emissive:'#7FB8F0',emissiveIntensity:.35,roughness:.1}),px,1.6,z-d/2+.27))}
 W3.homeC={x,z};for(let i=0;i<3;i++){const s=w3Desk(g,x-w/2+4+i*4.6,z-d/2+2.2,'#4D6BDB');s.material=new THREE.MeshBasicMaterial({map:W3.homeS.tex})}w3Steam(scene,x-w/2+1.6,1.9,z+d/2-1.2);
 const sofa=w3Mat('#6C7BF5');g.add(rbox(3.6,.5,1.1,.2,sofa,x+w/2-3.4,.62,z+d/2-1.5));g.add(rbox(3.6,.8,.3,.14,sofa,x+w/2-3.4,1,z+d/2-1));g.add(rbox(.3,.7,1.1,.12,sofa,x+w/2-5.1,.85,z+d/2-1.5));g.add(rbox(.3,.7,1.1,.12,sofa,x+w/2-1.7,.85,z+d/2-1.5));
 g.add(rbox(1.6,.36,.9,.12,w3Mat('#C79A6A'),x+w/2-3.4,.55,z+d/2-3.1));
 g.add(rbox(2.6,1.1,.8,.1,w3Mat('#2F3550'),x-w/2+2.2,.9,z+d/2-1.2));g.add(w3Cyl(.18,.18,.4,w3Mat('#D9584F'),x-w/2+1.6,1.65,z+d/2-1.2,16));
 w3Plant(g,x-w/2+.8,z-d/2+.9,1.4);w3Plant(g,x+w/2-.8,z-d/2+.9,1.4);w3Plant(g,x+w/2-.9,z+d/2-.9,1.1);
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(6,1.3),new THREE.MeshBasicMaterial({transparent:true}));sign.position.set(x,3.1,z-d/2+.3);g.add(sign);
 const c=document.createElement('canvas');c.width=640;c.height=140;const ctx=c.getContext('2d');rr(ctx,4,4,632,132,36);ctx.fillStyle='#171A2B';ctx.fill();ctx.font='800 72px "Baloo Bhaijaan 2",sans-serif';ctx.fillStyle='#7CF3FF';ctx.textAlign='center';ctx.textBaseline='middle';ctx.direction='rtl';ctx.fillText('ذكي · المكتب',320,78);
 sign.material.map=new THREE.CanvasTexture(c);sign.material.map.encoding=THREE.sRGBEncoding;sign.material.needsUpdate=true;scene.add(g)}
function w3Tree(scene,x,z,s){const t=w3Cyl(.12*s,.16*s,.9*s,w3Mat('#8B5E3C'),x,.45*s,z,8);scene.add(t);const lf=w3Mat('#4CB874',{roughness:.85}),tg=new THREE.Group();tg.position.set(x,.9*s,z);[[0,1.3,0,.7],[.25,1.1,.15,.5],[-.25,1.15,-.1,.5]].forEach(([a,b,c,r])=>{tg.add(w3Sph(r*s,lf,a*s,b*s-.9*s,c*s,14,10))});scene.add(tg);if(W3&&W3.sway)W3.sway.push(tg)}
function w3Lamp(scene,x,z){scene.add(w3Cyl(.05,.07,2.2,w3Mat('#3B4262'),x,1.1,z,8));scene.add(w3Sph(.2,new THREE.MeshStandardMaterial({color:'#FFF1C2',emissive:'#FFE08A',emissiveIntensity:.9}),x,2.3,z,12,10))}
function skyTex(dark){const c=document.createElement('canvas');c.width=2;c.height=256;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,256);g.addColorStop(0,dark?'#0E1338':'#7FC4FF');g.addColorStop(1,dark?'#2A2E5A':'#E9F4FF');x.fillStyle=g;x.fillRect(0,0,2,256);return new THREE.CanvasTexture(c)}
