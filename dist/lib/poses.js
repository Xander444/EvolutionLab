// Resting-pose selection is independent of endpoint heading (head/base first).
// Indices refer to the preserved mesh slices; excluded rolls remain available for stress tests.
export function sidePoses(data,mode=0){
 if(![0,1,2].includes(mode))throw Error('Choose observed, model-confirmed, or all-roll stress poses.');
 if(data?.objectSpec&&data.objectSpec.kind!=='irregular')return [{index:0,name:data.stepHulls?'STEP orientation':'Fixed planar pose'}];
 if(mode===1)return Array.from({length:12},(_,index)=>({index,name:`Roll ${index*30}° (stress)`}));
 const poses=(mode===2?data?.confirmedRestingPoses:data?.restingSidePoses)||[{index:0,name:'Left side'},{index:6,name:'Right side'}];
 if(!poses.length||poses.some(p=>!Number.isInteger(p.index)||p.index<0||p.index===12||p.index>=(data?.shapes?.length||13)))throw Error('Invalid resting-pose metadata.');
 return poses;
}
export function posePlan(data,mode,groups,seed,random){
 const poses=sidePoses(data,mode),r=random(seed^0x71b30);
 const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
 // Balance across both approach directions, including odd counts. Shuffle each
 // direction separately so resting side is not tied to offset/yaw boundaries.
 const order=shuffle([...poses]);
 const counts=Array.isArray(groups)?groups:[groups,groups];
 return [0,1].map(k=>shuffle(Array.from({length:counts[k]},(_,i)=>order[(i+(k?counts[0]:0))%order.length])));
}
