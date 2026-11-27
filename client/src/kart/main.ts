/// <reference types="vite/client" />
import {createKartAudio} from './kartAudio';
import {atGrid,courses,drivingSurface,isWalkway,nextRaceGate,stepKartJump,surfacePace,type Course,type KartFlight} from './courses';
import {box,label,paintCourse} from './courseArt';
import {paintHarborEmberEffects} from './emberHarborArt';
import {compactScores,topScores,validScores,type Period,type Score} from './scores';
import type {KartBoards,KartSnapshot,RankedKartScore} from '@pixelhub/shared';
import {Client,type Room} from 'colyseus.js';
import {buildEndpoint} from '../net/connection';

const canvas=document.querySelector<HTMLCanvasElement>('#track')!;
const c=canvas.getContext('2d')!;
const race=document.querySelector<HTMLButtonElement>('#race')!;
const mute=document.querySelector<HTMLButtonElement>('#mute')!;
const status=document.querySelector<HTMLElement>('#status')!;
const map=document.createElement('canvas'); map.width=640;map.height=400;
const b=map.getContext('2d')!;
const keys=new Set<string>();
const onlineForm=document.querySelector<HTMLFormElement>('#online')!;
const onlineName=document.querySelector<HTMLInputElement>('#driver-name')!;
const onlineButton=document.querySelector<HTMLButtonElement>('#online-connect')!;
const onlineStatus=document.querySelector<HTMLElement>('#online-status')!;
let room: Room|undefined, net: KartSnapshot|undefined, serverScores: KartBoards|undefined;
let joining=false, connectionGeneration=0, previousCountdown=0;
let nameForRoom='';
const paints=['#eaca49','#91cbf6','#ef8ca8','#a6e58f','#a99be8','#fca165','#75d4cc','#cf9686'];

const lapTotal=2;
const picker=document.querySelector<HTMLElement>('#courses')!;
const courseName=document.querySelector<HTMLElement>('#course-name')!;
const scoresList=document.querySelector<HTMLOListElement>('#scores')!;
const boardEmpty=document.querySelector<HTMLElement>('#board-empty')!;
const boardCourse=document.querySelector<HTMLElement>('#board-course')!;
const periodButtons=[...document.querySelectorAll<HTMLButtonElement>('[data-period]')];
let period:Period='week';
let course=courses[0];
let audio:ReturnType<typeof createKartAudio>|undefined;
let x=course.approach[0].x,y=course.approach[0].y,angle=0,boost=0,elapsed=0,countdown=0,lastCount=0,blockedFlash=0;
let checkpoints=0,laps=0,best=readBest(course),scores=readScores(course);
let groundedBoost=false,muted=false;
let flight:KartFlight|undefined,lift=0;
let phase:'walk'|'practice'|'countdown'|'race'|'finish'='walk';
let frameAt=performance.now();
let isNear=false;
c.imageSmoothingEnabled=false;
function bestKey(c:Course){return 'pixelhub.'+c.id+'.best';}
function readBest(c:Course){try{return Number(localStorage.getItem(bestKey(c)))||0;}catch{return 0;}}
function scoreKey(c:Course){return 'pixelhub.'+c.id+'.scores.v1';}
function readScores(c:Course):Score[]{try{return validScores(JSON.parse(localStorage.getItem(scoreKey(c))??'[]'));}catch{return [];}}
function renderScores(){
 const top: (Score|RankedKartScore)[]=room?(serverScores?.[period]??[]):topScores(scores,period);
 boardCourse.textContent=course.name.toUpperCase()+(room?' · SHARED ON THIS SERVER':' · THIS BROWSER');
 boardEmpty.hidden=top.length>0;
 scoresList.replaceChildren(...top.map(score=>{
  const item=document.createElement('li'),row=document.createElement('div');
  row.className='score-row';
  const raceTime=document.createElement('span'),stamp=document.createElement('time');
  raceTime.textContent=time(score.seconds);raceTime.className='score-time';
  const date=new Date(score.finishedAt);stamp.dateTime=date.toISOString();
  stamp.textContent=date.toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
  if('name' in score){const driverName=document.createElement('span');driverName.className='score-name';driverName.textContent=score.name;row.append(driverName);}
  row.append(raceTime,stamp);item.append(row);return item;
 }));
}
function recordScore(){
 const finishedAt=Date.now();
 scores=compactScores([...scores,{seconds:elapsed,finishedAt}],new Date(finishedAt));
 try{localStorage.setItem(scoreKey(course),JSON.stringify(scores));}catch{/* Storage may be disabled. */}
 renderScores();
}
for(const btn of periodButtons)btn.addEventListener('click',()=>{
 period=btn.dataset.period as Period;
 for(const option of periodButtons)option.setAttribute('aria-pressed',String(option===btn));
 if(room)room.send('leaderboard');
 renderScores();
});
function enter(next:Course){
 course=next;best=readBest(next);scores=readScores(next);phase='walk';x=course.approach[0].x;y=course.approach[0].y;
 elapsed=0;laps=0;boost=0;flight=undefined;lift=0;checkpoints=0;keys.clear();audio?.drive(0,0,false);
 isNear=false;paintCourse(b,course);courseName.textContent=course.name.toUpperCase();
 canvas.setAttribute('aria-label',course.name+' racetrack');
 document.documentElement.style.setProperty('--course-accent',course.accent);
 for(const btn of picker.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn.dataset.course===course.id));
 renderScores();updateStatus();
}
for(const option of courses){
 const btn=document.createElement('button');btn.type='button';btn.dataset.course=option.id;
 btn.setAttribute('aria-label',option.name);btn.append(option.name);
 const tag=document.createElement('small');tag.textContent=option.theme;btn.append(tag);
 btn.addEventListener('click',()=>{if(course!==option){const online=!!room||joining;leaveOnline();enter(option);if(online)void joinOnline();}canvas.focus({preventScroll:true});});picker.append(btn);
}
function leaveOnline(){
 connectionGeneration++;joining=false;
 const previous=room;room=undefined;net=undefined;serverScores=undefined;
 if(previous)void previous.leave();
 onlineButton.textContent='Join race room';onlineButton.disabled=false;
 onlineName.disabled=false;onlineStatus.textContent='Solo practice';renderScores();
}
async function joinOnline(){
 const name=nameForRoom.trim();if(!name)return;
 const generation=++connectionGeneration, expected=course.id;
 joining=true;onlineButton.disabled=true;onlineStatus.textContent='Connecting…';
 try{
  const next=await new Client(buildEndpoint()).joinOrCreate('kart',{name,course:expected});
  if(generation!==connectionGeneration||course.id!==expected){await next.leave();return;}
  room=next;joining=false;previousCountdown=0;keys.clear();onlineButton.disabled=false;
  onlineButton.textContent='Leave race room';onlineName.disabled=true;onlineStatus.textContent='Finding the other drivers…';
  next.onMessage('race',(snapshot:KartSnapshot)=>{if(room===next)applySnapshot(snapshot);});
  next.onMessage('leaderboard',(scores:KartBoards)=>{if(room===next){serverScores=scores;renderScores();}});
  next.onLeave(()=>{if(room===next){leaveOnline();enter(course);onlineStatus.textContent='Connection closed; solo practice.';}});
  next.send('leaderboard');canvas.focus({preventScroll:true});renderScores();
 }catch{
  if(generation===connectionGeneration){joining=false;onlineButton.disabled=false;onlineStatus.textContent='Race server unavailable; solo practice.';}
 }
}
onlineForm.addEventListener('submit',event=>{
 event.preventDefault();sound();
 if(room){leaveOnline();enter(course);return;}
 nameForRoom=onlineName.value;if(!joining)void joinOnline();
});
function applySnapshot(snapshot:KartSnapshot){
 const me=snapshot.drivers.find(player=>player.id===room?.sessionId);
 if(!me)return;
 const previous=net?.phase;net=snapshot;
 const wasBoosting=boost>0;x=me.x;y=me.y;angle=me.angle;boost=me.boost;lift=me.lift??0;laps=me.lap;checkpoints=me.gate;
 countdown=snapshot.countdown;elapsed=snapshot.elapsed;isNear=atGrid(course,x,y);
 phase=snapshot.phase==='podium'?'finish':snapshot.phase==='countdown'&&me.mounted?'countdown':
  snapshot.phase==='race'&&me.mounted?'race':me.mounted?'practice':'walk';
 if(!wasBoosting&&boost>0)audio?.cue('boost');
 if(snapshot.phase==='countdown'&&countdown!==previousCountdown){audio?.cue('tick');previousCountdown=countdown;}
 if(previous==='countdown'&&snapshot.phase==='race')audio?.cue('go');
 if(previous==='race'&&snapshot.phase==='podium')audio?.cue('finish');
 const motion=keys.size>0&&me.mounted&&snapshot.phase==='race';
 audio?.drive(motion?(boost>0?1:.6):0,motion ? .8 : 0,me.mounted&&snapshot.phase==='race'&&!me.finished);
 const racers=snapshot.drivers.filter(x=>x.mounted).length;
 const detail=snapshot.phase==='lobby'?racers+'/8 on grid':snapshot.phase==='podium'?'Podium':racers+' racing';
 onlineStatus.textContent=snapshot.drivers.length+' online · '+detail;
 updateStatus();
}
setInterval(()=>{if(room)room.send('input',{
 left:keys.has('ArrowLeft')||keys.has('a'),right:keys.has('ArrowRight')||keys.has('d'),
 up:keys.has('ArrowUp')||keys.has('w'),down:keys.has('ArrowDown')||keys.has('s'),
});},80);
function sound(){try{audio??=createKartAudio();audio.mute(muted);void audio.resume().catch(()=>{});}catch{/* game remains playable without sound */}}
function reset(next:'countdown'|'practice'){x=course.grid.x;y=course.grid.y;angle=0;boost=0;flight=undefined;lift=0;blockedFlash=0;groundedBoost=false;checkpoints=0;laps=0;elapsed=0;countdown=3;lastCount=3;phase=next;if(next==='countdown')audio?.cue('tick');updateStatus();}
function updateStatus(){
 if(room&&net){
  const me=net.drivers.find(p=>p.id===room?.sessionId)!;
  const host=net.host===me.id;
  const canMount=!me.mounted&&isNear&&(net.phase==='lobby'||net.phase==='podium');
  race.disabled=!(canMount||(host&&net.canStart));
  race.firstChild!.textContent=host&&net.canStart?(net.phase==='podium'?'Rematch ':'Start multiplayer '):!me.mounted?'Mount kart ':net.phase==='lobby'?'Waiting for host ':'Race running ';
  status.textContent=!me.mounted?'Follow the marked path to the grid.':
   net.phase==='lobby'&&!net.canStart?'Waiting for a second driver to mount.':'Multiplayer '+net.phase;
  return;
 }
 const msg=phase==='walk'?(isNear?'Press X to mount your kart.':'Follow the marked path to the grid.'):phase==='finish'?'Race complete. Time: '+time(elapsed):phase==='race'?'Lap '+(laps+1)+' of '+lapTotal:phase==='countdown'?'Get ready':'Practice. Start a time trial when ready.';
 status.textContent=msg;
 race.disabled=phase==='walk'&&!isNear;
 race.firstChild!.textContent=phase==='walk'?'Mount kart ':phase==='finish'?'Race again ':phase==='countdown'||phase==='race'?'Restart race ':'Start time trial ';
}
function time(t:number){const cs=Math.max(0,Math.floor(t*100));return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')}
function kart(px:number,py:number,heading:number,paint:string='#eaca49',height=0){
 if(height)box(c,px-6,py-2,13,5,'#193c53a6');
 c.save();c.translate(Math.round(px),Math.round(py-height));const facing=(Math.round(heading/(Math.PI/2))+4)%4;
  if(facing===1)c.transform(0,1,-1,0,0,0);else if(facing===2)c.transform(-1,0,0,-1,0,0);else if(facing===3)c.transform(0,-1,1,0,0,0);
 if(boost>0&&paint==='#eaca49'){box(c,-10,-2,5,4,'#65e5c2');box(c,-8,-1,3,2,'#efffa0');}
 box(c,-6,-3,13,7,'#252838');
 for(const axle of [-5,3]){box(c,axle,-5,3,2,'#161b29');box(c,axle,3,3,2,'#161b29');}
 box(c,-6,-3,11,6,paint);box(c,5,-2,2,4,'#efefe5');box(c,-6,-2,1,4,'#ec705c');
 box(c,-3,-2,4,4,'#30334c');box(c,-2,-2,3,3,'#ebad85');box(c,-2,-2,3,1,'#f6eee5');
 c.restore();
}
function driver(dx:number,dy:number){
 box(c,dx-5,dy+4,10,3,'#19232e');box(c,dx-4,dy-2,8,7,'#819af4');
 box(c,dx-3,dy-8,6,6,'#e8b68a');box(c,dx-3,dy-9,6,2,'#383042');
 box(c,dx-3,dy+5,2,3,'#273747');box(c,dx+1,dy+5,2,3,'#273747');
}
function paint(){
 c.drawImage(map,0,0);
 paintHarborEmberEffects(c,course,frameAt);
 if(room&&net){
  for(const [i,p] of net.drivers.entries()){
   const onPodium=net.phase==='podium'&&net.podium.some(place=>place.id===p.id);
   if(onPodium||!p.mounted||net.phase==='podium')driver(p.x,p.y);
   else kart(p.x,p.y,p.angle,paints[i%paints.length],p.lift);
   if(p.id!==room.sessionId&&!onPodium)label(c,p.name,p.x,p.y-16-(p.lift??0),'#f9edce',7,'center');
  }
  if(phase==='walk'&&net.phase==='lobby'&&isNear)label(c,'X  MOUNT',course.grid.x,course.grid.y+23,course.accent,8,'center');
 }else if(phase==='walk'){
  kart(course.grid.x,course.grid.y,0,'#eaca49');
  driver(x,y);
  if(isNear){box(c,course.grid.x-30,course.grid.y+16,60,14,'#172733');label(c,'X  MOUNT',course.grid.x,course.grid.y+26,course.accent,8,'center');}
 }else if(phase==='finish'){driver(course.podium.x,course.podium.y-11);}
 else{
  box(c,x-8,y-13-lift,17,2,boost>0?'#73eee0':'#dafa85');if(blockedFlash>0)box(c,x-7,y+9,14,2,'#ff885f');kart(x,y,angle,undefined,lift);
 }
 box(c,8,8,120,37,'#182431');box(c,8,8,2,37,'#d9f681');label(c,phase==='walk'?'ON FOOT':phase==='practice'?'PRACTICE':'TIME TRIAL',16,20,'#c3dc9e',8);label(c,phase==='walk'?'FIND THE GRID':phase==='finish'?'FINISHED':'LAP '+Math.min(lapTotal,laps+1)+' / '+lapTotal,16,37,'#fcf3db',12);
 box(c,513,8,119,37,'#182431');
 const winningTime=phase==='finish'&&room&&net?net.podium[0]?.seconds:undefined;
 label(c,phase==='finish'&&room?'WINNING TIME':'TIME',522,20,'#aebabf',7);
 label(c,phase==='finish'&&room&&!winningTime?'--:--.--':time(winningTime??elapsed),522,37,'#faf4da',14);box(c,630,8,2,37,'#77d7c6');
 if(phase==='walk'){box(c,8,368,171,23,'#182431');label(c,'FOLLOW THE MARKED PATH',18,382,'#d7dfbc',8);}
 else {box(c,8,368,159,23,'#182431');label(c,boost>0?'◆ BOOST ACTIVE':'◇ BOOST  /  DRIVE OVER ARROWS',16,382,boost>0?'#a6ffdb':'#b0c9c1',7);}
 if(best){box(c,514,368,118,23,'#182431');label(c,'BEST  '+time(best),522,382,'#c8ec91',8);}
 if(phase==='countdown'){box(c,275,174,90,88,'#171f2bf2');box(c,275,174,90,2,'#d9f681');label(c,'GET READY',320,193,'#c8ec91',8,'center');label(c,String(Math.max(1,Math.ceil(countdown))),320,243,'#fff2ca',44,'center');}
 if(phase==='finish'&&room&&net){
  box(c,198,190,244,103,'#172733');box(c,198,190,244,2,course.accent);
  label(c,'PODIUM  /  TOP 3',212,208,course.accent,11);
  if(!net.podium.length)label(c,'No driver completed the race.',212,235,'#f4eacb',9);
  for(const [i,p] of net.podium.entries()){
   label(c,''+(i+1)+'  '+p.name,212,231+i*16,'#ece6d0',10);
   label(c,time(p.seconds),428,231+i*16,'#ece6d0',10,'right');
  }
 }else if(phase==='finish'){
  box(c,197,190,226,85,'#172733');box(c,197,190,226,2,course.accent);
  label(c,'WINNER • '+time(elapsed),310,224,course.accent,17,'center');
  label(c,'SCORE SAVED HERE · ENTER FOR REMATCH',310,253,'#b3c0cd',7,'center');
 }
 if(phase==='race'){
  const gate=course.gates[checkpoints],horizontal=gate.direction==='east'||gate.direction==='west';
  for(let n=-14;n<=14;n+=7){if(horizontal)box(c,gate.x-1,gate.y+n,2,3,'#f7e6a6');else box(c,gate.x+n,gate.y-1,3,2,'#f7e6a6');}
  box(c,8,346,138,16,'#182431');
  label(c,'CHECKPOINT '+checkpoints+' / '+(course.gates.length-1),16,357,course.accent,8);
 }
 canvas.dataset.course=course.id;canvas.dataset.position=x.toFixed(2)+','+y.toFixed(2);canvas.dataset.phase=phase;canvas.dataset.laps=String(laps);canvas.dataset.checkpoints=String(checkpoints);canvas.dataset.boost=String(boost>0);canvas.dataset.surface=drivingSurface(course,x,y);canvas.dataset.airborne=String(!!flight||lift>0);
}
function move(dt:number) {
 const left=keys.has('ArrowLeft')||keys.has('a'),right=keys.has('ArrowRight')||keys.has('d'),up=keys.has('ArrowUp')||keys.has('w'),down=keys.has('ArrowDown')||keys.has('s');
 const dx=Number(right)-Number(left),dy=Number(down)-Number(up),mag=Math.hypot(dx,dy);
 boost=Math.max(0,boost-dt);blockedFlash=Math.max(0,blockedFlash-dt);
 if(phase==='walk'){
  if(mag){
   const nx=x+dx/mag*112*dt,ny=y+dy/mag*112*dt;
   if(isWalkway(course,nx,y))x=nx;
   if(isWalkway(course,x,ny))y=ny;
  }
  const near=atGrid(course,x,y);if(near!==isNear){isNear=near;updateStatus();}
  return;
 }
 const surface=drivingSurface(course,x,y);
 const speed=151*surfacePace[surface]+(surface==='asphalt'&&boost>0?74:0);
 const jump=stepKartJump(course,flight,{x,y},dx/(mag||1),dy/(mag||1),dt,speed);
 if(jump){
  if(!flight)audio?.cue('boost');
  ({x,y,flight,lift}=jump);angle=Math.PI;
  audio?.drive(.7,.8,true);
  return;
 }
 if(!mag){audio?.drive(0,0,phase==='race'||phase==='practice');return;}
 angle=Math.atan2(dy,dx);
 const nx=x+dx/mag*speed*dt,ny=y+dy/mag*speed*dt;
 const allow=(px:number,py:number)=>drivingSurface(course,px,py)!=='blocked';
 const old={x,y};
 if(allow(nx,y)) x=nx;else blockedFlash=.12;
 if(allow(x,ny)) y=ny;else blockedFlash=.12;
 const pad=course.boosts.some(o=>Math.abs(o.x-x)<o.w/2&&Math.abs(o.y-y)<o.h/2);
 if(pad&&!groundedBoost){boost=.77;audio?.cue('boost');} groundedBoost=pad;
 audio?.drive((x===old.x&&y===old.y)?.1:boost>0?1:.6,.8,true);
 if(phase==='race'){
  const step=nextRaceGate(course,checkpoints,old,{x,y});checkpoints=step.next;
  if(step.lap){laps++;if(laps===lapTotal){phase='finish';x=course.podium.x;y=course.podium.y;recordScore();if(!best||elapsed<best){best=elapsed;try{localStorage.setItem(bestKey(course),String(best));}catch{/* Storage may be disabled. */}}audio?.drive(0,0,false);audio?.cue('finish');}updateStatus();}
 }
}
function loop(now:number){const priorFrame=frameAt;const dt=Math.min(.035,(now-frameAt)/1000);frameAt=now;
 if(!room&&phase==='countdown'){countdown-=dt;const next=Math.ceil(countdown);if(countdown<=0){phase='race';audio?.cue('go');updateStatus();}else if(next<lastCount){lastCount=next;audio?.cue('tick');}}
 if(!room&&phase==='race')elapsed+=Math.max(0,(now-priorFrame)/1000);
 if(!room&&(phase==='walk'||phase==='practice'||phase==='race'))move(dt);
 paint();requestAnimationFrame(loop);
}
function norm(k:string){return k.length===1?k.toLowerCase():k;}
const steer=new Set(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function action(preferMount=false){
 if(room){
  if(!net)return;
  const me=net.drivers.find(p=>p.id===room?.sessionId);
  if(!me)return;
  sound();
  if(preferMount&&!me.mounted&&isNear)room.send('mount');
  else if(net.host===me.id&&net.canStart)room.send('start');
  else if(!me.mounted&&isNear)room.send('mount');
  return;
 }
 if(phase==='walk'&&!isNear)return;
 sound();keys.clear();
 reset(phase==='walk'?'practice':'countdown');
 canvas.focus({preventScroll:true});
}
window.addEventListener('keydown',e=>{
 const k=norm(e.key);if(!(e.target instanceof HTMLInputElement)&&steer.has(k)&&!(e.metaKey||e.ctrlKey||e.altKey)){
  e.preventDefault();if(phase!=='walk'&&!keys.has(k))sound();keys.add(k);
 }
 if((k==='x'||(k==='Enter'&&!(e.target instanceof HTMLButtonElement)))&&!e.repeat&&!(e.target instanceof HTMLInputElement)){e.preventDefault();action(k==='x');}
});
window.addEventListener('keyup',e=>keys.delete(norm(e.key)));
window.addEventListener('blur',()=>keys.clear());
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(bl=>{const k=bl.dataset.key!;bl.addEventListener('pointerdown',e=>{bl.setPointerCapture(e.pointerId);sound();keys.add(k);});for(const event of ['pointerup','pointercancel','lostpointercapture'])bl.addEventListener(event,()=>keys.delete(k));});
race.addEventListener('click',()=>action());
mute.addEventListener('click',()=>{muted=!muted;sound();mute.setAttribute('aria-pressed',String(muted));mute.textContent=muted?'♩ Sound off':'♫ Sound on';});
window.addEventListener('pagehide',()=>{audio?.dispose();if(room)void room.leave();},{once:true});
if(new URLSearchParams(location.search).has('capture') && import.meta.env.DEV){window.addEventListener('pixelhub:kart-demo-stream',()=>{if(audio)canvas.dispatchEvent(new CustomEvent('pixelhub:kart-demo-ready',{detail:new MediaStream([...canvas.captureStream(30).getVideoTracks(),...audio.capture().getAudioTracks()])}));});}
enter(course);requestAnimationFrame(loop);
