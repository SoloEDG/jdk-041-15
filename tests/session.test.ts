import { describe,expect,it } from 'vitest';
import { LapSession } from '../src/features/timing/model/session-core';
import { replayExcursions,reviewLap } from '../src/features/timing/model/replay';
import { appendRuling } from '../src/features/timing/model/referee';
import { rulesFor } from '../src/features/timing/model/policy';
import { samplesToFinish } from '../src/features/timing/model/trace';
import type { RulingRecord,Track } from '../src/shared/race';
import { car,drivePath,square } from './helpers';

const cleanPath:[number,number,number][]=[
 [100,100,0],[310,100,0],[300,110,Math.PI/2],[300,310,Math.PI/2],
 [290,300,Math.PI],[90,300,Math.PI],[100,290,-Math.PI/2],[100,90,-Math.PI/2],
];
const cutPath:[number,number,number][]=[
 [100,100,0],[150,100,0],[150,200,Math.PI/2],[280,150,1],[300,110,Math.PI/2],
 [300,310,Math.PI/2],[290,300,Math.PI],[90,300,Math.PI],[100,290,-Math.PI/2],[100,90,-Math.PI/2],
];

describe('整圈计时',()=>{
 it('干净整圈完赛并计成绩',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cleanPath);
  expect(session.finished).toBe(true);
  expect(session.termination).toBe('finish');
  const result=session.result([]);
  expect(result.outcome).toBe('finished');
  expect(result.counted).toBe(true);
  expect(result.penaltyTime).toBe(0);
  expect(result.totalTime).toBe(result.baseTime);
 });

 it('越界后经赛段回场，官方成绩含罚时',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cutPath);
  expect(session.termination).toBe('finish');
  const recovered=session.excursions.filter(item=>item.state==='recovered');
  expect(recovered.length).toBeGreaterThan(0);
  expect(recovered[0].recovery).not.toBeNull();

  const pending=session.result([]);
  expect(pending.outcome).toBe('pending');
  expect(pending.counted).toBe(false);

  const rulings=appendRuling(rulesFor(square),[],recovered[0].id,'penalty',5000,100);
  const result=session.result(rulings);
  expect(result.outcome).toBe('finished');
  expect(result.penaltyTime).toBe(5000);
  expect(result.totalTime).toBe(result.baseTime+5000);
  expect(result.counted).toBe(true);
 });

 it('超时且未回场的整圈为独立失败',()=>{
  const session=new LapSession(square,car(200,100,Math.PI/2),1,1000);
  let previous=car(200,100,Math.PI/2);
  for(let i=0;i<200&&!session.finished;i++) {
   const after=car(200,100+(i+1)*10,Math.PI/2);
   session.step(previous,after,40);
   previous=after;
  }
  expect(session.termination).toBe('timeout');
  const result=session.result([]);
  expect(result.outcome).toBe('off-course');
  expect(result.counted).toBe(false);
  expect(result.reason).toContain('未回到原赛段');
  expect(result.reason).toContain('计时结束仍在外');
 });

 it('超时但已回场只是未完成，不算越界失败',()=>{
  const session=new LapSession(square,car(100,100),1,800);
  drivePath(session,[[100,100,0],[150,100,0],[150,150,0],[150,110,0]],20);
  expect(session.termination).toBe('timeout');
  const result=session.result([]);
  expect(result.outcome).toBe('timeout');
  expect(result.reason).not.toContain('未回到原赛段');
 });

 it('中途放弃留下 retired 记录且不可当完赛',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,[[100,100,0],[150,100,0]]);
  session.retire(car(150,100));
  expect(session.termination).toBe('retired');
  const result=session.result([]);
  expect(result.outcome).toBe('retired');
  expect(result.counted).toBe(false);
 });

 it('幽灵采样在完赛时间点收尾',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cleanPath);
  const samples=samplesToFinish(session.trace);
  expect(samples.at(-1)!.time).toBeCloseTo(session.trace.endedAt,6);
  expect(samples[0].time).toBe(0);
 });
});

describe('回放一致性',()=>{
 it('回放复现每条越界的证据细节',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cutPath);
  const record=session.toRecord('lap:1',[]);
  const replay=replayExcursions(square,record.trace);
  expect(replay).toHaveLength(record.excursions.length);
  for(let index=0;index<replay.length;index++) {
   const live=record.excursions[index],again=replay[index];
   expect(again.id).toBe(live.id);
   expect(again.state).toBe(live.state);
   expect(again.segment).toBe(live.segment);
   expect(again.startedAt).toBeCloseTo(live.startedAt,6);
   expect(again.endedAt).toBeCloseTo(live.endedAt!,6);
   expect(again.recovery?.x).toBeCloseTo(live.recovery!.x,6);
   expect(again.recovery?.y).toBeCloseTo(live.recovery!.y,6);
  }
  expect(reviewLap(square,record).consistent).toBe(true);
 });

 it('回放成绩与实时成绩完全一致',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cutPath);
  const recovered=session.excursions.find(item=>item.state==='recovered')!;
  const rulings:RulingRecord[]=appendRuling(rulesFor(square),[],recovered.id,'penalty',2000,100);
  const record=session.toRecord('lap:2',rulings);
  const live=session.result(rulings);
  const reviewed=reviewLap(square,record);
  expect(reviewed.result.outcome).toBe(live.outcome);
  expect(reviewed.result.baseTime).toBeCloseTo(live.baseTime,6);
  expect(reviewed.result.penaltyTime).toBe(live.penaltyTime);
  expect(reviewed.result.totalTime).toBeCloseTo(live.totalTime,6);
 });

 it('篡改记录中的越界证据会被回放识别为不一致',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cutPath);
  const record=session.toRecord('lap:3',[]);
  const tampered={
   ...record,
   excursions:record.excursions.map(item=>({...item,recovery:item.recovery?{...item.recovery,x:item.recovery.x+40}:null})),
  };
  expect(reviewLap(square,tampered).consistent).toBe(false);
 });

 it('篡改记录中的越界状态同样会被识别',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cutPath);
  const record=session.toRecord('lap:3b',[]);
  const tampered={...record,excursions:record.excursions.map(item=>({...item,state:'unrecovered' as const}))};
  expect(reviewLap(square,tampered).consistent).toBe(false);
 });
});

describe('单圈已保存记录',()=>{
 it('保存后再次裁定不会改动旧版本',()=>{
  const session=new LapSession(square,car(100,100),1,180000);
  drivePath(session,cutPath);
  const recovered=session.excursions.find(item=>item.state==='recovered')!;
  const first=appendRuling(rulesFor(square),[],recovered.id,'penalty',2000,100);
  const record=session.toRecord('lap:4',first);
  const snapshot=JSON.stringify(record.rulings);
  const second=appendRuling(rulesFor(square),record.rulings,recovered.id,'disqualify',0,200);
  expect(JSON.stringify(record.rulings)).toBe(snapshot);
  expect(second).toHaveLength(2);
  expect(second[0]).toEqual(first[0]);
 });

 it('不同赛道的条例决定可选裁定',()=>{
  const ridge:Track={...square,id:'ridge',rules:{penaltyMs:[3000,8000],disqualify:false}};
  const session=new LapSession(ridge,car(100,100),1,180000);
  drivePath(session,cutPath);
  const recovered=session.excursions.find(item=>item.state==='recovered')!;
  expect(()=>appendRuling(rulesFor(ridge),[],recovered.id,'disqualify',0,10)).toThrow();
  expect(()=>appendRuling(rulesFor(ridge),[],recovered.id,'penalty',2000,10)).toThrow();
  expect(appendRuling(rulesFor(ridge),[],recovered.id,'penalty',8000,10)).toHaveLength(1);
 });
});
