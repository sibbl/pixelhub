import {
 atGrid,directionFor,drivingSurface,IDLE_INPUT,isWalkway,nextRaceGate,sanitizeInput,stepKartJump,surfacePace,
 type Course,type KartFlight,type KartPhase,type KartPlayer,type KartSnapshot,type MovementInput,type RaceStanding,
} from '@pixelhub/shared';

const COUNTDOWN_MS=3000,LAPS=2,MAX_RACERS=8;
type Entrant=KartPlayer & {input:MovementInput;inputAt:number;racing:boolean;flight?:KartFlight};
export class KartRace{
 private entrants=new Map<string,Entrant>();
 private finishes:RaceStanding[]=[];
 private phase:KartPhase='lobby';
 private starts=0;
 private firstFinish=0;
 private host='';
 constructor(readonly course:Course,private readonly now=()=>Date.now()){}
 join(id:string,name:string){
  const p=this.course.approach[0];
  this.entrants.set(id,{id,name,x:p.x,y:p.y,angle:-Math.PI/2,boost:0,lift:0,lap:0,gate:0,
   mounted:false,finished:false,input:IDLE_INPUT,inputAt:0,racing:false});
  if(!this.host)this.host=id;
 }
 leave(id:string){
  this.entrants.delete(id);
  if(id===this.host)this.host=this.entrants.keys().next().value??'';
 }
 input(id:string,payload:unknown){
  const p=this.entrants.get(id);if(p){p.input=sanitizeInput(payload);p.inputAt=this.now();}
 }
 mount(id:string){
  const p=this.entrants.get(id);
  if(!p)return false;
  if(this.phase==='podium'&&p.mounted){
   p.mounted=false;p.finished=false;p.racing=false;const entry=this.course.approach[0];p.x=entry.x;p.y=entry.y;
   return true;
  }
  if((this.phase!=='lobby'&&this.phase!=='podium')||p.mounted||
   !atGrid(this.course,p.x,p.y)||this.mounted().length>=MAX_RACERS)return false;
  p.mounted=true;
  this.grid(p,this.mounted().length-1);
  return true;
 }
 start(id:string){
  if(id!==this.host||(this.phase!=='lobby'&&this.phase!=='podium')||this.mounted().length<2)return false;
  this.phase='countdown';this.starts=this.now()+COUNTDOWN_MS;this.finishes=[];this.firstFinish=0;
  for(const p of this.entrants.values()){p.finished=false;p.racing=p.mounted;}
  this.mounted().forEach((p,i)=>this.grid(p,i));
  return true;
 }
 private mounted(){return [...this.entrants.values()].filter(p=>p.mounted);}
 private grid(p:Entrant,slot:number){
  const row=Math.floor(slot/2);
  p.x=this.course.grid.x-row*9;p.y=this.course.grid.y+(slot%2?8:-8);
  // Keep the back rows in-bounds on courses where the straight is shorter.
  if(drivingSurface(this.course,p.x,p.y)==='blocked'){p.x=this.course.grid.x;p.y=this.course.grid.y;}
  p.angle=0;p.boost=0;p.flight=undefined;p.lift=0;p.lap=0;p.gate=0;p.input=IDLE_INPUT;
 }
 tick(ms:number):RaceStanding[]|null{
  const now=this.now(),dt=Math.min(75,Math.max(0,ms))/1000;
  if(this.phase==='countdown'&&now>=this.starts)this.phase='race';
  for(const p of this.entrants.values()){
   if(p.finished)continue;
   if(!p.mounted){this.walk(p,dt,now);continue;}
   if(this.phase==='race'&&p.racing)this.drive(p,dt,now);
  }
  if(this.phase==='race'){
   const anyRacers=[...this.entrants.values()].some(p=>p.racing&&!p.finished);
   if(!anyRacers||now-this.starts>=120000||(this.firstFinish&&now-this.firstFinish>=18000)){
    this.phase='podium';
    this.finishes.sort((a,b)=>a.seconds-b.seconds);
    this.finishes.slice(0,3).forEach((finish,index)=>{
     const p=this.entrants.get(finish.id);if(!p)return;
     p.x=this.course.podium.x+([0,-18,18][index]);p.y=this.course.podium.y+([-11,-5,-3][index]);
    });
    return [...this.finishes];
   }
  }
  return null;
 }
 private direction(p:Entrant,now:number){return directionFor(now-p.inputAt<=300?p.input:IDLE_INPUT);}
 private walk(p:Entrant,dt:number,now:number){
  const {dx,dy}=this.direction(p,now);
  const nx=p.x+dx*dt*112,ny=p.y+dy*dt*112;
  if(isWalkway(this.course,nx,p.y))p.x=nx;
  if(isWalkway(this.course,p.x,ny))p.y=ny;
 }
 private drive(p:Entrant,dt:number,now:number){
  const {dx,dy}=this.direction(p,now);
  p.boost=Math.max(0,p.boost-dt);
  const old={x:p.x,y:p.y},surface=drivingSurface(this.course,p.x,p.y);
  const speed=151*surfacePace[surface]+(surface==='asphalt'&&p.boost>0?74:0);
  const jump=stepKartJump(this.course,p.flight,p,dx,dy,dt,speed);
  if(jump){
   p.x=jump.x;p.y=jump.y;p.lift=jump.lift;p.flight=jump.flight;p.angle=Math.PI;
   return; // Airborne movement cannot advance checkpoints.
  }
  if(!dx&&!dy)return;
  p.angle=Math.atan2(dy,dx);
  const nx=p.x+dx*dt*speed,ny=p.y+dy*dt*speed;
  if(drivingSurface(this.course,nx,p.y)!=='blocked')p.x=nx;
  if(drivingSurface(this.course,p.x,ny)!=='blocked')p.y=ny;
  const inPad=(x:number,y:number)=>this.course.boosts.some(z=>Math.abs(z.x-x)<z.w/2&&Math.abs(z.y-y)<z.h/2);
  if(inPad(p.x,p.y)&&!inPad(old.x,old.y))p.boost=.77;
  const gate=nextRaceGate(this.course,p.gate,old,p);p.gate=gate.next;
  if(gate.lap&&++p.lap===LAPS){
   p.finished=true;p.boost=0;
   if(!this.firstFinish)this.firstFinish=now;
   const line=this.course.gates[this.course.gates.length-1];
   const along=line.direction==='east'||line.direction==='west';
   const previous=along?old.x:old.y, current=along?p.x:p.y, target=along?line.x:line.y;
   const fraction=Math.min(1,Math.max(0,(target-previous)/(current-previous||1)));
   const seconds=Math.max(.001,(now-this.starts)/1000-dt*(1-fraction));
   this.finishes.push({id:p.id,name:p.name,seconds});
  }
 }
 snapshot():KartSnapshot{
  const now=this.now();
  return {phase:this.phase,host:this.host,countdown:Math.max(0,Math.ceil((this.starts-now)/1000)),
   elapsed:Math.max(0,(now-this.starts)/1000)*(this.phase==='race'?1:0),
   canStart:(this.phase==='lobby'||this.phase==='podium')&&this.mounted().length>=2,
   drivers:[...this.entrants.values()].map(({id,name,x,y,angle,boost,lift,lap,gate,mounted,finished})=>
    ({id,name,x,y,angle,boost,lift,lap,gate,mounted,finished})),podium:this.phase==='podium'?this.finishes.slice(0,3):[]};
 }
}
