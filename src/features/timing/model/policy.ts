import type { Sanction, Track, TrackRules } from '../../../shared/race';

export const defaultRules:TrackRules={
 penaltyMs:[2000,5000],
 disqualify:true,
 rejoinAlignment:.35,
 recoveryMinSpeed:.05,
 gateRejoin:true,
};

/** Merge the published regulations with the fallback defaults. */
export function rulesFor(track:Track):TrackRules {
 return {...defaultRules,...track.rules};
}

export function penaltyChoices(rules:TrackRules) {
 return [...new Set(rules.penaltyMs.filter(ms=>Number.isFinite(ms)&&ms>0))].sort((a,b)=>a-b);
}

export function sanctionAllowed(rules:TrackRules,sanction:Sanction,penaltyMs=0) {
 if(sanction==='disqualify')return rules.disqualify;
 return penaltyChoices(rules).includes(penaltyMs);
}
