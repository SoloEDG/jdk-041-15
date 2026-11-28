import { Vector } from 'matter-js';
import type { Point, Sample, Track } from '../../../shared/race';

/**
 * Fraction of the movement from `before` to `after` at which the car crosses
 * the gate line, or null when it did not cross within the gate width. The
 * fraction lets the caller interpolate the exact crossing time and pose.
 */
export function gateFraction(before:Point,after:Point,track:Track,target:number):number|null {
 const gate=track.marks[target];
 const origin=track.marks[(target+track.marks.length-1)%track.marks.length];
 const direction=Vector.normalise(Vector.sub(gate,origin));
 const from=Vector.dot(Vector.sub(before,gate),direction),to=Vector.dot(Vector.sub(after,gate),direction);
 if(from>=0||to<0)return null;
 const fraction=-from/(to-from);
 const at=Vector.add(before,Vector.mult(Vector.sub(after,before),fraction));
 return Math.abs(Vector.cross(Vector.sub(at,gate),direction))<=track.width?fraction:null;
}

export function hitGate(before:Point,after:Point,track:Track,target:number) {
 return gateFraction(before,after,track,target)!==null;
}

export function gateCrossing(before:Sample,after:Sample,track:Track,target:number) {
 const fraction=gateFraction(before,after,track,target);
 if(fraction===null)return null;
 const time=before.time+(after.time-before.time)*fraction;
 return {fraction,time};
}
