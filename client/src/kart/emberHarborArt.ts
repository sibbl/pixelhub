import {isRoad,isWater,type Course} from './courses';

function pixel(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,color:string){
 ctx.fillStyle=color;
 ctx.fillRect(Math.round(x),Math.round(y),w,h);
}

const braziers=[{x:174,y:113},{x:234,y:193},{x:404,y:193},{x:234,y:277},{x:407,y:277},{x:515,y:193},{x:119,y:266}];
const beacons=[{x:604,y:176},{x:628,y:236},{x:280,y:251},{x:398,y:275}];
const lavaPools=[{x:445,y:215,rx:80,ry:53},{x:26,y:196,rx:23,ry:134},{x:611,y:205,rx:24,ry:131},{x:346,y:17,rx:213,ry:13}];

function flame(ctx:CanvasRenderingContext2D,x:number,y:number,frame:number){
 const flicker=[0,3,1,4][frame%4], lean=frame%3-1;
 pixel(ctx,x-6,y-5,13,6,'#ef4f31');
 pixel(ctx,x-4,y-11-flicker,9,9+flicker,'#ef4f31');
 pixel(ctx,x-1+lean,y-15-flicker,4,8,'#ef4f31');
 pixel(ctx,x-4,y-6,9,6,'#ff9b3f');
 pixel(ctx,x-2+lean,y-9-flicker,5,8+flicker,'#ffad48');
 pixel(ctx,x-1,y-4,3,4,'#fff0a0');
 pixel(ctx,x+lean*4,y-16-flicker,2,2,'#ffd177');
}

export function paintEmberKeep(ctx:CanvasRenderingContext2D,course:Course){
 // Stepped basalt borders and orange channels only in already blocked lava.
 for(let y=2;y<398;y+=4)for(let x=2;x<638;x+=4){
  if(!isWater(course,x,y)||isRoad(course,x,y,9))continue;
  const d=(x*3+y*7+Math.floor(y/16)*11)%43;
  const shielded=!(isWater(course,x-8,y)&&isWater(course,x+8,y)&&isWater(course,x,y-8)&&isWater(course,x,y+8));
  if(shielded)pixel(ctx,x-2,y-2,4,4,d<23?'#582e30':'#81382e');
  else if(d<9)pixel(ctx,x-2,y-1,4,2,'#ec5732');
  else if(d<13)pixel(ctx,x-2,y-2,4,3,'#fe8740');
  else if(d<17)pixel(ctx,x-2,y-2,4,2,'#6a292e');
 }
 // Dark blocks keep the heated scenery separate from the driveable surface.
 for(const {x,y} of braziers){
  pixel(ctx,x-8,y+3,18,5,'#291c29');
  pixel(ctx,x-6,y,13,6,'#4a3543');
  pixel(ctx,x-8,y-3,17,5,'#66404b');
  pixel(ctx,x-6,y-3,13,2,'#a86b55');
 }
}

export function paintHarbor(ctx:CanvasRenderingContext2D){
 // The boathouse quay, pilings and container piles stay outside the race lane.
 pixel(ctx,596,105,44,138,'#263440');
 pixel(ctx,600,111,40,124,'#7b6053');
 for(let y=112;y<235;y+=6)pixel(ctx,600,y,40,2,'#aa8270');
 for(let y=116;y<238;y+=19){
  pixel(ctx,592,y,6,7,'#344756');
  pixel(ctx,594,y,4,3,'#658184');
  pixel(ctx,600,y,4,9,'#ceae81');
 }
 for(const [x,y,c,h] of [[606,116,'#af5845','#dd926f'],[606,144,'#46657e','#648fa7'],[615,186,'#557b68','#85a58d'],[606,213,'#b17b4e','#e1ad66']] as const){
  pixel(ctx,x+2,y+2,25,12,'#382e37');
  pixel(ctx,x,y,25,11,c);
  for(let dx=3;dx<23;dx+=4)pixel(ctx,x+dx,y+2,1,7,h);
 }
 // Two little docks frame the central lake, away from the entrance.
 for(const [x,y,w] of [[269,255,32],[378,279,34]] as const){
  pixel(ctx,x,y,w,10,'#203944');
  for(let i=0;i<w;i+=4)pixel(ctx,x+i,y,3,7,'#b78c63');
  pixel(ctx,x+4,y+6,3,6,'#453a3d');
  pixel(ctx,x+w-7,y+6,3,6,'#453a3d');
 }
 for(const {x,y} of beacons){
  pixel(ctx,x-2,y,5,8,'#283c48');
  pixel(ctx,x-3,y-2,7,4,'#465965');
 }
}

export function paintHarborEmberEffects(ctx:CanvasRenderingContext2D,course:Course,now:number){
 if(course.id==='castle'){
  const frame=Math.floor(now/115);
  for(const [i,{x,y}] of braziers.entries())flame(ctx,x,y,frame+i);
  for(const [i,{x,y,rx,ry}] of lavaPools.entries()){
   for(let j=0;j<14;j++){
    const px=x+((j*131+i*31)%181/90-1)*rx;
    const py=y+((j*97+i*43)%177/88-1)*ry;
    if(!isWater(course,px,py)||isRoad(course,px,py,12))continue;
    const age=(frame+j*7+i*3)%19;
    if(age<6){
     const pyShift=py-Math.floor(age/2);
     pixel(ctx,px,pyShift,age<3?3:2,1,age<3?'#ffcf67':'#ff8f44');
     if(age<3)pixel(ctx,px+1,pyShift-1,1,3,'#ff9b47');
    }
   }
  }
 }else if(course.id==='harbor'){
  const frame=Math.floor(now/180);
  for(const [i,{x,y}] of beacons.entries()){
   pixel(ctx,x-1,y-2,3,2,(frame+i*2)%8<4?'#ffd57b':'#bd7952');
   if((frame+i*2)%8<4)pixel(ctx,x,y-3,1,1,'#fff5af');
  }
  for(let i=0;i<10;i++){
   const x=270+(i*31)%148,y=232+(i*37)%53;
   if((x<243||x>=397||y>269)&&isWater(course,x,y)&&(frame+i*3)%9<4)pixel(ctx,x,y,4+(i%3),1,'#62a9ae');
  }
 }
}
