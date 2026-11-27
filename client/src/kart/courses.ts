import { boostTiles, insideRoad } from './rules';

export type Point = Readonly<{x: number; y: number}>;
type Gate = Readonly<Point & { direction: 'east' | 'south' | 'west' | 'north' }>;
type Boost = Readonly<Point & { w: number; h: number; angle: number }>;
export type Course = Readonly<{
 id: 'harbor' | 'castle' | 'seaside'; name: string; theme: string; accent: string;
 line: Point[]; halfWidth: number; grid: Point; gates: Gate[]; boosts: readonly Boost[];
 cones: Point[]; approach: Point[]; stand: Point;
}>;

const p = (x: number, y: number): Point => ({x,y});
export const courses: Course[] = [
 {id:'harbor',name:'Harbor Loop',theme:'01 · HARBOR',accent:'#dfff78',line:[],halfWidth:25,grid:p(304,61),
  gates:[{x:560,y:201,direction:'south'},{x:320,y:341,direction:'west'},{x:80,y:201,direction:'north'},{x:322,y:61,direction:'east'}],
  boosts:boostTiles,cones:[p(387,60),p(558,269),p(452,325),p(194,351),p(91,133)],
  approach:[p(120,378),p(120,293),p(151,293),p(151,103),p(304,103),p(304,61)],stand:p(310,142)},
 {id:'castle',name:'Ember Keep',theme:'02 · CASTLE',accent:'#ffac72',halfWidth:24,
  line:[p(94,119),p(140,70),p(487,70),p(557,120),p(557,243),p(488,313),p(375,313),p(330,350),p(168,350),p(92,283),p(92,190),p(145,153)],
  grid:p(295,70),gates:[{x:557,y:171,direction:'south'},{x:248,y:350,direction:'west'},{x:92,y:249,direction:'north'},{x:318,y:70,direction:'east'}],
  boosts:[{x:447,y:70,w:30,h:24,angle:0},{x:235,y:350,w:34,h:22,angle:Math.PI}],
  cones:[p(385,81),p(547,208),p(421,303),p(287,358),p(104,235)],
  approach:[p(163,389),p(163,302),p(183,302),p(183,111),p(295,111),p(295,70)],stand:p(300,151)},
 {id:'seaside',name:'Seaside Sprint',theme:'03 · BEACH',accent:'#7aefe5',halfWidth:23,
  line:[p(102,115),p(155,66),p(466,66),p(537,107),p(570,172),p(531,234),p(553,291),p(497,341),p(373,341),p(323,301),p(218,301),p(159,341),p(106,341),p(67,288),p(67,169)],
  grid:p(275,66),gates:[{x:561,y:187,direction:'south'},{x:430,y:341,direction:'west'},{x:67,y:227,direction:'north'},{x:298,y:66,direction:'east'}],
  boosts:[{x:428,y:66,w:30,h:22,angle:0},{x:446,y:341,w:34,h:22,angle:Math.PI}],
  cones:[p(357,75),p(557,157),p(474,333),p(255,309),p(76,248)],
  approach:[p(112,389),p(112,285),p(154,285),p(154,110),p(275,110),p(275,66)],stand:p(292,143)},
];

export function segmentDistanceSquared(x: number,y: number,a: Point,b: Point) {
 const dx=b.x-a.x,dy=b.y-a.y;
 const k=Math.min(1,Math.max(0,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy || 1)));
 return (x-a.x-dx*k)**2+(y-a.y-dy*k)**2;
}
export function isRoad(course: Course,x:number,y:number,pad=0) {
 if(!course.line.length)return insideRoad(x,y,pad);
 return course.line.some((a,i)=>segmentDistanceSquared(x,y,a,course.line[(i+1)%course.line.length])<=(course.halfWidth+pad)**2);
}
export function spectatorRoute(course: Course) {
 const a=course.approach[course.approach.length-2], {x,y}=course.stand;
 return [a,p(x-91,a.y),p(x-91,y+23),p(x,y+23)];
}
export function isWalkway(course: Course,x:number,y:number) {
 return [course.approach,spectatorRoute(course)].some(route=>route.slice(1).some((b,i)=>segmentDistanceSquared(x,y,route[i],b)<=13**2));
}
export function atGrid(course: Course,x:number,y:number) {
 return Math.hypot(x-course.grid.x,y-course.grid.y)<=18;
}
export function nextRaceGate(course: Course,i:number,a:Point,b:Point) {
 const g=course.gates[i],horizontal=g.direction==='east'||g.direction==='west';
 const dir=g.direction==='east'||g.direction==='south'?1:-1;
 const start=horizontal?a.x:a.y, end=horizontal?b.x:b.y, axis=horizontal?g.x:g.y;
 if((start-axis)*dir>=0 || (end-axis)*dir<0)return {next:i,lap:false};
 const t=(axis-start)/(end-start);
 const transverse=horizontal?a.y+(b.y-a.y)*t-g.y:a.x+(b.x-a.x)*t-g.x;
 if(Math.abs(transverse)>course.halfWidth+2)return {next:i,lap:false};
 return {next:(i+1)%course.gates.length,lap:i===course.gates.length-1};
}
