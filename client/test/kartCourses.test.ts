import {describe, expect, it} from 'vitest';
import {atGrid,courses,drivingSurface,isRoad,isWalkway,nextRaceGate,surfacePace} from '../src/kart/courses';

describe.each(courses)('$name', course => {
  it('keeps the whole boost inside driveable asphalt', () => {
    for (const b of course.boosts)
      for (let dx=-b.w/2;dx<=b.w/2;dx++)
        for (let dy=-b.h/2;dy<=b.h/2;dy++)
          expect(isRoad(course,b.x+dx,b.y+dy,-6)).toBe(true);
  });
  it('connects only the entry and grid; the grandstand has no walkway', () => {
    const path=course.approach;
    for(let i=1;i<path.length;i++)
      for(let t=0;t<=1;t+=.05)
        expect(isWalkway(course,path[i-1].x+(path[i].x-path[i-1].x)*t,path[i-1].y+(path[i].y-path[i-1].y)*t)).toBe(true);
    expect(isWalkway(course,course.stand.x,course.stand.y+23)).toBe(false);
    expect(isWalkway(course,course.grid.x,course.grid.y-35)).toBe(false);
    expect(atGrid(course,course.approach[0].x,course.approach[0].y)).toBe(false);
    expect(atGrid(course,course.grid.x,course.grid.y)).toBe(true);
    expect(isRoad(course,course.grid.x,course.grid.y,-5)).toBe(true);
    const start=course.gates[course.gates.length-1];
    expect(start.y).toBeGreaterThan(300);
    expect(start.direction).toBe('east');
    for(const b of course.boosts)expect(b.angle).toBe(b.y>200?0:Math.PI);
    expect(course.grid.x).toBeLessThan(start.x);
    expect(course.approach[0].y).toBeGreaterThan(start.y);
  });
  it('only accepts gates in order, crossed in the correct direction', () => {
    let next=0;
    for(const [i,g] of course.gates.entries()){
      const dx=g.direction==='east'?4:g.direction==='west'?-4:0;
      const dy=g.direction==='south'?4:g.direction==='north'?-4:0;
      const a={x:g.x-dx,y:g.y-dy}, b={x:g.x+dx,y:g.y+dy};
      expect(isRoad(course,g.x,g.y,-5)).toBe(true);
      expect(nextRaceGate(course,next,b,a)).toEqual({next,lap:false});
      const step=nextRaceGate(course,next,a,b);
      expect(step.lap).toBe(i===course.gates.length-1);
      next=step.next;
    }
    expect(next).toBe(0);
    const finish=course.gates[course.gates.length-1];
    expect(nextRaceGate(course,0,{x:finish.x-3,y:finish.y},{x:finish.x+3,y:finish.y})).toEqual({next:0,lap:false});
  });
  it('blocks obstacles and slows non-road surfaces',()=>{
    expect(drivingSurface(course,course.grid.x,course.grid.y)).toBe('asphalt');
    expect(drivingSurface(course,course.stand.x,course.stand.y)).toBe('blocked');
    for(const tree of course.barriers)expect(drivingSurface(course,tree.x,tree.y)).toBe('blocked');
    expect(surfacePace.grass).toBeLessThan(surfacePace.asphalt);
    expect(surfacePace.ash).toBeLessThan(surfacePace.asphalt);
    expect(surfacePace.sand).toBeLessThan(surfacePace.asphalt);
    if(course.id==='harbor')expect(drivingSurface(course,342,250)).toBe('blocked');
  });
});
