import {paintEmberKeep,paintHarbor} from './emberHarborArt';
import {isRoad,isWater,segmentDistanceSquared,type Course} from './courses';

export function box(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,color:string) {
 ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
}
export function label(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,color='#fff4e3',size=9,align:CanvasTextAlign='left') {
 ctx.font='700 '+size+'px ui-monospace,monospace';ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(text,Math.round(x),Math.round(y));
}
const random=(x:number,y:number)=>((Math.imul(x+321,73856093)^Math.imul(y+417,19349663))>>>0)%100;
const theme = {
 harbor:{base:['#275044','#2d5645','#315a48','#2a5344'],road:['#555364','#595668','#514e60'],water:['#1d5669','#1c596d','#206076'],curb:'#e26b5c',path:'#baa687',shade:'#4e6152',stand:'#596f80'},
 castle:{base:['#3a2c3a','#46303b','#4a3039','#392a35'],road:['#585061','#5c5161','#504859'],water:['#982d26','#c53b25','#d24629'],curb:'#f58948',path:'#adaa98',shade:'#574655',stand:'#604d65'},
 seaside:{base:['#e3b766','#e7bf72','#eec984','#e7bf75'],road:['#55596e','#595d72','#50566b'],water:['#167787','#197c8d','#1a8192'],curb:'#f68459',path:'#f5d9a7',shade:'#a18359',stand:'#52839a'},
};
function plant(b:CanvasRenderingContext2D,x:number,y:number,palm:boolean) {
 box(b,x-7,y+5,17,5,'#0003');box(b,x-1,y-2,4,13,'#906146');
 if(palm){
  const sweep=(x%3)-1;
  box(b,x+1,y-1,2,10,'#c49056');box(b,x-1,y-6,3,6,'#ac7549');
  box(b,x-11+sweep,y-12,23,4,'#176951');box(b,x-15+sweep,y-9,12,3,'#227752');box(b,x+5+sweep,y-8,12,3,'#227752');
  box(b,x-13+sweep,y-11,10,2,'#47aa6a');box(b,x+6+sweep,y-10,9,2,'#43a965');
  box(b,x-5+sweep,y-16,14,4,'#287d54');box(b,x-3+sweep,y-17,9,3,'#5fba6c');
  box(b,x-7,y-7,6,4,'#399f65');box(b,x+2,y-6,7,3,'#399f65');box(b,x+1,y-7,3,3,'#6f503c');
 } else {
  box(b,x-9,y-6,19,12,'#226d56');box(b,x-6,y-11,13,17,'#297b5b');box(b,x-6,y-9,5,9,'#52a467');box(b,x+4,y-4,5,7,'#1f654f');
 }
}
function tower(b:CanvasRenderingContext2D,x:number,y:number,tint:string) {
 box(b,x-12,y-12,26,27,'#241f2d');box(b,x-10,y-11,20,23,'#655a70');box(b,x-9,y-12,19,3,'#8e8095');box(b,x-6,y-5,12,11,'#79667e');
 for(let i=-9;i<9;i+=7)box(b,x+i,y-16,5,5,'#897491');
 box(b,x-2,y-4,4,7,tint);box(b,x+7,y+4,3,8,'#4b4054');
}
function badge(b:CanvasRenderingContext2D,text:string,x:number,y:number,color:string) {
 box(b,x-Math.round(text.length*2.8)-4,y-10,Math.round(text.length*5.6)+8,13,'#182431');label(b,text,x,y,color,8,'center');
}
export function paintCourse(b:CanvasRenderingContext2D,course:Course) {
 const t=theme[course.id];const accent=course.accent;
 b.imageSmoothingEnabled=false;
 for(let y=0;y<400;y+=4)for(let x=0;x<640;x+=4){
  const r=random(x,y),wet=isWater(course,x,y),road=isRoad(course,x,y),edge=!road&&isRoad(course,x,y,5);
  const colors=road?t.road:wet?t.water:t.base;
  box(b,x,y,4,4,edge?((Math.floor((x+y)/10)%2)?t.curb:'#f4ddbb'):colors[r%colors.length]);
  if(!road&&!edge&&wet&&r<11)box(b,x,y+2,5,1,course.id==='castle'?'#ed8050':'#6db8ae');
  if(course.id==='seaside'&&wet){
   const touchesLand=(d:number)=>!isWater(course,x+d,y)||!isWater(course,x-d,y)||!isWater(course,x,y+d)||!isWater(course,x,y-d);
   if(touchesLand(13))box(b,x,y,4,4,touchesLand(5)?(r<28?'#c8f6d7':'#55cbc1'):'#28a0a4');
   else if(r<9)box(b,x,y+2,6,1,r<4?'#87d5ca':'#4cb7b9');
  }
 }
 // Keep the entrance-to-grid approach clear.
 const safeProp=(x:number,y:number)=>!isRoad(course,x,y,15)&&!isWater(course,x,y)&&
   !course.approach.slice(1).some((p,i)=>{
    const a=course.approach[i];return x>=Math.min(a.x,p.x)-20&&x<=Math.max(a.x,p.x)+20&&y>=Math.min(a.y,p.y)-20&&y<=Math.max(a.y,p.y)+20;
   });
 for(let i=0;i<84;i++){
  const x=26+(random(i,11)*47)%590,y=24+(random(i,19)*37)%346;
  if(!safeProp(x,y)||x>233&&x<409&&y>106&&y<286)continue;
  if(course.id==='castle'){box(b,x-3,y-4,9,7,'#655368');box(b,x-3,y-5,6,2,'#8c6e76');}
  else {box(b,x,y,3,1,course.id==='harbor'?'#407756':'#c98f58');box(b,x+2,y-2,1,2,course.id==='harbor'?'#63a86d':'#e0c286');}
 }
 if(course.id==='harbor'){
  paintHarbor(b);
 } else if(course.id==='castle'){
  paintEmberKeep(b,course);
  for(const [x,y] of [[234,205],[404,205],[234,266],[404,266]])tower(b,x,y,'#ffad66');
  box(b,238,208,162,54,'#453a4d');box(b,240,214,158,44,'#594a61');
  for(let x=248;x<=390;x+=14){box(b,x,208,8,4,'#8d758a');box(b,x,257,8,3,'#8d758a');}
 } else {
  for(const [x,y] of [[215,222],[248,198],[394,206],[436,236]]){
   box(b,x-10,y+8,22,3,'#8d7958');box(b,x,y-1,2,11,'#f0deb7');box(b,x-10,y-6,22,6,'#eb795b');box(b,x-6,y-10,14,4,'#fcebcc');box(b,x-2,y-10,5,10,'#f5a269');
  }
  // Tiny, unreachable islands and reefs contrast with the busy palm-lined beach.
  for(const [x,y] of [[290,213],[613,249],[23,280]])plant(b,x,y,true);
  for(const [x,y] of [[19,212],[618,171],[575,373],[397,378],[119,383],[25,333]]){
   box(b,x-4,y,9,2,'#49adb4');box(b,x-2,y-2,3,2,'#8ad4c7');box(b,x+3,y+3,3,1,'#48a7b3');
  }
  for(const [x,y] of [[610,145],[605,265],[47,116]]){
   box(b,x-1,y+7,24,3,'#d4eee4');box(b,x,y+2,19,5,'#3f515f');box(b,x+3,y-2,13,4,'#f5e4c0');box(b,x+9,y-12,2,10,'#e7765d');
  }
 }
 const stand=course.stand;
 const path=course.approach;
 for(let y=0;y<400;y+=2)for(let x=0;x<640;x+=2){
  let dist=Infinity, vertical=false;
  for(let i=1;i<path.length;i++){
   const a=path[i-1],end=path[i],d=segmentDistanceSquared(x+1,y+1,a,end);
   if(d<dist){dist=d;vertical=Math.abs(a.y-end.y)>Math.abs(a.x-end.x);}
  }
  if(dist>13**2)continue;
  if(isRoad(course,x+1,y+1)){
   const stripe=((vertical?y:x)%12)<4;
   if(stripe&&dist<8**2)box(b,x,y,2,2,'#e8d9ba');
   continue;
  }
  const bridge=isWater(course,x,y);
  box(b,x,y,2,2,dist>10**2?t.shade:bridge?(y%6===0?'#806248':'#aa8d66'):t.path);
  if(!bridge&&dist<=2&&((vertical?y:x)%12)===0)box(b,x,y,2,2,'#fff1cf');
 }
 for(const p of course.barriers){
  if(course.id==='castle'){box(b,p.x-10,p.y+4,21,5,'#372b3c');box(b,p.x-8,p.y-5,17,11,'#7d6c83');box(b,p.x-4,p.y-8,10,5,'#ae8894');}
  else plant(b,p.x,p.y,course.id==='seaside');
 }
  const entrance=course.approach[0];
 box(b,entrance.x-18,entrance.y-9,36,5,'#192832');box(b,entrance.x-17,entrance.y-6,4,15,accent);box(b,entrance.x+13,entrance.y-6,4,15,accent);
 badge(b,'ENTRY',entrance.x,entrance.y-12,accent);
 box(b,stand.x-78,stand.y-10,156,29,'#27303c');
 for(let row=0;row<3;row++){
  box(b,stand.x-74,stand.y-7+8*row,148,5,t.stand);
  box(b,stand.x-74,stand.y-8+8*row,148,1,'#efe1ca');

 }
 badge(b,'GRANDSTAND',stand.x,stand.y-14,accent);
 const last=course.gates[course.gates.length-1];
 for(let y=-course.halfWidth+2;y<course.halfWidth-2;y+=5)for(let x=0;x<2;x++)
   box(b,last.x-5+x*5,last.y+y,5,Math.min(5,course.halfWidth-2-y),(Math.floor((y+course.halfWidth-2)/5)+x)%2?'#fcf3db':'#273342');
 box(b,course.grid.x-9,course.grid.y+11,18,2,accent);box(b,course.grid.x-10,course.grid.y-11,2,24,accent);
 badge(b,'GRID / START',last.x,last.y-course.halfWidth-3,accent);
 for(const o of course.boosts){
  b.save();b.translate(o.x,o.y);if(o.angle!==0)b.scale(-1,1);
  box(b,-o.w/2,-o.h/2,o.w,o.h,'#25585a');box(b,-o.w/2,-o.h/2,2,o.h,'#7cdbca');
  for(const shift of [-9,0,9])for(let i=0;i<5;i++){
    box(b,shift+i,-5+i,2,2,'#adffe1');box(b,shift+i,4-i,2,2,'#adffe1');
  } b.restore();
 }
 for(const {takeoff,landingX,halfWidth} of course.ramps??[]){
  const top=takeoff.y-halfWidth,height=halfWidth*2;
  box(b,takeoff.x-4,top,13,height,'#64455c');
  box(b,takeoff.x-3,top+2,11,height-4,'#f09a59');
  box(b,takeoff.x-3,top+2,3,height-4,'#ffdf86');
  for(let dy=-6;dy<=6;dy++){
   box(b,takeoff.x+1+Math.floor(Math.abs(dy)/2),takeoff.y+dy,3,1,'#7d3f4f');
  }
  box(b,landingX-7,top+2,11,height-4,'#226f75');
  box(b,landingX+2,top+2,2,height-4,'#9bffe5');
  badge(b,'JUMP',takeoff.x-2,takeoff.y-37,'#ffda88');
 }
 for(const o of course.cones){
  box(b,o.x-5,o.y+3,12,4,'#342a40');box(b,o.x-4,o.y-2,8,7,'#e96d4c');box(b,o.x-2,o.y-5,4,4,'#ff9953');box(b,o.x-3,o.y,6,2,'#ffe0ae');
 }
 const pod=course.podium;
 box(b,pod.x-32,pod.y-16,64,30,'#1f303a');box(b,pod.x-28,pod.y-12,56,22,'#344451');
 box(b,pod.x-9,pod.y-8,18,17,accent);box(b,pod.x-27,pod.y-2,17,11,'#91a4b4');box(b,pod.x+10,pod.y+1,17,8,'#ae8b64');
 label(b,'1',pod.x,pod.y+5,'#1b2931',9,'center');label(b,'2',pod.x-18,pod.y+6,'#182431',8,'center');label(b,'3',pod.x+18,pod.y+8,'#182431',8,'center');
 badge(b,'PODIUM',pod.x,pod.y-18,accent);
 const y=course.id==='castle'?238:246;
 box(b,243,y-22,154,48,'#182b35');box(b,247,y-18,146,40,'#253c44');box(b,247,y+20,146,2,accent);
 label(b,course.theme,320,y-4,'#bfccc7',7,'center');
 label(b,course.name.toUpperCase(),320,y+13,accent,13,'center');
}
