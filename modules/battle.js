import {initializeApp,getApps,getApp} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js';
import {getDatabase,ref,onValue,runTransaction,onDisconnect,set,get,update} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-database.js';
import {initializeAuth,browserSessionPersistence,signInAnonymously,getAuth} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import {advance,ranking} from './battle-state.js?v=20261024-audit1';
const config={apiKey:'AIzaSyBreTSe1m0-xlbF4aupnU5isRZCihR25IE',authDomain:'formwheel.firebaseapp.com',databaseURL:'https://formwheel-default-rtdb.firebaseio.com',projectId:'formwheel',appId:'1:431583088241:web:74e0e34ea1e3e1170c55d0'};
const fromHub=new URLSearchParams(location.search).has("fwMatch");
const appName=fromHub?"[DEFAULT]":"formwheel-reflex";
const app=getApps().find(a=>a.name===appName)||(fromHub?initializeApp(config):initializeApp(config,appName));
const db=getDatabase(app),auth=fromHub?getAuth(app):initializeAuth(app,{persistence:browserSessionPersistence}),$=id=>document.getElementById(id);
const roomKey=fromHub?"formwheel_reflex_hub_room":"formwheel_reflex_room";
let uid='',code='',room=null,unsubscribe=null,offset=0,connected=false,raf=0,shownRound=0,shownAt=0,submittedRound=0,advancing=false;
const now=()=>Date.now()+offset,report=e=>{console.error('Reflex:',e);$('battleMessage').textContent=e.code?window.FormwheelUI?.errorMessage(e)||e.message:(!['TypeError','ReferenceError'].includes(e.name)?e.message:'게임 화면 처리 중 오류가 발생했습니다.')};
onValue(ref(db,'.info/serverTimeOffset'),s=>offset=Number(s.val())||0);
onValue(ref(db,'.info/connected'),async s=>{connected=s.val()===true;$('battleNetwork').textContent=connected?'🟢 연결됨':'🔴 연결 대기 · 기록 제출은 연결 후 가능합니다';if(connected&&code&&uid){try{await onDisconnect(ref(db,`reflexRooms/${code}/presence/${uid}`)).set(false);await set(ref(db,`reflexRooms/${code}/presence/${uid}`),true)}catch(e){report(e)}}});
async function authenticate(){await auth.authStateReady();if(auth.currentUser)uid=auth.currentUser.uid;else uid=(await signInAnonymously(auth)).user.uid;return uid}
function delay(){const value=crypto.getRandomValues(new Uint32Array(1))[0];return 1800+value%3001}
function name(){const value=$('battleName').value.trim().slice(0,12);if(!value)throw new Error('닉네임을 입력하세요.');return value}
async function enter(nextCode){
 code=nextCode;try{sessionStorage.setItem(roomKey,code);sessionStorage.setItem('formwheel_reflex_name',$('battleName').value)}catch{}
 shownRound=0;submittedRound=0;if(unsubscribe)unsubscribe();
 await onDisconnect(ref(db,`reflexRooms/${code}/presence/${uid}`)).set(false);await set(ref(db,`reflexRooms/${code}/presence/${uid}`),true);
 unsubscribe=onValue(ref(db,`reflexRooms/${code}`),s=>{const next=s.val();if(next?.status==='playing'&&room?.status!=='playing'){shownRound=0;shownAt=0;submittedRound=0}room=next;render()},report);
 $('battleLeave').hidden=false;$('battleCode').value=code;cancelAnimationFrame(raf);tick();
}
async function create(){if($('game').style.display==='block')throw new Error('솔로 게임을 마친 뒤 배틀을 시작하세요.');if(code)throw new Error('현재 방에서 먼저 나가세요.');await authenticate();const nickname=name();for(let attempt=0;attempt<12;attempt++){const next=String(1000+crypto.getRandomValues(new Uint32Array(1))[0]%9000),result=await runTransaction(ref(db,`reflexRooms/${next}`),cur=>cur?undefined:{version:1,status:'lobby',host:uid,round:0,players:{[uid]:{name:nickname}},presence:{[uid]:true},createdAt:now()});if(result.committed){await enter(next);return}}throw new Error('빈 방 코드를 찾지 못했습니다. 다시 시도하세요.')}
async function join(){
 if($('game').style.display==='block')throw new Error('솔로 게임을 마친 뒤 배틀에 참가하세요.');
 if(code)throw new Error('현재 방에서 먼저 나가세요.');
 await authenticate();
 const nickname=name(),next=$('battleCode').value.trim();
 if(!/^[1-9]\d{3}$/.test(next))throw new Error('4자리 방 코드를 입력하세요.');
 const target=ref(db,'reflexRooms/'+next),current=(await get(target)).val();
 if(!current)throw new Error('존재하지 않는 방입니다.');
 if(!current.players?.[uid]){
  if(current.status!=='lobby'||Object.keys(current.players||{}).length>=16)throw new Error('이미 시작되었거나 가득 찬 방입니다.');
  await update(target,{['players/'+uid]:{name:nickname},['presence/'+uid]:true});
 }
 await enter(next);
}
async function leave(){
 if(!code)return;
 const old=code,target=ref(db,'reflexRooms/'+old),current=(await get(target)).val();
 if(current?.host===uid){
  const result=await runTransaction(target,cur=>{
   if(!cur||cur.host!==uid)return;
   delete cur.players?.[uid];delete cur.presence?.[uid];
   const remaining=Object.keys(cur.players||{});
   if(!remaining.length)return null;
   cur.host=remaining.find(id=>cur.presence?.[id]!==false)||remaining[0];
   return cur;
  },{applyLocally:false});
  if(!result.committed)throw new Error('퇴장 저장에 실패했습니다. 다시 시도하세요.');
 }else if(current?.players?.[uid]){
  // An absent presence node cannot be deleted by a guest under RTDB rules.
  const changes={['players/'+uid]:null};
  if(current.presence?.[uid]!==undefined&&current.presence?.[uid]!==null)changes['presence/'+uid]=null;
  await update(target,changes);
 }
 cancelAnimationFrame(raf);unsubscribe?.();unsubscribe=null;code='';room=null;
 try{sessionStorage.removeItem(roomKey);await onDisconnect(ref(db,`reflexRooms/${old}/presence/${uid}`)).cancel()}finally{render()}
}

async function start(){if(!code)return;const result=await runTransaction(ref(db,`reflexRooms/${code}`),cur=>{if(!cur||cur.host!==uid||cur.status==='playing'||Object.keys(cur.players||{}).filter(id=>cur.presence?.[id]!==false).length<2)return;cur.status='playing';cur.round=1;cur.goAt=now()+delay();cur.results={};return cur});if(!result.committed)throw new Error('방장이 온라인 플레이어 2명 이상일 때 시작할 수 있습니다.');shownRound=0;submittedRound=0}
function render(){
 const list=$('battlePlayers');list.replaceChildren();$('startBtn').disabled=!!code;$('battleLeave').hidden=!code;$('battleStart').hidden=!room||room.host!==uid||room.status==='playing';$('battleTap').hidden=room?.status!=='playing';
 if(!room){$('battleMessage').textContent='같은 방에서 5라운드 평균 반응속도로 경쟁합니다. 성급한 클릭·10초 미응답은 500ms입니다.';return}
 $('battleMessage').textContent=`방 ${code} · ${room.status==='playing'?'라운드 '+room.round+'/5':room.status==='finished'?'최종 결과':'대기실'} · ${room.host===uid?'내가 방장':''}`;
 const ranks=ranking(room);for(const [index,p] of ranks.entries()){const li=document.createElement('li');li.textContent=`${index+1}. ${p.name}${p.uid===uid?' (나)':''}${room.presence?.[p.uid]===false?' · 연결 끊김':''} · ${p.attempts?`${p.average}ms (${p.attempts}회)`:'대기'}`;list.append(li)}
 if(room.presence?.[room.host]===false&&room.presence?.[uid]===true){
  const online=Object.keys(room.players||{}).filter(id=>room.presence?.[id]===true).sort();
  if(online[0]===uid)set(ref(db,"reflexRooms/"+code+"/host"),uid).catch(report);
 }
}
function maybeAdvance(){if(!code||room?.status!=='playing'||room.host!==uid||advancing)return;if(now()<room.goAt+10000&&!Object.keys(room.players||{}).every(id=>room.results?.[room.round]?.[id]))return;advancing=true;const round=room.round;runTransaction(ref(db,`reflexRooms/${code}`),cur=>{if(!cur||cur.host!==uid||cur.round!==round)return;return advance(cur,now(),delay())}).catch(report).finally(()=>advancing=false)}
setInterval(maybeAdvance,250);
function tick(){
 if(room?.status==='playing'){
  const button=$('battleTap'),answer=room.results?.[room.round]?.[uid];if(answer){button.disabled=true;button.textContent=answer.kind==='hit'?answer.ms+' ms · 상대 대기':'실패 · 상대 대기'}
  else{button.disabled=submittedRound===room.round||!connected;if(now()<room.goAt){button.textContent='READY · 기다리세요';button.style.background='#64748b'}else{if(shownRound!==room.round){shownRound=room.round;shownAt=performance.now()}button.textContent='GO!';button.style.background='#111827'}}

 }
 raf=requestAnimationFrame(tick);
}
async function hit(){if(!room||room.status!=='playing'||!connected||room.results?.[room.round]?.[uid]||submittedRound===room.round)return;const round=room.round;submittedRound=round;const early=shownRound!==round||now()<room.goAt,result={kind:early?'early':'hit',ms:early?500:Math.min(2000,Math.max(0,Math.round(performance.now()-shownAt)))};try{await set(ref(db,'reflexRooms/'+code+'/results/'+round+'/'+uid),result)}catch(e){submittedRound=0;report(e)}}
let actionBusy=false;async function runAction(fn){if(actionBusy)return;actionBusy=true;$('battleCreate').disabled=true;$('battleJoin').disabled=true;try{await fn()}catch(e){report(e)}finally{actionBusy=false;$('battleCreate').disabled=false;$('battleJoin').disabled=false}}
$('battleCreate').onclick=()=>runAction(create);$('battleJoin').onclick=()=>runAction(join);$('battleLeave').onclick=()=>leave().catch(report);$('battleStart').onclick=()=>start().catch(report);$('battleTap').onpointerdown=e=>{e.preventDefault();hit().catch(report)};
$('battleTap').onkeydown=e=>{if(['Space','Enter'].includes(e.code)&&!e.repeat){e.preventDefault();hit().catch(report)}};
try{$('battleName').value=sessionStorage.getItem('formwheel_reflex_name')||'';const saved=sessionStorage.getItem(roomKey);if(saved)authenticate().then(async()=>{const snapshot=await get(ref(db,`reflexRooms/${saved}`));if(snapshot.val()?.players?.[uid])await enter(saved);else sessionStorage.removeItem(roomKey)}).catch(report)}catch{}
render();
