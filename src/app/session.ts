import { computed,onMounted,onUnmounted,ref,shallowRef } from 'vue';
import type { Excursion, LapRecord, RulingRecord, Sanction } from '../shared/race';
import { tracks,spawn } from '../features/track';
import { drive,useControls } from '../features/drive';
import { surfaceAt } from '../features/surface';
import { maxDuration,penaltyChoices,readLaps,rulesFor,saveLap } from '../features/timing';
import { LapSession } from '../features/timing/model/session-core';
import { appendRuling } from '../features/timing/model/referee';
import { reviewLap } from '../features/timing/model/replay';
import { samplesToFinish } from '../features/timing/model/trace';
import { ghostAt,readBest,storeBest } from '../features/ghost';

export function useRace() {
 const index=ref(0),track=computed(()=>tracks[index.value]),controls=useControls();
 const car=shallowRef(spawn(track.value)),elapsed=ref(0),racing=ref(false);
 const best=shallowRef(readBest(track.value.id)),shown=ref(true);
 const laps=shallowRef<LapRecord[]>(readLaps(track.value));
 const excursions=shallowRef<Excursion[]>([]);
 const rulings=shallowRef<RulingRecord[]>([]);
 const revision=ref(0);
 const surface=computed(()=>surfaceAt(track.value,car.value));
 const ghost=computed(()=>shown.value&&elapsed.value>0?ghostAt(best.value,elapsed.value):null);
 const rules=computed(()=>rulesFor(track.value));
 const penalties=computed(()=>penaltyChoices(rules.value));
 const offCourse=computed(()=>{revision.value;return excursions.value.some(item=>item.state==='open');});
 const result=computed(()=>{revision.value;return session?.result(rulings.value)??null;});
 const next=computed(()=>{revision.value;return session?.nextTarget??1;});
 let session:LapSession|null=null;
 let last=0,request=0,lapId='',evidenceRevision=-1;

 function persist() {
  const lap=session;
  if(!lap||!lap.finished)return;
  // A lap with no movement cannot be replayed or reviewed; drop it.
  if(lap.trace.samples.length<2||lap.trace.endedAt<=0)return;
  laps.value=saveLap(track.value,laps.value,lap.toRecord(lapId,rulings.value));
 }

 function reset(i=index.value) {
  // An abandoned lap keeps its own independent failure reason.
  if(session&&!session.finished) {
   session.retire(car.value);
   persist();
  }
  index.value=i;car.value=spawn(track.value);
  racing.value=false;elapsed.value=0;session=null;lapId='';
  evidenceRevision=-1;
  excursions.value=[];rulings.value=[];
  laps.value=readLaps(track.value);
  best.value=readBest(track.value.id);
  controls.reset();
  revision.value++;
 }

 function start() {
  reset();
  lapId='lap:'+Date.now();
  session=new LapSession(track.value,car.value,1,maxDuration);
  racing.value=true;
  revision.value++;
 }

 function tick(now:number) {
  const span=last?Math.min(40,now-last):0;last=now;
  const lap=session;
  if(racing.value&&lap&&!lap.finished&&span) {
   const before=car.value;
   car.value=drive(before,controls.state,surface.value,span/16.667);
   const ended=lap.step(before,car.value,span);
   elapsed.value=lap.elapsed;
   revision.value++;
   if(lap.evidenceRevision!==evidenceRevision) {
    evidenceRevision=lap.evidenceRevision;
    excursions.value=lap.excursions;
   }
   if(ended) {
    racing.value=false;
    persist();
    rememberBest();
   }
  }
  request=requestAnimationFrame(tick);
 }

 onMounted(()=>{request=requestAnimationFrame(tick);});
 onUnmounted(()=>{cancelAnimationFrame(request);});

 function rememberBest() {
  const lap=session;
  if(!lap)return;
  const evaluated=reviewLap(track.value,lap.toRecord(lapId,rulings.value)).result;
  if(!evaluated.counted)return;
  if(best.value&&(best.value.officialTime??best.value.time)<=evaluated.totalTime)return;
  best.value={
   time:lap.trace.endedAt,
   officialTime:evaluated.totalTime,
   samples:lap.raceSamples(),
   trackId:track.value.id,
  };
  storeBest(track.value.id,best.value);
 }

 /** Referee choice on the current lap. Rulings are append-only revisions. */
 function sanction(excursionId:string,verdict:Sanction,penaltyMs=0) {
  const lap=session;
  if(!lap)return false;
  try {
   rulings.value=appendRuling(rules.value,rulings.value,excursionId,verdict,penaltyMs,lap.elapsed);
  } catch {return false;}
  revision.value++;
  if(lap.finished) {
   persist();
   rememberBest();
  }
  return true;
 }

 /** Referee choice on a saved lap opened in replay. Also append-only. */
 function ruleStored(recordId:string,excursionId:string,verdict:Sanction,penaltyMs=0) {
  const record=laps.value.find(entry=>entry.id===recordId);
  if(!record)return false;
  let next:RulingRecord[];
  try {
   next=appendRuling(rules.value,record.rulings,excursionId,verdict,penaltyMs,record.trace.endedAt);
  } catch {return false;}
  laps.value=saveLap(track.value,laps.value,{...record,rulings:next});
  const updated={...record,rulings:next};
  if(reviewLap(track.value,updated).result.counted)rememberStoredBest(updated);
  return true;
 }

 function rememberStoredBest(record:LapRecord) {
  const evaluated=reviewLap(track.value,record).result;
  if(!evaluated.counted)return;
  if(best.value&&(best.value.officialTime??best.value.time)<=evaluated.totalTime)return;
  best.value={
   time:record.trace.endedAt,
   officialTime:evaluated.totalTime,
   samples:samplesToFinish(record.trace),
   trackId:track.value.id,
  };
  storeBest(track.value.id,best.value);
 }

 return {
  index,track,controls,car,next,elapsed,racing,best,shown,surface,ghost,
  laps,excursions,rulings,result,rules,penalties,offCourse,
  start,reset,sanction,ruleStored,review:reviewLap,
 };
}
