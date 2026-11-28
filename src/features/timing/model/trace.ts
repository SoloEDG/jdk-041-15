import type { LapTrace, Sample } from '../../../shared/race';

/**
 * Samples ending exactly at the finish time, for ghost playback. A lap's
 * periodic samples stop before the finish-line crossing, so the interpolated
 * finish pose is appended when needed.
 */
export function samplesToFinish(trace:LapTrace):Sample[] {
 const samples=trace.samples.map(sample=>({...sample}));
 const finish=trace.splits.find(split=>split.target===0);
 if(finish&&finish.pose.time>samples.at(-1)!.time)samples.push({...finish.pose});
 return samples;
}
