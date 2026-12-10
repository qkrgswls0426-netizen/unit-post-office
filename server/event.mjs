import {createHash, createHmac, randomUUID, randomBytes, scryptSync, timingSafeEqual} from 'node:crypto';

export class Problem extends Error {
  constructor(message,status=400){super(message); this.status=status;}
}
const fail=(message,status)=>{throw new Problem(message,status)};
const hash=s=>createHash('sha256').update(s).digest();
const equal=(a,b)=>timingSafeEqual(hash(String(a)),hash(String(b)));
const stamp=()=>Date.now();
const ttl=86400;
function str(value,max){
  const s=typeof value==='string'?value.normalize('NFC').trim():'';
  if(!s||[...s].length>max) fail('입력한 내용과 글자 수를 확인해 주세요.');
  return s;
}
function passwd(s){
  if(typeof s!=='string'||s.length<6||s.length>128) fail('비밀번호는 6~128자로 입력해 주세요.');
  return s;
}
function profile(p){
  const name=str(p.name,32), age=Number(p.age);
  if(!Number.isInteger(age)||age<1||age>120||!/^\d{4}$/.test(p.last||''))fail('나이와 연락처 뒤 4자리를 확인해 주세요.');
  return {name,age,last:p.last};
}
function makePass(s){
  const salt=randomBytes(16).toString('hex');
  return {salt,digest:scryptSync(passwd(s),salt,32).toString('hex')};
}
const seeds=['올해 나의 동아리활동 PICK','부스 참여 후기','무대 응원','고마운 팀원'];
const fresh=()=>({users:[],cards:[],polls:[],topics:seeds.map((title,i)=>({id:'t'+i,title,open:true})),notices:[],color:'#bf213b',board:{kind:'idle'}});
const must=(xs,id)=>xs.find(v=>v.id===id)||fail('항목을 찾을 수 없습니다.',404);
function ticket(secret,who,version){
  const payload=Buffer.from(JSON.stringify([who,version,stamp()+ttl*1000])).toString('base64url');
  return payload+'.'+createHmac('sha256',secret).update(payload).digest('base64url');
}
function identity(token,secret){
  if(!token||!secret)return null;
  try{
    const [body,mac]=token.split('.');
    if(!equal(createHmac('sha256',secret).update(body).digest('base64url'),mac))return null;
    const [who,version,end]=JSON.parse(Buffer.from(body,'base64url').toString());
    return end>stamp()?{who,version}:null;
  }catch{return null}
}
function summary(s,q){
  const counts=q.options.map(()=>0);
  for(const n of Object.values(q.votes))counts[n]++;
  const high=Math.max(...counts);
  return {id:q.id,title:q.title,phase:q.phase,options:q.options.map((o,i)=>({
    text:o.text,count:counts[i],winner:q.phase==='published'&&high>0&&counts[i]===high,
    ...(q.phase==='published'&&high>0&&counts[i]===high&&o.author?{name:must(s.users,o.author).name}:{})
  }))};
}
function approvedCards(s){
  const topics=new Map(s.topics.map(t=>[t.id,t.title]));
  return s.cards.map((card,index)=>({card,order:card.approvalOrder??index+1}))
    .filter(entry=>entry.card.approved)
    .sort((a,b)=>a.order-b.order)
    .map(({card})=>({id:card.id,text:card.text,topic:topics.get(card.topic),image:card.photo?card.id:null}));
}
function approveCards(s,ids){
  let sequence=Math.max(s.approvalSequence||0,s.cards.length);
  const selected=new Set(ids);
  for(const card of s.cards){
    if(selected.has(card.id)&&!card.approved){
      card.approved=true;
      card.approvalOrder=++sequence;
    }
  }
  s.approvalSequence=sequence;
}
function board(s){
  const b=s.board;
  if(b.kind==='wall'||b.kind==='card')return {kind:'wall',activity:currentActivity(s),cards:approvedCards(s)};
  if(b.kind==='poll')return {kind:'poll',poll:summary(s,must(s.polls,b.id))};
  return {kind:'idle'};
}
function view(s,user){
  return {me:user?{name:user.name}:null,color:s.color,topics:s.topics,
    notices:s.notices.filter(n=>n.at<=stamp()).sort((a,b)=>b.at-a.at),
    polls:s.polls.map(q=>({...summary(s,q),voted:user?Object.hasOwn(q.votes,user.id):false})).reverse()};
}
function desk(s){
  return {topics:s.topics,color:s.color,board:s.board,notices:s.notices,
    cards:s.cards.map(c=>({...c,name:must(s.users,c.author).name})).reverse(),
    users:s.users.map(({id,name,age,last})=>({id,name,age,last})),polls:s.polls.map(q=>summary(s,q)).reverse()};
}
const admins=new Set(['desk','resetActivity','cleanActivity','userEdit','topicAdd','topicToggle','approve','approveBatch','showWall','displayCard','pollCreate','close','publish','displayPoll','idle','notice','unnotice','color']);
const privateUser=new Set(['post','vote']);
const key='event-authenticated-v2';
const initialActivity='original';
const currentActivity=s=>s.activity||initialActivity;
const photoPrefix=activity=>activity===initialActivity?'photos/':'activity-photos/'+activity+'/';
const readActions=new Set(['board','view','desk','image']);

// Purge only the retired activity's namespace. A retry also removes orphaned uploads.
async function deletePhotoBatch(store,activity){
  const {blobs}=await store.list({prefix:photoPrefix(activity)});
  const batch=blobs.slice(0,20);
  await Promise.all(batch.map(blob=>store.delete(blob.key)));
  return blobs.length<=batch.length;
}
async function run(store,secret,token,act,p){
  const auth=identity(token,secret);
  let encoded=null;
  let stagedPhoto=null;
  if(act==='logout')return {token:'',data:true};
  if(act==='adminLogin'){
    if(!equal(secret,str(p.password,512)))fail('관리자 비밀번호를 확인해 주세요.',401);
    return {token:ticket(secret,'admin',0),data:true};
  }
  if(admins.has(act)&&auth?.who!=='admin')fail('관리자 로그인이 필요합니다.',401);
  for(let attempt=0;attempt<16;attempt++){
    const old=await store.getWithMetadata(key,{type:'json'}), s=old?.data||fresh();
    const activity=currentActivity(s);
    if(stagedPhoto && stagedPhoto.activity!==activity){
      await store.delete(stagedPhoto.key);
      fail('활동이 변경되었습니다. 새 활동에 다시 가입해 주세요.',409);
    }
    if(!readActions.has(act) && (p.activity||initialActivity)!==activity)
      fail('활동이 변경되었습니다. 현재 화면을 새로고침해 주세요.',409);
    const user=s.users.find(u=>u.id===auth?.who&&u.ver===auth.version);
    if(privateUser.has(act)&&!user)fail('다시 로그인해 주세요.',401);
    const data=true;
    let session;
    switch(act){
      case 'board': return {data:board(s)};
      case 'view': return {data:{...(user?view(s,user):{me:null}),...(user&&p.gallery===true?{gallery:approvedCards(s).reverse()}:{}),activity}};
      case 'desk': return {data:{...desk(s),activity,revision:old?.etag||'empty',cleanupPending:Boolean(s.cleanup)}};
      case 'resetActivity':{
        if(s.cleanup)fail('먼저 이전 사진 정리를 완료해 주세요.',409);
        if(p.confirm!=='초기화')fail('확인란에 초기화를 입력해 주세요.');
        if(p.revision!==(old?.etag||'empty'))fail('확인하는 동안 기록이 변경되었습니다. 새로고침한 뒤 다시 확인해 주세요.',409);
        const next={...fresh(),activity:randomUUID(),cleanup:activity};
        const saved=await store.setJSON(key,next,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
        if(!saved.modified)fail('기록이 변경되었습니다. 새로고침한 뒤 다시 확인해 주세요.',409);
        return {data:{activity:next.activity}};
      }
      case 'cleanActivity':{
        if(!s.cleanup)return {data:{done:true}};
        if(!(await deletePhotoBatch(store,s.cleanup)))return {data:{done:false}};
        delete s.cleanup;
        const saved=await store.setJSON(key,s,{onlyIfMatch:old.etag});
        if(saved.modified)return {data:{done:true}};
        continue;
      }
      case 'image':{
        const c=must(s.cards,p.id);
        if(!c.photo||(auth?.who!=='admin'&&!(c.approved&&(user||s.board.kind==='wall'||s.board.kind==='card'))))fail('표시할 사진이 없습니다.',404);
        const bytes=await store.get(photoPrefix(activity)+c.photo,{type:'arrayBuffer'});
        if(!bytes)fail('사진을 찾을 수 없습니다.',404);
        return {image:bytes};
      }
      case 'login':{
        const name=str(p.name,32),who=s.users.find(u=>u.name===name);
        const computed=scryptSync(passwd(p.password),who?.salt||'nonexistent-user',32).toString('hex');
        if(!who||!equal(computed,who.digest))fail('이름 또는 비밀번호를 확인해 주세요.',401);
        return {data:true,token:ticket(secret,who.id,who.ver)};
      }
      case 'join':{
        const info=profile(p);
        if(s.users.some(u=>u.name===info.name))fail('이미 등록된 이름입니다. 동명이인은 이름 뒤에 동아리명 등을 붙여 가입해 주세요.',409);
        encoded??=makePass(p.password);
        const id=randomUUID();s.users.push({id,ver:0,...info,...encoded});
        session=ticket(secret,id,0);break;
      }
      case 'userEdit':{
        const who=must(s.users,p.id),info=profile(p);
        if(s.users.some(u=>u.id!==who.id&&u.name===info.name))fail('다른 참가자가 사용 중인 이름입니다.');
        Object.assign(who,info);
        if(p.password){encoded??=makePass(p.password);Object.assign(who,encoded);who.ver++}
        break;
      }
      case 'post':{
        if(!/^[a-f0-9-]{36}$/i.test(p.id||''))fail('엽서 접수 번호를 확인해 주세요.');
        const sent=s.cards.find(c=>c.id===p.id);
        if(sent){if(sent.author!==user.id)fail('접수 번호가 중복되었습니다.',409);return {data:true}}
        if(!must(s.topics,p.topic).open)fail('접수가 마감된 주제입니다.');
        const text=str(p.text,100);
        let photo=null;
        if(p.photo){
          if(typeof p.photo!=='string'||p.photo.length>1000000||!/^data:image\/jpeg;base64,/.test(p.photo))fail('용량이 작은 사진을 다시 선택해 주세요.');
          const bytes=Buffer.from(p.photo.slice(23),'base64');
          if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)fail('사진 파일을 확인해 주세요.');
          photo=hash(bytes).toString('hex');
          if(!stagedPhoto){
            stagedPhoto={activity,key:photoPrefix(activity)+photo};
            await store.set(stagedPhoto.key,bytes,{onlyIfNew:true});
          }
        }
        s.cards.push({id:p.id,author:user.id,topic:p.topic,text,photo,approved:false});break;
      }
      case 'topicAdd':{
        const title=str(p.title,50);if(s.topics.some(t=>t.title===title))fail('이미 등록된 주제입니다.');
        s.topics.push({id:randomUUID(),title,open:true});break;
      }
      case 'topicToggle':must(s.topics,p.id).open=p.open===true;break;
      case 'approve':
      case 'approveBatch':
      case 'displayCard':{
        const ids=act==='approveBatch'?p.ids:[p.id];
        if(!Array.isArray(ids)||!ids.length)fail('승인할 엽서를 선택해 주세요.');
        const known=new Set(s.cards.map(c=>c.id));
        if(ids.some(id=>!known.has(id)))fail('엽서 목록을 새로 확인해 주세요.',409);
        approveCards(s,ids);
        if(act==='displayCard'||s.board.kind!=='poll')s.board={kind:'wall'};
        break;
      }
      case 'showWall':s.board={kind:'wall'};break;
      case 'pollCreate':{
        const title=str(p.title,80);
        let options;
        if(p.topic){
          must(s.topics,p.topic);
          const ids=new Set(Array.isArray(p.ids)?p.ids:[]);
          const cards=s.cards.filter(c=>ids.has(c.id)&&c.topic===p.topic&&c.approved);
          if(ids.size!==cards.length)fail('승인된 엽서만 후보로 선택해 주세요.');
          options=cards.map(c=>({text:c.text,author:c.author}));
        }else{
          if(!Array.isArray(p.options))fail('선택지를 입력해 주세요.');
          options=p.options.map(x=>({text:str(x,100)}));
          if(new Set(options.map(o=>o.text)).size!==options.length)fail('중복된 선택지를 확인해 주세요.');
        }
        if(options.length<2)fail('후보를 두 개 이상 선택해 주세요.');
        const id=randomUUID();s.polls.push({id,title,options,phase:'open',votes:{}});
        s.board={kind:'poll',id};break;
      }
      case 'vote':{
        const q=must(s.polls,p.id);
        if(q.phase!=='open')fail('투표가 마감되었습니다.');
        if(Object.hasOwn(q.votes,user.id))fail('이미 참여한 투표입니다.',409);
        if(!Number.isInteger(p.choice)||!q.options[p.choice])fail('후보를 선택해 주세요.');
        q.votes[user.id]=p.choice;break;
      }
      case 'close':{
        const q=must(s.polls,p.id);if(q.phase==='open')q.phase='closed';break;
      }
      case 'publish':{
        const q=must(s.polls,p.id);if(q.phase==='open')fail('먼저 투표를 마감해 주세요.');
        q.phase='published';s.board={kind:'poll',id:p.id};break;
      }
      case 'displayPoll':must(s.polls,p.id);s.board={kind:'poll',id:p.id};break;
      case 'idle':s.board={kind:'idle'};break;
      case 'notice':{
        const at=p.at==null?stamp():Number(p.at);
        if(!Number.isFinite(at)||at<0)fail('예약 시각을 확인해 주세요.');
        s.notices.push({id:randomUUID(),text:str(p.text,300),at});break;
      }
      case 'unnotice':s.notices=s.notices.filter(n=>n.id!==p.id);break;
      case 'color':if(!/^#[a-f0-9]{6}$/i.test(p.color))fail('색상을 확인해 주세요.');s.color=p.color;break;
      default:fail('지원하지 않는 요청입니다.',404);
    }
    const saved=await store.setJSON(key,s,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
    if(saved.modified)return {data,token:session};
    await new Promise(r=>setTimeout(r,15+Math.random()*Math.min(240,20*2**attempt)));
  }
  fail('접수가 몰렸습니다. 잠시 후 다시 눌러 주세요.',503);
}
async function limitSignIn(store,secret,ip,action,name){
  const key='access/'+createHmac('sha256',secret).update([ip,action,name].join('\0')).digest('hex');
  const limit=action==='join'?200:12;
  for(let attempt=0;attempt<12;attempt++){
    const old=await store.getWithMetadata(key,{type:'json'}), now=stamp();
    const row=old?.data?.until>now?old.data:{until:now+300000,count:0};
    if(row.count>=limit)fail('잠시 후 다시 시도해 주세요.',429);
    const saved=await store.setJSON(key,{...row,count:row.count+1},old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
    if(saved.modified)return;
  }
  fail('잠시 후 다시 시도해 주세요.',429);
}
export async function respond(req,store,secret,secure=true,clientIP=null){
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  try{
    if(!secret)fail('관리자 환경 변수 UNIT_ADMIN_KEY를 설정한 뒤 다시 배포해 주세요.',503);
    const get=req.method==='GET', url=new URL(req.url);
    if(!get&&req.method!=='POST')fail('허용되지 않은 요청입니다.',405);
    if(!get&&(!req.headers.get('content-type')?.startsWith('application/json')||(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)))fail('올바른 페이지에서 다시 시도해 주세요.',403);
    const raw=get?'':await req.text();
    if(raw.length>1100000)fail('사진 용량을 줄여 주세요.',413);
    let msg;
    try{msg=get?{act:'image',p:{id:url.searchParams.get('id')}}:JSON.parse(raw)}catch{fail('요청 형식을 확인해 주세요.')}
    if(clientIP&&['join','login','adminLogin'].includes(msg.act)){
      const name=msg.act==='login'?str(msg.p?.name,32):'';
      await limitSignIn(store,secret,clientIP,msg.act,name);
    }
    const cookie=(req.headers.get('cookie')||'').split(';').map(x=>x.trim());
    const admin=admins.has(msg.act)||msg.act==='adminLogin'||(msg.act==='image'&&url.searchParams.has('admin'))||(msg.act==='logout'&&msg.p?.admin);
    const ck=admin?'unit_admin':'unit_guest', token=cookie.find(c=>c.startsWith(ck+'='))?.slice(ck.length+1);
    const result=await run(store,secret,token,msg.act,msg.p||{});
    if(result.token!==undefined)headers['Set-Cookie']=ck+'='+result.token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(result.token?ttl:0)+(secure?'; Secure':'');
    if(result.image)return new Response(result.image,{headers:{...headers,'Content-Type':'image/jpeg'}});
    return Response.json({data:result.data},{headers});
  }catch(e){return Response.json({error:e instanceof Problem?e.message:'연결 상태를 확인하고 다시 시도해 주세요.'},{status:e.status||503,headers})}
}
