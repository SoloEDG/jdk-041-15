import { describe,expect,it } from 'vitest';
import { appendRuling,currentRuling,rulingHistory } from '../src/features/timing/model/referee';
import { evaluateLap,sanctionOptions } from '../src/features/timing/model/result';
import { rulesFor,sanctionAllowed } from '../src/features/timing/model/policy';
import { CourseMonitor } from '../src/features/timing/model/excursions';
import type { LapTrace } from '../src/shared/race';
import { observe,poses,square } from './helpers';

function recoveredMonitor() {
 const monitor=new CourseMonitor(square,0);
 observe(monitor,poses([[150,100],[150,150],[160,105]]));
 return monitor;
}

const trace=(endedAt:number,termination:LapTrace['termination']='finish'):LapTrace=>({
 trackId:square.id,
 samples:poses([[150,100],[150,150],[160,105]]),
 splits:[],
 endedAt,
 termination,
});

describe('裁判裁定',()=>{
 it('只能在条例允许的罚时中选择，且条例禁用时不能取消本圈',()=>{
  const [excursion]=recoveredMonitor().list;
  const rules=rulesFor(square);
  expect(()=>appendRuling(rules,[],excursion.id,'penalty',2000,100)).not.toThrow();
  expect(()=>appendRuling(rules,[],excursion.id,'penalty',1234,100)).toThrow();
  expect(()=>appendRuling({...rules,disqualify:false},[],excursion.id,'disqualify',0,100)).toThrow();
  expect(sanctionAllowed(rules,'disqualify')).toBe(true);
  expect(sanctionAllowed({...rules,disqualify:false},'disqualify')).toBe(false);
 });

 it('北岭碎石场条例未允许取消本圈',()=>{
  const options=sanctionOptions({...square,id:'ridge',rules:{penaltyMs:[3000,8000],disqualify:false}});
  expect(options.disqualify).toBe(false);
  expect(options.penalties).toEqual([3000,8000]);
 });

 it('改变选择时追加新版本，旧裁定仍可查询',()=>{
  const [excursion]=recoveredMonitor().list;
  const rules=rulesFor(square);
  let records=appendRuling(rules,[],excursion.id,'penalty',2000,100);
  records=appendRuling(rules,records,excursion.id,'disqualify',0,200);
  records=appendRuling(rules,records,excursion.id,'penalty',5000,300);
  expect(records).toHaveLength(3);
  expect(rulingHistory(records,excursion.id).map(item=>item.revision)).toEqual([1,2,3]);
  expect(rulingHistory(records,excursion.id).map(item=>item.sanction))
   .toEqual(['penalty','disqualify','penalty']);
  expect(currentRuling(records,excursion.id)?.penaltyMs).toBe(5000);
 });

 it('最新裁定为罚时时官方成绩 = 记录用时 + 罚时',()=>{
  const [excursion]=recoveredMonitor().list;
  const rules=rulesFor(square);
  let records=appendRuling(rules,[],excursion.id,'disqualify',0,100);
  records=appendRuling(rules,records,excursion.id,'penalty',5000,200);
  const result=evaluateLap(square,trace(1000),[excursion],records);
  expect(result.outcome).toBe('finished');
  expect(result.penaltyTime).toBe(5000);
  expect(result.totalTime).toBe(6000);
  expect(result.counted).toBe(true);
 });

 it('最新裁定为取消本圈时不产生官方成绩',()=>{
  const [excursion]=recoveredMonitor().list;
  const rules=rulesFor(square);
  let records=appendRuling(rules,[],excursion.id,'penalty',2000,100);
  records=appendRuling(rules,records,excursion.id,'disqualify',0,200);
  const result=evaluateLap(square,trace(1000),[excursion],records);
  expect(result.outcome).toBe('disqualified');
  expect(result.counted).toBe(false);
  expect(result.penaltyTime).toBe(0);
  expect(result.totalTime).toBe(1000);
 });

 it('回场但未裁定时等待裁定，不计成绩',()=>{
  const [excursion]=recoveredMonitor().list;
  const result=evaluateLap(square,trace(1000),[excursion],[]);
  expect(result.outcome).toBe('pending');
  expect(result.pending).toBe(true);
  expect(result.counted).toBe(false);
 });

 it('未回场圈保留独立失败原因，迟到罚时不能改为完赛',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,150],[150,160]]));
  monitor.finish();
  const excursions=monitor.list;
  const before=evaluateLap(square,trace(1000),excursions,[]);
  expect(before.outcome).toBe('off-course');
  expect(before.counted).toBe(false);

  const rules=rulesFor(square);
  const records=appendRuling(rules,[],excursions[0].id,'penalty',5000,1200);
  const after=evaluateLap(square,trace(1000),excursions,records);
  expect(after.outcome).toBe('off-course');
  expect(after.counted).toBe(false);
  expect(after.reason).toContain('未回到原赛段');
 });

 it('超时且未回场仍保留越界失败原因',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,150]]));
  monitor.finish();
  const result=evaluateLap(square,trace(180000,'timeout'),monitor.list,[]);
  expect(result.outcome).toBe('off-course');
  expect(result.reason).toContain('计时结束仍在外');
 });

 it('中途放弃且未回场保留中止原因',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,150]]));
  monitor.finish();
  const result=evaluateLap(square,trace(5000,'retired'),monitor.list,[]);
  expect(result.outcome).toBe('off-course');
  expect(result.reason).toContain('本圈中止');
 });
});
