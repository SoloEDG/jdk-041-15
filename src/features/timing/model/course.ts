import type { Car, CourseEvidence, Point, Sample, Track, TrackRules } from '../../../shared/race';
import { rulesFor } from './policy';

export interface SegmentFrame {
 a:Point; b:Point;
 dx:number; dy:number; length:number; angle:number;
}

export function segmentFrame(track:Track,index:number):SegmentFrame {
 const count=track.marks.length;
 const a=track.marks[((index%count)+count)%count];
 const b=track.marks[(((index+1)%count)+count)%count];
 const length=Math.max(1e-9,Math.hypot(b.x-a.x,b.y-a.y));
 return {a,b,dx:(b.x-a.x)/length,dy:(b.y-a.y)/length,length,angle:Math.atan2(b.y-a.y,b.x-a.x)};
}

export interface Projection { point:Point; distance:number; along:number }

/** Project onto the finite segment, so the road's rounded end caps count. */
export function projectOnSegment(p:Point,frame:SegmentFrame):Projection {
 const raw=(p.x-frame.a.x)*frame.dx+(p.y-frame.a.y)*frame.dy;
 const along=Math.max(0,Math.min(frame.length,raw));
 const point={x:frame.a.x+frame.dx*along,y:frame.a.y+frame.dy*along};
 return {point,distance:Math.hypot(p.x-point.x,p.y-point.y),along};
}

/**
 * Distance to the corridor of ONE specific segment. Recovery is always
 * measured against the segment the car left. Measuring against the nearest
 * road instead would wrongly accept a car that is only beside a different
 * piece of road.
 */
export function distanceToSegment(p:Point,track:Track,index:number) {
 return projectOnSegment(p,segmentFrame(track,index)).distance;
}

/** Closest piece of road anywhere on the circuit. */
export function nearestSegment(track:Track,p:Point) {
 let best={index:0,distance:Infinity};
 for(let i=0;i<track.marks.length;i++) {
  const distance=distanceToSegment(p,track,i);
  if(distance<best.distance)best={index:i,distance};
 }
 return best;
}

export function alignment(track:Track,index:number,car:Car) {
 const frame=segmentFrame(track,index);
 return Math.cos(car.angle)*frame.dx+Math.sin(car.angle)*frame.dy;
}

export function evidenceAt(track:Track,segment:number,pose:Sample):CourseEvidence {
 const rules=rulesFor(track);
 const own=projectOnSegment(pose,segmentFrame(track,segment));
 const whole=nearestSegment(track,pose);
 const heading=alignment(track,segment,pose);
 // `nearestIsOther` means another segment's road is strictly closer than the
 // original one, i.e. the car is physically on a different piece of road.
 // That is not a return to the original segment; it is evidence for review.
 const other=whole.index!==segment&&whole.distance<=track.width&&
  whole.distance<own.distance-1e-9;
 return {
  x:pose.x,y:pose.y,time:pose.time,angle:pose.angle,speed:pose.speed,
  segment,distance:own.distance,along:own.along,alignment:heading,
  nearestSegment:whole.index,nearestDistance:whole.distance,
  nearestIsOther:other,
  inCorridor:own.distance<=track.width,
  forward:heading>=rules.rejoinAlignment,
 };
}

/**
 * A mid-segment return clears the pending state only when all of these hold:
 *  - the car is inside the ORIGINAL segment's corridor (never the nearest road);
 *  - another segment's pavement is not the surface it is actually standing on;
 *  - its heading follows the original segment's race direction;
 *  - it is moving.
 *
 * A position that merely lies next to another piece of road is therefore not
 * a return: it fails the corridor test when it is outside, or the
 * `nearestIsOther` test when it is physically on that other road. Either way
 * the pending state stays and the observation is stored for the referee.
 */
export function isCompliant(evidence:CourseEvidence,track:Track,rules=rulesFor(track)) {
 return evidence.inCorridor&&
  !evidence.nearestIsOther&&
  evidence.forward&&
  evidence.speed>=rules.recoveryMinSpeed;
}

/**
 * A gate crossing is the sanctioned rejoin point at the end of a segment.
 * Crossing the gate plane in the race direction, inside the gate width, has
 * already been proved by the gate test, so only corridor membership is
 * re-checked here.
 */
export function isGateCompliant(evidence:CourseEvidence,track:Track) {
 return rulesFor(track).gateRejoin&&evidence.inCorridor;
}

function shortestAngleMix(from:number,to:number,t:number) {
 let delta=(to-from)%(Math.PI*2);
 if(delta>Math.PI)delta-=Math.PI*2;
 if(delta<-Math.PI)delta+=Math.PI*2;
 return from+delta*t;
}

export function mixSample(a:Sample,b:Sample,t:number):Sample {
 return {
  x:a.x+(b.x-a.x)*t,
  y:a.y+(b.y-a.y)*t,
  angle:shortestAngleMix(a.angle,b.angle,t),
  speed:a.speed+(b.speed-a.speed)*t,
  time:a.time+(b.time-a.time)*t,
 };
}

/** Convert a pose and a race-clock time into a stored sample. */
export function timed(pose:Car,time:number):Sample {
 return {x:pose.x,y:pose.y,angle:pose.angle,speed:pose.speed,time};
}

/**
 * Distance from a point to a segment is convex, so a straight movement whose
 * two ends are both inside the corridor never leaves it. A boundary is
 * therefore crossed only when exactly one end is outside, and bisection
 * locates that crossing precisely - even when the whole excursion opened and
 * closed between two detections.
 */
export function boundaryCrossing(track:Track,segment:number,from:Sample,to:Sample):Sample {
 const overshoot=(pose:Sample)=>distanceToSegment(pose,track,segment)-track.width;
 const fromOutside=overshoot(from)>0;
 let a=fromOutside?1:0,b=fromOutside?0:1;
 for(let i=0;i<34;i++) {
  const mid=(a+b)/2;
  if(overshoot(mixSample(from,to,mid))>0)b=mid;else a=mid;
 }
 return mixSample(from,to,(a+b)/2);
}

export type { TrackRules };
