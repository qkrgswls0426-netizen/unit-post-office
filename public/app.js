
const $=s=>document.querySelector(s), root=$('#app');
const mode=new URLSearchParams(location.search).get('view')||location.pathname.split('/')[1],api='/.netlify/functions/event';
let state={},page='home',section='mail',authTab='login',admin=false,draftPhoto='',draftId='',stream=null,shot='',pollPage=0,lastBoard='',seenNotice='',busy=false,timer,adminTopic='',photoTask=null,cameraSeq=0;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,title,cls='',id='')=>`<button type="button" class="${cls}" data-a="${a}" data-id="${esc(id)}">${esc(title)}</button>`;
const field=(name,title,type='text',value='',attrs='')=>`<label>${title}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const fmt=t=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(t);
const topicName=id=>state.topics?.find(t=>t.id===id)?.title||'';
const tag=i=>i<26?String.fromCharCode(65+i):String(i+1);
const msg=s=>{const n=$('#toast');n.textContent=s;clearTimeout(timer);timer=setTimeout(()=>n.textContent='',4200)};
async function call(act,p={}){
  const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({act,p}),cache:'no-store'});
  const data=await res.json().catch(()=>({error:'서버 연결을 확인해 주세요.'}));
  if(!res.ok){const e=new Error(data.error);e.status=res.status;throw e}return data.data;
}
const icons={mail:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',poll:'<path d="M4 12h16l2 8H2zM8 15h8M7 8l4-5 5 4-4 5z"/>',camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',cheer:'<path d="m7 21 4-9 3 1-4 9zM11 12l-2-5 4 1 1-5 3 4 4-2-2 5 2 2-7 1z"/>'};
const names={mail:'엽서 보내기',poll:'투표하기',camera:'사진 찍기',cheer:'응원 모드'};
const hero=`<section class="hero"><p>2026년 은행유스센터<br>참여자치기구 연말발표회</p><h1>UNIT 우체국<br> 특급 우편</h1></section>`;
function auth(){
  const join=authTab==='join';
  return `<div class="shell">${hero}<div class="workspace stack"><div class="tabs">${btn('loginTab','로그인',join?'':'active')}${btn('joinTab','가입하기',join?'active':'')}</div><h2>${join?'우체국 가입하기':'우체국 로그인'}</h2><form id="auth" class="stack">${field('name','이름','text','','required maxlength="32" autocomplete="username"')}${join?field('age','나이','number','','required min="1" max="120"')+field('last','연락처 뒤 4자리','text','','required minlength="4" maxlength="4" pattern="[0-9]{4}" inputmode="numeric"'):''}${field('password','비밀번호','password','',`required minlength="6" maxlength="128" autocomplete="${join?'new-password':'current-password'}"`)}${join?'<small>비밀번호는 6자 이상 입력합니다. 동명이인은 이름 뒤에 동아리명을 붙여 가입할 수 있습니다.</small>':''}<button class="primary">${join?'가입하고 입장하기':'로그인'}</button></form></div></div>`;
}
function announcements(){
  const list=state.notices||[];if(!list.length)return '';
  return `<details class="notice"><summary><b>공지</b>　${esc(list[0].text)}</summary><div class="stack">${list.map(n=>`<p><small>${fmt(n.at)}</small><br>${esc(n.text)}</p>`).join('')}</div></details>`;
}
function home(){
  return `<div class="shell">${hero}<div class="workspace stack"><div class="strip"></div><h2>무엇을 해 볼까요?</h2><div id="ann">${announcements()}</div><div class="tiles">${Object.entries(names).map(([k,n])=>`<button class="tile" data-a="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[k]}</svg>${n}</button>`).join('')}</div></div></div>`;
}
function topicOptions(){return (state.topics||[]).map(t=>`<option value="${esc(t.id)}" ${t.open?'':'disabled'}>${esc(t.title)}${t.open?'':' · 마감'}</option>`).join('')}
function mail(){
  return `<form id="post" class="stack"><label>엽서 주제<select name="topic" required>${topicOptions()}</select></label><label>전하고 싶은 이야기<textarea name="text" required placeholder="오늘 기억에 남은 순간을 들려주세요."></textarea></label><small id="count">0 / 100자</small><label>사진 첨부<input name="image" type="file" accept="image/*"></label><img id="photoPreview" class="preview" alt="첨부할 사진" hidden><small>보낸 글과 사진은 관리자가 확인한 후 전광판에 소개할 수 있습니다.</small><button class="primary" ${state.topics.some(t=>t.open)?'':'disabled'}>엽서 보내기</button></form>`;
}
const phase=q=>({open:'투표 중',closed:'투표 마감',published:'결과 발표'}[q.phase]);
function result(q){
  const wins=q.options.filter(o=>o.winner);
  if(!wins.length)return '<p>접수된 표가 없습니다.</p>';
  return wins.map(o=>`<p><b>${o.name?esc(o.name)+'님의 엽서':esc(o.text)}</b> · ${o.count}표${o.name?'<br>'+esc(o.text):''}</p>`).join('');
}
function polls(){
  return state.polls.length?state.polls.map(q=>`<article class="item stack"><small>${phase(q)}</small><h3>${esc(q.title)}</h3>${q.phase==='published'?result(q):q.phase!=='open'?'<p>결과 발표를 기다려 주세요.</p>':q.voted?'<p>투표를 완료했습니다.</p>':`<form class="stack" data-vote="${q.id}">${q.options.map((o,i)=>`<label class="option"><input type="radio" name="choice" value="${i}" required><span><b>${tag(i)}</b>　${esc(o.text)}</span></label>`).join('')}<button class="primary">선택한 후보에 투표하기</button></form>`}</article>`).join(''):'<p>아직 열린 투표가 없습니다.</p>';
}
function camera(){return `<div class="stack"><video id="video" class="camera" autoplay playsinline muted></video><img id="shot" class="camera" alt="촬영한 사진" hidden><div class="row">${btn('capture','촬영하기','primary')}${btn('retake','다시 찍기')}<a id="save" class="button" download="UNIT-특급우체국.jpg" hidden>사진 저장</a>${btn('share','사진 공유·저장')}</div><label>휴대폰 카메라로 촬영하거나 사진 선택<input type="file" name="nativeCamera" accept="image/*" capture="environment"></label><small>휴대폰에 저장할 사진입니다. 엽서로 보내려면 엽서 쓰기에서 사진을 첨부합니다.</small></div>`}
function stopCam(){stream?.getTracks().forEach(t=>t.stop());stream=null}
async function startCam(){
  const seq=++cameraSeq;stopCam();shot='';
  if($('#save')){$('#save').hidden=true;$('#shot').hidden=true;$('#video').hidden=false}
  try{const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(page!=='camera'||seq!==cameraSeq){media.getTracks().forEach(t=>t.stop());return}stream=media;$('#video').srcObject=media;
  }catch{if(page==='camera'&&seq===cameraSeq)msg('카메라 사용을 허용하거나 아래에서 촬영할 수 있습니다.')}
}
function capture(data){shot=data;stopCam();$('#video').hidden=true;$('#shot').src=data;$('#shot').hidden=false;$('#save').href=data;$('#save').hidden=false}
async function photoData(file){
  if(!file)return '';
  const url=URL.createObjectURL(file);
  try{const i=new Image();i.src=url;await i.decode();const scale=Math.min(1,1280/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(i.width*scale));c.height=Math.max(1,Math.round(i.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(i,0,0,c.width,c.height);
    for(const q of [.86,.72,.56,.4]){const d=c.toDataURL('image/jpeg',q);if(d.length<990000)return d}
    throw Error();
  }catch{throw Error('사진을 읽을 수 없습니다. 다른 사진을 선택해 주세요.')}finally{URL.revokeObjectURL(url)}
}
function account(){
  $('#account').innerHTML=mode==='admin'?(admin?btn('logout','관리자 로그아웃'):''):(state.me?`${esc(state.me.name)} 님 ${btn('logout','로그아웃')}`:'');
}
function participant(){
  account();if(!state.me){root.innerHTML=auth();return}if(page==='home'){root.innerHTML=home();return}
  if(page==='cheer'){root.innerHTML=`<div class="cheer" role="button" tabindex="0" aria-label="응원 모드 종료" data-a="home" style="background:${state.color}"></div>`;root.firstElementChild.focus();return}
  root.innerHTML=`<div class="wrap"><div class="titleRow">${btn('home','우체국 홈')}</div><section class="panel stack"><div class="strip"></div><h2>${names[page]}</h2><div id="ann">${announcements()}</div><div id="inner" class="stack">${page==='mail'?mail():page==='poll'?polls():camera()}</div></section></div>`;
}


const panels={mail:'도착한 엽서',topics:'엽서 주제',polls:'투표 관리',notices:'공지사항',cheer:'응원 색상',users:'참가자 관리'};
function adminPage(){
  account();
  if(!admin){root.innerHTML=`<section class="panel stack wrap"><h2>관리자 로그인</h2><form id="adminLogin" class="stack">${field('password','관리자 비밀번호','password','','required autocomplete="current-password"')}<button class="primary">입장하기</button></form></section>`;return}
  root.innerHTML=`<div class="between adminTop"><h1>운영자 우편함</h1><div class="row">${btn('reload','새로고침')}<a class="button" href="/screen" target="_blank" rel="noopener">전광판 열기</a>${btn('idle','전광판 대기 화면')}</div></div><div class="admin"><nav class="menu">${Object.entries(panels).map(([k,n])=>btn('section',n,k===section?'active':'',k)).join('')}</nav><section class="panel stack"><h2>${panels[section]}</h2>${adminContent()}</section></div>`;
}
function adminContent(){
  if(section==='mail')return state.cards.map(c=>`<article class="item stack"><div class="between"><b>${esc(topicName(c.topic))}</b><small>${c.approved?'승인 완료':'확인 대기'} · ${esc(c.name)}</small></div><p>${esc(c.text)}</p>${c.photo?`<img loading="lazy" src="${api}?admin=1&id=${c.id}" alt="첨부 사진">`:''}<div class="row">${c.approved?'':btn('approve','승인만 하기','',c.id)}${btn('displayCard','전광판에 띄우기','primary',c.id)}</div></article>`).join('')||'<p>참가자의 엽서가 도착하면 여기에 표시됩니다.</p>';
  if(section==='topics')return `<form id="topicAdd" class="stack">${field('title','새 주제','text','','required maxlength="50"')}<button>주제 추가</button></form>${state.topics.map(t=>`<div class="item between"><span>${esc(t.title)} · ${t.open?'접수 중':'마감'}</span>${btn('toggle',t.open?'접수 종료':'다시 열기','',t.id)}</div>`).join('')}`;
  if(section==='polls'){
    if(!state.topics.some(t=>t.id===adminTopic))adminTopic=state.topics[0]?.id;
    const candidates=state.cards.filter(c=>c.approved&&c.topic===adminTopic);
    return `<form id="cardPoll" class="stack item"><h3>엽서로 투표 만들기</h3><label>엽서 주제<select name="source">${state.topics.map(t=>`<option value="${t.id}" ${adminTopic===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label>${field('title','투표 제목','text',topicName(adminTopic)+' 최고의 엽서','required maxlength="80"')}<div class="between"><b>승인된 엽서</b>${btn('selectAll','전체 선택')}</div>${candidates.map(c=>`<label class="option"><input type="checkbox" name="card" value="${c.id}"><span>${esc(c.text)} <small>· ${esc(c.name)}</small></span></label>`).join('')||'<small>도착한 엽서에서 후보를 승인해 주세요.</small>'}<button class="primary" ${candidates.length<2?'disabled':''}>선택한 엽서로 투표 시작</button></form><details class="item"><summary>일반 투표 만들기</summary><form id="customPoll" class="stack">${field('title','투표 제목','text','','required maxlength="80"')}<label>선택지 · 한 줄에 하나씩<textarea name="options" required></textarea></label><button>일반 투표 시작</button></form></details>${state.polls.map(q=>`<article class="item stack"><small>${phase(q)}</small><h3>${esc(q.title)}</h3><div class="row">${btn('displayPoll','전광판에 표시','',q.id)}${q.phase==='open'?btn('close','투표 마감','',q.id):q.phase==='closed'?btn('publish','결과 발표','primary',q.id):''}</div>${q.phase==='published'?result(q):''}</article>`).join('')}`;
  }
  if(section==='notices')return `<form id="noticeForm" class="stack"><label>공지 내용<textarea name="text" maxlength="300" required></textarea></label><label>발송 방식<select name="delivery"><option value="now">지금 발송</option><option value="later">시각 지정</option></select></label><label id="when" hidden>예약 시각 · 한국 시간<input type="datetime-local" name="at"></label><button class="primary">공지 등록</button></form>${[...state.notices].sort((a,b)=>b.at-a.at).map(n=>`<div class="item stack"><small>${n.at>Date.now()?'예약':'게시'} · ${fmt(n.at)}</small><p>${esc(n.text)}</p>${btn('unnotice',n.at>Date.now()?'예약 취소':'게시 종료','',n.id)}</div>`).join('')}`;
  if(section==='cheer')return `<form id="colorForm" class="stack"><p>응원 모드를 켠 참가자의 화면에 같은 색이 표시됩니다.</p>${field('color','응원봉 색상','color',state.color)}<button class="primary">응원 색상 적용</button></form>`;
  return state.users.map(u=>`<details class="item"><summary>${esc(u.name)} · ${u.age}세</summary><form data-user="${u.id}" class="stack">${field('name','로그인 이름','text',u.name,'required maxlength="32"')}${field('age','나이','number',u.age,'required min="1" max="120"')}${field('last','연락처 뒤 4자리','text',u.last,'required pattern="[0-9]{4}" maxlength="4"')}${field('password','새 비밀번호 · 재설정할 때만 입력','password','','minlength="6" maxlength="128" autocomplete="new-password"')}<button>변경 저장</button></form></details>`).join('')||'<p>아직 가입한 참가자가 없습니다.</p>';
}
function qr(){
  try{const q=window.makeUnitQR(location.origin+'/'),n=q.getModuleCount(),c=$('#qr');c.width=c.height=(n+8)*6;const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='#163f34';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))g.fillRect((x+4)*6,(y+4)*6,6,6)}
  catch{$('#qr')?.remove()}
}
function screen(b){
  let title,body;
  if(b.kind==='idle'){title='UNIT 특급 우체국';body=`<div class="letter"><h2>우체국이 문을 열었습니다</h2><p>휴대폰으로 참여해 주세요.</p><canvas class="qr" id="qr" aria-label="참가자 접속 QR 코드"></canvas></div>`}
  else if(b.kind==='card'){title='엽서가 도착했습니다';body=`<article class="letter"><b>${esc(b.topic)}</b><p>${esc(b.text)}</p>${b.image?`<img src="${api}?id=${b.image}" alt="승인된 엽서 사진">`:''}</article>`}
  else{
    const q=b.poll,wins=q.options.filter(o=>o.winner),total=q.options.reduce((a,o)=>a+o.count,0);
    const rows=q.phase==='published'?wins:q.options;
    const per=q.phase==='published'?1:4,pages=Math.max(1,Math.ceil(rows.length/per)),start=(pollPage%pages)*per;
    title=q.phase==='published'?(wins.length>1?'공동 선정 결과':'최종 투표 결과'):q.phase==='closed'?'투표가 마감되었습니다':'실시간 투표 현황';
    if(q.phase==='published'){const o=rows[start];body=`<div class="letter"><b>${esc(q.title)}${wins.length>1?' · 공동 선정':''}</b>${o?`<h2>${o.name?esc(o.name)+'님의 엽서가 최고의 엽서로 도착했습니다!':esc(o.text)}</h2>${o.name?`<p>${esc(o.text)}</p>`:''}<b>${o.count}표</b>`:'<p>접수된 표가 없습니다.</p>'}${pages>1?`<p>${start+1} / ${pages}</p>`:''}</div>`}
    else body=`<div class="letter"><h2>${esc(q.title)}</h2>${rows.slice(start,start+per).map((o,i)=>`<div class="meter"><b>${tag(start+i)}</b>　${esc([...o.text].slice(0,32).join(''))}${[...o.text].length>32?'…':''}　<b>${o.count}표</b><progress value="${o.count}" max="${total||1}"></progress></div>`).join('')}${pages>1?`<small>${(pollPage%pages)+1} / ${pages}</small>`:''}</div>`;
  }
  root.innerHTML=`<section class="stage"><b class="stageTop">2026 은행유스센터 참여자치기구 연말발표회</b><h1>${title}</h1>${body}<div class="controls">${btn('fullscreen','전체 화면')}</div></section>`;if(b.kind==='idle')qr();
}


async function refresh(force=false){
  if(mode==='screen'){
    const b=await call('board'),key=JSON.stringify(b),rotating=b.kind==='poll'&&(b.poll.phase==='published'?b.poll.options.filter(o=>o.winner).length>1:b.poll.options.length>4);
    if(force||key!==lastBoard||rotating){if(b.poll?.id!==state.poll?.id||b.poll?.phase!==state.poll?.phase)pollPage=0;screen(b);lastBoard=key;state=b;if(rotating)pollPage++}return;
  }
  if(mode==='admin'){
    try{state=await call('desk');admin=true}catch(e){if(e.status!==401)throw e;admin=false}
    adminPage();return;
  }
  const prev=state;state=await call('view');
  if(!state.me&&prev.me&&page==='camera')stopCam();
  if(force||!prev.me!==!state.me)participant();
  else if(state.me){
    if(page==='cheer'&&$('.cheer'))$('.cheer').style.background=state.color;
    if(JSON.stringify(state.notices)!==JSON.stringify(prev.notices)&&$('#ann'))$('#ann').innerHTML=announcements();
    if(page==='poll'&&JSON.stringify(prev.polls)!==JSON.stringify(state.polls)){
      const choices=[...document.querySelectorAll('[data-vote] input:checked')].map(el=>[el.form.dataset.vote,el.value]);
      $('#inner').innerHTML=polls();for(const [id,val] of choices){const el=document.querySelector(`[data-vote="${id}"] input[value="${val}"]`);if(el)el.checked=true}
    }
    if(page==='mail'&&JSON.stringify(prev.topics)!==JSON.stringify(state.topics)){const select=$('[name=topic]'),v=select.value;select.innerHTML=topicOptions();if(state.topics.some(t=>t.id===v&&t.open))select.value=v;$('#post button').disabled=!state.topics.some(t=>t.open)}
  }
  const latest=state.notices?.[0];if(state.me&&latest&&latest.id!==seenNotice&&page!=='home'){const el=$('#noticePop');el.textContent='공지　'+latest.text;setTimeout(()=>{if(el.textContent==='공지　'+latest.text)el.textContent=''},5500)}seenNotice=latest?.id||'';
}
async function navigate(dest){
  if(page==='camera'){cameraSeq++;stopCam()}
  if(page==='cheer'&&document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
  page=dest;draftPhoto='';photoTask=null;draftId=crypto.randomUUID();
  participant();if(dest==='camera')await startCam();
  if(dest==='cheer'){msg('화면을 누르면 응원 모드를 종료합니다.');await document.documentElement.requestFullscreen?.().catch(()=>{})}
}
async function click(a,id){
  if(a==='loginTab'||a==='joinTab'){authTab=a==='loginTab'?'login':'join';participant();return}
  if(a==='home'||Object.hasOwn(names,a)){await navigate(a);return}
  if(a==='section'){section=id;await refresh();return}
  if(a==='fullscreen'){await document.documentElement.requestFullscreen?.();return}
  if(a==='reload'){await refresh(true);return}
  if(a==='logout'){stopCam();await call('logout',{admin:mode==='admin'});page='home';await refresh(true);return}
  if(a==='retake'){await startCam();return}
  if(a==='capture'){
    const v=$('#video');if(!v?.videoWidth)throw Error('카메라가 준비되면 촬영해 주세요.');
    const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);capture(c.toDataURL('image/jpeg',.9));return;
  }
  if(a==='share'){
    if(!shot)throw Error('먼저 사진을 촬영해 주세요.');
    const f=new File([await (await fetch(shot)).blob()],'UNIT-특급우체국.jpg',{type:'image/jpeg'});
    if(navigator.canShare?.({files:[f]}))await navigator.share({files:[f]});else $('#save').click();return;
  }
  if(a==='selectAll'){const boxes=[...document.querySelectorAll('[name=card]')],value=!boxes.every(el=>el.checked);boxes.forEach(el=>el.checked=value);return}
  if(a==='toggle')await call('topicToggle',{id,open:!state.topics.find(t=>t.id===id).open});
  else if(['approve','displayCard','close','publish','displayPoll','idle','unnotice'].includes(a))await call(a,{id});
  else return;
  await refresh();msg('반영했습니다.');
}
async function submit(f){
  const d=Object.fromEntries(new FormData(f));
  if(f.id==='auth'){await call(authTab,d);page='home';await refresh(true);return}
  if(f.id==='adminLogin'){await call('adminLogin',d);await refresh();return}
  if(f.id==='post'){
    if(photoTask)await photoTask;
    await call('post',{topic:d.topic,text:d.text,photo:draftPhoto,id:draftId});await navigate('home');msg('엽서를 접수했습니다. 관리자가 확인한 후 소개합니다.');return;
  }
  if(f.dataset.vote){await call('vote',{id:f.dataset.vote,choice:Number(d.choice)});await refresh(true);msg('투표를 완료했습니다.');return}
  if(f.id==='topicAdd')await call('topicAdd',d);
  else if(f.id==='cardPoll')await call('pollCreate',{topic:adminTopic,title:d.title,ids:new FormData(f).getAll('card')});
  else if(f.id==='customPoll')await call('pollCreate',{title:d.title,options:d.options.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)});
  else if(f.id==='noticeForm'){
    const at=d.delivery==='later'?Date.parse(d.at+':00+09:00'):null;
    if(d.delivery==='later'&&(!Number.isFinite(at)||at<=Date.now()))throw Error('한국 시간 기준으로 이후의 예약 시각을 입력해 주세요.');
    await call('notice',{text:d.text,at});
  }else if(f.id==='colorForm')await call('color',d);
  else if(f.dataset.user)await call('userEdit',{...d,id:f.dataset.user});
  await refresh();msg('저장했습니다.');
}
async function guarded(fn){
  if(busy)return;busy=true;try{await fn()}catch(e){if(e.name!=='AbortError')msg(e.message)}finally{busy=false}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)guarded(()=>click(b.dataset.a,b.dataset.id))});
document.addEventListener('keydown',e=>{if(page==='cheer'&&['Enter',' ','Escape'].includes(e.key)){e.preventDefault();guarded(()=>navigate('home'))}});
document.addEventListener('submit',e=>{e.preventDefault();guarded(()=>submit(e.target))});
document.addEventListener('input',e=>{if(e.target.matches('#post textarea')){const v=[...e.target.value];if(v.length>100)e.target.value=v.slice(0,100).join('');$('#count').textContent=Math.min(v.length,100)+' / 100자'}});
document.addEventListener('change',async e=>{
  const t=e.target;
  if(t.name==='source'){adminTopic=t.value;adminPage()}
  if(t.name==='delivery'){$('#when').hidden=t.value!=='later';$('[name=at]').required=t.value==='later'}
  if(t.name==='nativeCamera'&&t.files[0]){try{capture(await photoData(t.files[0]))}catch(err){msg(err.message)}}
  if(t.name==='image'){
    const task=photoData(t.files[0]);photoTask=task;draftPhoto='';
    try{const photo=await task;if(task!==photoTask)return;draftPhoto=photo;const i=$('#photoPreview');if(i){i.hidden=!photo;if(photo)i.src=photo}}
    catch(err){if(task===photoTask){msg(err.message);t.value='';$('#photoPreview').hidden=true}}
    finally{if(task===photoTask)photoTask=null}
  }
});
if(mode==='screen')document.body.classList.add('boardBody');
let syncing=false;
async function tick(first=false){
  if(syncing||busy||(!first&&document.hidden))return;
  syncing=true;
  try{if(first||mode!=='admin')await refresh(first);else if(admin&&section==='mail'){const next=await call('desk');if(section==='mail'&&!busy&&JSON.stringify(next.cards)!==JSON.stringify(state.cards)){state=next;adminPage()}}}
  catch(e){msg(e.message);if(first)root.innerHTML=`<section class="panel stack"><h2>우체국 연결을 확인해 주세요.</h2><p>${esc(e.message)}</p>${btn('reload','다시 연결')}</section>`}finally{syncing=false}
}
await tick(true);setInterval(tick,4500);document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});window.addEventListener('pagehide',stopCam);

