import { describe,expect,it } from 'vitest';
import { tracks } from '../src/features/track';
import { LapSession } from '../src/features/timing/model/session-core';
import { reviewLap } from '../src/features/timing/model/replay';
import type { Track } from '../src/shared/race';
import { car,drivePath } from './helpers';

/** Waypoints that follow the centreline and overshoot each gate a little. */
function centrelineLap(track:Track):[number,number,number][] {
 const path:[number,number,number][]=[];
 const count=track.marks.length;
 for(let index=0;index<count;index++) {
  const a=track.marks[index],b=track.marks[(index+1)%count];
  const length=Math.hypot(b.x-a.x,b.y-a.y);
  const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
  const angle=Math.atan2(uy,ux);
  if(index===0)path.push([a.x-ux*30,a.y-uy*30,angle]);
  path.push([a.x+ux*Math.min(20,length/3),a.y+uy*Math.min(20,length/3),angle]);
  path.push([b.x+ux*Math.min(24,length/3),b.y+uy*Math.min(24,length/3),angle]);
 }
 return path;
}

for(const track of tracks) {
 describe('真实赛道 '+track.name,()=>{
  it('沿中心线完成整圈不产生任何越界',()=>{
   const session=new LapSession(track,car(track.marks[0].x,track.marks[0].y),1,180000);
   drivePath(session,centrelineLap(track),14);
   expect(session.termination).toBe('finish');
   expect(session.excursions).toHaveLength(0);
   expect(session.result([]).counted).toBe(true);
  });

  it('偏离中心线但仍在路面内不算越界',()=>{
   const session=new LapSession(track,car(track.marks[0].x,track.marks[0].y),1,180000);
   const [a,b]=track.marks;
   const length=Math.hypot(b.x-a.x,b.y-a.y);
   const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
   const angle=Math.atan2(uy,ux);
   const off=track.width-4; // inside the road, near the edge
   const nx=-uy,ny=ux;
   drivePath(session,[
    [a.x-ux*20,a.y-uy*20,angle],
    [a.x+ux*(length*0.3)+nx*off,a.y+uy*(length*0.3)+ny*off,angle],
    [a.x+ux*(length*0.6)+nx*off,a.y+uy*(length*0.6)+ny*off,angle],
    [b.x+ux*20,b.y+uy*20,angle],
   ],14);
   expect(session.excursions).toHaveLength(0);
  });

  it('越过路缘后回场产生可回放的越界',()=>{
   const session=new LapSession(track,car(track.marks[0].x,track.marks[0].y),1,180000);
   const [a,b]=track.marks;
   const length=Math.hypot(b.x-a.x,b.y-a.y);
   const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length;
   const angle=Math.atan2(uy,ux);
   const nx=-uy,ny=ux;
   const out=track.width+14;
   drivePath(session,[
    [a.x-ux*20,a.y-uy*20,angle],
    [a.x+ux*(length*0.25)+nx*out,a.y+uy*(length*0.25)+ny*out,angle],
    [a.x+ux*(length*0.45)+nx*out,a.y+uy*(length*0.45)+ny*out,angle],
    [a.x+ux*(length*0.55),a.y+uy*(length*0.55),angle],
   ],14);
   expect(session.excursions.length).toBeGreaterThan(0);
   const recovered=session.excursions.filter(item=>item.state==='recovered');
   expect(recovered.length).toBeGreaterThan(0);
   const record=session.toRecord('lap:'+track.id,[]);
   const reviewed=reviewLap(track,record);
   expect(reviewed.consistent).toBe(true);
   // The lap is still running, so the return is recorded but not yet ruled.
   expect(reviewed.result.pending).toBe(true);
  });
 });
}
