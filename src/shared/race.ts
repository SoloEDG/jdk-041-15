export interface Point { x:number; y:number }

/** Regulations the track owner publishes for course-cut review. */
export interface TrackRules {
 /** Time penalties (ms) a referee may choose from. */
 penaltyMs:number[];
 /** Whether the regulations allow cancelling the whole lap. */
 disqualify:boolean;
 /** Minimum cosine between car heading and segment direction on re-entry. */
 rejoinAlignment:number;
 /** Minimum speed that counts as moving on re-entry. */
 recoveryMinSpeed:number;
 /** Whether the checkpoint at a segment's end is a permitted rejoin zone. */
 gateRejoin:boolean;
}

export interface Track {
 id:string;
 name:string;
 marks:Point[];
 width:number;
 gravel:number[];
 rules?:Partial<TrackRules>;
}

export interface Car extends Point { angle:number; speed:number }
export interface Sample extends Car { time:number }

export interface Run {
 /** Physical lap time; drives ghost playback. */
 time:number;
 /** Official time at the moment this best was saved. */
 officialTime?:number;
 samples:Sample[];
 trackId?:string;
}

export type Surface = 'tarmac'|'gravel'|'grass';
export interface Controls { throttle:boolean; brake:boolean; left:boolean; right:boolean }

/** A timestamped, auditable observation of the car against one road segment. */
export interface CourseEvidence extends Point {
 time:number;
 angle:number;
 speed:number;
 /** The segment being raced when the car left. */
 segment:number;
 /** Distance to that segment's centreline (finite segment). */
 distance:number;
 /** Distance travelled along that segment from its start. */
 along:number;
 /** Cosine of the heading with the segment direction (1 = forward). */
 alignment:number;
 /** Closest segment on the whole circuit, which may be a different road. */
 nearestSegment:number;
 nearestDistance:number;
 /** True when the car is actually sitting on another segment's road surface. */
 nearestIsOther:boolean;
 inCorridor:boolean;
 forward:boolean;
}

/**
 * open = still outside, awaiting a compliant return.
 * recovered = the car returned to the original segment; a ruling is due.
 * unrecovered = the lap ended while the car was still outside.
 */
export type ExcursionState = 'open'|'recovered'|'unrecovered';

/** One continuous departure from the segment the car was supposed to be on. */
export interface Excursion {
 id:string;
 segment:number;
 /** Interpolated first point outside the original segment's corridor. */
 start:CourseEvidence;
 /** Interpolated final re-entry through the original corridor edge. */
 end:CourseEvidence|null;
 /** First sample proving compliance: original segment, race direction, moving. */
 recovery:CourseEvidence|null;
 /** How the pending state was cleared: back in the corridor or at a gate. */
 rejoin:'corridor'|'gate'|null;
 startedAt:number;
 /** Time of the re-entry boundary crossing; null until the return is proved. */
 endedAt:number|null;
 /** Sampled detections while the excursion was being watched. */
 checks:CourseEvidence[];
 /** In-corridor touches rejected because the zone or direction was wrong. */
 rejected:CourseEvidence[];
 state:ExcursionState;
}

/** One checkpoint crossing, with the exact interpolated pose and time. */
export interface Split {
 target:number;
 time:number;
 pose:Sample;
}

export type Sanction = 'penalty'|'disqualify';

/** Append-only ruling revision. Earlier revisions are never mutated. */
export interface RulingRecord {
 id:string;
 excursionId:string;
 sanction:Sanction;
 penaltyMs:number;
 revision:number;
 /** Race-clock time at which the referee recorded this revision. */
 recordedAt:number;
}

export type LapOutcome =
 |'running'|'pending'|'finished'|'disqualified'|'off-course'|'timeout'|'retired';

export interface LapResult {
 outcome:LapOutcome;
 /** Human-readable reason, independent of the chosen sanction. */
 reason:string;
 baseTime:number;
 penaltyTime:number;
 /** Official time; for an unsuccessful lap this is a reference only. */
 totalTime:number;
 /** False means the lap must not count as a finish or a personal best. */
 counted:boolean;
 /** True while an excursion is open or a recovered one still needs a ruling. */
 pending:boolean;
 /** Excursions that never returned to the original segment. */
 unrecovered:number;
}

/** How a lap physically ended, independent of referee rulings. */
export type LapTermination = 'running'|'finish'|'timeout'|'retired';

/** Immutable recording of one lap, used both live and for replay. */
export interface LapTrace {
 trackId:string;
 samples:Sample[];
 /** Checkpoints crossed, in order, with the interpolated pose. */
 splits:Split[];
 /** Race-clock time at which the lap ended (or now, while running). */
 endedAt:number;
 termination:LapTermination;
}

/** Review file: immutable evidence plus the append-only ruling log. */
export interface LapRecord {
 id:string;
 trackId:string;
 trace:LapTrace;
 excursions:Excursion[];
 rulings:RulingRecord[];
}

/** Lightweight row shown in the replay list. */
export interface LapSummary {
 id:string;
 result:LapResult;
 excursionCount:number;
}
