import type { Car, CourseEvidence, Excursion, LapRecord, LapResult, LapTrace, Sample, Track } from '../../../shared/race';
import { mixSample } from './course';
import { CourseMonitor } from './excursions';
import { evaluateLap } from './result';

/**
 * Re-run a recorded lap through the same monitor used live, over the same
 * ordered observations: for each stored sample, first any checkpoint pose
 * whose crossing time precedes it, then the sample itself.
 *
 * Every observation fed here was also fed to the live monitor. Replay is
 * therefore an audit that must reproduce the stored evidence exactly; if it
 * ever differs, the recorded trace was tampered with.
 */
export function replayExcursions(track:Track,trace:LapTrace):Excursion[] {
 const samples=trace.samples;
 if(samples.length===0)return [];
 const monitor=new CourseMonitor(track,0);
 let reference=samples[0];
 let splitIndex=0;
 let finished=false;

 const applySplits=(upTo:number)=>{
  while(!finished&&splitIndex<trace.splits.length&&trace.splits[splitIndex].time<=upTo) {
   const split=trace.splits[splitIndex++];
   monitor.update(reference,split.pose);
   reference=split.pose;
   if(split.target===0) {
    monitor.crossGate(split.pose);
    monitor.finish();
    finished=true;
    return;
   }
   monitor.crossGate(split.pose);
   monitor.setSegment(split.target);
  }
 };

 for(let i=1;i<samples.length&&!finished;i++) {
  applySplits(samples[i].time);
  if(finished)break;
  monitor.update(reference,samples[i]);
  reference=samples[i];
 }
 if(!finished) {
  applySplits(Infinity);
  monitor.finish();
 }
 return monitor.list;
}

/**
 * Reviewed result: replayed evidence plus the append-only ruling log,
 * evaluated by the same function that produced the live result. Stored
 * evidence is not trusted blindly - if it differs from the replay, the
 * discrepancy is surfaced for the referee.
 */
export function reviewLap(track:Track,record:LapRecord):{
 excursions:Excursion[];
 result:LapResult;
 consistent:boolean;
} {
 const excursions=replayExcursions(track,record.trace);
 return {
  excursions,
  result:evaluateLap(track,record.trace,excursions,record.rulings),
  consistent:sameEvidence(record.excursions,excursions),
 };
}

/** Live result for comparison against the replayed result. */
export function liveResult(track:Track,record:LapRecord):LapResult {
 return evaluateLap(track,record.trace,record.excursions,record.rulings);
}

function sameEvidence(a:Excursion[],b:Excursion[]) {
 if(a.length!==b.length)return false;
 return a.every((excursion,index)=>sameExcursion(excursion,b[index]));
}

function sameExcursion(a:Excursion,b:Excursion) {
 return a.id===b.id&&
  a.state===b.state&&
  a.segment===b.segment&&
  a.startedAt===b.startedAt&&
  a.endedAt===b.endedAt&&
  a.rejoin===b.rejoin&&
  samePoint(a.start,b.start)&&
  samePoint(a.end,b.end)&&
  samePoint(a.recovery,b.recovery)&&
  a.checks.length===b.checks.length&&
  a.rejected.length===b.rejected.length;
}

function samePoint(a:CourseEvidence|null,b:CourseEvidence|null) {
 if(a===null||b===null)return a===b;
 return a.x===b.x&&a.y===b.y&&a.time===b.time&&a.speed===b.speed;
}

/** Pose of a recorded lap at `time`, interpolated between stored samples. */
export function poseAt(samples:Sample[],time:number):Car|null {
 if(samples.length===0)return null;
 if(time<=samples[0].time)return strip(samples[0]);
 if(time>=samples[samples.length-1].time)return strip(samples[samples.length-1]);
 let low=0,high=samples.length-1;
 while(high-low>1) {
  const mid=(low+high)>>1;
  if(samples[mid].time<=time)low=mid;else high=mid;
 }
 const a=samples[low],b=samples[high];
 return strip(mixSample(a,b,(time-a.time)/Math.max(.001,b.time-a.time)));
}

const strip=({x,y,angle,speed}:Sample):Car=>({x,y,angle,speed});
