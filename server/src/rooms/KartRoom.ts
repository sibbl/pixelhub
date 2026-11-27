import {Client, Room, ServerError} from 'colyseus';
import {courses,validateDisplayName} from '@pixelhub/shared';
import {KartRace} from './KartRace';
import {kartBoards,recordKartScores} from './kartScores';

export class KartRoom extends Room {
 maxClients=24;
 private race!:KartRace;
 onCreate(options:{course?:string}){
  const course=courses.find(c=>c.id===options.course);
  if(!course)throw new ServerError(400,'Unknown race track.');
  this.race=new KartRace(course);
  this.onMessage('input',(client,payload:unknown)=>this.race.input(client.sessionId,payload));
  this.onMessage('mount',client=>{this.race.mount(client.sessionId);});
  this.onMessage('start',client=>{this.race.start(client.sessionId);});
  this.onMessage('leaderboard',client=>client.send('leaderboard',kartBoards(course.id)));
  this.setSimulationInterval(dt=>{
   const finishes=this.race.tick(dt);
   if(finishes?.length){const now=new Date();
    recordKartScores(course.id,finishes.map(({name,seconds})=>({name,seconds,finishedAt:+now})),now);
    this.broadcast('leaderboard',kartBoards(course.id,now));
   }
   this.broadcast('race',this.race.snapshot());
  },50);
 }
 onAuth(_client:Client, options:{name?:unknown}){
  const name=validateDisplayName(options?.name);
  if(!name.ok)throw new ServerError(400,name.error);
  return name.value;
 }
 onJoin(client:Client,_options?:unknown,name?:string){
  if(!name)throw new ServerError(500,'Missing driver.');
  this.race.join(client.sessionId,name);
  client.send('leaderboard',kartBoards(this.race.course.id));
 }
 onLeave(client:Client){this.race.leave(client.sessionId);}
}
