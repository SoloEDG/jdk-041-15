import type {
 Car, Excursion, LapRecord, LapResult, LapTrace, RulingRecord, Sample, Track,
} from '../../../shared/race';
import { gateFraction } from '../lib/gates';
import { sampleInterval } from './clock';
import { mixSample, timed } from './course';
import { samplesToFinish } from './trace';
import { CourseMonitor } from './excursions';
import { evaluateLap } from './result';

/**
 * Drives one live lap.
 *
 * Detection and recording share one ordered stream of observations: the
 * periodic stored samples, the interpolated checkpoint poses, and the final
 * pose. A straight movement between two observations is exactly what the
 * monitor reasons about, so replaying the same stream reproduces the recorded
 * evidence unchanged.
 */
export class LapSession {
 readonly trace:LapTrace;
 private monitor:CourseMonitor;
 private clock=0;
 private target:number;
 private lastSampleAt=0;
 private last:Sample;

 constructor(
  private track:Track,
  start:Car,
  next:number,
  private limit:number,
 ) {
  this.target=next;
  this.monitor=new CourseMonitor(track,(next-1+track.marks.length)%track.marks.length);
  this.last={...start,time:0};
  this.trace={
   trackId:track.id,
   samples:[{...this.last}],
   splits:[],
   endedAt:0,
   termination:'running',
  };
 }

 get elapsed() {
  return this.clock;
 }

 get nextTarget() {
  return this.target;
 }

 get excursions():Excursion[] {
  return this.monitor.list;
 }

 get evidenceRevision() {
  return this.monitor.revision;
 }

 get termination():LapTrace['termination'] {
  return this.trace.termination;
 }

 get finished() {
  return this.trace.termination!=='running';
 }

 get isOffCourse() {
  return this.monitor.isOpen;
 }

 /** Advance one animation frame. Returns true when the lap ended this frame. */
 step(before:Car,after:Car,span:number):boolean {
  if(this.finished)return true;
  const t0=this.clock,t1=this.clock+span;
  this.clock=t1;
  const poseBefore=timed(before,t0),poseAfter=timed(after,t1);

  const fraction=gateFraction(before,after,this.track,this.target);
  if(fraction!==null) {
   const crossing=timed(mixSample(poseBefore,poseAfter,fraction),t0+span*fraction);
   this.observe(crossing);
   this.trace.splits.push({target:this.target,time:crossing.time,pose:{...crossing}});
   this.monitor.crossGate(crossing);
   if(this.target===0) {
    this.finish('finish',crossing.time);
    return true;
   }
   this.target=(this.target+1)%this.track.marks.length;
   // After gate g the car races segment g, which is target-1 modulo the lap.
   this.monitor.setSegment((this.target-1+this.track.marks.length)%this.track.marks.length);
  }

  if(t1-this.lastSampleAt>=sampleInterval)this.record(after,t1);
  if(t1>=this.limit) {
   this.record(after,t1);
   this.finish('timeout',t1);
   return true;
  }
  this.trace.endedAt=t1;
  return false;
 }

 /** Stop early: the lap keeps its own failure reason; it is not a finish. */
 retire(pose:Car) {
  if(this.finished)return;
  this.record(pose,this.clock);
  this.finish('retired',this.clock);
 }

 result(records:readonly RulingRecord[]):LapResult {
  return evaluateLap(this.track,this.trace,this.monitor.list,records);
 }

 /** Samples ending exactly at the finish time, for ghost playback. */
 raceSamples() {
  return samplesToFinish(this.trace);
 }

 toRecord(id:string,records:RulingRecord[]):LapRecord {
  return {
   id,
   trackId:this.track.id,
   trace:{
    ...this.trace,
    samples:this.trace.samples.map(sample=>({...sample})),
    splits:this.trace.splits.map(split=>({...split,pose:{...split.pose}})),
   },
   excursions:this.monitor.list.map(copyExcursion),
   rulings:records.map(record=>({...record})),
  };
 }

 /** Feed one observation to detection. */
 private observe(pose:Sample) {
  this.monitor.update(this.last,pose);
  this.last=pose;
 }

 /** Store and feed a periodic sample, keeping the two streams identical. */
 private record(pose:Car,time:number) {
  if(time<=this.lastSampleAt)return;
  const sample={...pose,time};
  this.trace.samples.push(sample);
  this.observe(sample);
  this.lastSampleAt=time;
 }

 private finish(termination:LapTrace['termination'],endedAt:number) {
  this.monitor.finish();
  this.trace.endedAt=Math.max(endedAt,this.lastSampleAt);
  this.trace.termination=termination;
 }
}

export function copyExcursion(excursion:Excursion):Excursion {
 return {
  ...excursion,
  start:{...excursion.start},
  end:excursion.end?{...excursion.end}:null,
  recovery:excursion.recovery?{...excursion.recovery}:null,
  checks:excursion.checks.map(item=>({...item})),
  rejected:excursion.rejected.map(item=>({...item})),
 };
}
