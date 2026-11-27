import {describe,it,expect} from 'vitest';
import {courses} from '@pixelhub/shared';
import {KartRace} from '../src/rooms/KartRace';

describe('authoritative kart race',()=>{
 it('requires two staged racers and the host; late arrivals are spectators',()=>{
  let now=10000;
  const race=new KartRace(courses[0],()=>now);
  race.join('a','Ada');race.join('b','Bert');
  expect(race.mount('a')).toBe(false);
  expect(race.start('a')).toBe(false);
  for(let i=0;i<8;i++){
   now+=50;
   race.input('a',{up:true,x:999,y:999});race.input('b',{up:true});
   race.tick(50);
  }
  expect(race.snapshot().drivers.every(p=>p.y<380&&p.x<600)).toBe(true);
  expect(race.mount('a')).toBe(true);
  expect(race.start('a')).toBe(false);
  expect(race.mount('b')).toBe(true);
  expect(race.start('b')).toBe(false);
  expect(race.start('a')).toBe(true);
  expect(race.snapshot().phase).toBe('countdown');
  now+=3000;race.tick(50);
  expect(race.snapshot().phase).toBe('race');
  race.join('c','Casey');
  expect(race.mount('c')).toBe(false);
  expect(race.snapshot().drivers.find(p=>p.id==='c')?.mounted).toBe(false);
  now+=120001;
  expect(race.tick(50)).toEqual([]);
  expect(race.snapshot().phase).toBe('podium');
  expect(race.start('a')).toBe(true);
 });
});

const racingLines={
 harbor:[[222,341],[203,337],[154,339],[128,337],[108,330],[92,305],[84,278],[80,218],[81,159],[74,128],[86,100],[105,77],[133,65],[175,61],[350,61],[370,45],[412,45],[430,61],[484,61],[522,68],[543,83],[557,105],[560,135],[560,222],[547,256],[542,283],[546,306],[526,328],[503,340],[443,341],[290,341]],
 castle:[[247,350],[214,350],[166,350],[124,311],[92,280],[92,207],[94,191],[123,169],[133,158],[133,149],[109,130],[96,118],[140,70],[376,63],[416,64],[447,70],[487,70],[522,96],[557,120],[559,178],[561,212],[553,224],[500,252],[488,258],[506,288],[516,303],[466,337],[449,332],[393,319],[385,321],[332,350],[313,350],[247,350]],
 seaside:[[396,342],[370,339],[323,301],[285,291],[234,290],[218,301],[159,341],[109,341],[67,288],[66,266],[58,234],[67,169],[102,115],[155,66],[329,54],[378,54],[428,66],[466,66],[538,109],[549,130],[562,145],[575,166],[562,188],[531,234],[544,273],[553,291],[497,341],[456,349],[409,341]],
} as const;

it.each(courses)('two complete valid rounds on $name',course=>{
 let now=10000;const race=new KartRace(course,()=>now);
 race.join('a','Ada');race.join('b','Bert');
 const current=()=>race.snapshot().drivers.find(x=>x.id==='a')!;
 const step=(input:object)=>{now+=17;race.input('a',input);race.input('b',input);race.tick(17);};
 function steer(tx:number,ty:number){
  for(let n=0;n<210;n++){
   const {x,y,finished}=current();if(finished||Math.hypot(tx-x,ty-y)<4)return;
   step({up:ty-y<-2,down:ty-y>2,left:tx-x<-2,right:tx-x>2});
  }
  throw new Error('missed '+tx+','+ty+' '+JSON.stringify(current()));
 }
 steer(course.grid.x,course.grid.y+10);
 expect(race.mount('a')).toBe(true);expect(race.mount('b')).toBe(true);
 expect(race.start('a')).toBe(true);now+=3000;race.tick(17);
 for(let lap=1;lap<=2;lap++){
  for(const [x,y] of racingLines[course.id])steer(x,y);
  expect(current().lap).toBe(lap);
 }
 expect(current().finished).toBe(true);
});
