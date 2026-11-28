import { describe,expect,it,beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import RefereePanel from '../src/features/timing/ui/RefereePanel.vue';
import LapReplay from '../src/features/timing/ui/LapReplay.vue';
import { CourseMonitor } from '../src/features/timing/model/excursions';
import { rulesFor } from '../src/features/timing/model/policy';
import { appendRuling } from '../src/features/timing/model/referee';
import { LapSession } from '../src/features/timing/model/session-core';
import type { Excursion,RulingRecord } from '../src/shared/race';
import { car,drivePath,observe,poses,square } from './helpers';

const rules=rulesFor(square);

function recovered():Excursion {
 const monitor=new CourseMonitor(square,0);
 observe(monitor,poses([[150,100],[150,150],[160,105]]));
 return monitor.list[0];
}

function escaped():Excursion {
 const monitor=new CourseMonitor(square,0);
 observe(monitor,poses([[150,100],[150,150],[150,170]]));
 monitor.finish();
 return monitor.list[0];
}

beforeEach(()=>{localStorage.clear();});

describe('裁判面板',()=>{
 it('只对已回场的越界提供条例允许的裁定',async()=>{
  const wrapper=mount(RefereePanel,{
   props:{excursions:[recovered()],rulings:[] as RulingRecord[],rules,penalties:rules.penaltyMs},
  });
  const buttons=wrapper.findAll('.actions button');
  expect(buttons.map(button=>button.text())).toEqual(['罚时 0:02.00','罚时 0:05.00','取消本圈']);
  await buttons[1].trigger('click');
  expect(wrapper.emitted('rule')?.[0]).toEqual([recovered().id,'penalty',5000]);
 });

 it('条例不允许取消本圈时不显示该按钮',()=>{
  const wrapper=mount(RefereePanel,{
   props:{excursions:[recovered()],rulings:[],rules:{...rules,disqualify:false},penalties:rules.penaltyMs},
  });
  const labels=wrapper.findAll('.actions button').map(button=>button.text());
  expect(labels).not.toContain('取消本圈');
  expect(wrapper.text()).toContain('条例不允许取消本圈');
 });

 it('未回场的越界只显示独立失败原因，不提供改判按钮',()=>{
  const wrapper=mount(RefereePanel,{
   props:{excursions:[escaped()],rulings:[],rules,penalties:rules.penaltyMs},
  });
  expect(wrapper.findAll('.actions button')).toHaveLength(0);
  expect(wrapper.text()).toContain('独立失败原因');
  expect(wrapper.text()).toContain('不可用罚时改为完赛');
 });

 it('显示实际首尾与合规证据，并展示完整裁定历史',()=>{
  const excursion=recovered();
  const records=appendRuling(rules,[],excursion.id,'penalty',2000,100);
  const more=appendRuling(rules,records,excursion.id,'disqualify',0,200);
  const wrapper=mount(RefereePanel,{
   props:{excursions:[excursion],rulings:more,rules,penalties:rules.penaltyMs},
  });
  expect(wrapper.find('[data-proof=start]').text()).toContain('150');
  expect(wrapper.find('[data-proof=end]').text()).toContain('原赛段路廊');
  expect(wrapper.find('[data-proof=recovery]').text()).toContain('朝向夹角');
  expect(wrapper.find('.history').text()).toContain('裁定历史（2 次）');
  expect(wrapper.find('.history').text()).toContain('第1版');
  expect(wrapper.find('.history').text()).toContain('第2版');
 });
});

function cutLapRecord() {
 const session=new LapSession(square,car(100,100),1,180000);
 drivePath(session,[
  [100,100,0],[150,100,0],[150,200,Math.PI/2],[280,150,1],[300,110,Math.PI/2],
  [300,310,Math.PI/2],[290,300,Math.PI],[90,300,Math.PI],[100,290,-Math.PI/2],[100,90,-Math.PI/2],
 ]);
 return session.toRecord('lap:u',[]);
}

describe('回放界面',()=>{
 it('显示实时成绩与回放成绩一致的证据',async()=>{
  const record=cutLapRecord();
  const wrapper=mount(LapReplay,{props:{record,track:square,rules,penalties:rules.penaltyMs}});
  await nextTick();
  expect(wrapper.find('[data-testid=lap-replay]').exists()).toBe(true);
  expect(wrapper.text()).toContain('回放证据与实时记录一致');
  expect(wrapper.find('[data-testid=replay-time]').text()).toBe('0:00.00');
 });

 it('拖动进度后显示该时刻所处的越界',async()=>{
  const record=cutLapRecord();
  const excursion=record.excursions[0];
  const wrapper=mount(LapReplay,{props:{record,track:square,rules,penalties:rules.penaltyMs}});
  await wrapper.find('input[type=range]').setValue(String(Math.round((excursion.startedAt+excursion.endedAt!)/2)));
  await nextTick();
  expect(wrapper.find('[data-testid=replay-excursion]').exists()).toBe(true);
  expect(wrapper.find('[data-testid=replay-excursion]').text()).toContain('第1段');
 });

 it('回放中的裁定通过事件交给上层追加，不直接改记录',async()=>{
  const record=cutLapRecord();
  const wrapper=mount(LapReplay,{props:{record,track:square,rules,penalties:rules.penaltyMs}});
  const button=wrapper.findAll('.case .actions button').find(item=>item.text().includes('罚时 0:05.00'))!;
  await button.trigger('click');
  expect(wrapper.emitted('rule')?.[0]).toEqual([record.id,record.excursions[0].id,'penalty',5000]);
  expect(record.rulings).toHaveLength(0);
 });

 it('记录中的旧版本裁定在回放中仍可查',async()=>{
  const base=cutLapRecord();
  const excursions=base.excursions;
  const rulings=appendRuling(rules,[],excursions[0].id,'penalty',2000,50);
  const withRulings={...base,rulings:appendRuling(rules,rulings,excursions[0].id,'disqualify',0,60)};
  const wrapper=mount(LapReplay,{props:{record:withRulings,track:square,rules,penalties:rules.penaltyMs}});
  await nextTick();
  const history=wrapper.find('.history');
  expect(history.exists()).toBe(true);
  expect(history.text()).toContain('第1版');
  expect(history.text()).toContain('第2版');
 });
});
