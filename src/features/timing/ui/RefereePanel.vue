<script setup lang="ts">
import { computed } from 'vue';
import { Gavel,History,Scale } from 'lucide-vue-next';
import { formatTime } from '../model/clock';
import { currentRuling,rulingHistory } from '../model/referee';
import type { Excursion,RulingRecord,Sanction,TrackRules } from '../../../shared/race';

const props=defineProps<{
 excursions:Excursion[];
 rulings:RulingRecord[];
 rules:TrackRules;
 penalties:number[];
}>();
const emit=defineEmits<{ rule:[string,Sanction,number] }>();

/** Only a proved return can be ruled on; the others keep their own reasons. */
const pending=computed(()=>props.excursions.filter(item=>item.state==='recovered'));
const escaping=computed(()=>props.excursions.filter(item=>item.state==='open'));
const failures=computed(()=>props.excursions.filter(item=>item.state==='unrecovered'));

const label=(record:RulingRecord)=>record.sanction==='disqualify'?'取消本圈':'罚时 '+formatTime(record.penaltyMs);
const angle=(cos:number)=>Math.acos(Math.max(-1,Math.min(1,cos)))*180/Math.PI;
function choose(id:string,sanction:Sanction,penaltyMs=0) {
 emit('rule',id,sanction,penaltyMs);
}
</script>
<template>
<section class="referee" aria-label="裁判裁定">
 <h2><Gavel :size="16"/>裁判裁定</h2>
 <p v-if="!excursions.length" class="empty">本圈没有越界记录。</p>

 <article v-for="item in pending" :key="item.id" class="case" :data-excursion="item.id">
  <header>
   <b>第{{item.segment+1}}段越界</b>
   <span>离开 {{formatTime(item.startedAt)}} · 回场 {{formatTime(item.endedAt)}}</span>
   <em :data-state="item.state">
    {{currentRuling(rulings,item.id)?('已裁定：'+label(currentRuling(rulings,item.id)!)):'待裁定'}}
   </em>
  </header>
  <dl class="proof">
   <div><dt>实际离开</dt><dd data-proof="start">({{item.start.x.toFixed(0)}}, {{item.start.y.toFixed(0)}})</dd></div>
   <div><dt>实际回场</dt><dd v-if="item.end" data-proof="end">({{item.end.x.toFixed(0)}}, {{item.end.y.toFixed(0)}}) · {{item.rejoin==='gate'?'检查点':'原赛段路廊'}}</dd><dd v-else>—</dd></div>
   <div><dt>合规证据</dt><dd v-if="item.recovery" data-proof="recovery">朝向夹角 {{angle(item.recovery.alignment).toFixed(0)}}° · 距中心线 {{item.recovery.distance.toFixed(0)}}</dd><dd v-else>—</dd></div>
   <div><dt>期间记录</dt><dd data-proof="checks">{{item.checks.length}} 次采样 / {{item.rejected.length}} 次不合规回场尝试</dd></div>
  </dl>
  <div class="actions">
   <button v-for="ms in penalties" :key="ms" type="button"
    :class="{active:currentRuling(rulings,item.id)?.sanction==='penalty'&&currentRuling(rulings,item.id)?.penaltyMs===ms}"
    @click="choose(item.id,'penalty',ms)"><Scale :size="14"/>罚时 {{formatTime(ms)}}</button>
   <button v-if="rules.disqualify" type="button"
    :class="{active:currentRuling(rulings,item.id)?.sanction==='disqualify'}"
    @click="choose(item.id,'disqualify')"><Gavel :size="14"/>取消本圈</button>
   <button v-else type="button" disabled title="赛事条例不允许取消本圈">条例不允许取消本圈</button>
  </div>
  <details v-if="rulingHistory(rulings,item.id).length>1" class="history">
   <summary><History :size="13"/>裁定历史（{{rulingHistory(rulings,item.id).length}} 次）</summary>
   <ol>
    <li v-for="record in rulingHistory(rulings,item.id)" :key="record.id">
     <span>第{{record.revision}}版</span> {{label(record)}}
     <time>{{formatTime(record.recordedAt)}}</time>
    </li>
   </ol>
  </details>
 </article>

 <article v-for="item in escaping" :key="item.id" class="case escaping" :data-excursion="item.id">
  <header>
   <b>第{{item.segment+1}}段越界中</b>
   <em data-state="open">待回场</em>
  </header>
  <p>离开于 {{formatTime(item.startedAt)}}。须回到原赛段、沿比赛方向行驶才会清除待判状态；
   邻近另一段道路不算回场。</p>
 </article>

 <article v-for="item in failures" :key="item.id" class="case failure" :data-excursion="item.id">
  <header>
   <b>第{{item.segment+1}}段越界未回场</b>
   <em data-state="unrecovered">独立失败原因</em>
  </header>
  <p>离开于 {{formatTime(item.startedAt)}}，整圈结束时仍未回到原赛段。此圈不可用罚时改为完赛。</p>
 </article>
</section></template>
<style scoped>.referee{display:grid;gap:8px;border-top:1px solid #56716b;padding-top:10px;}h2{margin:0;font-size:14px;display:flex;align-items:center;gap:6px;}.empty{font-size:12px;color:#9fbfb2;margin:0;}.case{display:grid;gap:6px;border:1px solid #688c80;border-radius:5px;padding:8px;font-size:12px;}.case.escaping{border-color:#c98a4b;}.case.failure{border-color:#b4604b;}.case header{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}header span{color:#b4d8c9;}header em{font-style:normal;color:#ffd098;}header em[data-state=open]{color:#ffac82;}header em[data-state=unrecovered]{color:#ff9b7a;}.proof{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:4px 12px;margin:0;}.proof div{display:flex;gap:5px;}.proof dt{color:#9fbfb2;}.proof dd{margin:0;color:#eaf2e7;}.actions{display:flex;gap:5px;flex-wrap:wrap;}.active{border-color:#ffd098;color:#ffd098;}.history summary{display:flex;align-items:center;gap:4px;cursor:pointer;color:#b4d8c9;}.history ol{margin:4px 0 0;padding-left:18px;color:#cfe4da;}.history time{color:#9fbfb2;margin-left:6px;}</style>
