import {readFileSync,renameSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {compactScores,topScores,validScores,validateDisplayName,type Course,type KartBoards,type RankedKartScore} from '@pixelhub/shared';

const fields=['week','month','year','all'] as const;
const file=resolve(process.env.PIXELHUB_KART_SCORES_FILE??'.kart-scores.json');
const boards: Partial<Record<Course['id'],RankedKartScore[]>>={};
try{
 const parsed=JSON.parse(readFileSync(file,'utf8'));
 for(const id of ['harbor','castle','seaside'] as const){
  boards[id]=validScores(parsed?.[id]).filter((s):s is RankedKartScore=>
    'name' in s&&validateDisplayName(s.name).ok);
 }
}catch{/* First run, or unavailable data. */}

export function kartBoards(course:Course['id'],now=new Date()):KartBoards {
 const scores=boards[course]??[];
 return Object.fromEntries(fields.map(period=>[period,topScores(scores,period,now)])) as KartBoards;
}
export function recordKartScores(course:Course['id'], entries:RankedKartScore[], now=new Date()){
 const source=[...(boards[course]??[]),...entries];
 boards[course]=compactScores(source,now);
 try{const tmp=file+'.'+process.pid+'.tmp';writeFileSync(tmp,JSON.stringify(boards),{mode:0o600});renameSync(tmp,file);}
 catch(error){console.warn('Could not persist the kart scores; kept this process’s scores in memory.',error);}
}
