import { describe,expect,it,beforeEach,vi } from 'vitest';
import { deleteLap,readLaps,saveLap,writeLaps } from '../src/features/timing/lib/storage';
import { LapSession } from '../src/features/timing/model/session-core';
import { appendRuling } from '../src/features/timing/model/referee';
import { rulesFor } from '../src/features/timing/model/policy';
import type { LapRecord } from '../src/shared/race';
import { car,drivePath,square } from './helpers';

function finishedRecord(id='lap:1'):LapRecord {
 const session=new LapSession(square,car(100,100),1,180000);
 drivePath(session,[
  [100,100,0],[310,100,0],[300,110,Math.PI/2],[300,310,Math.PI/2],
  [290,300,Math.PI],[90,300,Math.PI],[100,290,-Math.PI/2],[100,90,-Math.PI/2],
 ]);
 return session.toRecord(id,[]);
}

beforeEach(()=>{localStorage.clear();});

describe('记录存储',()=>{
 it('保存并按赛道读回完整记录',()=>{
  const record=finishedRecord();
  const laps=saveLap(square,[],record);
  expect(laps).toHaveLength(1);
  const loaded=readLaps(square);
  expect(loaded).toHaveLength(1);
  expect(loaded[0].id).toBe(record.id);
  expect(loaded[0].trace.samples.length).toBe(record.trace.samples.length);
  expect(loaded[0].trackId).toBe(square.id);
 });

 it('拒绝被篡改的时间轴',()=>{
  const record=finishedRecord();
  const broken={
   ...record,
   trace:{...record.trace,samples:record.trace.samples.map((sample,index)=>
    index===3?{...sample,time:sample.time-1000}:sample)},
  };
  writeLaps(square,[broken as LapRecord]);
  expect(readLaps(square)).toHaveLength(0);
 });

 it('拒绝未通过校验的裁定记录',()=>{
  const record=finishedRecord();
  const broken={...record,rulings:[{id:'r1',excursionId:'x1',sanction:'banana',penaltyMs:1,revision:1,recordedAt:1}]};
  writeLaps(square,[broken as unknown as LapRecord]);
  expect(readLaps(square)).toHaveLength(0);
 });

 it('其他赛道的记录不会串到当前赛道',()=>{
  const record=finishedRecord();
  saveLap(square,[],record);
  expect(readLaps({...square,id:'other'})).toHaveLength(0);
 });

 it('同一圈重存会替换而不是重复',()=>{
  const record=finishedRecord();
  let laps=saveLap(square,[],record);
  const recovered=record.excursions[0];
  const updated=recovered
   ?{...record,rulings:appendRuling(rulesFor(square),[],recovered.id,'penalty',2000,100)}
   :{...record};
  laps=saveLap(square,laps,updated);
  expect(laps).toHaveLength(1);
  expect(readLaps(square)[0].rulings).toHaveLength(recovered?1:0);
 });

 it('删除指定圈',()=>{
  const record=finishedRecord();
  saveLap(square,[],record);
  expect(deleteLap(square,readLaps(square),record.id)).toHaveLength(0);
  expect(readLaps(square)).toHaveLength(0);
 });

 it('超出配额时保留最新一圈而不是全部丢失',()=>{
  const first=finishedRecord('lap:old');
  const second=finishedRecord('lap:new');
  const original=localStorage.setItem.bind(localStorage);
  let calls=0;
  vi.spyOn(localStorage,'setItem').mockImplementation((key:string,value:string) => {
   calls++;
   if(calls===1)throw new DOMException('quota','QuotaExceededError');
   original(key,value);
  });
  const laps=saveLap(square,[first],second);
  expect(laps[0].id).toBe('lap:new');
  expect(readLaps(square)).toHaveLength(1);
  expect(readLaps(square)[0].id).toBe('lap:new');
  vi.restoreAllMocks();
 });

 it('没有可写空间时保留内存中的原有列表',()=>{
  vi.spyOn(localStorage,'setItem').mockImplementation(()=>{throw new DOMException('quota','QuotaExceededError');});
  const existing=[finishedRecord('lap:keep')];
  const result=saveLap(square,existing,finishedRecord('lap:drop'));
  expect(result).toBe(existing);
  vi.restoreAllMocks();
 });
});
