export const boostTiles = [
  {x:488,y:61,w:28,h:26,angle:Math.PI},
  {x:172,y:341,w:34,h:26,angle:0},
] as const;
export function insideRoad(x:number,y:number,pad=0){
 const a=Math.abs(x-320)-(240-63),b=Math.abs(y-201)-(140-63);
 return Math.abs(Math.hypot(Math.max(0,a),Math.max(0,b))+Math.min(0,Math.max(a,b))-63)<=25+pad;
}
