import type { Run } from '../../../shared/race';
const key=(id:string)=>'gravel-clock:best:2:'+id;

function valid(run:Run) {
 if(!run||!Number.isFinite(run.time)||run.time<=0)return false;
 if(!Array.isArray(run.samples)||run.samples.length<2||run.samples.length>12000)return false;
 let previous=-1;
 for(const sample of run.samples) {
  if(!sample||![sample.x,sample.y,sample.angle,sample.speed,sample.time].every(Number.isFinite))return false;
  if(sample.time<previous||sample.time>run.time||sample.speed<0)return false;
  previous=sample.time;
 }
 return run.samples[0].time===0&&Math.abs(previous-run.time)<1e-6;
}

export function readBest(id:string):Run|null {
 try {
  const run:Run=JSON.parse(localStorage.getItem(key(id))??'null');
  return valid(run)?run:null;
 } catch {return null;}
}

export function storeBest(id:string,run:Run) {
 if(!valid(run))return false;
 try {localStorage.setItem(key(id),JSON.stringify(run));return true;}catch{return false;}
}

export function clearBest(id:string) {
 try {localStorage.removeItem(key(id));return true;}catch{return false;}
}
