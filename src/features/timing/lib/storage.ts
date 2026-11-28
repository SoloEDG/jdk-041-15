import type { Excursion, LapRecord, LapTrace, RulingRecord, Sample, Track } from '../../../shared/race';

const key=(trackId:string)=>'gravel-clock:laps:2:'+trackId;
const LIMIT=10;

const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const integer=(value:unknown):value is number=>finite(value)&&Number.isInteger(value);

function validPose(value:Sample,limit:number,previous:number) {
 return !!value&&finite(value.x)&&finite(value.y)&&finite(value.angle)&&
  finite(value.speed)&&value.speed>=0&&finite(value.time)&&
  value.time>=previous&&value.time<=limit;
}

function validEvidence(value:Excursion['start']|null) {
 return value===null||(!!value&&
  finite(value.x)&&finite(value.y)&&finite(value.time)&&finite(value.angle)&&
  finite(value.speed)&&integer(value.segment)&&finite(value.distance)&&
  finite(value.alignment)&&finite(value.nearestSegment)&&
  finite(value.nearestDistance)&&typeof value.inCorridor==='boolean'&&
  typeof value.forward==='boolean'&&typeof value.nearestIsOther==='boolean');
}

function validExcursion(value:Excursion) {
 return !!value&&typeof value.id==='string'&&integer(value.segment)&&
  (value.state==='open'||value.state==='recovered'||value.state==='unrecovered')&&
  (value.rejoin===null||value.rejoin==='corridor'||value.rejoin==='gate')&&
  validEvidence(value.start)&&validEvidence(value.end)&&validEvidence(value.recovery)&&
  finite(value.startedAt)&&(value.endedAt===null||finite(value.endedAt))&&
  Array.isArray(value.checks)&&value.checks.every(item=>validEvidence(item))&&
  Array.isArray(value.rejected)&&value.rejected.every(item=>validEvidence(item));
}

function validRuling(value:RulingRecord) {
 return !!value&&typeof value.id==='string'&&typeof value.excursionId==='string'&&
  (value.sanction==='penalty'||value.sanction==='disqualify')&&
  finite(value.penaltyMs)&&value.penaltyMs>=0&&integer(value.revision)&&
  value.revision>0&&finite(value.recordedAt);
}

function validTrace(trace:LapTrace) {
 if(!trace||typeof trace.trackId!=='string'||!Array.isArray(trace.samples))return false;
 if(trace.samples.length<2||trace.samples.length>12000)return false;
 if(!finite(trace.endedAt)||trace.endedAt<=0)return false;
 if(trace.termination!=='running'&&trace.termination!=='finish'&&
  trace.termination!=='timeout'&&trace.termination!=='retired')return false;
 let previous=0;
 for(const sample of trace.samples) {
  if(!validPose(sample,trace.endedAt,previous))return false;
  previous=sample.time;
 }
 if(trace.samples[0].time!==0)return false;
 if(!Array.isArray(trace.splits))return false;
 return trace.splits.every(split=>!!split&&integer(split.target)&&
  finite(split.time)&&validPose(split.pose,trace.endedAt,0));
}

function validRecord(value:LapRecord) {
 return !!value&&typeof value.id==='string'&&typeof value.trackId==='string'&&
  validTrace(value.trace)&&
  Array.isArray(value.excursions)&&value.excursions.every(validExcursion)&&
  Array.isArray(value.rulings)&&value.rulings.every(validRuling);
}

export function readLaps(track:Track):LapRecord[] {
 try {
  if(typeof localStorage==='undefined')return [];
  const parsed:unknown=JSON.parse(localStorage.getItem(key(track.id))??'[]');
  if(!Array.isArray(parsed))return [];
  return parsed
   .filter((record):record is LapRecord=>validRecord(record as LapRecord)&&
    (record as LapRecord).trackId===track.id)
   .slice(0,LIMIT);
 } catch {return [];}
}

/**
 * Persist as many of the newest records as the browser quota allows. Losing
 * the oldest lap is better than losing the lap that was just completed.
 */
function persist(track:Track,records:LapRecord[]):LapRecord[]|null {
 for(let count=Math.min(records.length,LIMIT);count>=1;count--) {
  const kept=records.slice(0,count);
  try {
   localStorage.setItem(key(track.id),JSON.stringify(kept));
   return kept;
  } catch {}
 }
 try { localStorage.removeItem(key(track.id)); } catch {}
 return records.length===0?[]:null;
}

export function writeLaps(track:Track,records:LapRecord[]) {
 const written=persist(track,records.slice(0,LIMIT));
 return written?.length===records.slice(0,LIMIT).length;
}

export function saveLap(track:Track,records:LapRecord[],record:LapRecord) {
 const next=[record,...records.filter(entry=>entry.id!==record.id)].slice(0,LIMIT);
 return persist(track,next)??records;
}

export function deleteLap(track:Track,records:LapRecord[],id:string) {
 return persist(track,records.filter(entry=>entry.id!==id))??records;
}
