/* ───── التطبيق ───── */
const KEY='mb-lego-v5';
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const I=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const G=(a,m,f)=>a&&a.fem?f:m;
const pcs=n=>n===1?'قطعة وحدة':n===2?'قطعتين':n<=10?n+' قطع':n+' قطعة';
const tks=n=>n===1?'مهمة وحدة':n===2?'مهمتين':n<=10?n+' مهام':n+' مهمة';
const nowHM=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let SPD=650,ST,SH=null,TT=null;
const UI={tab:'office',task:null,sel:null,rsel:null,tray:false,fam:'get',run:null,pop:null,fresh:null,undo:null};

function fresh(){SEQ=1;return {v:5,goals:seedGoals(),tasks:seedTasks(),rules:seedRules(),A:JSON.parse(JSON.stringify(A0)),L:JSON.parse(JSON.stringify(LK0)),hint:true,seq:SEQ}}
const CHARS={muse:'chars/muse.webp',grok:'chars/grok.webp',claude:'chars/claude.webp'},CHARN={'Grok':'chars/grok.webp','جروك':'chars/grok.webp'};
function charFix(){for(const k in ST.A){const a=ST.A[k];a.img=(ST.cimg&&ST.cimg[k])||CHARS[k]||CHARN[a.n]||undefined}
 if(!ST.A.grok&&!(ST.gone&&ST.gone.grok)&&A0.grok){ST.A.grok=JSON.parse(JSON.stringify(A0.grok));ST.L.grok=JSON.parse(JSON.stringify(LK0.grok||{}));ST.A.grok.img=CHARS.grok}}
function load(){try{const r=localStorage.getItem(KEY);if(r){const o=JSON.parse(r);if(o&&o.v===5&&o.tasks){ST=o;SEQ=o.seq||900;charFix();return}}}catch(e){}ST=fresh();charFix()}
function save(){ST.seq=SEQ;try{localStorage.setItem(KEY,JSON.stringify(ST))}catch(e){}}
const task=id=>ST.tasks.find(t=>t.id===id);
const cur=()=>task(UI.task);
const piece=id=>{const t=cur();return t&&t.p.find(p=>p.id===id)};

/* ───── الخانات والجمل ───── */
function slotDef(p,s){const t=T[p.k];
 if(s==='sys')return {q:(t.q&&t.q.sys)||'بأي نظام؟',sys:1,o:Object.keys(S).filter(k=>S[k].ob[t.sv])};
 if(s==='what')return {q:(t.q&&t.q.what)||'شو بالزبط؟',o:S[p.v.sys].ob[t.sv]||[],c:1};
 return t.sl[s]}
function disp(p,s){const v=p.v[s],d=slotDef(p,s);
 if(s==='sys')return S[v]?S[v].n:v;
 if(d&&d.who)return v==='none'?'بلا منشن':(ST.A[v]?ST.A[v].n:'حدا');
 return v}
function chipH(p,s){return `<button class="chip${UI.pop===p.id+':'+s?' pop':''}" data-a="slot" data-p="${p.id}" data-s="${s}">${esc(disp(p,s))}</button>`}
function sentH(p){const t=T[p.k];let h='';
 t.s.forEach((g,i)=>{if(typeof g==='string')h+=(i===0&&g.indexOf(t.v)===0)?'<b>'+esc(t.v)+'</b>'+esc(g.slice(t.v.length)):esc(g);else h+=chipH(p,g[0])});
 if(t.tl)h+='<span class="tl">'+t.tl.map(g=>typeof g==='string'?esc(g):chipH(p,g[0])).join('')+'</span>';
 return h}

/* ───── مين بينفّذ ───── */
function target(p){if(p.k==='approve')return 'ahmad';if(T[p.k].f==='ppl')return ST.A[p.v.to]?p.v.to:null;return null}
function cands(p){const t=T[p.k],out=[];
 for(const k in ST.A){const a=ST.A[k];if(a.k==='person')continue;let st='ok',note='',via='';
  if(t.sv){const l=(ST.L[k]||{})[p.v.sys];if(!l)st='none';else{st=l[0];via=l[1]||'';note=l[2]||''}}
  else if(t.f==='ai'){if(!a.ai)st='none'}
  else if(k!=='site')st='none';
  if(a.off)st='off';
  out.push({k,st,note,via})}
 return out}
function best(p){const c=cands(p),pref=['site','muse','claude'];
 for(const lv of ['ok','warn','bad']){const l=c.filter(x=>x.st===lv);if(!l.length)continue;for(const k of pref)if(l.find(x=>x.k===k))return k;return l[0].k}
 return null}
function execOf(p){return (p.who&&ST.A[p.who])?p.who:best(p)}
function whoOf(p){return target(p)||execOf(p)}
function issue(p){if(target(p)||p.k==='approve')return null;const k=execOf(p),t=T[p.k],sn=t.sv?S[p.v.sys].n:'';
 if(!k)return {k:null,t:'ما حدا بيوصل لـ'+sn};
 const c=cands(p).find(x=>x.k===k),a=ST.A[k];
 if(!c||c.st==='none')return {k,t:a.n+(t.sv?' ما بيوصل لـ'+sn:' ما بيقدر على هالقطعة')};
 if(c.st==='off')return {k,t:a.n+' موقوف'};
 if(c.st==='bad')return {k,t:a.n+' مقطوع عن '+sn,note:c.note};
 return null}

/* ───── إيمتى ───── */
function daysT(d){if(d.length===7)return 'كل الأيام';const s=d.slice().sort();
 if(s.length>2&&s.every((x,i)=>i===0||x===s[i-1]+1))return 'من ال'+DAYS[s[0]]+' لل'+DAYS[s[s.length-1]];
 return s.map(x=>DAYS[x]).join('، ')||'ولا يوم'}
function trigT(t){const g=t.trig;switch(g.k){
 case 'daily':return 'كل يوم، '+g.times.join(' و');
 case 'days':return daysT(g.days)+'، '+g.times.join(' و');
 case 'every':return 'كل '+g.every+' من '+g.from+' لـ'+g.to;
 case 'once':return 'مرة وحدة، '+g.date+' '+g.times[0];
 case 'event':return 'لما '+g.ev;
 default:return 'بكبسة منك'}}
function trigH(t){const g=t.trig,C=(s,x)=>`<button class="chip" data-a="trig" data-s="${s}">${esc(x)}</button>`;
 const tm=g.times.map((x,i)=>C('t'+i,x)).join(' ')+` <button class="chip plus" data-a="trig" data-s="tadd" aria-label="ضيف ساعة">${I('plus')}</button>`;
 switch(g.k){
 case 'daily':return C('k','كل يوم')+' الساعة '+tm;
 case 'days':return C('k','بأيام محددة')+' '+C('days',daysT(g.days))+' الساعة '+tm;
 case 'every':return C('k','كل')+' '+C('every',g.every)+' من '+C('from',g.from)+' لـ'+C('to',g.to);
 case 'once':return C('k','مرة وحدة')+' '+C('date',g.date)+' الساعة '+C('t0',g.times[0]);
 case 'event':return C('k','لما')+' '+C('ev',g.ev);
 default:return C('k','بكبسة مني')+' بس لما أشغّلها بإيدي'}}

/* ───── الرسم العام ───── */
function paint(keep){const v=$('#view'),sc=v.scrollTop,inB=!!cur();
 if(!inB)UI.task=null;
 $('#top').hidden=!inB;$('#dock').hidden=!inB;$('#nav').hidden=inB;
 if(inB){$('#top').innerHTML=topH();v.innerHTML=vBuilder();$('#dock').innerHTML=dockH()}
 else{v.innerHTML=UI.tab==='office'?vOffice():UI.tab==='tasks'?vTasks():vRules();$('#nav').innerHTML=navH()}
 v.scrollTop=keep===false?0:sc;UI.pop=null;UI.fresh=null;
 if(!inB&&UI.tab==='office')mapStart();
 if(!inB&&UI.tab==='rules')rulesLive();if(!inB&&UI.tab==='tasks')tasksLive();}
function navH(){return [['office','armchair','المكتب'],['tasks','stack','المهام'],['rules','shield-check','القواعد']].map(x=>`<button class="nv${UI.tab===x[0]?' on':''}" data-a="tab" data-v="${x[0]}">${I(x[1])}<span>${x[2]}</span></button>`).join('')}
function focus(id){requestAnimationFrame(()=>{const el=document.querySelector('.pc[data-p="'+id+'"],.pc[data-r="'+id+'"]');if(el)el.scrollIntoView({block:'center',behavior:'smooth'})})}
function toast(m,undo){const el=$('#toast');el.innerHTML=`<span>${esc(m)}</span>${undo?'<button data-a="undo">تراجع</button>':''}`;el.hidden=false;UI.undo=undo||null;clearTimeout(TT);TT=setTimeout(()=>{el.hidden=true;UI.undo=null},undo?5200:2400)}
function sheet(title,body){const was=!$('#sheet').hidden;$('#sheet').style.transform='';$('#sheet').innerHTML=`<div class="grab" aria-hidden="true"></div><div class="sh-h"><h2>${esc(title)}</h2><button class="ib" data-a="x" aria-label="سكّر">${I('x')}</button></div><div class="sh-b">${body}</div>`;$('#sheet').hidden=false;$('#scrim').hidden=false;if(!was)try{if(!(history.state&&history.state.sh))history.pushState({sh:1},'')}catch(e){}}
function closeSheet(pop){if($('#sheet').hidden)return;$('#sheet').hidden=true;$('#scrim').hidden=true;SH=null;if(!pop)setTimeout(()=>{try{if($('#sheet').hidden&&history.state&&history.state.sh)history.back()}catch(e){}},0)}
const buzz=()=>{try{navigator.vibrate&&navigator.vibrate(14)}catch(e){}};
function pickSheet(o){SH=o;
 sheet(o.title,(o.note?`<p>${esc(o.note)}</p>`:'')+`<div class="opts">${o.opts.map((x,i)=>`<button class="opt${x.v===o.cur?' on':''}${x.dis?' dis':''}${x.red?' red':''}" data-a="opt" data-i="${i}">${x.av?av(x.av,x.mood):x.ic?`<span class="oi">${I(x.ic)}</span>`:''}<span>${esc(x.l)}${x.sub?`<small>${esc(x.sub)}</small>`:''}</span>${x.v===o.cur?I('check'):''}</button>`).join('')}</div>`
 +(o.custom?`<div class="field"><input id="cus" type="text" placeholder="أو اكتب غيرها" autocomplete="off"><button class="btn" data-a="cus">تم</button></div>`:''))}

/* ───── المكتب ───── */
function broken(k){const L=ST.L[k]||{};for(const s in L)if(L[s][0]==='bad')return s;return null}
function doing(p){const t=T[p.k];if(t.f==='ppl')return 'عم يشتغل على: '+(p.v.q||t.v);return 'عم '+t.g+(t.sv?' بـ'+S[p.v.sys].n:'')}
function deskSt(k){const a=ST.A[k];if(a.off)return {s:'off',l:a.off};
 for(const t of ST.tasks){if(!t.on||!t.live)continue;const lv=t.live;if(lv.s!=='run'&&lv.s!=='wait')continue;const p=t.p[lv.i];if(!p||whoOf(p)!==k)continue;
  if(lv.s==='run')return {s:'work',l:doing(p),t,p};
  return {s:'wait',l:k==='ahmad'?'ناطرين قرارك':G(a,'عنده','عندها')+' شغل ناطر',t,p}}
 const br=a.k!=='person'&&broken(k);if(br)return {s:'bad',l:'مقطوع عن '+S[br].n};
 const n=ST.tasks.reduce((s,t)=>s+(t.on?t.p.filter(p=>whoOf(p)===k).length:0),0);
 if(a.k==='person')return {s:'idle',l:n?G(a,'إله ','إلها ')+pcs(n)+' بالمهام':'ما في شغل هلق'};
 return {s:'idle',l:k==='claude'?'جاهز يكمّل أي قطعة بتوقف':n?'جاهز، عليه '+pcs(n):'جاهز'}}
function deskH(k){const a=ST.A[k],st=deskSt(k),br=!a.off&&a.k!=='person'&&broken(k);
 return `<button class="dk s-${st.s}" data-a="desk" data-k="${k}">${deskArt(a,st.s,st.p?T[st.p.k].ic:null)}<span class="dk-n">${esc(a.n)}</span><span class="dk-s">${esc(st.l)}</span>${br&&st.s!=='bad'?`<span class="dk-b">${I('plugs')}</span>`:''}</button>`}
function askH(t){const p=t.p[t.live.i];return `<div class="pc f-flow"><span class="pc-ic">${I('hand-palm')}</span><div class="pc-tx"><b>${esc(p.v.w)}</b><span class="tl">من مهمة «${esc(t.n)}»</span><div class="askrow"><button class="mini ok" data-a="askok" data-id="${t.id}">${I('check')}وافق</button><button class="mini no" data-a="askno" data-id="${t.id}">${I('x')}ارفض</button><button class="mini" data-a="open" data-id="${t.id}">افتحها</button></div></div></div>`}
function vOffice(){return officeV2()}
const CHOPT=['chars/muse.webp','chars/claude.webp','chars/grok.webp','chars/red.webp','chars/girl.webp'].concat(Array.from({length:12},(_,i)=>'chars/dot'+i+'.webp'));
function charBtn(k){const own=ST.cimg&&ST.cimg[k];return `<div class="logo-row"><button class="mini" data-a="charpick" data-s="${k}">${I('user-focus')}${ST.A[k].img?'غيّر الشخصية':'اختار شخصية'}</button>${own?`<button class="mini" data-a="chardel" data-s="${k}">${I('trash')}رجّع الأصلية</button>`:''}</div>`}
function charApply(k){charFix();save();if(typeof W3!=='undefined'&&W3)W3.mapRef=null;deskSheet(k);if(UI.tab==='office')paint(true)}
function logoBtn(k,n){const has=ST.logo&&ST.logo[k];return `<div class="logo-row">${has?`<img src="${has}" alt="">`:''}<button class="mini" data-a="logoup" data-s="${k}">${I('image')}${has?'غيّر الشعار':'حط شعار '+esc(n)}</button>${has?`<button class="mini" data-a="logodel" data-s="${k}">${I('trash')}شيله</button>`:''}</div>`}
function logoApply(k){LOGOI[k]=null;if(typeof W3!=='undefined'&&W3){if(W3.signs&&W3.signs[k])signTex(k).then(t=>{W3.signs[k].material.map=t;W3.signs[k].material.needsUpdate=true});if(W3.chars[k]&&W3.chars[k].tag)w3Tag(k)}const sh=$('#sheet');if(sh&&!sh.hidden){if(SH&&SH.desk===k)deskSheet(k);else if(S[k])ACT.mroom({dataset:{s:k}})}}
const LOGOI={};function logoImg(k){const u=ST.logo&&ST.logo[k];if(!u)return Promise.resolve(null);if(LOGOI[k])return LOGOI[k];return LOGOI[k]=new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=u})}
function deskSheet(k){const a=ST.A[k],st=deskSt(k),L=ST.L[k]||{};SH={desk:k};
 const mine=ST.tasks.filter(t=>t.p.some(p=>whoOf(p)===k));
 let h=`<div class="who-h">${av(a,st.s==='bad'?'bad':st.s==='work'?'work':'')}<div><h2>${esc(a.n)}</h2><p>${esc(a.off||a.r||'')}</p></div></div>`;
 h+=`<div class="note${st.s==='bad'?' bad':''}"><b>هلق:</b> ${esc(st.l)}${st.t?`<br><button class="lnk" data-a="open" data-id="${st.t.id}">${esc(st.t.n)}</button>`:''}</div>`;
 if(st.s==='wait'&&k!=='ahmad'&&st.t)h+=`<button class="btn go full" data-a="pdone" data-id="${st.t.id}">${I('check')}${G(a,'خلّص','خلّصت')} الشغل</button>`;
 if(a.k!=='person')h+=logoBtn(k,a.n)+charBtn(k);
 if(a.k!=='person'){const ks=Object.keys(L);
  h+=`<div class="blk"><h3>وين بيوصل</h3><div class="lks">${ks.map(s=>`<button class="lk ${L[s][0]}" data-a="lk" data-k="${k}" data-s="${s}">${esc(S[s].n)}</button>`).join('')}<button class="lk add" data-a="lkadd" data-k="${k}">${I('plus')}وصّله بنظام</button></div></div>`;
  ks.filter(s=>L[s][0]!=='ok').forEach(s=>h+=`<div class="note${L[s][0]==='bad'?' bad':''}"><b>${esc(S[s].n)}:</b> ${esc(L[s][2]||'')} <button class="mini" data-a="lkfix" data-k="${k}" data-s="${s}">${I('check')}تصلّحت</button></div>`)}
 else if(a.ch)h+=`<div class="note">الشغل بيوصل${G(a,'ه','ها')} على ${esc(a.ch)}</div>`;
 if(mine.length)h+=`<div class="blk"><h3>${k==='ahmad'?'مهام بتمر عليك':'مهام '+esc(a.n)}</h3><div class="opts">${mine.map(t=>`<button class="opt" data-a="open" data-id="${t.id}"><span class="oi">${I(t.ic)}</span><span>${esc(t.n)}<small>${pcs(t.p.filter(p=>whoOf(p)===k).length)}</small></span></button>`).join('')}</div></div>`;
 if(a.k!=='person'&&k!=='site'&&k!=='claude')h+=`<button class="btn w full" data-a="apower" data-k="${k}">${I('power')}${a.off?'شغّله':'وقّفه'}</button>`;
 if(a.x)h+=`<button class="btn w full" data-a="adel" data-k="${k}">${I('trash')}شيل المكتب</button>`;
 sheet('',h)}

/* ───── الأهداف ───── */
const fmt=n=>Math.round(n).toLocaleString('en');
function gcalc(g){const P=GPER[g.per]||7,T=+g.target||0,el=Math.min(Math.max(g.el,.1),P),got=g.got,exp=T*el/P,left=Math.max(P-el,.1);
 const st=got>=T?'done':got>=exp*1.03?'ahead':got>=exp*.95?'pace':'behind';
 return {P,T,el,got,exp,pct:T?Math.min(100,got/T*100):0,epct:T?Math.min(100,exp/T*100):0,rate:got/el,need:Math.max(0,(T-got)/left),st,unit:P===1?'بالساعة':'باليوم'}}
const GST={done:['s-ok','وصلنا'],ahead:['s-ok','سابقين'],pace:['s-work','ماشيين صح'],behind:['s-bad','متأخرين']};
function goalH(g){const c=gcalc(g),s=GST[c.st],C=(k)=>`<button class="chip" data-a="gchip" data-g="${g.id}" data-s="${k}">${esc(g[k])}</button>`;
 const line=c.st==='done'?'خلص الهدف قبل وقته':c.P===1?'باقي '+fmt(c.T-c.got)+' لآخر اليوم':'لازم '+fmt(c.need)+' '+c.unit+'، وإحنا على '+fmt(c.rate);
 return `<div class="gl ${s[0]}"><div class="gl-tx"><b>هدف</b> ${C('per')}، نوصل ${C('target')} ${C('unit')} على ${C('on')}</div>
<div class="gl-n"><b>${fmt(c.got)}</b><span>من ${fmt(c.T)}</span><span class="pill ${s[0]}">${s[1]}</span></div>
<div class="bar" role="img" aria-label="وصلنا ${Math.round(c.pct)} بالمية"><i style="width:${c.pct}%"></i><s style="inset-inline-start:${c.epct}%"></s></div>
<p class="gl-l">${esc(line)}</p><div class="gl-f"><span class="tl">وإذا تأخرنا: ${C('ifb')}</span>${c.st==='done'?'':`<button class="mini ok" data-a="ghow" data-g="${g.id}">${I('magic-wand')}كيف نوصل؟</button>`}</div></div>`}
const goal=id=>(ST.goals||[]).find(g=>g.id===id);

/* ───── المهام ───── */
function liveH(t){const lv=t.live||{s:'none'};if(!t.on)return '<span class="pill">موقّفة</span>';
 if(lv.s==='run')return '<span class="pill s-work">شغّالة هلق</span>';
 if(lv.s==='wait'){const p=t.p[lv.i],k=p&&whoOf(p);return `<span class="pill s-wait">ناطرة ${k==='ahmad'?'قرارك':esc(ST.A[k]?ST.A[k].n:'رد')}</span>`}
 if(lv.s==='ok')return `<span class="pill s-ok">اشتغلت ${lv.at||''}</span>`;
 if(lv.s==='stop')return `<span class="pill s-bad">وقفت ${lv.at||''}</span>`;
 return '<span class="pill">ما اشتغلت لسا</span>'}
const ICA={'cursor-click':'click','hand-palm':'stop',prohibit:'stop',calculator:'calc','list-numbers':'calc',scales:'scale','chart-pie-slice':'pie',gauge:'gauge','magnifying-glass':'search',detective:'search',binoculars:'look',eye:'blink',funnel:'funnel',broom:'sweep',trophy:'shine',star:'twinkle','puzzle-piece':'snap','arrows-split':'split',tag:'swing',signpost:'swing',article:'write','pen-nib':'write',highlighter:'write','file-text':'write',folders:'rows',newspaper:'rows',table:'rows',kanban:'rows',flask:'bubble',image:'flash','film-slate':'clap',microphone:'wave',megaphone:'wave','hourglass-medium':'flip',handshake:'shake2','chat-circle-dots':'type','bell-ringing':'ring',bell:'ring',alarm:'ring','envelope-simple':'fly','floppy-disk':'save','cloud-arrow-up':'up',lightning:'zapi','book-open':'read','copy-simple':'dup','warning-octagon':'alarm','check-circle':'tick','seal-check':'tick',clock:'tock'};
function fxH(g,ic){const e=n=>'<em></em>'.repeat(n);return ({click:'<b class="fx"><u></u></b>',calc:'<b class="fx nums"><em>7</em><em>+5</em><em>=12</em></b>',scale:'<b class="fx nums"><em>⚖</em><em>50%</em><em>✓</em></b>',pie:'<b class="fx nums"><em>30%</em><em>50%</em><em>70%</em></b>',gauge:'<b class="fx nums"><em>↑</em><em>80</em><em>✓</em></b>',
 sweep:'<b class="fx dust">'+e(3)+'</b>',bubble:'<b class="fx bub">'+e(3)+'</b>',wave:'<b class="fx arcs">'+e(2)+'</b>',type:'<b class="fx dots3">'+e(3)+'</b>',rows:'<b class="fx rows">'+e(3)+'</b>',write:'<b class="fx line"></b>',shine:'<b class="fx glint"></b>',twinkle:'<b class="fx glint"></b>',split:'<b class="fx split">'+e(2)+'</b>',flash:'<b class="fx flash"></b>',save:'<b class="fx flash ok"></b>',zapi:'<b class="fx flash y"></b>',funnel:'<b class="fx drops">'+e(3)+'</b>',dup:'<b class="fx ghost">'+I(ic)+'</b>',alarm:'<b class="fx flash r"></b>',tick:'<b class="fx ring"></b>',search:'<b class="fx ring s"></b>'})[g]||''}
function axOf(ic,on){const g=ICA[ic];return g&&on?{c:' ax ax-'+g,h:I(ic)+fxH(g,ic)}:{c:'',h:I(ic)}}
function miniOf(ps,cur,o){o=o||{};return '<div class="mc"><i class="f-trig">'+I('alarm')+'</i>'+ps.map((p,i)=>`<i class="f-${T[p.k].f}${cur!=null&&i<cur?' done':''}${i===cur?' cur':''}${o.just===i?' just':''}${o.zap===i?' zap':''}${i===cur&&o.zap!==i?axOf(T[p.k].ic,1).c:''}" style="--d:${(i*.14).toFixed(2)}s">${o.zap===i?I('lightning'):axOf(T[p.k].ic,i===cur).h}</i>`).join('')+'</div>'+(cur!=null?`<b class="mtrack"><s style="width:${Math.round((cur+.5)/ps.length*100)}%"></s></b>`:'')}
function avsH(t){const seen=[];t.p.forEach(p=>{const k=whoOf(p);if(k&&ST.A[k]&&seen.indexOf(k)<0)seen.push(k)});return '<span class="avs">'+seen.slice(0,5).map(k=>av(ST.A[k])).join('')+'</span>'}
function vTasks(){const on=ST.tasks.filter(t=>t.on).length;
 return `<div class="pg"><div class="hd"><h1>المهام</h1><p>${tks(ST.tasks.length)}، ${on} منها شغّالة</p></div>
<button class="btn full" data-a="new">${I('plus')}مهمة جديدة</button>
<div class="cards">${ST.tasks.map(t=>`<article class="tc${t.on?'':' offc'}${t.on&&t.live&&t.live.s==='run'?' running':''}${t.on&&t.live&&t.live.s==='wait'?' waiting':''}" data-a="open" data-id="${t.id}"><div class="tc-h"><span class="tic">${I(t.ic)}</span><div class="tc-t"><h3>${esc(t.n)}</h3><p>${esc(trigT(t))}</p></div><button class="tg${t.on?' on':''}" data-a="toggle" data-id="${t.id}" aria-label="تشغيل وإيقاف"></button></div>${miniOf(t.p,t.on&&t.live&&(t.live.s==='run'||t.live.s==='wait')?t.live.i:null)}<div class="tc-f">${liveH(t)}${avsH(t)}</div></article>`).join('')||'<p class="note">ما في مهام. ابدأ بأول مهمة.</p>'}</div>
<button class="lnk" data-a="reset">رجّع المثال متل ما كان</button></div>`}
function newTask(n,ic,trig,p){const t={id:'t'+nid(),n,ic,on:true,trig:mkTrig(trig),live:{s:'none'},p};ST.tasks.unshift(t);UI.task=t.id;UI.sel=null;UI.run=null;UI.tray=!p.length;closeSheet();save();paint(false)}

/* ───── بناء المهمة ───── */
function topH(){const t=cur();return `<button class="ib" data-a="back" aria-label="رجوع">${I('arrow-right')}</button><button class="ttl" data-a="rename"><span class="tic">${I(t.ic)}</span><span>${esc(t.n)}</span></button><button class="ib" data-a="tmenu" aria-label="خيارات المهمة">${I('dots-three')}</button>`}
function pieceH(t,p,i){const tt=T[p.k],R=UI.run,sel=UI.sel===p.id&&!R,is=issue(p),r=R&&R.res[p.id];
 const k=(r&&r.stop)?'claude':whoOf(p),a=k&&ST.A[k];
 let cls='pc f-'+tt.f+' hasfig'+(sel?' sel':'')+(p.off?' off':'')+(UI.fresh===p.id?' snap':''),res='',ic=I(tt.ic);
 if(R){if(R.i===i)cls+=' now';
  if(r){if(r.stop)res+=`<span class="res warnr">${I('warning')}وقفت: ${esc(r.stop)}</span><span class="res">${I('check')}Claude كمّلها بدالها</span>`;
   (r.rules||[]).forEach(x=>res+=`<span class="res">${I('shield-check')}${esc(x)}</span>`);
   if(r.t){res+=`<span class="res">${I('check')}${esc(r.t)}</span>`;ic=I('check')}}
  if(R.ask&&R.ask.p===p.id)res+=p.k==='approve'
   ?`<div class="askrow"><button class="mini ok" data-a="runans" data-v="yes">${I('check')}وافق</button><button class="mini no" data-a="runans" data-v="no">${I('x')}ارفض</button></div>`
   :`<div class="askrow"><button class="mini ok" data-a="runans" data-v="yes">${I('check')}${esc(a?a.n:'')} ${G(a,'خلّص','خلّصت')}</button><button class="mini" data-a="runans" data-v="no">ما إجا رد</button></div>`}
 const act=sel?`<div class="pc-act">${p.k!=='approve'&&a?`<button data-a="who" data-p="${p.id}">${I('robot')}${esc(a.n)}</button>`:''}<button data-a="pup" data-p="${p.id}" aria-label="حرّكها لفوق">${I('arrow-up')}</button><button data-a="pdown" data-p="${p.id}" aria-label="حرّكها لتحت">${I('arrow-down')}</button><button data-a="pdup" data-p="${p.id}">${I('copy')}نسخة</button><button data-a="poff" data-p="${p.id}">${I(p.off?'play':'pause')}${p.off?'شغّلها':'طفّيها'}</button><button data-a="pdel" data-p="${p.id}">${I('trash')}شيلها</button></div>`:'';
 const bad=is&&!(r&&r.stop);
 const fig=a?`<button class="fig${bad?' bad':''}" data-a="who" data-p="${p.id}" aria-label="مين بينفّذها: ${esc(a.n)}">${av(a,bad?'bad':'')}</button>`:`<button class="fig bad" data-a="who" data-p="${p.id}" aria-label="ما حدا بينفّذها">${I('warning')}</button>`;
 const ax=R&&R.i===i&&!(r&&r.t)?axOf(tt.ic,1):null;return `<div class="${cls}" data-a="pc" data-p="${p.id}"><span class="pc-ic${ax?ax.c:''}">${ax?ax.h:ic}</span><div class="pc-tx">${sentH(p)}${res?'<div class="pc-res">'+res+'</div>':''}${act}</div>${fig}</div>`}
function sugH(t){const last=t.p[t.p.length-1],l=SUG[last?last.k:'_']||SUG._;
 return `<div class="sug"><p>${t.p.length?'شو بعدها؟':'ابدأ بأول قطعة'}</p><div class="sug-r">${l.map(k=>`<button class="gh f-${T[k].f}" data-a="add" data-k="${k}" data-end="1"><i>${I(T[k].ic)}</i>${esc(T[k].v)}</button>`).join('')}<button class="gh all" data-a="tray"><i>${I('plus')}</i>كل القطع</button></div></div>`}
function rulesFor(t){return ST.rules.filter(r=>r.on&&(r.scope==='all'||r.scope===t.id))}
function vBuilder(){const t=cur(),R=UI.run;
 return `<div class="pg bld">${ST.hint&&!R?`<div class="hint"><span>اكبس أي <b>كلمة بيضا</b> لتغيّرها</span><button class="mini" data-a="hintx">فهمت</button></div>`:''}
<div class="chain snapd"><div class="pc f-trig"><span class="pc-ic">${I('alarm')}</span><div class="pc-tx">${trigH(t)}</div></div>${t.p.map((p,i)=>pieceH(t,p,i)).join('')}</div>
${R&&R.done?`<div class="banner${R.end==='stop'?' stop':''}"><span>${R.end==='stop'?'وقفت هون لأنك رفضت':'خلصت التجربة وكل القطع اشتغلت'}</span><button class="mini" data-a="runx">تمام</button></div>`:''}
${R?'':sugH(t)}
${R?'':`<button class="lnk" data-a="trules">${I('shield-check')}${rulesFor(t).length} قاعدة بتنطبق على هالمهمة</button>`}</div>`}
function dockH(){const R=UI.run;
 if(R)return `<div class="dock-r"><button class="btn w" data-a="runx">${I('stop')}${R.done?'سكّر التجربة':'وقّف التجربة'}</button></div>`;
 if(UI.tray){const f=UI.fam;return `<div class="tray"><div class="fams">${FORD.map(k=>`<button class="fam f-${k}${k===f?' on':''}" data-a="fam" data-v="${k}"><i>${I(FAM[k].ic)}</i>${FAM[k].n}</button>`).join('')}</div>
<div class="tray-d"><span>${FAM[f].d}</span><button class="mini" data-a="trayx">${I('check')}تم</button></div>
<div class="tray-g">${Object.keys(T).filter(k=>T[k].f===f).map(k=>`<button class="tp f-${f}" data-a="add" data-k="${k}">${I(T[k].ic)}<span><b>${esc(T[k].v)}</b><small>${esc(T[k].h)}</small></span></button>`).join('')}</div></div>`}
 return `<div class="dock-r"><button class="btn" data-a="tray">${I('plus')}قطعة</button><button class="btn go" data-a="run">${I('play')}جرّبها</button></div>`}
function editSlot(p,s){const d=slotDef(p,s),tt=T[p.k];let opts;
 if(d.sys)opts=d.o.map(k=>({v:k,l:S[k].n,ic:S[k].ic}));
 else if(d.who){opts=Object.keys(ST.A).filter(k=>!ST.A[k].off&&k!=='site'&&k!=='n8n'&&(d.who==='all'||ST.A[k].k==='person')).map(k=>({v:k,l:ST.A[k].n,sub:ST.A[k].r,av:ST.A[k]}));if(d.none)opts.unshift({v:'none',l:'بلا منشن',ic:'eye-slash'})}
 else{opts=d.o.map(v=>({v,l:v}));if(opts.every(o=>o.v!==p.v[s]))opts.unshift({v:p.v[s],l:p.v[s]})}
 pickSheet({title:d.q,opts,cur:p.v[s],custom:d.c&&!d.who,onPick:v=>{p.v[s]=v;
  if(s==='sys'){p.v.what=(S[v].ob[tt.sv]||[''])[0];if(p.who){const c=cands(p).find(x=>x.k===p.who);if(!c||c.st==='none')delete p.who}}
  UI.pop=p.id+':'+s;save();paint()}})}
function timeSheet(title,v,on,del){SH={onTime:on,onDel:del};
 sheet(title,`<input type="time" id="tm" value="${v}"><div class="days">${['05:00','09:00','11:30','14:00','17:00','20:00','23:00'].map(x=>`<button data-a="tmq" data-v="${x}">${x}</button>`).join('')}</div><button class="btn full" data-a="tmok">تم</button>${del?`<button class="btn w full" data-a="tmdel">${I('trash')}شيل هالساعة</button>`:''}`)}
function daysSheet(){const g=cur().trig;SH={};sheet('أي أيام؟',`<div class="days">${DAYS.map((d,i)=>`<button class="${g.days.indexOf(i)>=0?'on':''}" data-a="day" data-i="${i}">${d}</button>`).join('')}</div><div class="days"><button data-a="dayq" data-v="all">كل الأيام</button><button data-a="dayq" data-v="work">من السبت للخميس</button></div><button class="btn full" data-a="x">تم</button>`)}

/* ───── التجربة ───── */
function ruleT(r){return r.seg.map(g=>typeof g==='string'?g:g.v).join('')}
function ruleHits(t,p){const out=[],rs=rulesFor(t);
 if(p.k==='search'||(p.k==='read'&&p.v.sys==='temu'))rs.filter(r=>/^(ban|mix|once)$/.test(r.kind)&&/المحتوى|المصادر|الأفكار|نفس/.test(ruleT(r))).slice(0,2).forEach(r=>out.push(ruleT(r)+(r.kind==='mix'?'':'، انشال '+rnd(1,4))));
 if(/^(post|msg|publish|draft)$/.test(p.k)&&p.v.m&&p.v.m!=='none'&&rs.some(r=>/المنشن/.test(ruleT(r))))out.push('المنشن نزل بسطر لحاله بالآخر');
 if(p.k==='approve'&&rs.some(r=>r.kind==='time'&&/موافقتي/.test(ruleT(r)))){const h=new Date().getHours();if(h<14||h>=23)out.push('برّا الوقت المسموح، بالحقيقة بتتأجل لـ14:00')}
 return out}
function fx(p,R){const nm=k=>ST.A[k]?ST.A[k].n:'';if(!R.n)R.n=rnd(4,9);
 switch(p.k){
 case 'read':R.n=rnd(8,40);return 'قرأ '+R.n+' عنصر';
 case 'search':R.n=rnd(14,46);return 'لقى '+R.n+' نتيجة';
 case 'watch':R.n=rnd(2,9);return 'لقى '+R.n+' جديد';
 case 'dedupe':{const d=Math.max(1,Math.min(R.n-1,rnd(1,6)));R.n=Math.max(1,R.n-d);return 'انشال '+d+' مكرر، بقي '+R.n}
 case 'filter':R.n=Math.max(1,Math.round(R.n*.6));return 'بقي '+R.n;
 case 'top':R.n=Math.min(R.n,+p.v.n||3);return 'انختار '+R.n;
 case 'calc':return 'انحسبت لكل عنصر';
 case 'compare':return 'طلع الفرق';
 case 'count':return 'الجدول جاهز';
 case 'match':return (R.n>1?R.n-1:1)+' مطابق'+(R.n>1?'، وواحد فيه فرق':'');
 case 'split':return 'توزّعت';
 case 'name':return 'تسمّوا وترقّموا';
 case 'sum':return 'الملخص جاهز';
 case 'classify':return 'تصنّفوا';
 case 'score':return 'كل واحد أخد علامته';
 case 'write':return 'النص جاهز';
 case 'extract':return 'طلع '+R.n;
 case 'see':return 'انقرا الفيديو';
 case 'deep':return 'الدراسة جاهزة';
 case 'image':case 'voice':case 'video':return 'جاهز';
 case 'if':return 'الشرط تحقق، كمّلنا';
 case 'wait':return 'بالتجربة ما بنستنّى';
 case 'ask':return nm(p.v.to)+' رد';
 case 'remind':return 'انبعت التذكير';
 case 'draft':return 'المسودة جاهزة، والإرسال بإيدك';
 case 'audit':return 'العيّنة مطابقة';
 case 'msg':return 'وصلت لـ'+nm(p.v.to);
 case 'post':return 'انتشرت';
 case 'rows':return 'انكتب '+R.n+' صف';
 case 'save':return 'انحفظ';
 case 'upload':return 'انرفع';
 case 'publish':return 'انتشر المنشور';
 case 'card':return 'الكرت تحدّث';
 case 'act':return 'تنفّذ';
 case 'actif':return Math.random()<.6?'الشرط تحقق وتنفّذ':'الشرط ما تحقق، تخطّيناها';
 case 'notify':return 'وصلك التنبيه';
 default:return 'تم'}}
async function runTask(){const t=cur();if(UI.run)return;if(!t.p.length){toast('ضيف قطعة أول');return}
 const R=UI.run={i:-1,res:{},n:0,done:false,ask:null};UI.sel=null;UI.tray=false;paint();
 const alive=()=>UI.run===R;
 for(let i=0;i<t.p.length;i++){const p=t.p[i];if(p.off)continue;R.i=i;paint();focus(p.id);await sleep(SPD);if(!alive())return;
  const r=R.res[p.id]={},is=issue(p);
  if(is){r.stop=is.t;paint();await sleep(SPD*1.4);if(!alive())return}
  const rh=ruleHits(t,p);if(rh.length)r.rules=rh;
  if(p.k==='approve'||p.k==='hand'){R.ask={p:p.id};paint();focus(p.id);const ans=await new Promise(res=>{R.answer=res});R.ask=null;if(!alive())return;
   if(p.k==='approve'){if(ans==='no'){r.t='رفضت: '+p.v.el;R.i=-1;R.done=true;R.end='stop';t.live={s:'stop',at:nowHM()};save();paint();return}r.t='وافقت'}
   else{const a=ST.A[p.v.to];r.t=ans==='no'?'ما إجا رد: '+p.v.el+'، وبعدها كمّلنا':(a?a.n+' '+G(a,'خلّص','خلّصت'):'تم')}}
  else r.t=fx(p,R);
  paint();await sleep(SPD*.5);if(!alive())return}
 R.i=-1;R.done=true;R.end='ok';buzz();t.live={s:'ok',at:nowHM()};save();paint();
 requestAnimationFrame(()=>{const b=document.querySelector('.banner');if(b)b.scrollIntoView({block:'center',behavior:'smooth'})})}

/* ───── القواعد ───── */
function ruleH(r){const sh=RS[r.kind],sel=UI.rsel===r.id,tk=r.scope!=='all'&&task(r.scope);if(r.hits==null)r.hits=hsh(r.id+ruleT(r))%5;
 const s=r.seg.map((g,i)=>typeof g==='string'?(i===0?'<b>'+esc(g)+'</b>':esc(g)):`<button class="chip${UI.pop===r.id+':'+i?' pop':''}" data-a="rchip" data-r="${r.id}" data-i="${i}">${esc(g.v)}</button>`).join('');
 return `<div class="pc r-${sh.col}${sel?' sel':''}${r.on?'':' off'}${UI.fresh===r.id?' snap':''}" data-a="rule" data-r="${r.id}">${r.on?'<span class="scanw" aria-hidden="true"><i></i></span>':''}<span class="pc-ic${axOf(sh.ic,r.on).c}">${axOf(sh.ic,r.on).h}</span><div class="pc-tx">${s}${sel?`<span class="tl">وإذا انكسرت: <button class="chip" data-a="rthen" data-r="${r.id}">${esc(r.then)}</button><br>بتنطبق على: <button class="chip" data-a="rscope" data-r="${r.id}">${esc(tk?tk.n:'كل المهام')}</button></span>`:`<span class="tl one">${esc(r.then)}${tk?'، بس بمهمة «'+esc(tk.n)+'»':''}</span>`}${sel?`<div class="pc-act"><button data-a="rdup" data-r="${r.id}">${I('copy')}نسخة</button><button data-a="rdel" data-r="${r.id}">${I('trash')}احذفها</button></div>`:''}</div><span class="hits" id="rh-${r.id}">${r.on?(r.hits?'مسكت '+r.hits+' اليوم':'ما انكسرت اليوم'):'موقّفة'}</span><button class="tg${r.on?' on':''}" data-a="rtoggle" data-r="${r.id}" aria-label="تشغيل وإيقاف"></button></div>`}
function vRules(){const on=ST.rules.filter(r=>r.on).length;
 return `<div class="pg"><div class="hd"><h1>القواعد</h1><p>${on} قاعدة شغّالة، وبتتفحص لحالها بكل مهمة</p></div>
<div class="rlive" id="rlive" aria-live="polite">${I('shield-check')}<span>القواعد بتحرس كل تشغيل</span></div><button class="btn full" data-a="rnew">${I('plus')}قاعدة جديدة</button><div class="chain rules">${ST.rules.map(ruleH).join('')}</div></div>`}
const rule=id=>ST.rules.find(r=>r.id===id);

/* ───── احكيها بكلامك (تجربة بسيطة) ───── */
const EXS=['كل يوم الساعة 9 دوّر على منتجات رابحة بتيكتوك، شيل المكرر، اختار أقوى 5 وانشرهم بالورك سبيس','كل يوم 11:30 اقرا الطلبات الجاهزة للشحن وسلّم القائمة لآية، وبعدها ابعت رسالة لشيماء','راقب مجلد الفيديوهات بالدرايف، شيل المكرر، سجّل بالشيت واستنّى موافقتي'];
function fromText(x){const hits=[],add=(re,mk)=>{const m=re.exec(x);if(m)hits.push([m.index,mk(m)])};
 const sysOf=d=>/تيك ?توك/.test(x)?'tt':/انستا/.test(x)?'ig':/يوتيوب/.test(x)?'yt':/جروب|فيسبوك/.test(x)?'fbg':/مكتبة/.test(x)?'adlib':/تويتر/.test(x)?'x':d;
 const who=s=>{let bk=null,bi=1e9;for(const k in ST.A){if(ST.A[k].off||k==='site')continue;const i=s.search(new RegExp(ST.A[k].n.replace(/^آ/,'[آا]')));if(i>=0&&i<bi){bi=i;bk=k}}return bk};
 add(/دو[ّ]?ر|ابحث|صيد/,m=>{const p=mkP('search',{sys:sysOf('web')}),w=/على ([^،,.]+?)(?: ب|،|,|$)/.exec(x.slice(m.index));if(w)p.v.what=w[1].trim();return p});
 add(/(?:^|[\s،,])(?:اقرا|جيب|هات)(?=\s)/,()=>{const s=/طلب|شحن|مخزون/.test(x)?'oms':/إعلان|حملات|صرف/.test(x)?'meta':/واتس/.test(x)?'wa':/صفحات/.test(x)?'pages':'oms',p=mkP('read',{sys:s});if(s==='oms'&&/جاهز/.test(x))p.v.what='الجاهز للشحن';return p});
 add(/راقب/,()=>mkP('watch',/ورك|توبيك|كرت/.test(x)?{sys:'ws'}:{sys:'drive'}));
 add(/مكرر/,()=>mkP('dedupe'));
 add(/(?:أقوى|أحسن|اختار)\s*(\d+)?/,m=>mkP('top',{n:m[1]||'3'}));
 add(/قي[ّ]?م/,()=>mkP('score'));add(/صن[ّ]?ف/,()=>mkP('classify'));add(/لخ[ّ]?ص|ملخص|تقرير/,()=>mkP('sum'));add(/احسب/,()=>mkP('calc'));
 add(/موافق/,()=>mkP('approve'));
 add(/سل[ّ]?م|اطلب من/,m=>{const k=who(x.slice(m.index));return mkP('hand',k?{to:k}:null)});
 add(/ابعت|بل[ّ]?غ/,m=>{const k=who(x.slice(m.index));return mkP('msg',Object.assign({sys:'tg'},k?{to:k}:{}))});
 add(/انشر|نز[ّ]?ل/,()=>mkP('post',/تيليجرام|البنات/.test(x)?{sys:'tg'}:{sys:'ws'}));
 add(/سج[ّ]?ل|شيت/,()=>mkP('rows'));add(/احفظ/,()=>mkP('save'));
 add(/ذك[ّ]?ر/,m=>{const k=who(x.slice(m.index));return mkP('remind',k?{to:k}:null)});
 hits.sort((a,b)=>a[0]-b[0]);
 const trig={},tm=/الساعة\s*(\d{1,2})(?::(\d{2}))?|(\d{1,2}):(\d{2})/.exec(x);
 if(tm){let h=+(tm[1]||tm[3]);if(/المسا|مسا|الليل|بعد الظهر/.test(x)&&h<12)h+=12;if(h<24)trig.times=[String(h).padStart(2,'0')+':'+(tm[2]||tm[4]||'00')]}
 if(/كل ساعتين/.test(x)){trig.k='every';trig.every='ساعتين'}else if(/كل ساعة/.test(x)){trig.k='every';trig.every='ساعة'}else if(/كل يوم|يومي/.test(x)||tm)trig.k='daily';else if(/راقب|لما يوصل|لما يصير/.test(x))trig.k='event';else trig.k='manual';
 return {trig,p:hits.map(h=>h[1])}}

/* ───── الأحداث ───── */
const ACT={
 tab(el){UI.tab=el.dataset.v;UI.rsel=null;paint(false)},
 x(){closeSheet()},
 undo(){const f=UI.undo;UI.undo=null;$('#toast').hidden=true;if(f)f()},
 reset(){ST=fresh();save();UI.task=null;UI.sel=null;UI.run=null;paint(false);toast('رجع المثال متل ما كان')},
 opt(el){const x=SH.opts[+el.dataset.i];if(x.dis){toast(x.why||'مش متاح');return}const f=SH.onPick;closeSheet();f(x.v)},
 cus(){const v=$('#cus').value.trim();if(!v)return;const f=SH.onPick;closeSheet();f(v)},

 /* المهام */
 new(){SH={};sheet('مهمة جديدة',`<p>احكيها بكلامك، أو خد قالب جاهز وعدّل عليه.</p>
<textarea id="say" placeholder="متل: كل يوم الساعة 9 دوّر على منتجات رابحة بتيكتوك وانشرهم بالورك سبيس"></textarea>
<button class="btn full" data-a="say">${I('magic-wand')}ركّبها من كلامي</button>
<div class="exs">${EXS.map((x,i)=>`<button class="ex" data-a="sayex" data-i="${i}">${esc(x)}</button>`).join('')}</div>
<p>هاي تجربة على كلمات معروفة. بالنظام الحقيقي Claude هو اللي بيركّبها من كلامك.</p>
<div class="sep">أو من قالب</div>
<div class="tpls">${TPL.map((x,i)=>`<button class="tpl" data-a="tpl" data-i="${i}"><b>${I(x.ic)}${esc(x.n)}</b>${miniOf(x.mk(mkP))}<small>${tks(x.c)} من مهامك هيك</small></button>`).join('')}</div>
<div class="sep">أو</div><button class="btn w full" data-a="blank">ابدأ فاضي</button>`)},
 sayex(el){$('#say').value=EXS[+el.dataset.i];ACT.say()},
 say(){const x=$('#say').value.trim();if(!x){toast('اكتب شو بدك المهمة تعمل');return}const r=fromText(x);
  if(!r.p.length){toast('ما لقيت قطع بهالجملة. جرّب مثال أو قالب');return}
  newTask('مهمة جديدة','rocket',r.trig,r.p);toast('تركّبت من كلامك. عدّل اللي بدك');},
 tpl(el){const x=TPL[+el.dataset.i];newTask(x.n,x.ic,x.trig,x.mk(mkP))},
 blank(){newTask('مهمة جديدة','rocket',{},[])},
 open(el){closeSheet();UI.task=el.dataset.id;UI.sel=null;UI.run=null;UI.tray=false;paint(false)},
 toggle(el){const t=task(el.dataset.id);t.on=!t.on;save();paint()},
 back(){UI.task=null;UI.run=null;UI.sel=null;UI.tray=false;UI.tab='tasks';paint(false)},
 hintx(){ST.hint=false;save();paint()},
 tmenu(){const t=cur();SH={};sheet('خيارات المهمة',`<div class="opts">
<button class="opt" data-a="rename"><span class="oi">${I('pencil-simple')}</span><span>غيّر الاسم</span></button>
<button class="opt" data-a="ticon"><span class="oi">${I(t.ic)}</span><span>غيّر الأيقونة</span></button>
<button class="opt" data-a="ttime"><span class="oi">${I('clock')}</span><span>غيّر الوقت<small>${esc(trigT(t))}</small></span></button>
<button class="opt" data-a="tpause"><span class="oi">${I(t.on?'pause':'play')}</span><span>${t.on?'وقّفها مؤقتاً':'شغّلها'}<small>${t.on?'بتضل محفوظة وما بتشتغل لحد ما ترجّعها':'بترجع تشتغل على وقتها'}</small></span></button>
<button class="opt" data-a="tdup"><span class="oi">${I('copy')}</span><span>انسخها<small>نسخة تانية تعدّل عليها</small></span></button>
<button class="opt red" data-a="tdel"><span class="oi">${I('trash')}</span><span>احذفها نهائياً<small>بتنشال من كل مكان</small></span></button></div>`)},
 rename(){const t=cur();SH={};sheet('اسم المهمة',`<div class="field"><input id="nm" type="text" value="${esc(t.n)}" autocomplete="off"><button class="btn" data-a="renameok">تم</button></div>`)},
 renameok(){const v=$('#nm').value.trim();if(v){cur().n=v;save()}closeSheet();paint()},
 ticon(){const t=cur();SH={};sheet('أيقونة المهمة',`<div class="icg">${TICONS.map(x=>`<button class="${x===t.ic?'on':''}" data-a="icpick" data-v="${x}" aria-label="${x}">${I(x)}</button>`).join('')}</div>`)},
 icpick(el){cur().ic=el.dataset.v;save();closeSheet();paint()},
 ttime(){const g=cur().trig;closeSheet();ACT.trig({dataset:{s:(g.k==='daily'||g.k==='days'||g.k==='once')?'t0':'k'}})},
 tpause(){const t=cur();t.on=!t.on;save();closeSheet();paint();toast(t.on?'رجعت تشتغل':'توقّفت مؤقتاً')},
 tdup(){const t=cur(),c=JSON.parse(JSON.stringify(t));c.id='t'+nid();c.n=t.n+' (نسخة)';c.live={s:'none'};c.p.forEach(p=>p.id=nid());ST.tasks.splice(ST.tasks.indexOf(t)+1,0,c);UI.task=c.id;closeSheet();save();paint(false);toast('هاي النسخة، عدّل عليها')},
 tdel(){const t=cur();SH={};sheet('تحذفها نهائياً؟',`<p>«${esc(t.n)}» بتنشال من كل مكان ومش بس بتتأرشف.</p><button class="btn full" data-a="tdelok" style="background:var(--no);box-shadow:0 4px 0 var(--no-d);color:#fff">${I('trash')}احذفها نهائياً</button><button class="btn w full" data-a="x">خلّيها</button>`)},
 tdelok(){const t=cur(),i=ST.tasks.indexOf(t);ST.tasks.splice(i,1);UI.task=null;UI.run=null;UI.tab='tasks';closeSheet();save();paint(false);toast('انحذفت «'+t.n+'»',()=>{ST.tasks.splice(i,0,t);save();paint()})},

 /* القطع */
 pc(el){if(UI.run)return;UI.sel=UI.sel===el.dataset.p?null:el.dataset.p;paint()},
 slot(el){if(UI.run)return;editSlot(piece(el.dataset.p),el.dataset.s)},
 who(el){if(UI.run)return;const p=piece(el.dataset.p);
  if(p.k==='approve'){toast('الموافقة إلك أنت دايماً');return}
  if(T[p.k].f==='ppl'){editSlot(p,'to');return}
  const tt=T[p.k],sn=tt.sv?S[p.v.sys].n:'',b=best(p),ord={ok:0,warn:1,bad:2,none:3};
  const opts=[{v:'',l:'النظام يختار الأنسب',sub:b?'هلق: '+ST.A[b].n:'ما في حدا بيوصل',ic:'magic-wand'}].concat(cands(p).filter(x=>x.st!=='off').sort((x,y)=>ord[x.st]-ord[y.st]).map(x=>{const a=ST.A[x.k];
   const sub=x.st==='ok'?(x.via||a.r):x.st==='warn'?'بيوصل، بس '+x.note:x.st==='bad'?'مقطوع: '+x.note:(tt.sv?'ما بيوصل لـ'+sn:'ما بيقدر على هالقطعة');
   return {v:x.k,l:a.n,sub,av:a,mood:x.st==='bad'?'bad':'',dis:x.st==='none',why:a.n+' '+sub+'. وصّله من مكتبه'}}));
  pickSheet({title:'مين بينفّذها؟',opts,cur:p.who||'',onPick:v=>{if(v)p.who=v;else delete p.who;save();paint()}})},
 trig(el){if(UI.run)return;const t=cur(),g=t.trig,s=el.dataset.s,done=()=>{save();paint()};
  if(s==='k')return pickSheet({title:'إيمتى بتبلّش؟',opts:TRK.map(x=>({v:x[0],l:x[1],sub:x[2]})),cur:g.k,onPick:v=>{g.k=v;if(v==='once')g.times=[g.times[0]];done()}});
  if(s==='tadd')return timeSheet('ضيف ساعة','12:00',v=>{if(g.times.indexOf(v)<0)g.times.push(v);g.times.sort();done()});
  if(s==='from'||s==='to')return timeSheet(s==='from'?'من أي ساعة؟':'لأي ساعة؟',g[s],v=>{g[s]=v;done()});
  if(s==='days')return daysSheet();
  if(s==='every')return pickSheet({title:'كل قديش؟',opts:['10 دقايق','نص ساعة','ساعة','ساعتين','4 ساعات'].map(v=>({v,l:v})),cur:g.every,custom:1,onPick:v=>{g.every=v;done()}});
  if(s==='date')return pickSheet({title:'أي يوم؟',opts:['اليوم','بكرا','بعد بكرا','السبت الجاي'].map(v=>({v,l:v})),cur:g.date,custom:1,onPick:v=>{g.date=v;done()}});
  if(s==='ev')return pickSheet({title:'لما يصير شو؟',opts:EVS.map(v=>({v,l:v})),cur:g.ev,custom:1,onPick:v=>{g.ev=v;done()}});
  const i=+s.slice(1);timeSheet('أي ساعة؟',g.times[i],v=>{g.times[i]=v;g.times=[...new Set(g.times)].sort();done()},g.times.length>1&&g.k!=='once'?()=>{g.times.splice(i,1);done()}:null)},
 tmq(el){$('#tm').value=el.dataset.v},
 tmok(){const v=$('#tm').value,f=SH.onTime;closeSheet();if(v)f(v)},
 tmdel(){const f=SH.onDel;closeSheet();f()},
 day(el){const g=cur().trig,i=+el.dataset.i,j=g.days.indexOf(i);if(j>=0)g.days.splice(j,1);else g.days.push(i);save();paint();daysSheet()},
 dayq(el){cur().trig.days=el.dataset.v==='all'?[0,1,2,3,4,5,6]:[0,1,2,3,4,5];save();paint();daysSheet()},
 tray(){if(UI.run)return;UI.tray=true;paint()},
 trayx(){UI.tray=false;UI.sel=null;paint()},
 fam(el){UI.fam=el.dataset.v;paint()},
 add(el){if(UI.run)return;const t=cur(),p=mkP(el.dataset.k);let at=t.p.length;
  if(UI.sel&&!el.dataset.end){const i=t.p.findIndex(x=>x.id===UI.sel);if(i>=0){at=i+1;UI.sel=p.id}}else UI.sel=null;
  t.p.splice(at,0,p);UI.fresh=p.id;buzz();UI.fam=T[p.k].f;save();paint();focus(p.id)},
 pup(el){const t=cur(),i=t.p.findIndex(x=>x.id===el.dataset.p);if(i>0){t.p.splice(i-1,0,t.p.splice(i,1)[0]);save();paint();focus(el.dataset.p)}},
 pdown(el){const t=cur(),i=t.p.findIndex(x=>x.id===el.dataset.p);if(i>=0&&i<t.p.length-1){t.p.splice(i+1,0,t.p.splice(i,1)[0]);save();paint();focus(el.dataset.p)}},
 pdup(el){const t=cur(),i=t.p.findIndex(x=>x.id===el.dataset.p),c=JSON.parse(JSON.stringify(t.p[i]));c.id=nid();t.p.splice(i+1,0,c);UI.sel=c.id;UI.fresh=c.id;save();paint();focus(c.id)},
 poff(el){const p=piece(el.dataset.p);p.off=!p.off;save();paint()},
 pdel(el){const t=cur(),i=t.p.findIndex(x=>x.id===el.dataset.p);if(i<0)return;const p=t.p.splice(i,1)[0];UI.sel=null;save();paint();toast('انشالت القطعة',()=>{t.p.splice(i,0,p);save();paint()})},
 run(){runTask()},
 runans(el){const R=UI.run;if(R&&R.answer){const f=R.answer;R.answer=null;f(el.dataset.v)}},
 runx(){UI.run=null;paint()},
 trules(){const t=cur(),rs=rulesFor(t);SH={};sheet('قواعد هالمهمة',`<p>هدول بيتفحصوا لحالهم وقت التشغيل. التعديل من شاشة القواعد.</p><div class="opts">${rs.map(r=>`<div class="opt"><span class="oi">${I(RS[r.kind].ic)}</span><span>${esc(ruleT(r))}<small>وإذا انكسرت: ${esc(r.then)}</small></span></div>`).join('')}</div><button class="btn w full" data-a="gorules">افتح القواعد</button>`)},
 gorules(){closeSheet();UI.task=null;UI.run=null;UI.tab='rules';paint(false)},

 w3zoom(el){if(W3){W3.zoom=Math.max(.6,Math.min(3,W3.zoom*(el.dataset.v==='1'?1.25:.8)))}},
 w3home(){if(W3&&MAP){W3.camX=0;W3.camZ=wz(MAP.L.home.y+MAP.L.home.h/2)+2;W3.zoom=1.75}},
 mroom(el){const k=el.dataset.s,who=Object.keys(MAP?MAP.A:{}).filter(x=>MAP.A[x].goal===k&&MAP.A[x].ph!=='walk');sheet(S[k].n,`<p>${who.length?'هلق هون: '+who.map(x=>esc(ST.A[x].n)).join('، '):'ما حدا هون هلق'}</p><div class="lks">${Object.keys(ST.A).filter(x=>(ST.L[x]||{})[k]).map(x=>`<span class="lk ${ST.L[x][k][0]}">${esc(ST.A[x].n)}</span>`).join('')||'<span class="lk add">ما حدا موصول فيه</span>'}</div>`+logoBtn(k,S[k].n))},
 logoup(el){const k=el.dataset.s,inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.onchange=()=>{const f=inp.files[0];if(!f)return;const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d'),s=Math.min(160/im.width,160/im.height);x.drawImage(im,(160-im.width*s)/2,(160-im.height*s)/2,im.width*s,im.height*s);(ST.logo=ST.logo||{})[k]=c.toDataURL('image/png');save();URL.revokeObjectURL(im.src);logoApply(k);toast('انحط الشعار')};im.src=URL.createObjectURL(f)};inp.click()},
 charup(el){const k=el.dataset.s,inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.onchange=()=>{const f=inp.files[0];if(!f)return;const im=new Image();im.onload=()=>{const s=Math.min(1,512/im.height),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);(ST.cimg=ST.cimg||{})[k]=c.toDataURL('image/png');URL.revokeObjectURL(im.src);charApply(k);toast('انحطت الشخصية')};im.src=URL.createObjectURL(f)};inp.click()},
 charpick(el){const k=el.dataset.s,a=ST.A[k];sheet('شخصية '+a.n,`<div class="chgrid">${CHOPT.map(u=>`<button class="chop${a.img===u?' on':''}" data-a="charset" data-s="${k}" data-u="${u}" aria-label="اختار"><img src="${u}" alt=""></button>`).join('')}<button class="chop up" data-a="charup" data-s="${k}">${I('upload-simple')}<span>صورة من عندك</span></button></div>`)},
 charset(el){const k=el.dataset.s;(ST.cimg=ST.cimg||{})[k]=el.dataset.u;charApply(k);toast('تغيّرت الشخصية')},
 chardel(el){const k=el.dataset.s;if(ST.cimg)delete ST.cimg[k];charApply(k);toast('رجعت الشخصية الأصلية')},
 logodel(el){const k=el.dataset.s;if(ST.logo)delete ST.logo[k];save();logoApply(k);toast('انشال الشعار')},
 askcard(el){const t=task(el.dataset.id),p=t.p[t.live.i];SH={};sheet('ناطرين قرارك',`<div class="chain">${askH(t)}</div>`)},
 /* الأهداف */
 gchip(el){const g=goal(el.dataset.g),k=el.dataset.s,L={per:Object.keys(GPER),target:['1000','2000','5000','10000'],unit:GUNIT,on:GON,ifb:GIF}[k],T={per:'كل قديش؟',target:'قديش الرقم؟',unit:'شو بنعدّ؟',on:'على شو؟',ifb:'وإذا تأخرنا؟'}[k];
  pickSheet({title:T,opts:L.map(v=>({v,l:v})),cur:g[k],custom:k!=='per'&&k!=='ifb',onPick:v=>{if(k==='target'){v=String(v).replace(/[^0-9]/g,'');if(!v){toast('اكتب رقم');return}}g[k]=v;if(k==='per'){const P=GPER[v];g.el=P===1?.6:P===7?2.1:29.1}save();paint()}})},
 gnew(){ST.goals=ST.goals||[];const g={id:'g'+nid(),per:'أسبوعي',target:'5000',unit:'متابع جديد',on:'كل الصفحات',got:0,el:2.1,ifb:'اقترح خطة'};ST.goals.unshift(g);save();paint();toast('انضاف هدف. غيّر الكلمات البيضا متل ما بدك')},
 ghow(el){const g=goal(el.dataset.g),pl=goalPlan(g),c=gcalc(g);SH={plan:pl,g:g.id};
  sheet('كيف نوصل؟',`<p>${esc(c.st==='behind'?'متأخرين عن الوتيرة. ':'')}هاي خطة Claude لهدف ${esc(fmt(c.T)+' '+g.unit)}: ${tks(pl.length)} جديدة. ولا وحدة بتشتغل قبل ما توافق.</p>
<div class="opts">${pl.map(x=>`<div class="opt"><span class="oi">${I(x.ic)}</span><span>${esc(x.n)}<small>${esc(trigT({trig:mkTrig(x.trig)}))}</small>${miniOf(x.mk(mkP))}</span></div>`).join('')}</div>
<button class="btn go full" data-a="gplanok">${I('check')}وافق وضيفهم للمهام</button><button class="btn w full" data-a="x">مش هلق</button>`)},
 gplanok(){const pl=SH.plan;closeSheet();pl.slice().reverse().forEach(x=>ST.tasks.unshift({id:'t'+nid(),n:x.n,ic:x.ic,on:true,trig:mkTrig(x.trig),live:{s:'none'},p:x.mk(mkP)}));save();paint();buzz();toast('انضافوا '+tks(pl.length)+' للمهام')},

 /* المكتب */
 desk(el){deskSheet(el.dataset.k)},
 deskadd(){pickSheet({title:'مكتب جديد لمين؟',opts:AX.map((x,i)=>({v:i,l:x.n,sub:x.r,av:x})),onPick:i=>{const x=AX[i],k='a'+nid();let n=x.n,c=2;while(Object.keys(ST.A).some(q=>ST.A[q].n===n))n=x.n+' '+c++;ST.A[k]=Object.assign({},x,{n,x:1});if(x.k!=='person')ST.L[k]={};save();paint();deskSheet(k);if(x.k!=='person')toast('وصّله بالأنظمة اللي بدك يشتغل عليها')}})},
 lk(el){const k=el.dataset.k,s=el.dataset.s,l=ST.L[k][s];
  pickSheet({title:ST.A[k].n+' و'+S[s].n,note:(l[1]||'')+(l[2]?'. '+l[2]:''),opts:[{v:'ok',l:'الوصلة شغّالة',ic:'plugs-connected'},{v:'bad',l:'الوصلة مقطوعة',ic:'plugs'},{v:'cut',l:'شيل الوصلة',ic:'trash',red:1}],cur:l[0]==='warn'?'':l[0],onPick:v=>{if(v==='cut')delete ST.L[k][s];else{l[0]=v;if(v==='ok')l[2]='';else if(!l[2])l[2]='بدها تصليح'}save();paint();deskSheet(k)}})},
 lkfix(el){const l=ST.L[el.dataset.k][el.dataset.s];l[0]='ok';l[2]='';save();paint();deskSheet(el.dataset.k);toast('تمام، الوصلة رجعت')},
 lkadd(el){const k=el.dataset.k,L=ST.L[k];pickSheet({title:'وصّله بأي نظام؟',opts:Object.keys(S).filter(s=>!L[s]).map(s=>({v:s,l:S[s].n,ic:S[s].ic})),onPick:s=>{L[s]=['ok','ربط مباشر'];save();paint();deskSheet(k)}})},
 apower(el){const a=ST.A[el.dataset.k];if(a.off)delete a.off;else a.off='موقوف';save();paint();deskSheet(el.dataset.k)},
 adel(el){const k=el.dataset.k,a=ST.A[k],L=ST.L[k];(ST.gone=ST.gone||{})[k]=1;delete ST.A[k];delete ST.L[k];closeSheet();save();paint();toast('انشال مكتب '+a.n,()=>{ST.A[k]=a;if(L)ST.L[k]=L;save();paint()})},
 pdone(el){const t=task(el.dataset.id);t.live={s:'ok',at:nowHM()};closeSheet();save();paint();toast('تمام، المهمة كمّلت')},
 askok(el){closeSheet();const t=task(el.dataset.id);t.live={s:'ok',at:nowHM()};save();paint();toast('وافقت، والمهمة كمّلت')},
 askno(el){closeSheet();const t=task(el.dataset.id);t.live={s:'stop',at:nowHM()};save();paint();toast('رفضت، والمهمة وقفت')},

 /* القواعد */
 rule(el){UI.rsel=UI.rsel===el.dataset.r?null:el.dataset.r;paint()},
 rtoggle(el){const r=rule(el.dataset.r);r.on=!r.on;save();paint()},
 rchip(el){const r=rule(el.dataset.r),i=+el.dataset.i,g=r.seg[i],o=g.dep!=null?(VAL[r.seg[g.dep].v]||[]):g.o;
  const opts=o.map(v=>({v,l:v}));if(opts.every(x=>x.v!==g.v))opts.unshift({v:g.v,l:g.v});
  pickSheet({title:'اختار',opts,cur:g.v,custom:g.c,onPick:v=>{g.v=v;r.seg.forEach(q=>{if(typeof q!=='string'&&q.dep===i)q.v=(VAL[v]||[q.v])[0]});UI.pop=r.id+':'+i;save();paint()}})},
 rthen(el){const r=rule(el.dataset.r);pickSheet({title:'وإذا انكسرت القاعدة؟',opts:THEN.map(v=>({v,l:v})),cur:r.then,custom:1,onPick:v=>{r.then=v;save();paint()}})},
 rscope(el){const r=rule(el.dataset.r);pickSheet({title:'على شو بتنطبق؟',opts:[{v:'all',l:'كل المهام',ic:'stack'}].concat(ST.tasks.map(t=>({v:t.id,l:t.n,ic:t.ic}))),cur:r.scope,onPick:v=>{r.scope=v;save();paint()}})},
 rdup(el){const r=rule(el.dataset.r),c=JSON.parse(JSON.stringify(r));c.id=nid();ST.rules.splice(ST.rules.indexOf(r)+1,0,c);UI.rsel=c.id;UI.fresh=c.id;save();paint();focus(c.id)},
 rdel(el){const r=rule(el.dataset.r),i=ST.rules.indexOf(r);ST.rules.splice(i,1);UI.rsel=null;save();paint();toast('انحذفت القاعدة',()=>{ST.rules.splice(i,0,r);save();paint()})},
 rnew(){pickSheet({title:'أي نوع قاعدة؟',note:'اختار الشكل، وبعدها غيّر الكلمات البيضا متل ما بدك.',opts:Object.keys(RS).map(k=>({v:k,l:RS[k].n,sub:RS[k].ex,ic:RS[k].ic})),onPick:k=>{const r=mkR(k);ST.rules.unshift(r);UI.rsel=r.id;UI.fresh=r.id;save();paint(false)}})}
};
document.addEventListener('click',e=>{const el=e.target.closest('[data-a]');if(!el){if(e.target.id==='scrim')closeSheet();return}const f=ACT[el.dataset.a];if(f)f(el,e)});
window.addEventListener('popstate',()=>closeSheet(true));
(()=>{let y0=null,dy=0;const sh=()=>$('#sheet');
 document.addEventListener('touchstart',e=>{const s=sh();if(s.hidden||!s.contains(e.target))return;const b=s.querySelector('.sh-b');if(e.target.closest('.grab,.sh-h')||(b&&b.scrollTop<=0&&!e.target.closest('input,textarea')))y0=e.touches[0].clientY;else y0=null;dy=0},{passive:true});
 document.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;if(dy>0){sh().style.transition='none';sh().style.transform='translateY('+dy+'px)'}},{passive:true});
 document.addEventListener('touchend',()=>{if(y0==null)return;const s=sh();s.style.transition='transform .18s ease-out';if(dy>90)closeSheet();s.style.transform='';y0=null})})();
document.addEventListener('keydown',e=>{if(e.key!=='Enter')return;const id=e.target.id;if(id==='cus')ACT.cus();else if(id==='nm')ACT.renameok()});
load();paint(false);

const CATCH={ban:['انشال مصدر هندي من صيد الأفكار','انشال فيديو أجنبي من نتايج البحث','انمسحت رسالة فيها رقم زبون قبل ما تنبعت'],banact:['ميوز حاول يطلع من الموقع، القاعدة وقفته'],once:['انشالت فكرة مكررة من آخر 30 يوم'],halt:['الموقع وقّف الجولة بعد تحذير نشاط غير عادي'],must:['انضاف رابط الفيديو الناقص للفكرة','المنشن نزل لسطر لحاله بالآخر'],mix:['بدّلنا 3 مصادر أجنبية بعربية لنوصل 50%'],time:['موافقة تأجلت لـ14:00'],appr:['حملة جديدة استنّت موافقتك'],limit:['مجموعة وقفت لأنه تكلفة الطلب صارت 5.4$']};
let RLT=0;
let TLT=0;const TSIM={};
function tasksLive(){clearInterval(TLT);TLT=setInterval(()=>{if(UI.tab!=='tasks'||cur()){clearInterval(TLT);return}
 ST.tasks.forEach(t=>{if(!t.on||!t.live||(t.live.s!=='run'&&t.live.s!=='wait'))return;const el=document.querySelector('.tc[data-id="'+t.id+'"]');if(!el)return;
  const S=TSIM[t.id]||(TSIM[t.id]={i:t.live.i||0,hold:0});if(S.hold>0){S.hold--;return}
  const mc=el.querySelector('.mc'),pill=el.querySelector('.tc-f .pill');let o={};
  if(S.zap!=null){o.just=S.zap;S.i=S.zap+1;S.zap=null;if(pill){pill.className='pill s-work';pill.textContent='Claude كمّلها'}}
  else{const p=t.p[S.i];if(p&&issue(p)&&!S.done){S.zap=S.i;S.done=1;o.zap=S.i;el.classList.remove('jolt');void el.offsetWidth;el.classList.add('jolt');if(pill){pill.className='pill s-bad';pill.textContent='انقطعت · Claude استلم'}}
   else{o.just=S.i;S.i++;if(pill&&!pill.classList.contains('s-work')){pill.className='pill s-work';pill.textContent='شغّالة هلق'}}}
  if(S.i>=t.p.length){S.i=0;S.done=0;S.hold=1;o={};el.classList.remove('lap');void el.offsetWidth;el.classList.add('lap');if(pill){pill.className='pill s-ok';pill.textContent='خلصت '+nowHM()}}
  const tr=el.querySelector('.mtrack');if(mc){const tmp=document.createElement('div');tmp.innerHTML=miniOf(t.p,S.i,o);mc.replaceWith(tmp.firstChild);if(tr)tr.replaceWith(tmp.lastChild);else el.querySelector('.mc').after(tmp.lastChild)}})},2300)}
function rulesLive(){clearInterval(RLT);RLT=setInterval(()=>{if(UI.tab!=='rules'||cur()){clearInterval(RLT);return}
 const on=ST.rules.filter(r=>r.on);if(!on.length)return;const r=on[Math.floor(Math.random()*on.length)],l=CATCH[r.kind]||['القاعدة مسكت شي'];
 r.hits=(r.hits||0)+1;const el=document.querySelector('.pc[data-r="'+r.id+'"]');
 const msg=l[Math.floor(Math.random()*l.length)];if(el){el.classList.remove('caught');void el.offsetWidth;el.classList.add('caught');const h=document.getElementById('rh-'+r.id);if(h)h.innerHTML='مسكت <span class="roll">'+r.hits+'</span> اليوم';
  const g=document.createElement('span');g.className='grab';g.innerHTML=I('hand-grabbing')+esc(msg);el.appendChild(g);setTimeout(()=>g.remove(),2600)}
 const lv=document.getElementById('rlive');if(lv){lv.classList.remove('flash');void lv.offsetWidth;lv.classList.add('flash');const sp=lv.querySelector('span');sp.textContent=nowHM()+' · '+msg;sp.classList.remove('tick');void sp.offsetWidth;sp.classList.add('tick')}},3800)}
