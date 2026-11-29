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

 it('preserves held input across mount, countdown, and rematch for input-on-change clients', () => {
  let now = 10000;
  const race = new KartRace(courses[0], () => now);
  race.join('a', 'Ada');
  race.join('b', 'Bert');

  race.input('a', { up: true });
  race.input('b', { up: true });
  for (let i = 0; i < 10; i++) {
   now += 50;
   race.tick(50);
  }
  expect(race.mount('a')).toBe(true);
  expect(race.mount('b')).toBe(true);

  // Driver holds right during countdown without re-sending input after GO.
  race.input('a', { right: true });
  expect(race.start('a')).toBe(true);
  const startX = race.snapshot().drivers.find((d) => d.id === 'a')!.x;

  now += 3000;
  race.tick(50);
  expect(race.snapshot().phase).toBe('race');
  const afterGoX = race.snapshot().drivers.find((d) => d.id === 'a')!.x;
  expect(afterGoX).toBeGreaterThan(startX);
 });
});

const racingLines={
 harbor:[[443,341],[503,340],[526,328],[546,306],[542,283],[547,256],[560,222],[560,135],[557,105],[543,83],[522,68],[484,61],[430,61],[412,45],[370,45],[350,61],[175,61],[133,65],[105,77],[86,100],[74,128],[81,159],[80,218],[84,278],[92,305],[108,330],[128,337],[154,339],[203,337],[222,341],[356,341]],
 castle:[[313,350],[332,350],[385,321],[393,319],[440,317],[449,332],[466,337],[516,303],[506,288],[488,258],[500,252],[553,224],[561,212],[559,178],[557,120],[522,96],[487,70],[447,70],[416,64],[376,63],[140,70],[96,118],[109,130],[133,149],[133,158],[123,169],[94,191],[92,207],[92,280],[124,311],[166,350],[214,350],[247,350],[319,350]],
 seaside:[[497,350],[553,291],[544,273],[531,234],[562,188],[575,166],[575,145],[566,132],[549,130],[538,109],[466,66],[428,66],[155,66],[102,115],[67,169],[58,234],[66,266],[67,288],[109,341],[159,341],[218,301],[234,290],[285,291],[323,301],[370,339],[396,342],[442,351],[492,351]],
} as const;

it.each(courses)('two complete valid rounds on $name',course=>{
 let now=10000;const race=new KartRace(course,()=>now);
 race.join('a','Ada');race.join('b','Bert');
 const current=()=>race.snapshot().drivers.find(x=>x.id==='a')!;
 const jumped=new Set<number>();
 const step=(input:object)=>{
  now+=17;race.input('a',input);race.input('b',input);race.tick(17);
  const p=current();
  if(p.lift>0)for(const ramp of course.ramps??[]){
   if(p.x>ramp.landingX&&p.x<ramp.takeoff.x)jumped.add(ramp.takeoff.x);
  }
 };
 function steer(tx:number,ty:number){
  for(let n=0;n<210;n++){
   const {x,y,finished}=current();if(finished||Math.hypot(tx-x,ty-y)<4)return;
   step({up:ty-y<-2,down:ty-y>2,left:tx-x<-2,right:tx-x>2});
  }
  throw new Error('missed '+tx+','+ty+' '+JSON.stringify(current()));
 }
 steer(course.grid.x,course.grid.y+10);
 expect(race.mount('a')).toBe(true);expect(race.mount('b')).toBe(true);
 expect(race.snapshot().drivers.every(p=>p.angle===0)).toBe(true);
 expect(race.start('a')).toBe(true);now+=3000;race.tick(17);
 for(let lap=1;lap<=2;lap++){
  for(const [x,y] of racingLines[course.id])steer(x,y);
  expect(current().lap).toBe(lap);
  expect(jumped.size).toBe(course.ramps?.length??0);
  jumped.clear();
 }
 expect(current().finished).toBe(true);
 expect(current().finishSeconds).toBeGreaterThan(0);
});
