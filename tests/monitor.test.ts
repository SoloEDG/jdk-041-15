import { describe,expect,it } from 'vitest';
import { CourseMonitor } from '../src/features/timing/model/excursions';
import { boundaryCrossing,evidenceAt,isCompliant } from '../src/features/timing/model/course';
import { at,observe,poses,square } from './helpers';

describe('越界检测与回场判定',()=>{
 it('在实际穿越路廊边界处开启越界，而不是在粗采样点',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,140],[150,160]]));
  const [excursion]=monitor.list;
  expect(excursion.state).toBe('open');
  expect(excursion.start.y).toBeCloseTo(120,3);
  expect(excursion.start.x).toBeCloseTo(150,3);
  expect(excursion.start.time).toBeCloseTo(22.5,2);
 });

 it('跨两次检测的短越界记录真实首尾与再次合规证据',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,150],[150,105]]));
  expect(monitor.list).toHaveLength(1);
  const [excursion]=monitor.list;
  expect(excursion.state).toBe('recovered');
  expect(excursion.start.y).toBeCloseTo(120,3);
  expect(excursion.end?.y).toBeCloseTo(120,3);
  expect(excursion.recovery?.y).toBeCloseTo(105,3);
  expect(excursion.recovery?.inCorridor).toBe(true);
  expect(excursion.recovery?.forward).toBe(true);
  expect(excursion.recovery?.speed).toBeGreaterThan(0);
  expect(excursion.startedAt).toBeLessThan(excursion.endedAt!);
 });

 it('连续多次检测都在外时仍是一条连续越界并保留期间证据',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,150],[150,170],[150,180],[150,110]]));
  expect(monitor.list).toHaveLength(1);
  expect(monitor.list[0].state).toBe('recovered');
  expect(monitor.list[0].checks.length).toBeGreaterThanOrEqual(3);
  expect(monitor.list[0].checks[0].time).toBeCloseTo(monitor.list[0].startedAt,3);
 });

 it('邻近另一段道路不算回到原赛段',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[250,100],[295,100],[300,150],[300,200]]));
  expect(monitor.isOpen).toBe(true);
  expect(monitor.list[0].state).toBe('open');
  const other=monitor.list[0].checks.find(item=>item.nearestIsOther);
  expect(other).toBeDefined();
  for(const check of monitor.list[0].checks) {
   if(check.distance>square.width)expect(isCompliant(check,square)).toBe(false);
  }
 });

 it('即使同名坐标贴近另一段道路也不清除待判状态',()=>{
  const evidence=evidenceAt(square,0,at(300,200,0,Math.PI/2,2));
  expect(evidence.inCorridor).toBe(false);
  expect(evidence.nearestIsOther).toBe(true);
  expect(isCompliant(evidence,square)).toBe(false);
 });

 it('反向回场不清除待判状态并留下被拒证据',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,[at(150,100,0,0),at(150,150,45,0),at(150,110,90,Math.PI)]);
  expect(monitor.isOpen).toBe(true);
  expect(monitor.list[0].rejected.length).toBeGreaterThan(0);
 });

 it('停在路廊内也不清除待判状态',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,[at(150,100,0,0,2),at(150,150,45,0,2),at(150,110,90,0,0)]);
  expect(monitor.isOpen).toBe(true);
 });

 it('沿原赛段方向移动回场后清除待判状态',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,[at(150,100,0,0),at(150,150,45,0),at(160,110,90,0)]);
  expect(monitor.isOpen).toBe(false);
  const [excursion]=monitor.list;
  expect(excursion.state).toBe('recovered');
  expect(excursion.rejoin).toBe('corridor');
  expect(excursion.recovery?.x).toBeGreaterThanOrEqual(155);
 });

 it('经过原赛段末端检查点也视为合规回场',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[200,100],[200,150]]));
  expect(monitor.isOpen).toBe(true);
  monitor.crossGate(at(300,100,90));
  expect(monitor.isOpen).toBe(false);
  expect(monitor.list[0].rejoin).toBe('gate');
  expect(monitor.list[0].recovery).not.toBeNull();
 });

 it('不同赛段的越界各自独立记录',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[250,100],[250,140],[250,110]]));
  expect(monitor.list).toHaveLength(1);
  expect(monitor.list[0].state).toBe('recovered');
  monitor.setSegment(1);
  observe(monitor,poses([[300,150],[340,150],[300,160]],45,Math.PI/2));
  expect(monitor.list).toHaveLength(2);
  expect(monitor.list[1].state).toBe('recovered');
  expect(monitor.list[1].segment).toBe(1);
 });

 it('结束整圈时仍未回场标记为 unrecovered',()=>{
  const monitor=new CourseMonitor(square,0);
  observe(monitor,poses([[150,100],[150,150],[150,160]]));
  monitor.finish();
  expect(monitor.list[0].state).toBe('unrecovered');
  expect(monitor.list[0].recovery).toBeNull();
 });

 it('越界起点插值精确落在路廊边缘',()=>{
  const crossing=boundaryCrossing(square,0,at(150,100,0),at(150,160,45));
  expect(crossing.y).toBeCloseTo(120,3);
  const back=boundaryCrossing(square,0,at(150,160,45),at(150,100,90));
  expect(back.y).toBeCloseTo(120,3);
 });
});
