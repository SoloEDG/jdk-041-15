import type { RulingRecord, Sanction, TrackRules } from '../../../shared/race';
import { sanctionAllowed } from './policy';

/**
 * Append-only ruling log. Choosing a different sanction never edits or
 * removes an earlier record; it appends a new revision. Every confirmed
 * ruling therefore stays queryable, including after the choice changes.
 */
export function appendRuling(
 rules:TrackRules,
 records:readonly RulingRecord[],
 excursionId:string,
 sanction:Sanction,
 penaltyMs:number,
 recordedAt:number,
):RulingRecord[] {
 if(!sanctionAllowed(rules,sanction,penaltyMs))
  throw new Error('裁定超出赛事条例允许范围');
 const revisions=records.filter(record=>record.excursionId===excursionId);
 const sequence=records.reduce((max,record)=>Math.max(max,sequenceOf(record.id)),0)+1;
 return [...records.map(record=>({...record})),{
  id:'r'+sequence,
  excursionId,
  sanction,
  penaltyMs:sanction==='penalty'?penaltyMs:0,
  revision:revisions.length+1,
  recordedAt,
 }];
}

export function currentRuling(records:readonly RulingRecord[],excursionId:string) {
 return records.filter(record=>record.excursionId===excursionId).at(-1)??null;
}

export function rulingHistory(records:readonly RulingRecord[],excursionId:string) {
 return records.filter(record=>record.excursionId===excursionId);
}

function sequenceOf(id:string) {
 const match=/^r(\d+)$/.exec(id);
 return match?Number(match[1]):0;
}
