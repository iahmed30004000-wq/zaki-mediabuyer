/* ───── خريطة الشغل: كل نظام غرفة، والوكلاء بيمشوا بينها ───── */
const MSEC=[['أنظمتنا',['oms','ws','pages','replies','bank','mb']],['جوجل',['sheet','drive','gmail']],['السوشال',['fbg','fbp','ig','tt','yt','x','wa','tg']],['الإعلانات والأدوات',['meta','adlib','temu','web','flow','studio','nlm','basha','pc']]];
const SCOL={oms:'#F2994A',ws:'#5B7CFA',pages:'#22B07D',replies:'#9B6CF0',bank:'#E5679A',mb:'#2D9CDB',sheet:'#1FA463',drive:'#F4B400',gmail:'#EA4335',fbg:'#1877F2',fbp:'#1877F2',ig:'#D9468E',tt:'#25F4EE',yt:'#FF0033',x:'#3B3F4C',wa:'#25D366',tg:'#2AABEE',meta:'#0866FF',adlib:'#4A6CF7',temu:'#FB7701',web:'#7A8197',flow:'#8E6CF2',studio:'#4285F4',nlm:'#5F6368',basha:'#C0392B',pc:'#6B7280'};
const MW=390,MG=12,MGAP=14,MRW=(MW-2*MG-2*MGAP)/3,MRH=58,MCOR=30,MSL=24,HOME_H=176;
let MAP=null;
function mapLayout(){const R={};let y=10;
 R.home={x:MG,y:y,w:MW-2*MG,h:HOME_H,cy:y+HOME_H+MCOR/2};y+=HOME_H+MCOR;
 MSEC.forEach(([t,ks])=>{R['_'+t]={label:t,y:y};y+=MSEC_L;for(let i=0;i<ks.length;i+=3){ks.slice(i,i+3).forEach((k,j)=>{R[k]={x:MG+j*(MRW+MGAP),y,w:MRW,h:MRH,cy:y+MRH+MCOR/2}});y+=MRH+MCOR}});
 R._H=y+6;return R}
const MSEC_L=MSL;
function spotIn(r,i){const hm=r===MAP.L.home,cols=hm?6:3,cw=(r.w-16)/cols;return {x:r.x+8+cw*(i%cols)+cw/2,y:r.y+(hm?78+Math.floor(i/cols)*46:r.h-8)}}
function roomH(k,r){const s=S[k],c=SCOL[k]||'#7A8197';
 return `<g class="mroom" data-a="mroom" data-s="${k}"><rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="16" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-opacity=".5" stroke-width="1.5"/>
<rect x="${r.x+r.w/2-14}" y="${r.y+r.h-4}" width="28" height="6" rx="3" fill="${c}" class="door" id="door-${k}"/>
<circle cx="${r.x+r.w-16}" cy="${r.y+16}" r="10" fill="${c}"/><use href="#i-${s.ic}" x="${r.x+r.w-23}" y="${r.y+9}" width="14" height="14" fill="#fff"/>
<text x="${r.x+r.w-31}" y="${r.y+20}" class="mrn">${esc(s.n)}</text></g>`}
function walkerH(k){const a=ST.A[k];
 const fig=a.k==='person'?`<g transform="scale(.1) translate(-190 -470)"><g class="w-a">${'<g transform="translate(40,31)">'+human(k,'stand')+'</g>'}</g><g class="w-b">${'<g transform="translate(40,31)">'+human(k,'walk')+'</g>'}</g></g>`
  :`<g transform="scale(.1) translate(-130 -400)">${robot(k,'',1)}</g>`;
 return `<g class="wk" id="wk-${k}" data-a="desk" data-k="${k}"><ellipse cx="0" cy="0" rx="13" ry="3.4" fill="#000" opacity=".14"/><g class="wk-f">${fig}</g><g class="wk-b" id="wb-${k}"></g><text y="12" class="wkn">${esc(a.n)}</text></g>`}
function routeOf(k){const out=[];ST.tasks.forEach(t=>{if(!t.on)return;t.p.forEach(p=>{if(p.off)return;const tt=T[p.k];
  if(ST.A[k].k==='person'){if(target(p)===k&&p.k!=='approve')out.push({s:'tg',ic:tt.ic,txt:'وصلتها مهمة من «'+t.n+'»'})}
  else if(execOf(p)===k){const is=issue(p);out.push({s:tt.sv?p.v.sys:'home',ic:tt.ic,txt:tt.g+(tt.sv?' بـ'+S[p.v.sys].n:''),bad:is&&is.k===k?is:null,p,t})}})});
 return out}
function mapInit(){const L=mapLayout(),A={};let hi=0;MAP={L,A,log:[],last:0,raf:MAP?MAP.raf:0};
 Object.keys(ST.A).forEach(k=>{const r=routeOf(k),sp=spotIn(L.home,hi++);A[k]={x:sp.x,y:sp.y,home:sp,route:r,ri:0,ph:'rest',t:1+Math.random()*3,path:[],dir:1,stop:null}});
}
function mapSVG(){if(!MAP||!MAP.L||Object.keys(MAP.A).join()!==Object.keys(ST.A).join())mapInit();const L=MAP.L;
 let s=`<svg class="mapsvg" viewBox="0 0 ${MW} ${L._H}" role="img" aria-label="خريطة الشغل: مين بأي نظام هلق">`;
 s+=`<rect x="0" y="0" width="${MW}" height="${L._H}" rx="24" class="mbg"/>`;
 const h=L.home;s+=`<g><rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" rx="20" class="mhome"/><text x="${h.x+h.w-12}" y="${h.y+24}" class="mrn big">المكتب</text><text x="${h.x+12}" y="${h.y+24}" class="mrs">اللي فاضي بيقعد هون</text><rect x="${h.x+h.w/2-18}" y="${h.y+h.h-4}" width="36" height="6" rx="3" class="door"/></g>`;
 MSEC.forEach(([t,ks])=>{const lb=L['_'+t];s+=`<text x="${MW-MG-4}" y="${lb.y+16}" class="msec">${esc(t)}</text>`;ks.forEach(k=>s+=roomH(k,L[k]))});
 s+=Object.keys(ST.A).map(walkerH).join('');
 return s+'</svg>'}
function doorPt(key){const r=MAP.L[key];return {x:r.x+r.w/2,y:r.cy}}
function lanesX(){return [4,MG+MRW+MGAP/2,MG+2*MRW+MGAP*1.5,MW-4]}
function pathTo(a,key,spot){const pts=[],cur={x:a.x,y:a.y},from=a.at||'home',fd=doorPt(from),td=doorPt(key);
 pts.push({x:fd.x,y:fd.y});
 if(Math.abs(fd.y-td.y)>1){const lx=lanesX().reduce((b,x)=>Math.abs(x-fd.x)+Math.abs(x-td.x)<Math.abs(b-fd.x)+Math.abs(b-td.x)?x:b,lanesX()[0]);pts.push({x:lx,y:fd.y},{x:lx,y:td.y})}
 pts.push({x:td.x,y:td.y});if(spot)pts.push(spot);return pts}
function say(m){MAP.log.unshift({m,t:nowHM()});MAP.log=MAP.log.slice(0,3);const el=document.getElementById('mlog');if(el)el.innerHTML=logH()}
function logH(){return MAP.log.map((x,i)=>`<li class="${i?'':'new'}"><time>${x.t}</time>${esc(x.m)}</li>`).join('')||'<li>الكل بمكانه هلق</li>'}
function bubSet(k,kind,ic){if(window.THREE&&W3){const st=MAP.A[k]&&MAP.A[k].stop;w3Bubble(k,kind,ic,st?String(st.txt).split(' بـ')[0].replace(/^عم /,'').slice(0,18):'')}const el=document.getElementById('wb-'+k);if(!el)return;
 el.innerHTML=!kind?'':`<g transform="translate(6 -50)"><rect width="${kind==='bad'?22:26}" height="20" rx="10" fill="${kind==='bad'?'#E0383B':kind==='work'?'#fff':'#FFC533'}" class="bub-b"/>${kind==='bad'?'<path d="M11 4v8m0 3v.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>':`<use href="#i-${ic}" x="5" y="3" width="15" height="14" fill="#1C2033"/>`}</g>`}
function mapStep(dt){const A=MAP.A,sp=46;
 for(const k in A){const a=A[k],ac=ST.A[k];if(!ac||ac.off)continue;
  if(a.ph==='walk'){let need=sp*dt;while(need>0&&a.path.length){const p=a.path[0],dx=p.x-a.x,dy=p.y-a.y,d=Math.hypot(dx,dy);if(Math.abs(dx)>.5)a.dir=dx<0?-1:1;if(d<=need){a.x=p.x;a.y=p.y;a.path.shift();need-=d}else{a.x+=dx/d*need;a.y+=dy/d*need;need=0}}
   if(!a.path.length){if(a.wander){a.wander=0;a.ph='rest';a.t=2+Math.random()*4;continue}a.ph=a.stop&&a.stop.bad?'blocked':'work';a.t=a.stop&&a.stop.bad?2.2:3+Math.random()*2.5;a.at=a.goal;
    if(a.stop&&a.stop.bad){bubSet(k,'bad');say(ac.n+' '+G(ac,'لقى','لقت')+' باب '+S[a.stop.s].n+' مسكّر: '+(a.stop.bad.note||'الوصلة مقطوعة')+'. رجّعها لـClaude')}
    else if(a.stop){bubSet(k,a.goal==='home'?'work':'work',a.stop.ic);if(a.goal!=='home'||ac.k!=='person')say(ac.n+' '+(ac.k==='person'?a.stop.txt:'عم '+a.stop.txt))}else bubSet(k,null)}}
  else{a.t-=dt;if(a.t>0)continue;
   if(a.ph==='blocked'){const st=a.stop;bubSet(k,null);const c=MAP.A.claude;if(c&&k!=='claude'){c.route.splice(c.ri,0,{s:st.s,ic:st.ic,txt:st.txt+' بدال '+ac.n})}a.stop=null;a.goal='home';a.path=pathTo(a,'home',a.home);a.ph='walk';continue}
   if(a.ph==='work'&&a.goal&&a.goal!=='home'){bubSet(k,null);a.stop=null;a.goal='home';a.path=pathTo(a,'home',a.home);a.ph='walk';continue}
   if(!a.route.length||(a.ph!=='wander'&&Math.random()<.25)){const h=MAP.L.home;a.goal='home';a.stop=null;a.path=[{x:h.x+14+Math.random()*(h.w-28),y:h.y+50+Math.random()*(h.h-62)}];a.ph='walk';a.wander=1;bubSet(k,null);continue}
   const st=a.route[a.ri%a.route.length];a.ri++;a.stop=st;a.goal=st.s;
   const r=MAP.L[st.s];if(st.s==='home'||!r){a.ph='work';a.t=2.5+Math.random()*2;a.goal='home';bubSet(k,'work',st.ic);continue}
   const n=Object.values(MAP.A).filter(o=>o.goal===st.s).length;
   a.path=pathTo(a,st.s,st.bad?null:spotIn(r,n%3));if(st.bad){const d=doorPt(st.s);a.path[a.path.length-1]={x:d.x,y:d.y+2}}
   a.ph='walk';bubSet(k,null);if(st.s!=='home'&&!st.bad)say(ac.n+' '+G(ac,'رايح','رايحة')+' على '+S[st.s].n)}}
 for(const k in A){const el=document.getElementById('wk-'+k);if(!el)continue;const a=A[k];
  el.setAttribute('transform',`translate(${a.x.toFixed(1)} ${a.y.toFixed(1)})`);el.classList.toggle('walking',a.ph==='walk');
  const f=el.querySelector('.wk-f');if(f)f.setAttribute('transform',a.dir<0?'scale(-1 1)':'')}}
function mapLoop(ts){if(!MAP)return;const dt=MAP.last?Math.min(.1,(ts-MAP.last)/1000):0;MAP.last=ts;
 if(document.getElementById('mapw'))mapStep(dt);MAP.raf=requestAnimationFrame(mapLoop)}
function mapStart(){if(!MAP)mapInit();if(window.THREE&&document.getElementById('w3d')){w3Build();return}const red=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(red){mapStep(0);return}
 for(const k in MAP.A){const a=MAP.A[k];if(a.stop&&a.ph==='work')bubSet(k,'work',a.stop.ic);if(a.ph==='blocked')bubSet(k,'bad')}
 if(!MAP.raf)MAP.raf=requestAnimationFrame(mapLoop);mapStep(0)}
function mapSection(){return `<section class="room2 mapw" id="mapw"><h2>وين كل واحد هلق</h2>${window.THREE?(MAP||mapInit(),'<div class="w3d" id="w3d"><div class="w3z"><button class="ib" data-a="w3zoom" data-v="1" aria-label="قرّب">'+I('plus')+'</button><button class="ib" data-a="w3zoom" data-v="-1" aria-label="بعّد">'+I('minus')+'</button><button class="ib" data-a="w3home" aria-label="رجّع للمكتب">'+I('house')+'</button></div><span class="w3h">اسحب لتتنقّل، واكبس على أي حدا</span></div>'):mapSVG()}<ul class="mlog" id="mlog" aria-live="polite">${logH()}</ul></section>`}
