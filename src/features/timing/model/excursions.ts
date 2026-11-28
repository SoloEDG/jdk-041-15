import type { CourseEvidence, Excursion, Sample, Track } from '../../../shared/race';
import { sampleInterval } from './clock';
import { boundaryCrossing, distanceToSegment, evidenceAt, isCompliant, isGateCompliant } from './course';
import { rulesFor } from './policy';

/** How often contextual evidence is sampled while an excursion is open. */
const EVIDENCE_INTERVAL=sampleInterval;
/** Keep a review file bounded even for a long lap or several excursions. */
const MAX_EVIDENCE=240;

interface Entry { pose:Sample; evidence:CourseEvidence }

interface Watch {
 id:string;
 segment:number;
 start:CourseEvidence;
 startedAt:number;
 checks:CourseEvidence[];
 rejected:CourseEvidence[];
 lastCheckAt:number;
 lastRejectAt:number;
 /** Most recent corridor re-entry, kept until compliance is proved. */
 entry:Entry|null;
}

const clone=(evidence:CourseEvidence):CourseEvidence=>({...evidence});

function pushBounded<T>(list:T[],value:T) {
 list.push(value);
 if(list.length>MAX_EVIDENCE)list.splice(0,list.length-MAX_EVIDENCE);
}

function snapshot(watch:Watch,state:Excursion['state'],rejoin:Excursion['rejoin']):Excursion {
 const proved=state==='recovered'?watch.entry:null;
 return {
  id:watch.id,
  segment:watch.segment,
  start:clone(watch.start),
  end:proved?clone(proved.evidence):null,
  recovery:null,
  rejoin:proved?rejoin:null,
  startedAt:watch.startedAt,
  endedAt:proved?proved.pose.time:null,
  checks:watch.checks.map(clone),
  rejected:watch.rejected.map(clone),
  state,
 };
}

/**
 * Follows the one segment the car is supposed to be racing.
 *
 * Leaving its corridor opens one continuous excursion, timestamped at the
 * interpolated corridor boundary. It is cleared only when the car re-enters
 * the SAME segment's corridor with the race direction and is moving, or
 * crosses the gate at that segment's end. Nearby positions on other roads
 * stay in `checks`/`rejected` and never clear the pending state.
 *
 * Detection consumes only stored samples and recorded gate poses, so a replay
 * sees exactly the same evidence as the live clock.
 */
export class CourseMonitor {
 private watch:Watch|null=null;
 private done:Excursion[]=[];
 private nextId=1;
 private segmentIndex:number;
 private version=0;

 constructor(private track:Track,segment=0) {
  this.segmentIndex=segment;
 }

 get segment() {
  return this.segmentIndex;
 }

 /** Bumped whenever the visible evidence changes. */
 get revision() {
  return this.version;
 }

 get isOpen() {
  return this.watch!==null;
 }

 /** Immutable evidence, oldest first, including the still-open excursion. */
 get list():Excursion[] {
  return this.watch?[...this.done,snapshot(this.watch,'open',null)]:[...this.done];
 }

 /**
  * Advance one detection tick over movement from `before` to `after`.
  * Both must be consecutive stored samples.
  */
 update(before:Sample,after:Sample):void {
  const segment=this.watch?this.watch.segment:this.segmentIndex;
  const width=this.track.width;
  const beforeInside=distanceToSegment(before,this.track,segment)<=width;
  const afterInside=distanceToSegment(after,this.track,segment)<=width;

  if(!this.watch) {
   if(afterInside)return;
   // The departure is the exact corridor crossing, not the coarse sample.
   const startPose=beforeInside?boundaryCrossing(this.track,segment,before,after):{...before};
   const start=evidenceAt(this.track,segment,startPose);
   this.watch={
    id:'x'+this.nextId++,
    segment,
    start,
    startedAt:start.time,
    checks:[clone(start)],
    rejected:[],
    lastCheckAt:after.time,
    lastRejectAt:-Infinity,
    entry:null,
   };
   this.version++;
   return;
  }

  const watch=this.watch;
  if(!afterInside) {
   // Still outside, or outside again: a tentative re-entry is cancelled.
   watch.entry=null;
   if(after.time-watch.lastCheckAt>=EVIDENCE_INTERVAL) {
    pushBounded(watch.checks,clone(evidenceAt(this.track,watch.segment,after)));
    watch.lastCheckAt=after.time;
    this.version++;
   }
   return;
  }

  if(!watch.entry) {
   // First movement back into the original corridor. If the crossing happened
   // during this tick, interpolate it, so the real end is stored even when the
   // whole excursion fit between two detections.
   const crossingPose=beforeInside
    ?{...before}
    :boundaryCrossing(this.track,watch.segment,before,after);
   const crossingEvidence=evidenceAt(this.track,watch.segment,crossingPose);
   watch.entry={pose:crossingPose,evidence:crossingEvidence};
   // The same pose began the excursion and ended it: a single-tick visit.
   if(crossingEvidence.time<=watch.startedAt)watch.entry=null;
  }

  const current=evidenceAt(this.track,watch.segment,after);
  if(isCompliant(current,this.track,rulesFor(this.track))) {
   this.done.push({...snapshot(watch,'recovered','corridor'),recovery:clone(current)});
   this.watch=null;
   this.version++;
   return;
  }

  // Back in the corridor but not allowed to rejoin yet (wrong way, on another
  // road, or stopped). Keep the state pending and retain the observation.
  if(after.time-watch.lastRejectAt>=EVIDENCE_INTERVAL) {
   pushBounded(watch.rejected,clone(current));
   watch.lastRejectAt=after.time;
   this.version++;
  }
 }

 /**
  * The car crossed the gate at the end of the watched segment. That gate is a
  * designated rejoin point, so an open excursion ends there; the gate pose is
  * the re-compliance evidence. If the gate pose is somehow outside the
  * original corridor the excursion is a definitive failure instead.
  */
 crossGate(pose:Sample):void {
  if(!this.watch)return;
  const evidence=evidenceAt(this.track,this.watch.segment,pose);
  if(isGateCompliant(evidence,this.track)) {
   const watch={...this.watch,entry:{pose:{...pose},evidence:clone(evidence)}};
   this.done.push({...snapshot(watch,'recovered','gate'),recovery:clone(evidence)});
  } else {
   this.done.push(snapshot(this.watch,'unrecovered',null));
  }
  this.watch=null;
  this.version++;
 }

 setSegment(segment:number) {
  this.segmentIndex=segment;
 }

 /** End of lap. Anything still outside never returned: an independent failure. */
 finish():void {
  if(!this.watch)return;
  this.done.push(snapshot(this.watch,'unrecovered',null));
  this.watch=null;
  this.version++;
 }
}
