/* ───── الرسم: الشخصيات، المكاتب، الحيط ───── */
function shade(hex,k){const n=parseInt(hex.slice(1),16);let r=n>>16,g=n>>8&255,b=n&255;const t=k<0?0:255,a=Math.abs(k);
 r=Math.round(r+(t-r)*a);g=Math.round(g+(t-g)*a);b=Math.round(b+(t-b)*a);return '#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1)}
let BL=0;
function chrIn(a,mood){if(a.img)return `<g class="imgc${mood==='bad'?' bad':mood==='work'?' work':''}"><image href="${a.img}" x="8" y="3" width="48" height="60" preserveAspectRatio="xMidYMax meet"/></g>`;const c=a.off?'#9AA1B8':a.c,d=shade(c,-.3),l=shade(c,.58),dl=`style="animation-delay:-${(BL++*1.37%5).toFixed(2)}s"`;
 if(a.k==='person'){
  const eyes=`<g class="c-eyes c-dk" ${dl}><circle cx="25.5" cy="27" r="2.6"/><circle cx="38.5" cy="27" r="2.6"/></g>`;
  const mouth=mood==='bad'?'<path d="M27 36.5q5-3.6 10 0" class="c-ln"/>':'<path d="M26.5 33q5.5 5 11 0" class="c-ln"/>';
  return `<path d="M8 70C8 54 19 47.5 32 47.5S56 54 56 70z" fill="${c}"/><circle cx="32" cy="27" r="18" fill="${l}"/>`
   +`<circle cx="20" cy="32.5" r="3.2" fill="${c}" opacity=".65"/><circle cx="44" cy="32.5" r="3.2" fill="${c}" opacity=".65"/>`+eyes+mouth
   +(a.boss?'<path d="M19.5 13.5l5.5 6 7-9.5 7 9.5 5.5-6v11h-25z" fill="#FFC533" stroke="#B98200" stroke-width="1.7" stroke-linejoin="round"/>':'');
 }
 const lamp=mood==='bad'?'#FF5A5F':mood==='work'?'#3DDC84':mood==='wait'?'#FFC533':'#FFFFFF';
 let eyes='';
 if(a.off)eyes='';
 else if(mood==='bad')eyes='<path d="M22.5 28.5l6 6m0-6l-6 6M35.5 28.5l6 6m0-6l-6 6" fill="none" stroke="#FF8A8D" stroke-width="2.6" stroke-linecap="round"/>';
 else eyes=`<g class="c-eyes" ${dl} fill="${mood==='work'?'#8CF7CF':'#FFFFFF'}"><circle cx="25.5" cy="31.5" r="3.7"/><circle cx="38.5" cy="31.5" r="3.7"/></g>`;
 return `<rect x="16" y="52" width="32" height="20" rx="9" fill="${d}"/>`
  +`<path d="M32 9v7" stroke="${d}" stroke-width="3.2" stroke-linecap="round"/><circle cx="32" cy="7" r="4.2" fill="${lamp}" stroke="${d}" stroke-width="2.2"/>`
  +`<rect x="7" y="27" width="8" height="13" rx="4" fill="${d}"/><rect x="49" y="27" width="8" height="13" rx="4" fill="${d}"/>`
  +`<rect x="11" y="14" width="42" height="38" rx="14" fill="${c}"/><rect x="16.5" y="21.5" width="31" height="20" rx="10" fill="#1C2033"/>`+eyes
  +`<rect x="27" y="45" width="10" height="3" rx="1.5" fill="${d}"/>`}
function av(a,mood){return `<svg class="av" viewBox="0 0 64 64" aria-hidden="true">${chrIn(a,mood||'')}</svg>`}

function deskArt(a,st,icon){const scr={work:'#2FCF78',wait:'#FFC533',bad:'#FF5A5F',idle:'#39405E',off:'#23263A'}[st];
 const mood=st==='work'?'work':st==='bad'?'bad':st==='wait'?'wait':'';
 return `<svg class="dsk s-${st}" viewBox="0 0 150 108" aria-hidden="true">
<ellipse cx="75" cy="102" rx="62" ry="5.5" class="d-sh"/>
<rect x="54" y="20" width="60" height="64" rx="21" class="d-chair"/>
${st==='off'?'':`<g transform="translate(52 12)">${chrIn(a,mood)}</g>`}
<rect x="7" y="76" width="136" height="12" rx="6" class="d-top"/>
<rect x="15" y="87" width="120" height="16" rx="5" class="d-front"/>
<rect x="30" y="73" width="10" height="5" rx="1" fill="#1C2033"/>
<rect x="11" y="43" width="48" height="32" rx="7" fill="#1C2033"/>
<rect x="14.5" y="46.5" width="41" height="25" rx="4.5" fill="${scr}" class="d-scr"/>
${icon&&(st==='work'||st==='wait')?`<use href="#i-${icon}" x="26" y="50" width="18" height="18" fill="${st==='wait'?'#2A1F00':'#FFFFFF'}"/>`:''}
${st==='bad'?'<path d="M35 52v9m0 5v.5" stroke="#fff" stroke-width="4" stroke-linecap="round"/>':''}
<rect x="121" y="64" width="12" height="13" rx="3.5" class="d-mug"/><path d="M133 67.5q5.5 3 0 6.5" class="d-mugh"/>
${st==='work'?'<g class="d-dots"><circle cx="27" cy="36" r="2.7"/><circle cx="35" cy="36" r="2.7"/><circle cx="43" cy="36" r="2.7"/></g>':''}
</svg>`}

function winArt(){const h=new Date().getHours(),night=h<6||h>=19,dusk=h>=17&&h<19,sky=night?['#161C4A','#39458F']:dusk?['#FF8F5E','#FFD6A5']:['#6FC2FF','#D6F0FF'];
 return `<svg class="win" viewBox="0 0 92 68" aria-hidden="true"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
<rect x="3" y="3" width="86" height="62" rx="13" fill="url(#sky)" class="w-fr"/>
${night?'<circle cx="66" cy="22" r="9" fill="#FFF1B8"/><circle cx="62.5" cy="19.5" r="2" fill="#F2DC8A"/><circle cx="69" cy="25" r="1.5" fill="#F2DC8A"/><g fill="#fff"><circle cx="18" cy="16" r="1.6"/><circle cx="33" cy="26" r="1.2"/><circle cx="27" cy="48" r="1.3"/><circle cx="74" cy="48" r="1.2"/><circle cx="58" cy="54" r="1"/></g>'
 :'<circle cx="67" cy="22" r="10" fill="'+(dusk?'#FFE9A8':'#FFD84D')+'"/><path d="M12 50a8 8 0 0 1 15-3.5 6.5 6.5 0 0 1 9.5 5.5H12z" fill="#fff" opacity=".92"/>'}
<path d="M46 3v62M3 34h86" class="w-bar"/></svg>`}
function clockArt(){const d=new Date(),ha=(d.getHours()%12+d.getMinutes()/60)*30,ma=d.getMinutes()*6;
 return `<svg class="clk" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" class="k-f"/><path d="M24 24V13" class="k-h" transform="rotate(${ha} 24 24)"/><path d="M24 24V8.5" class="k-m" transform="rotate(${ma} 24 24)"/><circle cx="24" cy="24" r="2.4" class="k-d"/></svg>`}
function plantArt(){return '<svg class="plant" viewBox="0 0 40 56" aria-hidden="true"><path d="M20 36C7 31 5 16 9 7c9 5 13 16 11 29z" fill="#27A866"/><path d="M20 36c13-5 15-20 11-29-9 5-13 16-11 29z" fill="#1B8F54"/><path d="M20 38C15 27 17 12 20 3c3 9 5 24 0 35z" fill="#3CCB80"/><path d="M9 35h22l-3 17a4 4 0 0 1-4 3.4h-8a4 4 0 0 1-4-3.4z" fill="#F08A4B"/><path d="M9 35h22l-.8 4.5H9.8z" fill="#D96F33"/></svg>'}
