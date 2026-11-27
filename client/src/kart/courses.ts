import { boostTiles, insideRoad } from './rules';

export type Point = Readonly<{x: number; y: number}>;
type Gate = Readonly<Point & { direction: 'east' | 'south' | 'west' | 'north' }>;
type Boost = Readonly<Point & { w: number; h: number; angle: number }>;
export type Course = Readonly<{
 id: 'harbor' | 'castle' | 'seaside'; name: string; theme: string; accent: string;
 line: Point[]; halfWidth: number; grid: Point; gates: Gate[]; boosts: readonly Boost[];
 cones: Point[]; approach: Point[]; spectators: Point[]; stand: Point; barriers: Point[]; podium: Point;
}>;

const p = (x: number, y: number): Point => ({x,y});
export const courses: Course[] = [
 {id:'harbor',name:'Harbor Loop',theme:'01 · HARBOR',accent:'#dfff78',line:[],halfWidth:25,grid:p(324,341),
  gates:[{x:216,y:341,direction:'west'},{x:80,y:201,direction:'north'},{x:195,y:61,direction:'east'},{x:453,y:61,direction:'east'},{x:560,y:204,direction:'south'},{x:447,y:341,direction:'west'},{x:302,y:341,direction:'west'}],
  boosts:boostTiles,cones:[p(387,60),p(558,269),p(452,325),p(194,351),p(91,133)],
  approach:[p(324,389),p(324,341)],spectators:[p(324,341),p(324,302),p(212,302),p(212,165),p(310,165)],stand:p(310,142),podium:p(438,166),barriers:[p(149,217),p(178,251),p(238,207),p(238,272),p(444,205),p(454,267),p(481,231),p(477,115)]},
 {id:'castle',name:'Ember Keep',theme:'02 · CASTLE',accent:'#ffac72',halfWidth:24,
  line:[p(94,119),p(140,70),p(487,70),p(557,120),p(557,223),p(491,259),p(518,303),p(466,337),p(387,318),p(330,350),p(168,350),p(92,283),p(92,190),p(145,153)],
  grid:p(284,350),gates:[{x:92,y:249,direction:'north'},{x:126,y:156,direction:'north'},{x:310,y:70,direction:'east'},{x:557,y:168,direction:'south'},{x:507,y:287,direction:'south'},{x:458,y:335,direction:'west'},{x:261,y:350,direction:'west'}],
  boosts:[{x:447,y:70,w:30,h:24,angle:0},{x:235,y:350,w:34,h:22,angle:Math.PI}],
  cones:[p(385,81),p(547,208),p(422,335),p(301,337),p(104,235)],
  approach:[p(284,389),p(284,350)],spectators:[p(284,350),p(284,310),p(190,310),p(190,174),p(300,174)],stand:p(300,151),podium:p(405,131),barriers:[p(212,210),p(212,251),p(423,272),p(467,156),p(518,171),p(374,291)]},
 {id:'seaside',name:'Seaside Sprint',theme:'03 · BEACH',accent:'#7aefe5',halfWidth:23,
  line:[p(102,115),p(155,66),p(466,66),p(537,107),p(570,172),p(531,234),p(553,291),p(497,341),p(373,341),p(323,301),p(218,301),p(159,341),p(106,341),p(67,288),p(67,169)],
  grid:p(452,341),gates:[{x:273,y:301,direction:'west'},{x:67,y:227,direction:'north'},{x:287,y:66,direction:'east'},{x:507,y:90,direction:'east'},{x:558,y:192,direction:'south'},{x:544,y:268,direction:'south'},{x:424,y:341,direction:'west'}],
  boosts:[{x:428,y:66,w:30,h:22,angle:0},{x:394,y:341,w:30,h:22,angle:Math.PI}],
  cones:[p(357,75),p(557,157),p(474,333),p(255,309),p(76,248)],
  approach:[p(452,389),p(452,341)],spectators:[p(452,341),p(452,303),p(465,303),p(465,166),p(292,166)],stand:p(292,143),podium:p(406,122),barriers:[p(155,205),p(201,241),p(247,195),p(366,256),p(417,218),p(496,218),p(504,263),p(135,296)]},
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
export type Surface = 'asphalt' | 'grass' | 'ash' | 'sand' | 'blocked';
export const surfacePace: Record<Surface, number> = {asphalt:1,grass:.46,ash:.55,sand:.36,blocked:0};
export function isWater(course:Course,x:number,y:number) {
 if(course.id==='harbor')return x>=590||y>=380||(x-342)**2/96**2+(y-250)**2/43**2<=1;
 if(course.id==='castle')return x>584||x<56||y<32||y>376||((x-445)**2/7600+(y-215)**2/3400<1);
 return x>590-((y/42|0)%3)*5||y>370+((x/38|0)%3)*4||x<43;
}
export function drivingSurface(course:Course,x:number,y:number): Surface {
 if(x<13||x>627||y<22||y>378||
    [...course.cones,...course.barriers].some(p=>(x-p.x)**2+(y-p.y)**2<10**2))return 'blocked';
 if(isRoad(course,x,y,-3))return 'asphalt';
 if(isWater(course,x,y)|| (course.id==='castle'&&x>221&&x<417&&y>194&&y<278))return 'blocked';
 return course.id==='harbor'?'grass':course.id==='castle'?'ash':'sand';
}
export function spectatorRoute(course: Course) {
 return course.spectators;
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
 const cross=horizontal?{x:axis,y:g.y+transverse}:{x:g.x+transverse,y:axis};
 if(Math.abs(transverse)>course.halfWidth+2||!isRoad(course,cross.x,cross.y,-3))return {next:i,lap:false};
 return {next:(i+1)%course.gates.length,lap:i===course.gates.length-1};
}
