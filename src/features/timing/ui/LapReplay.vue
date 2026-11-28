<script setup lang="ts">
import { computed,ref,watch } from 'vue';
import { ChevronLeft, ChevronRight, Pause, Play, ShieldAlert, ShieldCheck } from 'lucide-vue-next';
import { formatTime } from '../model/clock';
import { liveResult,poseAt,reviewLap } from '../model/replay';
import { currentRuling,rulingHistory } from '../model/referee';
import { Circuit } from '../../track';
import type { MapMark } from '../../track';
import type { LapRecord, RulingRecord, Sanction, Track, TrackRules } from '../../../shared/race';

const props=defineProps<{
 record:LapRecord;
 track:Track;
 rules:TrackRules;
 penalties:number[];
}>();

const emit=defineEmits<{
 rule:[recordId:string,excursionId:string,sanction:Sanction,penaltyMs:number];
 close:[];
}>();

const time=ref(0);
const playing=ref(false);
let frame=0,last=0;

const review=computed(()=>reviewLap(props.track,props.record));
const live=computed(()=>liveResult(props.track,props.record));
const car=computed(()=>poseAt(props.record.trace.samples,time.value));
const end=computed(()=>props.record.trace.endedAt||1);

const marks=computed<MapMark[]>(()=>{
 const list:MapMark[]=[];
 for(const item of review.value.excursions) {
  list.push({...item.start,kind:'start',label:'离开'});
  if(item.end)list.push({...item.end,kind:'end',label:'回场'});
  if(item.recovery)list.push({...item.recovery,kind:'recovery',label:'合规证据'});
  for(const rejected of item.rejected.slice(-3))
   list.push({...rejected,kind:'rejected',label:'不合规回场'});
 }
 return list;
});

const excursionAtTime=computed(()=>review.value.excursions.find(item=>
 item.startedAt<=time.value&&(item.endedAt===null||time.value<=item.endedAt))??null);
const highlight=computed(()=>excursionAtTime.value?.segment??review.value.excursions[0]?.segment??null);

function toggle() {
 playing.value=!playing.value;
 last=0;
 cancelAnimationFrame(frame);
 if(playing.value)frame=requestAnimationFrame(advance);
}

function advance(now:number) {
 if(!playing.value)return;
 const span=last?Math.min(60,now-last):0;last=now;
 time.value=Math.min(end.value,time.value+span);
 if(time.value>=end.value) {
  playing.value=false;
  return;
 }
 frame=requestAnimationFrame(advance);
}

function step(direction:number) {
 playing.value=false;
 cancelAnimationFrame(frame);
 time.value=Math.max(0,Math.min(end.value,time.value+direction*250));
}

watch(()=>props.record.id,()=>{playing.value=false;cancelAnimationFrame(frame);time.value=0;});

function choose(excursionId:string,sanction:Sanction,penaltyMs=0) {
 emit('rule',props.record.id,excursionId,sanction,penaltyMs);
}

const label=(record:RulingRecord)=>record.sanction==='disqualify'?'取消本圈':'罚时 '+formatTime(record.penaltyMs);
const stateLabel=(state:string)=>state==='unrecovered'?'未回场':state==='recovered'?'已回场':'越界中';
</script>
<template>
<section class="replay" aria-label="本圈回放" data-testid="lap-replay">
 <header class="bar">
  <button type="button" @click="$emit('close')"><ChevronLeft :size="15"/>返回计时</button>
  <b>回放 · {{formatTime(end)}}</b>
  <span class="consistency" :data-consistent="review.consistent">
   <span v-if="review.consistent" class="ok"><ShieldCheck :size="14"/>回放证据与实时记录一致</span>
   <span v-else class="bad"><ShieldAlert :size="14"/>回放证据与实时记录不一致</span>
  </span>
 </header>

 <Circuit :track="track" :car="car" :ghost="null" :next="0" :highlight="highlight" :marks="marks"/>

 <div class="scrub">
  <button type="button" aria-label="后退" @click="step(-1)"><ChevronLeft :size="15"/></button>
  <button type="button" :aria-label="playing?'暂停':'播放'" @click="toggle"><Pause v-if="playing" :size="15"/><Play v-else :size="15"/></button>
  <button type="button" aria-label="前进" @click="step(1)"><ChevronRight :size="15"/></button>
  <input type="range" min="0" :max="end" step="10" :value="time" aria-label="回放进度"
   @input="time=Number(($event.target as HTMLInputElement).value);playing=false"/>
  <output data-testid="replay-time">{{formatTime(time)}}</output>
  <em v-if="excursionAtTime" class="live-off" data-testid="replay-excursion">此刻：第{{excursionAtTime.segment+1}}段 {{stateLabel(excursionAtTime.state)}}</em>
 </div>

 <dl class="result">
  <div><dt>记录用时</dt><dd>{{formatTime(live.baseTime)}}</dd></div>
  <div><dt>罚时</dt><dd>{{formatTime(review.result.penaltyTime)}}</dd></div>
  <div><dt>官方成绩</dt><dd>{{review.result.counted?formatTime(review.result.totalTime):'不计成绩'}}</dd></div>
  <div><dt>结论</dt><dd :data-outcome="review.result.outcome">{{review.result.reason}}</dd></div>
 </dl>

 <article v-for="item in review.excursions" :key="item.id" class="case" :data-excursion="item.id">
  <header>
   <b>第{{item.segment+1}}段</b>
   <span>{{stateLabel(item.state)}} · 离开 {{formatTime(item.startedAt)}}<template v-if="item.endedAt!==null"> · 回场 {{formatTime(item.endedAt)}}</template></span>
   <em>{{currentRuling(record.rulings,item.id)?'已裁定：'+label(currentRuling(record.rulings,item.id)!):'待裁定'}}</em>
  </header>
  <p class="proof">
   实际离开 ({{item.start.x.toFixed(0)}}, {{item.start.y.toFixed(0)}}) ·
   <template v-if="item.end">实际回场 ({{item.end.x.toFixed(0)}}, {{item.end.y.toFixed(0)}})（{{item.rejoin==='gate'?'检查点':'原赛段路廊'}}）</template>
   <template v-else>未记录回场</template> ·
   <template v-if="item.recovery">合规证据 ({{item.recovery.x.toFixed(0)}}, {{item.recovery.y.toFixed(0)}})</template>
   <template v-else>无合规证据</template>
  </p>
  <div v-if="item.state==='recovered'" class="actions">
   <button v-for="ms in penalties" :key="ms" type="button"
    :class="{active:currentRuling(record.rulings,item.id)?.penaltyMs===ms&&currentRuling(record.rulings,item.id)?.sanction==='penalty'}"
    @click="choose(item.id,'penalty',ms)">罚时 {{formatTime(ms)}}</button>
   <button v-if="rules.disqualify" type="button"
    :class="{active:currentRuling(record.rulings,item.id)?.sanction==='disqualify'}"
    @click="choose(item.id,'disqualify')">取消本圈</button>
   <button v-else type="button" disabled>条例未允许取消本圈</button>
  </div>
  <details v-if="rulingHistory(record.rulings,item.id).length" class="history">
   <summary>裁定历史（{{rulingHistory(record.rulings,item.id).length}} 次）</summary>
   <ol>
    <li v-for="entry in rulingHistory(record.rulings,item.id)" :key="entry.id">第{{entry.revision}}版 {{label(entry)}} · {{formatTime(entry.recordedAt)}}</li>
   </ol>
  </details>
 </article>
 <p v-if="!review.excursions.length" class="empty">本圈没有越界记录。</p>
</section></template>
<style scoped>.replay{display:grid;gap:8px;}.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;}.consistency{display:flex;align-items:center;gap:4px;color:#9fbfb2;}.consistency[data-consistent=true]{color:#7ce0a8;}.consistency[data-consistent=false]{color:#ff9b7a;}.scrub{display:flex;align-items:center;gap:6px;}.scrub input{flex:1;min-width:80px;}.scrub output{font-variant-numeric:tabular-nums;color:#ffd098;}.live-off{font-style:normal;color:#ffac82;font-size:12px;}.result{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:4px 12px;margin:0;font-size:12px;}.result div{display:flex;gap:5px;}.result dt{color:#9fbfb2;}.result dd{margin:0;color:#eaf2e7;}.case{display:grid;gap:5px;border:1px solid #688c80;border-radius:5px;padding:8px;font-size:12px;}.case header{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}header span{color:#b4d8c9;}header em{font-style:normal;color:#ffd098;}.proof{margin:0;color:#cfe4da;}.actions{display:flex;gap:5px;flex-wrap:wrap;}.active{border-color:#ffd098;color:#ffd098;}.history summary{cursor:pointer;color:#b4d8c9;}.history ol{margin:4px 0 0;padding-left:18px;color:#cfe4da;}.empty{font-size:12px;color:#9fbfb2;margin:0;}</style>
