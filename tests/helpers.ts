import type { Car, Sample, Track } from '../src/shared/race';

/** Square test circuit, width 20: corridor edge at distance 20. */
export const square:Track={
 id:'square',
 name:'测试方环',
 width:20,
 gravel:[],
 rules:{penaltyMs:[2000,5000],disqualify:true},
 marks:[{x:100,y:100},{x:300,y:100},{x:300,y:300},{x:100,y:300}],
};

export const at=(x:number,y:number,time:number,angle=0,speed=2):Sample=>({x,y,angle,speed,time});

export function poses(points:[number,number][],step=45,angle=0,speed=2):Sample[] {
 return points.map(([x,y],index)=>at(x,y,index*step,angle,speed));
}

export function observe(monitor:{update:(a:Sample,b:Sample)=>void},samples:Sample[]) {
 for(let i=1;i<samples.length;i++)monitor.update(samples[i-1],samples[i]);
}

export const car=(x:number,y:number,angle=0,speed=2):Car=>({x,y,angle,speed});

/** Feed a scripted polyline to a lap session, one frame per segment slice. */
export function drivePath(
 session:{step:(before:Car,after:Car,span:number)=>boolean},
 points:[number,number,number][],
 framesPerPoint=10,
 frameMs=16.667,
) {
 let previous=car(points[0][0],points[0][1],points[0][2]);
 for(let i=1;i<points.length;i++) {
  const [x,y,angle]=points[i];
  const target=car(x,y,angle);
  for(let slice=1;slice<=framesPerPoint;slice++) {
   const t=slice/framesPerPoint;
   const after=car(
    previous.x+(target.x-previous.x)*t,
    previous.y+(target.y-previous.y)*t,
    angle,
   );
   if(session.step(previous,after,frameMs))return;
   previous=after;
  }
 }
}
