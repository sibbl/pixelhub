import type { Score } from './scores';
export type KartPhase = 'lobby'|'countdown'|'race'|'podium';
export type RaceStanding = {id:string;name:string;seconds:number};
export type KartPlayer = {id:string;name:string;x:number;y:number;angle:number;boost:number;lift:number;lap:number;gate:number;mounted:boolean;finished:boolean;};
export type KartSnapshot = {phase:KartPhase;host:string;countdown:number;elapsed:number;drivers:KartPlayer[];podium:RaceStanding[];canStart:boolean;};
export type RankedKartScore = Score & {name:string};
export type KartBoards = Record<'week'|'month'|'year'|'all',RankedKartScore[]>;
