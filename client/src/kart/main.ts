/// <reference types="vite/client" />
import {createKartAudio} from './kartAudio';
import {insideRoad, advanceGate, type RaceGate} from './rules';

const canvas=document.querySelector<HTMLCanvasElement>('#track')!;
const c=canvas.getContext('2d')!;
const race=document.querySelector<HTMLButtonElement>('#race')!;
const mute=document.querySelector<HTMLButtonElement>('#mute')!;
const status=document.querySelector<HTMLElement>('#status')!;
const map=document.createElement('canvas'); map.width=640;map.height=400;
const b=map.getContext('2d')!;
const keys=new Set<string>();
const lapTotal=2;
const floorRandom=(x:number,y:number)=>((Math.imul(x+321,73856093)^Math.imul(y+417,19349663))>>>0)%100;
const roadColors=['#555364','#595668','#514e60','#555365'];
const grassColors=['#275044','#2d5645','#315a48','#2a5344','#365f48'];
const waterColors=['#1d5669','#1c596d','#206076','#245a72'];
const boostTiles=[{x:488,y:61,w:28,h:26,angle:0},{x:98,y:341,w:34,h:26,angle:Math.PI}];
const cones=[{x:387,y:60},{x:558,y:269},{x:452,y:325},{x:194,y:351},{x:91,y:133}];
let audio:ReturnType<typeof createKartAudio>|undefined;
let x=304,y=61,angle=0,boost=0,elapsed=0,countdown=0,lastCount=0,blockedFlash=0;
let checkpoints:RaceGate=0,laps=0,best=Number(localStorage.getItem('pixelhub.harbor.best'))||0;
let groundedBoost=false,muted=false;
let phase:'practice'|'countdown'|'race'|'finish'='practice';
let frameAt=performance.now();
function box(t:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,col:string){t.fillStyle=col;t.fillRect(Math.round(x),Math.round(y),w,h)}
function label(t:CanvasRenderingContext2D,s:string,x:number,y:number,color='#f2f4e9',size=9,align:CanvasTextAlign='left'){
 t.font='700 '+size+'px ui-monospace, monospace';t.textAlign=align;t.fillStyle=color;t.fillText(s,Math.round(x),Math.round(y));
}
function tree(x:number,y:number,v:number){box(b,x-8,y+5,18,8,'#20493f');box(b,x-2,y+1,5,10,'#7c5845');box(b,x-9,y-6,19,12,'#226d56');box(b,x-6,y-11,13,17,'#297b5b');box(b,x-6,y-9,5,9,v?'#52a467':'#448e62');box(b,x+4,y-4,5,7,'#1f654f')}
for(let j=0;j<400;j+=4)for(let i=0;i<640;i+=4){
 const r=floorRandom(i,j), water=i>590||j>379, road=insideRoad(i,j);
 const curb=!road&&(insideRoad(i-6,j)||insideRoad(i+6,j)||insideRoad(i,j-6)||insideRoad(i,j+6));
 box(b,i,j,4,4,road?roadColors[r%4]:curb?((Math.floor((i+j)/10)%2)?'#df665d':'#f7e6ca'):water?waterColors[r%4]:grassColors[r%5]);
}
for(let i=0;i<46;i++){const xx=(floorRandom(i,3)*29)%620,yy=(floorRandom(i,9)*17)%390;if(xx<588&&!insideRoad(xx,yy,12)&&!(xx>160&&xx<500&&yy>110&&yy<300))tree(xx,yy,i%2)}
for(let j=18;j<370;j+=17){const xx=600+floorRandom(j,54)%31;box(b,xx,j,7+floorRandom(j,4)%7,1,'#39869a')}
for(let i=0;i<11;i++){box(b,591,65+i*4,28,3,i%2?'#846448':'#a2825c');}
box(b,613,112,16,4,'#2c3b58');box(b,615,105,11,7,'#e8d9b2');box(b,620,97,2,12,'#e29953');
for(let i=134;i<524;i+=17){box(b,i,61,8,1,'#b8aec1');box(b,i,342,8,1,'#b8aec1')}
for(let i=133;i<271;i+=15){box(b,80,i,1,7,'#b8aec1');box(b,560,i,1,7,'#b8aec1')}
for(let j=37;j<86;j+=5)for(let i=317;i<327;i+=5)box(b,i,j,5,5,(Math.floor((i-317)/5)+Math.floor((j-37)/5))%2?'#ecebdb':'#202534');
for(let i=0;i<7;i++){box(b,295-(i%4)*9,44+Math.floor(i/4)*34,7,2,'#d9cbaf')}
box(b,298,24,53,11,'#1d2832');label(b,'START / FINISH',324,32,'#f8edc5',6,'center');
for(const o of boostTiles){b.save();b.translate(o.x,o.y);b.rotate(o.angle);box(b,-o.w/2,-o.h/2,o.w,o.h,'#25575a');box(b,-o.w/2,-o.h/2,2,o.h,'#74d9c6');for(const start of [-8,1,10])for(let i=0;i<5;i++){box(b,start+i,-5+i,2,2,'#adffe1');box(b,start+i,4-i,2,2,'#adffe1')}b.restore()}
for(const o of cones){box(b,o.x-5,o.y+3,12,4,'#363146');box(b,o.x-4,o.y-2,8,7,'#e96d4c');box(b,o.x-2,o.y-5,4,4,'#ff9953');box(b,o.x-3,o.y,6,2,'#ffe0ae')}
for(let i=0;i<6;i++) {box(b,181+i*45,137,30,4,'#6d727e');box(b,181+i*45,142,30,4,'#7a8490');box(b,184+i*45,147,24,4,'#9199a6');box(b,185+i*45,152,23,6,'#444d61');for(let j=0;j<4;j++){const z=['#fdad64','#acd67c','#ec7d7c','#5dd1bc'][(i+j)%4];box(b,187+i*45+j*6,144+(j%2)*5,3,3,z)}}
box(b,167,126,289,4,'#315c4b');box(b,167,161,289,4,'#315c4b');label(b,'•  RACE CLUB  •',319,124,'#b7dca1',7,'center');
for(let i=0;i<10;i++){tree(152+(i%5)*83,192+Math.floor(i/5)*93,i%2)}
for(let i=0;i<28;i++){const xx=156+(i*81)%344, yy=177+(i*37)%124;box(b,xx,yy,3,1,i%3?'#438263':'#c7b875')}
box(b,209,182,222,101,'#1b3633');box(b,215,188,210,89,'#2b5849');box(b,221,194,198,77,'#23453e');
label(b,'P I X E L H U B   /   R A C I N G',320,213,'#a4bcaa',7,'center');
label(b,'HARBOR LOOP',320,238,'#dcf894',23,'center');label(b,'EST. 2026   /   TRACK 01',320,256,'#91c3ae',8,'center');
function sound(){try{audio??=createKartAudio();audio.mute(muted);void audio.resume().catch(()=>{});}catch{/* game remains playable without sound */}}
function reset(next:'countdown'|'practice'){x=304;y=61;angle=0;boost=0;blockedFlash=0;groundedBoost=false;checkpoints=0;laps=0;elapsed=0;countdown=3;lastCount=3;phase=next;if(next==='countdown')audio?.cue('tick');updateStatus();}
function updateStatus(){
 const msg=phase==='finish'?'Race complete. Time: '+time(elapsed):phase==='race'?'Lap '+(laps+1)+' of '+lapTotal:phase==='countdown'?'Get ready':'Practice. Start a time trial when ready.';
 status.textContent=msg;
 race.firstChild!.textContent=phase==='finish'?'Race again ':phase==='countdown'||phase==='race'?'Restart race ':'Start time trial ';
}
function time(t:number){const cs=Math.max(0,Math.floor(t*100));return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')}
function kart(px:number,py:number,heading:number,paint:string='#eaca49'){
 c.save();c.translate(Math.round(px),Math.round(py));c.rotate(heading);
 box(c,-8,-4,20,12,'#252838');if(boost>0&&paint==='#eaca49'){box(c,-14,-2,8,5,'#65e5c2');box(c,-13,-1,5,3,'#efffa0')}
 box(c,-6,-7,5,3,'#161b29');box(c,4,-7,4,3,'#161b29');box(c,-6,4,5,3,'#161b29');box(c,4,4,4,3,'#161b29');
 box(c,-8,-4,17,8,paint);box(c,6,-3,5,6,'#efefe5');box(c,-4,-3,5,6,'#30334c');box(c,-2,-2,5,4,'#ebad85');box(c,-1,-3,4,2,'#f6eee5');box(c,-8,-2,2,4,'#ec705c');c.restore();
}
function paint(){
 c.drawImage(map,0,0);
 const showKart=!(phase==='finish');
 if(showKart){
  box(c,x-8,y-13,17,2,boost>0?'#73eee0':'#dafa85');if(blockedFlash>0)box(c,x-7,y+9,14,2,'#ff885f');kart(x,y,angle);
 }
 box(c,8,8,120,37,'#182431');box(c,8,8,2,37,'#d9f681');label(c,phase==='practice'?'PRACTICE':'TIME TRIAL',16,20,'#c3dc9e',8);label(c,phase==='finish'?'FINISHED':'LAP '+Math.min(lapTotal,laps+1)+' / '+lapTotal,16,37,'#fcf3db',12);
 box(c,513,8,119,37,'#182431');label(c,'TIME',522,20,'#aebabf',7);label(c,time(elapsed),522,37,'#faf4da',14);box(c,630,8,2,37,'#77d7c6');
 box(c,8,368,159,23,'#182431');label(c,boost>0?'◆ BOOST ACTIVE':'◇ BOOST  /  DRIVE OVER ARROWS',16,382,boost>0?'#a6ffdb':'#b0c9c1',7);
 if(best){box(c,514,368,118,23,'#182431');label(c,'BEST  '+time(best),522,382,'#c8ec91',8);}
 if(phase==='countdown'){box(c,275,174,90,88,'#171f2bf2');box(c,275,174,90,2,'#d9f681');label(c,'GET READY',320,193,'#c8ec91',8,'center');label(c,String(Math.max(1,Math.ceil(countdown))),320,243,'#fff2ca',44,'center');}
 if(phase==='finish'){box(c,203,139,234,123,'#172733');box(c,203,139,234,2,'#d9f681');label(c,'HARBOR LOOP / TIME TRIAL',320,158,'#9ed5c3',8,'center');label(c,'FINISH!',320,189,'#dfff78',24,'center');label(c,time(elapsed),320,216,'#fcf3d1',17,'center');label(c,'ENTER TO RACE AGAIN',320,241,'#b3c0cd',8,'center');}
 canvas.dataset.position=x.toFixed(2)+','+y.toFixed(2);canvas.dataset.phase=phase;canvas.dataset.laps=String(laps);canvas.dataset.checkpoints=String(checkpoints);canvas.dataset.boost=String(boost>0);
}
function move(dt:number) {
 const left=keys.has('ArrowLeft')||keys.has('a'),right=keys.has('ArrowRight')||keys.has('d'),up=keys.has('ArrowUp')||keys.has('w'),down=keys.has('ArrowDown')||keys.has('s');
 const dx=Number(right)-Number(left),dy=Number(down)-Number(up),mag=Math.hypot(dx,dy);
 boost=Math.max(0,boost-dt);blockedFlash=Math.max(0,blockedFlash-dt);
 if(!mag){audio?.drive(0,0,phase==='race'||phase==='practice');return;}
 angle=Math.atan2(dy,dx);const speed=boost>0?225:151;
 const nx=x+dx/mag*speed*dt,ny=y+dy/mag*speed*dt;
 const allow=(px:number,py:number)=>insideRoad(px,py,-5)&&!cones.some(p=>Math.hypot(p.x-px,p.y-py)<10);
 const old={x,y};
 if(allow(nx,y)) x=nx;else blockedFlash=.12;
 if(allow(x,ny)) y=ny;else blockedFlash=.12;
 const pad=boostTiles.some(o=>Math.abs(o.x-x)<o.w/2&&Math.abs(o.y-y)<o.h/2);
 if(pad&&!groundedBoost){boost=.77;audio?.cue('boost');} groundedBoost=pad;
 audio?.drive((x===old.x&&y===old.y)?.1:boost>0?1:.6,.8,true);
 if(phase==='race'){
  const step=advanceGate(checkpoints,old,{x,y});checkpoints=step.next;
  if(step.lap){laps++;if(laps===lapTotal){phase='finish';if(!best||elapsed<best){best=elapsed;localStorage.setItem('pixelhub.harbor.best',String(best));}audio?.drive(0,0,false);audio?.cue('finish');}updateStatus();}
 }
}
function loop(now:number){const priorFrame=frameAt;const dt=Math.min(.035,(now-frameAt)/1000);frameAt=now;
 if(phase==='countdown'){countdown-=dt;const next=Math.ceil(countdown);if(countdown<=0){phase='race';audio?.cue('go');updateStatus();}else if(next<lastCount){lastCount=next;audio?.cue('tick');}}
 if(phase==='race')elapsed+=Math.max(0,(now-priorFrame)/1000);
 if(phase==='practice'||phase==='race')move(dt);
 paint();requestAnimationFrame(loop);
}
function norm(k:string){return k.length===1?k.toLowerCase():k;}
const steer=new Set(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
window.addEventListener('keydown',e=>{const k=norm(e.key);if(steer.has(k)&&!(e.metaKey||e.ctrlKey||e.altKey)){e.preventDefault();if(!keys.has(k))sound();keys.add(k);}if(k==='Enter'&&!e.repeat&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();sound();reset('countdown');}});
window.addEventListener('keyup',e=>keys.delete(norm(e.key)));
window.addEventListener('blur',()=>keys.clear());
document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(bl=>{const k=bl.dataset.key!;bl.addEventListener('pointerdown',e=>{bl.setPointerCapture(e.pointerId);sound();keys.add(k);});for(const event of ['pointerup','pointercancel','lostpointercapture'])bl.addEventListener(event,()=>keys.delete(k));});
race.addEventListener('click',()=>{sound();reset('countdown');canvas.focus({preventScroll:true});});
mute.addEventListener('click',()=>{muted=!muted;sound();mute.setAttribute('aria-pressed',String(muted));mute.textContent=muted?'♩ Sound off':'♫ Sound on';});
window.addEventListener('pagehide',()=>audio?.dispose(),{once:true});
if(new URLSearchParams(location.search).has('capture') && import.meta.env.DEV){window.addEventListener('pixelhub:kart-demo-stream',()=>{if(audio)canvas.dispatchEvent(new CustomEvent('pixelhub:kart-demo-ready',{detail:new MediaStream([...canvas.captureStream(30).getVideoTracks(),...audio.capture().getAudioTracks()])}));});}
updateStatus();requestAnimationFrame(loop);
