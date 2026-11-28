import type { Excursion, LapOutcome, LapResult, LapTrace, RulingRecord, Track } from '../../../shared/race';
import { rulesFor } from './policy';

/** The latest revision per excursion; earlier revisions stay in the log. */
export function latestRulings(records:readonly RulingRecord[]) {
 const map=new Map<string,RulingRecord>();
 for(const record of records)map.set(record.excursionId,record);
 return map;
}

/**
 * The single source of truth for the official result. Live timing and replay
 * both call this, so their figures cannot drift apart.
 *
 * An excursion that never returned to its original segment is an independent
 * failure. A later penalty never repairs it: the lap stays off-course and is
 * never counted as a finish or a personal best.
 */
export function evaluateLap(
 track:Track,
 trace:LapTrace,
 excursions:Excursion[],
 records:readonly RulingRecord[],
):LapResult {
 const baseTime=Math.max(0,trace.endedAt);
 const current=latestRulings(records);
 const unrecovered=excursions.filter(excursion=>excursion.state==='unrecovered');
 const open=excursions.filter(excursion=>excursion.state==='open');
 const recovered=excursions.filter(excursion=>excursion.state==='recovered');
 const disqualified=recovered.filter(excursion=>current.get(excursion.id)?.sanction==='disqualify');
 const unruled=recovered.filter(excursion=>!current.has(excursion.id));
 const penaltyTime=recovered.reduce((sum,excursion)=>{
  const ruling=current.get(excursion.id);
  return sum+(ruling?.sanction==='penalty'?ruling.penaltyMs:0);
 },0);

 let outcome:LapOutcome;
 let reason:string;
 if(trace.termination==='running') {
  outcome='running';
  if(open.length)reason='已离开赛段，等待回场';
  else if(unruled.length)reason='已回场，等待裁判裁定';
  else reason='计时中';
 } else if(unrecovered.length) {
  outcome='off-course';
  reason=unrecovered.map(excursion=>'第'+(excursion.segment+1)+'段越界后未回到原赛段').join('；');
  if(trace.termination==='timeout')reason+='（计时结束仍在外）';
  if(trace.termination==='retired')reason+='（本圈中止）';
 } else if(trace.termination==='timeout') {
  outcome='timeout';reason='计时结束，未能完赛';
 } else if(trace.termination==='retired') {
  outcome='retired';reason='本圈中止';
 } else if(disqualified.length) {
  outcome='disqualified';
  reason='取消本圈：'+disqualified.map(excursion=>'第'+(excursion.segment+1)+'段越界').join('、');
 } else if(unruled.length) {
  outcome='pending';reason='已回场，等待裁判裁定';
 } else if(penaltyTime) {
  outcome='finished';reason='完赛（含罚时）';
 } else {
  outcome='finished';reason='完赛';
 }

 const counted=trace.termination==='finish'&&
  unrecovered.length===0&&open.length===0&&
  disqualified.length===0&&unruled.length===0;

 return {
  outcome,
  reason,
  baseTime,
  penaltyTime,
  // A late penalty must not turn an unsuccessful lap into a finish time.
  totalTime:counted?baseTime+penaltyTime:baseTime,
  counted,
  pending:open.length>0||unruled.length>0,
  unrecovered:unrecovered.length,
 };
}

/** Sanctions the published regulations actually permit. */
export function sanctionOptions(track:Track) {
 const rules=rulesFor(track);
 return {
  penalties:[...new Set(rules.penaltyMs)].filter(ms=>Number.isFinite(ms)&&ms>0).sort((a,b)=>a-b),
  disqualify:rules.disqualify,
 };
}
