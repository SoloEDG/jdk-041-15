<script setup lang="ts">
import { computed,ref } from 'vue';
import { Flag,ListVideo,TimerReset } from 'lucide-vue-next';
import { Circuit,TrackPicker } from '../features/track';
import { DrivePad } from '../features/drive';
import { SurfaceReadout } from '../features/surface';
import { RaceClock } from '../features/timing';
import { GhostToggle } from '../features/ghost';
import RefereePanel from '../features/timing/ui/RefereePanel.vue';
import LapReplay from '../features/timing/ui/LapReplay.vue';
import { useRace } from './session';
import { formatTime } from '../features/timing/model/clock';

const {
 index,track,controls,car,next,elapsed,racing,best,shown,surface,ghost,
 laps,excursions,rulings,result,rules,penalties,offCourse,
 start,reset,sanction,ruleStored,review,
}=useRace();

const selected=ref<string|null>(null);
const openRecord=computed(()=>laps.value.find(record=>record.id===selected.value)??null);
const summaries=computed(()=>laps.value.map(record=>({record,result:review(track.value,record).result})));

function selectTrack(i:number) { selected.value=null; reset(i); }
function begin() { selected.value=null; start(); }
</script>
<template>
<header><h1><Flag :size="22"/>砾线拉力</h1><TrackPicker :index="index" @select="selectTrack"/></header>
<main>
 <template v-if="openRecord">
  <LapReplay :record="openRecord" :track="track" :rules="rules" :penalties="penalties"
   @rule="ruleStored" @close="selected=null"/>
 </template>
 <template v-else>
  <RaceClock :elapsed="elapsed" :next="next" :count="track.marks.length-1"
   :best="best?.officialTime??best?.time??null" :result="result" :off-course="offCourse"/>
  <Circuit :track="track" :car="car" :ghost="ghost" :next="next"/>
  <div class="tools"><SurfaceReadout :surface="surface"/><b data-testid="speed">{{Math.round(car.speed*26)}} km/h</b></div>
  <div class="controls"><DrivePad @key="controls.set"/>
   <GhostToggle :available="!!best" :active="shown" @toggle="shown=!shown"/>
   <button @click="begin"><TimerReset :size="16"/>{{racing?'重赛':'开始'}}</button></div>

  <RefereePanel :excursions="excursions" :rulings="rulings" :rules="rules" :penalties="penalties" @rule="sanction"/>

  <section v-if="laps.length" class="laps" aria-label="已完成圈">
   <h2><ListVideo :size="16"/>已完成圈</h2>
   <ol>
    <li v-for="entry in summaries" :key="entry.record.id">
     <button type="button" :data-outcome="entry.result.outcome" @click="selected=entry.record.id">
      <span>{{formatTime(entry.result.baseTime)}} · {{entry.result.reason}}</span>
      <b>{{entry.result.counted?formatTime(entry.result.totalTime):'不计成绩'}}</b>
     </button>
    </li>
   </ol>
  </section>
 </template>
</main>
</template>
<style scoped>.laps{display:grid;gap:6px;border-top:1px solid #56716b;padding-top:10px;}h2{margin:0;font-size:14px;display:flex;align-items:center;gap:6px;}.laps ol{list-style:none;margin:0;padding:0;display:grid;gap:5px;}.laps li button{width:100%;justify-content:space-between;padding:6px 8px;text-align:left;}.laps b{color:#ffd098;font-variant-numeric:tabular-nums;}</style>
