type Point={x:number;y:number};
export type RaceGate=0|1|2|3;
export function insideRoad(x:number,y:number,pad=0){
 const a=Math.abs(x-320)-(240-63),b=Math.abs(y-201)-(140-63);
 return Math.abs(Math.hypot(Math.max(0,a),Math.max(0,b))+Math.min(0,Math.max(a,b))-63)<=25+pad;
}
/** Order: east heading south, south heading west, west heading north, start heading east. */
export function advanceGate(next:RaceGate, a:Point, b:Point):{next:RaceGate;lap:boolean}{
 const gate=next===0?a.y<200&&b.y>=200&&b.x>520:
   next===1?a.x>320&&b.x<=320&&b.y>310:
   next===2?a.y>200&&b.y<=200&&b.x<120:
   a.x<322&&b.x>=322&&b.y<95;
 return !gate?{next,lap:false}:{next:((next+1)%4) as RaceGate,lap:next===3};
}
