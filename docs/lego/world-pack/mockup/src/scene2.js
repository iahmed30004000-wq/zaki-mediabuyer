/* ───── الشركة بأسلوب Humaaans (رسم Pablo Stanley، CC BY 4.0) ───── */
const SKN=[['#D4A285','#B58466'],['#C38E6B','#A47252'],['#B28B67','#997659'],['#E2B596','#C49478'],['#8D5B3E','#744A32']];
const SHR=[['#FF4133','#DB2721'],['#2B44FF','#1F28CF'],['#2FB67C','#23925F'],['#FFB020','#E0901A'],['#8A5CF6','#6D45D6'],['#F25C8E','#D14473'],['#18A0B8','#11829A']];
const HJB=['#8991DC','#89C5CC','#E8A0BF','#F2C14E','#7FC8A9','#C3A6FF','#F09A8C'];
const recol=(s,m)=>s.replace(/#[0-9A-Fa-f]{6}/g,c=>m[c.toUpperCase()]||c);
const HC={};
function look(k){const a=ST.A[k],h=hsh(k);
 if(k==='ahmad')return {head:'ShortBeard',torso:'TurtleNeck',bottom:'BaggyPants',m:{'#B28B67':'#D9A587','#997659':'#B98667','#191847':'#17130F','#FF4133':'#4A4D57','#DB2721':'#3A3D46','#2F3676':'#2A2D38','#5C63AB':'#454A5E'}};
 const sk=SKN[h%SKN.length],sh=SHR[(h>>2)%SHR.length],m={'#B28B67':sk[0],'#997659':sk[1]};
 const head=a.fem?['Hijab','Hijab2'][(h>>4)%2]:['Short','Short2','Caesar','Top','ShortBeard'][(h>>4)%5];
 if(a.fem){m['#8991DC']=HJB[(h>>6)%HJB.length];m['#89C5CC']=HJB[(h>>6)%HJB.length]}
 const torso=['TurtleNeck','LongSleeve','Jacket2','PointingForward'][(h>>8)%4];
 Object.assign(m,{'#FF4133':sh[0],'#DB2721':sh[1],'#AFB9C5':sh[0],'#C5CFD6':sh[1],'#1F28CF':sh[1],'#2026A2':shade(sh[1],-.15)});
 const bottom=['SkinnyJeans','SweatPants','BaggyPants'][(h>>10)%3];
 return {head,torso,bottom,m}}
function human(k,pose){const ck=k+pose;if(HC[ck])return HC[ck];const L=look(k),m=L.m,bm=Object.assign({},m);
 ['#FF4133','#DB2721','#AFB9C5','#1F28CF','#2026A2'].forEach(c=>delete bm[c]);bm['#C5CFD6']='#C5CFD6';
 const bot=pose==='walk'?'standing/SkinnyJeansWalk':pose==='stand'?'standing/SkinnyJeans':'sitting/'+L.bottom;
 const r=`<g class="hd" transform="translate(82,0)"><g class="hd-i">${recol(HP['head/'+L.head],m)}</g></g><g transform="translate(0,187)">${recol(HP[bot],bm)}</g><g class="tso" transform="translate(22,82)">${recol(HP['torso/'+L.torso],m)}</g>`;
 return HC[ck]=r}

function robot(k,mood,stand){if(ST.A[k].img)return `<g class="imgc${mood==='bad'?' bad':mood==='work'?' work':''}"><image href="${ST.A[k].img}" x="-14" y="34" width="284" height="366" preserveAspectRatio="xMidYMax meet"/></g>`;const a=ST.A[k],c=a.off?'#AEB4C6':a.c,cd=shade(c,-.3),cl=shade(c,.35);
 const glow=mood==='work'?'#5CFFC2':mood==='wait'?'#FFD15C':mood==='bad'?'#FF5A5F':'#E8F4FF';
 const legs=stand?`<rect x="98" y="300" width="26" height="92" rx="12" fill="${cd}"/><rect x="132" y="300" width="26" height="92" rx="12" fill="${shade(cd,-.15)}"/><rect x="92" y="384" width="40" height="14" rx="7" fill="#2A2F48"/><rect x="128" y="384" width="40" height="14" rx="7" fill="#2A2F48"/>`
  :`<path d="M76 318h92l-10 72H86Z" fill="#C5CFD6"/><path d="M96 292h118a14 14 0 0 1 14 14v8H96Z" fill="${cd}"/><rect x="204" y="300" width="26" height="86" rx="12" fill="${cd}"/><rect x="198" y="378" width="46" height="16" rx="8" fill="#2A2F48"/>`;
 const arm=stand?`<rect x="150" y="188" width="22" height="92" rx="11" fill="${cd}" transform="rotate(-8 161 194)"/><circle cx="170" cy="284" r="12" fill="${cd}"/>`
  :`<path d="M150 190L276 196" stroke="${cd}" stroke-width="22" stroke-linecap="round" class="tso"/><circle cx="284" cy="198" r="12" fill="${cd}" class="tso"/>`;
 return legs+`<g class="tso"><rect x="80" y="156" width="96" height="146" rx="44" fill="${c}"/><path d="M96 180q30-16 64 0" stroke="${cl}" stroke-width="7" fill="none" stroke-linecap="round" opacity=".6"/><circle cx="128" cy="236" r="12" fill="${glow}" opacity=".9"/></g>${arm}
<rect x="118" y="138" width="22" height="22" rx="6" fill="${shade(c,-.45)}"/>
<g class="hd"><g class="hd-i"><path d="M128 64V34" stroke="${cd}" stroke-width="6" stroke-linecap="round"/><circle cx="128" cy="28" r="10" fill="${glow}" class="${mood==='bad'?'blinkfast':'blink'}"/><circle cx="128" cy="28" r="18" fill="${glow}" opacity=".2"/>
<rect x="84" y="60" width="108" height="86" rx="34" fill="${c}"/><path d="M98 76q40-18 80 0" stroke="${cl}" stroke-width="8" fill="none" stroke-linecap="round" opacity=".65"/>
<rect x="122" y="84" width="76" height="42" rx="21" fill="#1A1E33"/>${a.off?'':mood==='bad'?`<path d="M150 96l12 12m0-12l-12 12M174 96l12 12m0-12l-12 12" stroke="${glow}" stroke-width="5" stroke-linecap="round"/>`:`<g class="c-eyes"><rect x="150" y="96" width="12" height="${mood==='wait'?6:14}" rx="6" fill="${glow}"/><rect x="174" y="96" width="12" height="${mood==='wait'?6:14}" rx="6" fill="${glow}"/></g>`}
<rect x="74" y="88" width="14" height="30" rx="7" fill="${cd}"/></g></g>`}

function figureH(k,mood,pose){const a=ST.A[k];return a.k==='person'?`<g transform="translate(40,24)">${human(k,pose||'sit')}</g>`:robot(k,mood,pose==='stand'||pose==='walk')}

function stationSVG(k,st,big){const a=ST.A[k],s=st.s,off=s==='off',mood=s==='work'?'work':s==='bad'?'bad':s==='wait'?'wait':'';
 const scr={work:'#2FD27E',wait:'#FFC533',bad:'#FF4F55',idle:'#5B6B9C',off:'#2A2F48'}[s],hh=hsh(k);
 let g=`<svg class="stn s-${s}" viewBox="0 -70 490 480" aria-hidden="true">`;
 g+=`<ellipse cx="240" cy="398" rx="215" ry="12" class="gnd"/>`;
 g+=`<rect x="262" y="222" width="9" height="176" rx="3" fill="#B9C3CE"/><rect x="462" y="222" width="9" height="176" rx="3" fill="#B9C3CE"/><rect x="394" y="226" width="56" height="74" rx="6" fill="#DDE3E9"/><rect x="416" y="244" width="14" height="4" rx="2" fill="#B9C3CE"/>`;
 if(off)g+=`<path d="M76 318h92l-10 72H86Z" fill="#C5CFD6" opacity=".8"/>`;
 else g+=`<g class="fig">${figureH(k,mood)}</g>`;
 g+=`<rect x="248" y="208" width="232" height="16" rx="6" fill="#E4E9EF"/><rect x="248" y="220" width="232" height="4" fill="#C9D2DC"/>`;
 g+=`<rect x="370" y="168" width="12" height="42" fill="#2A2F48"/><rect x="344" y="202" width="64" height="8" rx="4" fill="#2A2F48"/>`;
 g+=`<rect x="316" y="92" width="124" height="84" rx="10" fill="#2A2F48"/><rect x="323" y="99" width="110" height="70" rx="5" fill="${scr}" class="scr"/>`;
 if(s==='work')g+=`<g class="code" fill="#fff" opacity=".85"><rect x="333" y="110" width="44" height="6" rx="3"/><rect x="333" y="124" width="70" height="6" rx="3"/><rect x="345" y="138" width="50" height="6" rx="3"/><rect x="333" y="152" width="30" height="6" rx="3"/></g>`;
 if(s==='wait')g+=`<g fill="#7A5200"><rect x="352" y="118" width="52" height="8" rx="4"/><rect x="352" y="134" width="34" height="8" rx="4"/></g>`;
 if(s==='bad')g+=`<path d="M378 112v26m0 12v1" stroke="#fff" stroke-width="10" stroke-linecap="round"/>`;
 if(s==='idle')g+=`<circle cx="378" cy="134" r="16" fill="#fff" opacity=".25"/>`;
 g+=`<rect x="436" y="180" width="26" height="30" rx="7" fill="#fff" stroke="#DDE3E9" stroke-width="2"/><rect x="436" y="188" width="26" height="7" fill="${a.c}"/><path d="M462 188q12 6 0 14" stroke="#DDE3E9" stroke-width="5" fill="none"/>`;
 if(s==='idle'||s==='work')g+=`<path d="M444 172q-8-10 0-20t0-20M454 172q-8-10 0-20" stroke="#B9C3CE" stroke-width="4" fill="none" stroke-linecap="round" class="steam"/>`;
 if(hh%3===1)g+=`<g transform="translate(268 150)"><path d="M6 58h28l-4-22H10Z" fill="#E59A6A"/><path d="M20 36C6 24 4 8 12-2M20 36c12-10 16-24 8-36M20 36c0-14 2-26 6-34" stroke="#36A26A" stroke-width="7" fill="none" stroke-linecap="round"/></g>`;
 if(!off&&(s==='work'||s==='wait'||s==='bad')){const bx=190,by=-66;
  const inner=s==='work'?(st.p?`<use href="#i-${T[st.p.k].ic}" x="${bx+14}" y="${by+10}" width="30" height="30" fill="#1C2033"/><g class="dots"><circle cx="${bx+60}" cy="${by+25}" r="5"/><circle cx="${bx+76}" cy="${by+25}" r="5"/><circle cx="${bx+92}" cy="${by+25}" r="5"/></g>`:'')
   :s==='wait'?`<g class="hg" style="transform-origin:${bx+29}px ${by+25}px"><path d="M${bx+16} ${by+10}h26M${bx+16} ${by+40}h26M${bx+19} ${by+10}q0 13 10 15q-10 2-10 15M${bx+39} ${by+10}q0 13-10 15q10 2 10 15" stroke="#7A5200" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>`
   :`<path d="M${bx+33} ${by+8}l-12 20h12l-5 15 17-22h-12l5-13Z" fill="#fff"/>`;
  const bw=s==='work'&&st.p?110:58,bf=s==='bad'?'#E0383B':s==='wait'?'#FFC533':'#fff';
  g+=`<g class="bub"><g transform="translate(${bx} ${by}) scale(1.35) translate(${-bx} ${-by})"><rect x="${bx}" y="${by}" width="${bw}" height="50" rx="25" fill="${bf}" class="bub-b"/><path d="M${bx+14} ${by+46}l-14 18 30-12Z" fill="${bf}"/>${inner}</g></g>`}
 return g+'</svg>'}

function stationH(k){const a=ST.A[k],st=deskSt(k),br=!a.off&&a.k!=='person'&&broken(k);
 return `<button class="st2 s-${st.s}" data-a="desk" data-k="${k}">${stationSVG(k,st)}<span class="st2-n">${esc(a.n)}${br&&st.s!=='bad'?` <i class="plug">${I('plugs')}</i>`:''}</span><span class="st2-s">${esc(st.l)}</span></button>`}

function queueH(asks){return asks.slice(0,3).map((t,i)=>{const p=t.p[t.live.i],k=(t.p.find(x=>x.who&&ST.A[x.who]&&ST.A[x.who].k!=='person')||{}).who||'claude';
 return `<button class="qp" data-a="askcard" data-id="${t.id}" aria-label="${esc(t.n)}: ${esc(p.v.w)}" style="animation-delay:-${i*.4}s"><svg viewBox="0 -40 380 520" aria-hidden="true"><ellipse cx="170" cy="472" rx="110" ry="10" class="gnd"/><g class="walker">${figureH(k,'wait','stand')}</g><g class="qcard"><rect x="230" y="-30" width="120" height="70" rx="16" fill="#FFC533"/><use href="#i-hand-palm" x="266" y="-17" width="46" height="46" fill="#2A1F00"/></g></svg><span>${esc(ST.A[k].n)}</span></button>`}).join('')}

function officeV2(){const ks=Object.keys(ST.A),bots=ks.filter(k=>ST.A[k].k!=='person'),ppl=ks.filter(k=>ST.A[k].k==='person'&&k!=='ahmad');
 const asks=ST.tasks.filter(t=>t.on&&t.live&&t.live.s==='wait'&&t.p[t.live.i]&&t.p[t.live.i].k==='approve');
 let w=0,n=0,b=0;ks.forEach(k=>{const s=deskSt(k).s;if(s==='work')w++;if(s==='wait')n++;if(!ST.A[k].off&&ST.A[k].k!=='person'&&broken(k))b++});
 const ah=deskSt('ahmad');
 return `<div class="pg office2">
<header class="o2h"><div><h1>الشركة</h1><p>مين شغّال هلق، ومين ناطر، ومين مقطوع</p></div>${clockArt()}</header>
<div class="o2c"><span class="cnt s-work"><b>${w}</b>${w===1?'شغّال':'شغّالين'}</span><span class="cnt s-wait"><b>${n}</b>${n===1?'ناطر':'ناطرين'}</span><span class="cnt s-bad"><b>${b}</b>${b===1?'مقطوع':'مقطوعين'}</span></div>
${mapSection()}
<section class="room2 boss"><h2>مكتبك</h2><div class="boss-in"><button class="st2 big s-${ah.s}" data-a="desk" data-k="ahmad">${stationSVG('ahmad',ah,1)}<span class="st2-n">أحمد</span><span class="st2-s">${asks.length?(asks.length===1?'قرار واحد ناطرك':asks.length+' قرارات ناطرينك'):'ما في شي ناطرك'}</span></button>
${asks.length?`<div class="queue2"><p>واقفين على بابك</p><div class="qrow">${queueH(asks)}</div></div>`:''}</div></section>
<section class="blk"><div class="blk-h"><h2>أهدافنا</h2><button class="mini" data-a="gnew">${I('plus')}هدف</button></div>${(ST.goals||[]).map(goalH).join('')}</section>
<section class="room2 r-agents"><h2>الوكلاء</h2><div class="grid2">${bots.map(stationH).join('')}</div></section>
<section class="room2 r-team"><h2>الفريق</h2><div class="grid2">${ppl.map(stationH).join('')}<button class="st2 add" data-a="deskadd">${I('plus')}<span>مكتب جديد</span></button></div></section>
<p class="credit">رسومات الناس: Humaaans، Pablo Stanley · شخصيات 3D: Quaternius وRobotExpressive (CC0)</p></div>`}
