<script setup lang="ts">
import { Timer } from 'lucide-vue-next';
import { formatTime } from '../model/clock';
import type { LapResult } from '../../../shared/race';
defineProps<{
 elapsed:number;
 next:number;
 count:number;
 best:number|null;
 result:LapResult|null;
 offCourse:boolean;
}>();
</script>
<template>
<section class="times" aria-label="赛事计时">
 <div><Timer :size="17" />用时 <b data-testid="race-time">{{formatTime(elapsed)}}</b></div>
 <div>检查点 <b data-testid="gate">{{next===0?count:next-1}} / {{count}}</b></div>
 <div>个人最佳 <b data-testid="best">{{formatTime(best)}}</b></div>
 <div v-if="result&&result.outcome!=='running'" class="official" data-testid="official-time">官方成绩
  <b>{{formatTime(result.baseTime)}}</b>
  <span v-if="result.penaltyTime" data-testid="penalty">+{{formatTime(result.penaltyTime)}}</span>
  <template v-if="result.counted"><strong>=</strong><strong>{{formatTime(result.totalTime)}}</strong></template>
  <em v-else>不计成绩</em>
 </div>
 <div v-else-if="result&&result.penaltyTime" class="official" data-testid="official-time">
  当前罚时 <span>{{formatTime(result.penaltyTime)}}</span>
 </div>
 <p v-if="result&&result.outcome!=='running'" role="status" :data-outcome="result.outcome" :class="result.outcome">{{result.reason}}</p>
 <p v-else-if="offCourse" class="warn" role="alert" data-testid="off-course">已离开当前赛段：须回到原赛段、沿比赛方向行驶，才会清除待判状态。</p>
</section></template>
<style scoped>.times{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;font-size:13px;}.times > div{display:flex;gap:5px;align-items:center;flex-wrap:wrap;}.times b{font-variant-numeric:tabular-nums;color:#ffd098;}.official{grid-column:1/-1;}.official span{color:#ffac82;}.official strong{color:#bef0e0;font-variant-numeric:tabular-nums;}.official em{color:#ffac82;font-style:normal;}p{grid-column:1/-1;margin:0;}p.off-course{color:#ff9b7a;}p.warn{color:#ffac82;}</style>
