import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import App from '../src/app/App.vue';
import { LapSession } from '../src/features/timing/model/session-core';
import { appendRuling } from '../src/features/timing/model/referee';
import { rulesFor } from '../src/features/timing/model/policy';
import { tracks } from '../src/features/track';
import type { LapRecord } from '../src/shared/race';
import { car,drivePath } from './helpers';

beforeEach(()=>{localStorage.clear();});
afterEach(()=>{vi.restoreAllMocks();});

/** A completed cut lap on the real 'valley' circuit, written as the app would. */
function seededLap():LapRecord {
 const track=tracks[0];
 const path:[number,number,number][]=[
  [220,320,0],[320,320,0],[320,290,0],[330,320,0],[630,320,0],
  [700,300,-Math.PI/2],[710,220,-Math.PI/2],[660,160,-Math.PI/2],
  [602,104,Math.PI],[400,104,Math.PI],[250,105,Math.PI],[150,150,Math.PI*0.75],
  [120,220,Math.PI*0.5],[160,300,Math.PI*0.5],[220,330,0],
 ];
 const session=new LapSession(track,car(220,320),1,180000);
 drivePath(session,path,12);
 const recovered=session.excursions.find(item=>item.state==='recovered');
 const rulings=recovered?appendRuling(rulesFor(track),[],recovered.id,'penalty',5000,session.trace.endedAt):[];
 return session.toRecord('lap:seeded',rulings);
}

async function switchTrack(wrapper:ReturnType<typeof mount>,index:number) {
 const select=wrapper.find('select');
 await select.setValue(String(index));
 await nextTick();
}

describe('应用集成',()=>{
 it('开始后时钟运行且按钮变为重赛',async()=>{
  const wrapper=mount(App,{attachTo:document.body});
  await nextTick();
  expect(wrapper.find('[data-testid=circuit]').exists()).toBe(true);
  expect(wrapper.find('[data-testid=race-time]').text()).toBe('0:00.00');

  await wrapper.findAll('button').find(button=>button.text().includes('开始'))!.trigger('click');
  await new Promise(resolve=>setTimeout(resolve,320));
  await nextTick();
  expect(wrapper.find('[data-testid=race-time]').text()).not.toBe('0:00.00');
  expect(wrapper.findAll('button').some(button=>button.text().includes('重赛'))).toBe(true);
  wrapper.unmount();
 });

 it('已保存圈出现在列表中，打开后显示实时与回放一致的官方成绩',async()=>{
  const record=seededLap();
  localStorage.setItem('gravel-clock:laps:2:'+tracks[0].id,JSON.stringify([record]));

  const wrapper=mount(App,{attachTo:document.body});
  await nextTick();
  // Re-read stored laps by switching away and back (same as changing track).
  await switchTrack(wrapper,1);
  await switchTrack(wrapper,0);
  const list=wrapper.find('.laps');
  expect(list.exists()).toBe(true);

  await list.find('button').trigger('click');
  await nextTick();
  const replay=wrapper.find('[data-testid=lap-replay]');
  expect(replay.exists()).toBe(true);
  expect(replay.text()).toContain('回放证据与实时记录一致');
  expect(replay.text()).toContain('完赛（含罚时）');
  wrapper.unmount();
 });

 it('回放中改判为取消本圈后，官方成绩立即变为不计成绩',async()=>{
  const record=seededLap();
  expect(record.rulings.length).toBeGreaterThan(0);
  localStorage.setItem('gravel-clock:laps:2:'+tracks[0].id,JSON.stringify([record]));

  const wrapper=mount(App,{attachTo:document.body});
  await nextTick();
  await switchTrack(wrapper,1);
  await switchTrack(wrapper,0);
  await wrapper.find('.laps button').trigger('click');
  await nextTick();

  const cancel=wrapper.findAll('[data-testid=lap-replay] button').find(button=>button.text()==='取消本圈')!;
  await cancel.trigger('click');
  await nextTick();
  expect(wrapper.find('[data-testid=lap-replay]').text()).toContain('取消本圈：第');
  expect(wrapper.find('[data-testid=lap-replay]').text()).toContain('段越界');
  expect(wrapper.find('[data-testid=lap-replay]').text()).toContain('不计成绩');
  // The previous penalty ruling must still be queryable.
  expect(wrapper.find('[data-testid=lap-replay] .history').text()).toContain('第1版');
  wrapper.unmount();
 });
});
