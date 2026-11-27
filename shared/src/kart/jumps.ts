import type { Course, KartRamp, Point } from './courses';

export type KartFlight = Readonly<{ramp: KartRamp; y: number; speed: number}>;
type JumpStep = Point & { flight: KartFlight | undefined; lift: number };

/** Both solo and multiplayer use the same ramp trigger and flight arc. */
export function stepKartJump(
 course: Course, flight: KartFlight | undefined, from: Point,
 dx: number, dy: number, dt: number, speed: number,
): JumpStep | undefined {
 let nextX = from.x;
 if(!flight){
  if(dx>=0 || speed<=0 || dt<=0)return;
  const nextGroundX = from.x + dx*dt*speed;
  for(const ramp of course.ramps??[]){
   const {takeoff}=ramp;
   if(from.x<takeoff.x || nextGroundX>takeoff.x)continue;
   const timeToLip=(takeoff.x-from.x)/(dx*speed);
   const y=from.y+dy*timeToLip*speed;
   if(Math.abs(y-takeoff.y)>ramp.halfWidth)continue;
   flight={ramp,y,speed:Math.max(185,speed)};
   nextX=takeoff.x-flight.speed*(dt-timeToLip);
   break;
  }
  if(!flight)return;
 }else{
  nextX-=flight.speed*dt;
 }
 const {ramp,y}=flight;
 if(nextX<=ramp.landingX)return {x:ramp.landingX,y,flight:undefined,lift:0};
 const progress=(ramp.takeoff.x-nextX)/(ramp.takeoff.x-ramp.landingX);
 return {x:nextX,y,flight,lift:Math.round(14*Math.sin(Math.PI*progress))};
}
