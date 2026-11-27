/// <reference types="vite/client" />
import {createKartAudio} from './kartAudio';
import {atGrid,courses,isRoad,isWalkway,nextRaceGate,type Course} from './courses';
import {box,label,paintCourse} from './courseArt';

const canvas=document.querySelector<HTMLCanvasElement>('#track')!;
const c=canvas.getContext('2d')!;
const race=document.querySelector<HTMLButtonElement>('#race')!;
const mute=document.querySelector<HTMLButtonElement>('#mute')!;
const status=document.querySelector<HTMLElement>('#status')!;
const map=document.createElement('canvas'); map.width=640;map.height=400;
const b=map.getContext('2d')!;
const keys=new Set<string>();
const lapTotal=2;
const picker=document.querySelector<HTMLElement>('#courses')!;
const courseName=document.querySelector<HTMLElement>('#course-name')!;
let course=courses[0];
let audio:ReturnType<typeof createKartAudio>|undefined;
let x=course.approach[0].x,y=course.approach[0].y,angle=0,boost=0,elapsed=0,countdown=0,lastCount=0,blockedFlash=0;
let checkpoints=0,laps=0,best=readBest(course);
let groundedBoost=false,muted=false;
let phase:'walk'|'practice'|'countdown'|'race'|'finish'='walk';
let frameAt=performance.now();
let isNear=false;
c.imageSmoothingEnabled=false;
function bestKey(c:Course){return 'pixelhub.'+c.id+'.best';}
function readBest(c:Course){try{return Number(localStorage.getItem(bestKey(c)))||0;}catch{return 0;}}
function enter(next:Course){
 course=next;best=readBest(next);phase='walk';x=course.approach[0].x;y=course.approach[0].y;
 elapsed=0;laps=0;boost=0;checkpoints=0;keys.clear();audio?.drive(0,0,false);
 isNear=false;paintCourse(b,course);courseName.textContent=course.name.toUpperCase();
 canvas.setAttribute('aria-label',course.name+' racetrack');
 document.documentElement.style.setProperty('--course-accent',course.accent);
 for(const btn of picker.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn.dataset.course===course.id));
 updateStatus();
}
for(const option of courses){
 const btn=document.createElement('button');btn.type='button';btn.dataset.course=option.id;
 btn.setAttribute('aria-label',option.name);btn.append(option.name);
 const tag=document.createElement('small');tag.textContent=option.theme;btn.append(tag);
 btn.addEventListener('click',()=>{if(course!==option)enter(option);canvas.focus({preventScroll:true});});picker.append(btn);
}
function sound(){try{audio??=createKartAudio();audio.mute(muted);void audio.resume().catch(()=>{});}catch{/* game remains playable without sound */}}
function reset(next:'countdown'|'practice'){x=course.grid.x;y=course.grid.y;angle=0;boost=0;blockedFlash=0;groundedBoost=false;checkpoints=0;laps=0;elapsed=0;countdown=3;lastCount=3;phase=next;if(next==='countdown')audio?.cue('tick');updateStatus();}
function updateStatus(){
 const msg=phase==='walk'?(isNear?'Press X to mount your kart.':'Follow the marked path to the grid or the grandstand.'):phase==='finish'?'Race complete. Time: '+time(elapsed):phase==='race'?'Lap '+(laps+1)+' of '+lapTotal:phase==='countdown'?'Get ready':'Practice. Start a time trial when ready.';
 status.textContent=msg;
 race.disabled=phase==='walk'&&!isNear;
 race.firstChild!.textContent=phase==='walk'?'Mount kart ':phase==='finish'?'Race again ':phase==='countdown'||phase==='race'?'Restart race ':'Start time trial ';
}
function time(t:number){const cs=Math.max(0,Math.floor(t*100));return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')}
function kart(px:number,py:number,heading:number,paint:string='#eaca49'){
 c.save();c.translate(Math.round(px),Math.round(py));const facing=(Math.round(heading/(Math.PI/2))+4)%4;
  if(facing===1)c.transform(0,1,-1,0,0,0);else if(facing===2)c.transform(-1,0,0,-1,0,0);else if(facing===3)c.transform(0,-1,1,0,0,0);
 box(c,-8,-4,20,12,'#252838');if(boost>0&&paint==='#eaca49'){box(c,-14,-2,8,5,'#65e5c2');box(c,-13,-1,5,3,'#efffa0')}
 box(c,-6,-7,5,3,'#161b29');box(c,4,-7,4,3,'#161b29');box(c,-6,4,5,3,'#161b29');box(c,4,4,4,3,'#161b29');
 box(c,-8,-4,17,8,paint);box(c,6,-3,5,6,'#efefe5');box(c,-4,-3,5,6,'#30334c');box(c,-2,-2,5,4,'#ebad85');box(c,-1,-3,4,2,'#f6eee5');box(c,-8,-2,2,4,'#ec705c');c.restore();
}
function paint(){
 c.drawImage(map,0,0);
 if(phase==='walk'){
  kart(course.grid.x,course.grid.y,0,'#eaca49');
  box(c,x-5,y+4,10,3,'#19232e');box(c,x-4,y-2,8,7,'#819af4');
  box(c,x-3,y-8,6,6,'#e8b68a');box(c,x-3,y-9,6,2,'#383042');box(c,x-3,y+5,2,3,'#273747');box(c,x+1,y+5,2,3,'#273747');
  if(isNear){box(c,course.grid.x-30,course.grid.y+16,60,14,'#172733');label(c,'X  MOUNT',course.grid.x,course.grid.y+26,course.accent,8,'center');}
 }else if(phase!=='finish'){
  box(c,x-8,y-13,17,2,boost>0?'#73eee0':'#dafa85');if(blockedFlash>0)box(c,x-7,y+9,14,2,'#ff885f');kart(x,y,angle);
 }
 box(c,8,8,120,37,'#182431');box(c,8,8,2,37,'#d9f681');label(c,phase==='walk'?'ON FOOT':phase==='practice'?'PRACTICE':'TIME TRIAL',16,20,'#c3dc9e',8);label(c,phase==='walk'?'FIND THE GRID':phase==='finish'?'FINISHED':'LAP '+Math.min(lapTotal,laps+1)+' / '+lapTotal,16,37,'#fcf3db',12);
 box(c,513,8,119,37,'#182431');label(c,'TIME',522,20,'#aebabf',7);label(c,time(elapsed),522,37,'#faf4da',14);box(c,630,8,2,37,'#77d7c6');
 if(phase==='walk'){box(c,461,368,171,23,'#182431');label(c,'FOLLOW THE MARKED PATH',622,382,'#d7dfbc',8,'right');}
 else {box(c,8,368,159,23,'#182431');label(c,boost>0?'◆ BOOST ACTIVE':'◇ BOOST  /  DRIVE OVER ARROWS',16,382,boost>0?'#a6ffdb':'#b0c9c1',7);}
 if(best){box(c,514,368,118,23,'#182431');label(c,'BEST  '+time(best),522,382,'#c8ec91',8);}
 if(phase==='countdown'){box(c,275,174,90,88,'#171f2bf2');box(c,275,174,90,2,'#d9f681');label(c,'GET READY',320,193,'#c8ec91',8,'center');label(c,String(Math.max(1,Math.ceil(countdown))),320,243,'#fff2ca',44,'center');}
 if(phase==='finish'){box(c,203,139,234,123,'#172733');box(c,203,139,234,2,'#d9f681');label(c,course.name.toUpperCase()+' / TIME TRIAL',320,158,'#9ed5c3',8,'center');label(c,'FINISH!',320,189,'#dfff78',24,'center');label(c,time(elapsed),320,216,'#fcf3d1',17,'center');label(c,'ENTER TO RACE AGAIN',320,241,'#b3c0cd',8,'center');}
 canvas.dataset.course=course.id;canvas.dataset.position=x.toFixed(2)+','+y.toFixed(2);canvas.dataset.phase=phase;canvas.dataset.laps=String(laps);canvas.dataset.checkpoints=String(checkpoints);canvas.dataset.boost=String(boost>0);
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
 if(!mag){audio?.drive(0,0,phase==='race'||phase==='practice');return;}
 angle=Math.atan2(dy,dx);const speed=boost>0?225:151;
 const nx=x+dx/mag*speed*dt,ny=y+dy/mag*speed*dt;
 const allow=(px:number,py:number)=>isRoad(course,px,py,-5)&&!course.cones.some(p=>Math.hypot(p.x-px,p.y-py)<10);
 const old={x,y};
 if(allow(nx,y)) x=nx;else blockedFlash=.12;
 if(allow(x,ny)) y=ny;else blockedFlash=.12;
 const pad=course.boosts.some(o=>Math.abs(o.x-x)<o.w/2&&Math.abs(o.y-y)<o.h/2);
 if(pad&&!groundedBoost){boost=.77;audio?.cue('boost');} groundedBoost=pad;
 audio?.drive((x===old.x&&y===old.y)?.1:boost>0?1:.6,.8,true);
 if(phase==='race'){
  const step=nextRaceGate(course,checkpoints,old,{x,y});checkpoints=step.next;
  if(step.lap){laps++;if(laps===lapTotal){phase='finish';if(!best||elapsed<best){best=elapsed;try{localStorage.setItem(bestKey(course),String(best));}catch{/* Storage may be disabled. */}}audio?.drive(0,0,false);audio?.cue('finish');}updateStatus();}
 }
}
function loop(now:number){const priorFrame=frameAt;const dt=Math.min(.035,(now-frameAt)/1000);frameAt=now;
 if(phase==='countdown'){countdown-=dt;const next=Math.ceil(countdown);if(countdown<=0){phase='race';audio?.cue('go');updateStatus();}else if(next<lastCount){lastCount=next;audio?.cue('tick');}}
 if(phase==='race')elapsed+=Math.max(0,(now-priorFrame)/1000);
 if(phase==='walk'||phase==='practice'||phase==='race')move(dt);
 paint();requestAnimationFrame(loop);
}
function norm(k:string){return k.length===1?k.toLowerCase():k;}
const steer=new Set(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function action(){
 if(phase==='walk'&&!isNear)return;
 sound();keys.clear();
 reset(phase==='walk'?'practice':'countdown');
 canvas.focus({preventScroll:true});
}
window.addEventListener('keydown',e=>{
 const k=norm(e.key);if(steer.has(k)&&!(e.metaKey||e.ctrlKey||e.altKey)){
  e.preventDefault();if(phase!=='walk'&&!keys.has(k))sound();keys.add(k);
 }
 if((k==='x'||(k==='Enter'&&!(e.target instanceof HTMLButtonElement)))&&!e.repeat){e.preventDefault();action();}
});
window.addEventListener('keyup',e=>keys.delete(norm(e.key)));
window.addEventListener('blur',()=>keys.clear());
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(bl=>{const k=bl.dataset.key!;bl.addEventListener('pointerdown',e=>{bl.setPointerCapture(e.pointerId);sound();keys.add(k);});for(const event of ['pointerup','pointercancel','lostpointercapture'])bl.addEventListener(event,()=>keys.delete(k));});
race.addEventListener('click',action);
mute.addEventListener('click',()=>{muted=!muted;sound();mute.setAttribute('aria-pressed',String(muted));mute.textContent=muted?'♩ Sound off':'♫ Sound on';});
window.addEventListener('pagehide',()=>audio?.dispose(),{once:true});
if(new URLSearchParams(location.search).has('capture') && import.meta.env.DEV){window.addEventListener('pixelhub:kart-demo-stream',()=>{if(audio)canvas.dispatchEvent(new CustomEvent('pixelhub:kart-demo-ready',{detail:new MediaStream([...canvas.captureStream(30).getVideoTracks(),...audio.capture().getAudioTracks()])}));});}
enter(course);requestAnimationFrame(loop);
