import { describe, expect, it } from 'vitest';
import { courses, drivingSurface, isRoad, isWater, stepKartJump } from '../src/kart/courses';

const course=courses.find(x=>x.id==='seaside')!;

describe.each(course.ramps!)('Seaside jump from $takeoff.x', ramp=>{
 const {x,y}=ramp.takeoff;
 const mid=(x+ramp.landingX)/2;
 it('interrupts asphalt with a water gap while keeping both ramps driveable',()=>{
  expect(isRoad(course,mid,y)).toBe(false);
  expect(isWater(course,mid,y)).toBe(true);
  expect(drivingSurface(course,mid,y)).toBe('blocked');
  expect(drivingSurface(course,x,y)).toBe('asphalt');
  expect(drivingSurface(course,ramp.landingX,y)).toBe('asphalt');
 });
 it('launches westbound only inside the marked opening, then lands without steering',()=>{
  expect(stepKartJump(course,undefined,{x:x-1,y},1,0,.035,151)).toBeUndefined();
  expect(stepKartJump(course,undefined,{x:x+1,y:y+ramp.halfWidth+1},-1,0,.035,151)).toBeUndefined();
  const first=stepKartJump(course,undefined,{x:x+1,y},-1,0,.035,151)!;
  expect(first.flight).toBeDefined();
  expect(first.lift).toBeGreaterThan(0);
  const midflight=stepKartJump(course,first.flight,first,0,0,.05,0)!;
  expect(midflight.lift).toBeGreaterThan(first.lift);
  expect(isWater(course,midflight.x,midflight.y)).toBe(true);
  const landing=stepKartJump(course,midflight.flight,midflight,1,1,.2,0);
  expect(landing).toEqual({x:ramp.landingX,y,flight:undefined,lift:0});
 });
});
