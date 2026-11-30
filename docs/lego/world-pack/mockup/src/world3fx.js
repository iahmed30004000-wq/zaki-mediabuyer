/* ───── كهربا وكمبيوترات وانقطاع: كل غرفة عايشة ───── */
function w3Screen(col,home){const c=document.createElement('canvas');c.width=256;c.height=150;const tex=new THREE.CanvasTexture(c);tex.encoding=THREE.sRGBEncoding;
 return {c,ctx:c.getContext('2d'),tex,col,home,nx:Math.random()*.2}}
function scrDraw(S,mode,t,ac){const x=S.ctx,W=256,H=150;x.direction='rtl';
 if(mode==='out'){const on=Math.floor(t*4)%2;x.fillStyle=on?'#C21A22':'#3A0A0E';x.fillRect(0,0,W,H);
  for(let i=0;i<14;i++){x.fillStyle='rgba(255,255,255,'+(Math.random()*.18)+')';x.fillRect(0,Math.random()*H,W,1+Math.random()*3)}
  x.fillStyle='#FFD35A';x.beginPath();x.moveTo(128,18);x.lineTo(166,86);x.lineTo(90,86);x.closePath();x.fill();x.fillStyle='#3A0A0E';x.fillRect(124,38,8,28);x.fillRect(124,72,8,8);
  x.font='800 25px "Baloo Bhaijaan 2",sans-serif';x.fillStyle='#fff';x.textAlign='center';x.fillText('انقطع الاتصال',128,124);S.tex.needsUpdate=true;return}
 if(mode==='fix'){x.fillStyle='#0F7A4E';x.fillRect(0,0,W,H);x.strokeStyle='#fff';x.lineWidth=12;x.lineCap='round';x.beginPath();x.moveTo(98,72);x.lineTo(120,94);x.lineTo(160,50);x.stroke();
  x.font='800 25px "Baloo Bhaijaan 2",sans-serif';x.fillStyle='#fff';x.textAlign='center';x.fillText('رجع شغّال',128,132);S.tex.needsUpdate=true;return}
 const col=ac||S.col,work=mode==='work';x.fillStyle='#11152A';x.fillRect(0,0,W,H);x.fillStyle=col;x.fillRect(0,0,W,14);
 x.fillStyle='rgba(255,255,255,.85)';[0,1,2].forEach(i=>{x.beginPath();x.arc(W-10-i*12,7,3.4,0,7);x.fill()});
 if(S.home){const n=7;for(let i=0;i<n;i++){const h=24+52*(.5+.5*Math.sin(t*1.3+i*1.7+S.nx*9)),bx=18+i*32;x.fillStyle=i%2?'#7CF3FF':'#6C7BF5';x.fillRect(bx,H-12-h,20,h)}
  x.strokeStyle='#FFD35A';x.lineWidth=3;x.beginPath();for(let i=0;i<=24;i++){const px=10+i*10,py=48-18*Math.sin(t*.9+i*.5);i?x.lineTo(px,py):x.moveTo(px,py)}x.stroke();S.tex.needsUpdate=true;return}
 const sp=work?46:10,base=t*sp,off=base%13,r0=Math.floor(base/13);
 for(let i=0;i<10;i++){const y=24+i*13-off;if(y<18||y>H-18)continue;const ri=r0+i,w=26+((ri*73)%97)*1.15,ind=((ri*31)%4)*12;
  x.fillStyle=['#8FA3D9',col,'#7CFFD4','#FFD35A'][(ri*7)%4];x.globalAlpha=work?.95:.6;x.fillRect(W-12-ind-w,y,w,6);x.globalAlpha=1}
 x.fillStyle='rgba(255,255,255,.08)';x.fillRect(0,H-14,W,14);
 if(work){const p=(t*.35)%1;x.fillStyle=col;x.fillRect(W-W*p,H-14,W*p,14);if(Math.floor(t*3)%2){x.fillStyle='#fff';x.fillRect(16,30,8,14)}}
 S.tex.needsUpdate=true}

function w3RoomFx(k,g,x,z,w,d,col,floorMat,brandMat,scr){const R={k,x,z,w,d,col,floorMat,brandMat,base:floorMat.color.clone(),S:scr,leds:[],pulses:[]};
 /* راك سيرفر */const rx=x-w/2+1.35,rz=z-d/2+.62;g.add(rbox(.7,1.7,.62,.05,w3Mat('#1E2236',{roughness:.45,metalness:.3}),rx,1.24,rz));
 for(let i=0;i<4;i++)g.add(w3Box(.58,.04,.02,w3Mat('#3B4262'),rx,.7+i*.36,rz+.32,false));
 for(let i=0;i<12;i++){const m=new THREE.MeshStandardMaterial({color:'#7CFFD4',emissive:'#38E0A8',emissiveIntensity:1});const l=new THREE.Mesh(new THREE.BoxGeometry(.06,.05,.02),m);l.position.set(rx-.22+(i%4)*.09,.8+Math.floor(i/4)*.36,rz+.33);g.add(l);R.leds.push(m)}
 /* لمبة المكتب */const dx=x+w/2-1.6,dz=z-d/2+1.15;g.add(w3Cyl(.12,.14,.05,w3Mat('#2A2F48'),dx-.78,1.1,dz-.1,14));const arm=w3Cyl(.025,.025,.62,w3Mat('#2A2F48'),dx-.72,1.4,dz-.12,6);arm.rotation.z=-.35;g.add(arm);
 const sh=new THREE.Mesh(new THREE.ConeGeometry(.16,.2,18,1,true),w3Mat(col,{side:THREE.DoubleSide}));sh.position.set(dx-.6,1.68,dz-.1);sh.rotation.z=.5;g.add(sh);
 R.bulb=new THREE.MeshStandardMaterial({color:'#FFF6D8',emissive:'#FFD978',emissiveIntensity:1.4});g.add(w3Sph(.07,R.bulb,dx-.62,1.62,dz-.1,10,8));
 /* لوحة كهربا + عامود + كيبل */const px=x+w/2-.55,pz=z-d/2+.27;g.add(rbox(.44,.58,.1,.03,w3Mat('#C9CED9',{metalness:.3,roughness:.4}),px,1.6,pz));
 R.pled=new THREE.MeshStandardMaterial({color:'#7CFFD4',emissive:'#20C98A',emissiveIntensity:1.2});g.add(w3Sph(.045,R.pled,px+.12,1.78,pz+.06,8,6));
 const bolt=textSprite('⚡',{fs:40,h:.26,bg:'rgba(0,0,0,0)',fg:'#E6A100',pad:2});bolt.position.set(px-.06,1.6,pz+.07);g.add(bolt);R.panel=new THREE.Vector3(px,1.6,pz+.08);
 const qx=x+w/2-.25,qz=z-d/2-.45;g.add(w3Cyl(.07,.09,3.5,w3Mat('#7A5F46'),qx,1.75,qz,8));g.add(w3Box(.9,.07,.07,w3Mat('#5B4634'),qx,3.35,qz,true));[-.35,.35].forEach(o=>g.add(w3Cyl(.035,.035,.12,w3Mat('#9FE3F0'),qx+o,3.45,qz,8)));
 R.pole=new THREE.Vector3(qx,3.42,qz);
 const cv=new THREE.CatmullRomCurve3([new THREE.Vector3(qx-.35,3.45,qz),new THREE.Vector3(qx-.3,2.75,qz+.2),new THREE.Vector3(px,2.2,z-d/2+.08),new THREE.Vector3(px,1.9,pz+.04)]);R.curve=cv;
 R.wire=new THREE.MeshStandardMaterial({color:'#2A2F48',emissive:'#000000',roughness:.6});const tube=new THREE.Mesh(new THREE.TubeGeometry(cv,40,.028,6,false),R.wire);tube.castShadow=true;g.add(tube);
 for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(.07,10,8),new THREE.MeshBasicMaterial({color:'#FFE27A'}));m.userData.t=i/3;g.add(m);R.pulses.push(m)}
 /* إنذار ونجاح */R.alarm=textSprite('⚡ انقطعت الوصلة',{fs:42,h:.72,bg:'#E0383B',fg:'#fff'});R.alarm.material.toneMapped=false;R.alarm.material.depthTest=false;R.alarm.renderOrder=9;R.alarm.position.set(x,4.2,z);R.alarm.visible=false;g.add(R.alarm);
 R.ok=textSprite('✓ رجعت الوصلة',{fs:42,h:.72,bg:'#16A36A',fg:'#fff'});R.ok.material.toneMapped=false;R.ok.material.depthTest=false;R.ok.renderOrder=9;R.ok.position.set(x,4.2,z);R.ok.visible=false;g.add(R.ok);
 R.ring=new THREE.Mesh(new THREE.RingGeometry(.86,1,56),new THREE.MeshBasicMaterial({color:'#2BD68A',transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));R.ring.rotation.x=-Math.PI/2;R.ring.position.set(x,.44,z);g.add(R.ring);
 /* محطات وقوف عند أماكن الشغل */const r0=MAP.L[k];for(let i=0;i<3;i++){const s=spotIn(r0,i),sx=wx(s.x),sz=wz(s.y)-.62;g.add(rbox(.95,.06,.46,.03,w3Mat('#F4F1EA'),sx,1.18,sz));g.add(w3Cyl(.05,.07,.8,w3Mat('#9AA4B6'),sx,.78,sz,8));g.add(rbox(.5,.04,.36,.02,w3Mat('#C9CED9'),sx,.4,sz));
  g.add(rbox(.66,.42,.04,.02,w3Mat('#23273A'),sx,1.5,sz-.14));const m=new THREE.Mesh(new THREE.PlaneGeometry(.6,.36),new THREE.MeshBasicMaterial({map:scr.tex}));m.position.set(sx,1.5,sz-.115);g.add(m);g.add(w3Cyl(.025,.025,.12,w3Mat('#23273A'),sx,1.27,sz-.14,6))}
 W3.rm[k]=R}

function w3Poles(scene){const P=Object.values(W3.rm).map(r=>r.pole).sort((a,b)=>a.z-b.z||a.x-b.x);const m=w3Mat('#2A2F48');
 for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i];if(Math.abs(a.z-b.z)>.5)continue;[-.35,.35].forEach(o=>{const A=new THREE.Vector3(a.x+o,3.45,a.z),B=new THREE.Vector3(b.x+o,3.45,b.z),M=A.clone().lerp(B,.5);M.y-=.45;
  scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A,M,B),20,.02,5,false),m))})}}

function w3Sparks(scene){const N=40,pos=new Float32Array(N*3),geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
 const p=new THREE.Points(geo,new THREE.PointsMaterial({color:'#FF9F1A',size:.17,transparent:true,depthWrite:false}));p.frustumCulled=false;p.visible=false;scene.add(p);
 return {p,pos,vel:new Float32Array(N*3),life:new Float32Array(N),N}}
function sparkStep(S,o,dt){if(!o){S.p.visible=false;return}S.p.visible=true;for(let i=0;i<S.N;i++){S.life[i]-=dt;if(S.life[i]<=0){S.life[i]=.25+Math.random()*.6;S.pos[i*3]=o.x;S.pos[i*3+1]=o.y;S.pos[i*3+2]=o.z;S.vel[i*3]=(Math.random()-.5)*3;S.vel[i*3+1]=Math.random()*2.6;S.vel[i*3+2]=.4+Math.random()*1.6}
  S.vel[i*3+1]-=9*dt;S.pos[i*3]+=S.vel[i*3]*dt;S.pos[i*3+1]+=S.vel[i*3+1]*dt;S.pos[i*3+2]+=S.vel[i*3+2]*dt}S.p.geometry.attributes.position.needsUpdate=true}

function w3Steam(scene,x,y,z){const N=14,pos=new Float32Array(N*3),geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
 const p=new THREE.Points(geo,new THREE.PointsMaterial({color:'#ffffff',size:.16,transparent:true,opacity:.55,depthWrite:false}));scene.add(p);const o={p,pos,N,x,y,z,ph:Array.from({length:N},(_,i)=>i/N)};W3.steam=o}

function w3Packet(fromK,toK,col){const a=W3.rm[fromK],hm=W3.homeC;if(!a||!hm)return;const m=new THREE.Mesh(new THREE.SphereGeometry(.2,14,10),new THREE.MeshBasicMaterial({color:col}));
 const halo=new THREE.Mesh(new THREE.SphereGeometry(.38,14,10),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.28,depthWrite:false}));m.add(halo);W3.scene.add(m);
 W3.pk.push({m,a:new THREE.Vector3(a.x,1.4,a.z),b:new THREE.Vector3(hm.x,1.6,hm.z),t:0,dur:1.4+Math.abs(a.z-hm.z)*.03})}

function w3Fx(dt){const t=W3.t,A=MAP.A;W3.scrT=(W3.scrT||0)+dt;const redraw=W3.scrT>.16;if(redraw)W3.scrT=0;
 /* مين وين */const occ={};for(const k in A){const a=A[k],c=W3.chars[k];if(!a)continue;
  if(a.ph==='blocked'&&a.stop&&a.stop.s&&W3.rm[a.stop.s]&&!W3.out[a.stop.s]){W3.out[a.stop.s]={t};delete W3.fix[a.stop.s]}
  if(a.ph==='work'&&a.at&&a.at!=='home'){occ[a.at]=ST.A[k].c||'#6C7BF5';if(k==='claude'&&W3.out[a.at]){delete W3.out[a.at];W3.fix[a.at]=t}}
  if(c){if(c.lastPh==='work'&&a.ph==='walk'&&a.at&&a.at!=='home'&&W3.rm[a.at])w3Packet(a.at,'home',ST.A[k].c||'#6C7BF5');c.lastPh=a.ph}}
 for(const s in W3.out)if(t-W3.out[s].t>40){delete W3.out[s];W3.fix[s]=t}
 let spark=null;
 for(const k in W3.rm){const R=W3.rm[k],out=!!W3.out[k],fx=W3.fix[k]!=null?t-W3.fix[k]:99,work=!!occ[k];
  const fl=out?(Math.random()<.5?0:1):1;
  R.floorMat.emissive.set(out?'#FF2A2A':work?occ[k]:'#000000');R.floorMat.emissiveIntensity=out?(.3+.22*Math.sin(t*12)):work?.12+.05*Math.sin(t*3):0;
  R.brandMat.emissiveIntensity=out?.02*fl:.15+(work?.2+.12*Math.sin(t*4):0);
  R.bulb.emissiveIntensity=out?fl*.2:1.4;R.pled.emissive.set(out?(fl?'#FF2A2A':'#300'):'#20C98A');
  R.leds.forEach((m,i)=>{const on=out?((Math.floor(t*6)+i)%2):(Math.sin(t*(work?14:5)+i*2.3+R.x)>(work?-.2:.3));m.emissive.set(out?'#FF2A2A':i%5===0?'#FFC533':'#38E0A8');m.emissiveIntensity=on?1.3:.08});
  R.wire.emissive.set(out?'#FF2A2A':work?occ[k]:'#000000');R.wire.emissiveIntensity=out?(fl?.9:.1):work?.35:0;
  R.pulses.forEach(m=>{m.visible=!out;if(out)return;m.userData.t=(m.userData.t+dt*(work?.9:.3))%1;m.position.copy(R.curve.getPointAt(m.userData.t));m.material.color.set(work?occ[k]:'#FFE27A')});
  R.alarm.visible=out;if(out){R.alarm.position.y=4.2+Math.sin(t*5)*.12;if(!spark)spark=R.panel}
  R.ok.visible=fx<2.4;if(R.ok.visible)R.ok.position.y=4+Math.min(1,fx*2)*.3;
  R.ring.material.opacity=fx<1.3?(1-fx/1.3)*.9:0;if(fx<1.3){const s=1+fx/1.3*(Math.max(R.w,R.d)*.55);R.ring.scale.set(s,s,s)}
  if(redraw)scrDraw(R.S,out?'out':fx<2?'fix':work?'work':'idle',t,occ[k])}
 if(redraw&&W3.homeS)scrDraw(W3.homeS,'idle',t);
 sparkStep(W3.sparks,spark,dt);
 const S=W3.steam;if(S){for(let i=0;i<S.N;i++){S.ph[i]=(S.ph[i]+dt*.45)%1;const p=S.ph[i];S.pos[i*3]=S.x+Math.sin(p*9+i)*.08*p;S.pos[i*3+1]=S.y+p*.9;S.pos[i*3+2]=S.z+Math.cos(p*7+i)*.06*p}S.p.geometry.attributes.position.needsUpdate=true}
 W3.pk=W3.pk.filter(P=>{P.t+=dt/P.dur;if(P.t>=1){W3.scene.remove(P.m);return false}const e=P.t,p=P.a.clone().lerp(P.b,e);p.y+=Math.sin(e*Math.PI)*(6+Math.abs(P.a.z-P.b.z)*.12);P.m.position.copy(p);P.m.scale.setScalar(1-.4*e);return true});
 (W3.sway||[]).forEach((o,i)=>{o.rotation.z=Math.sin(t*1.1+i)*.035;o.rotation.x=Math.cos(t*.9+i*1.7)*.025})}
