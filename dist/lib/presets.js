function transportSizeSpec(population,generations,cases,trainingBanks,validationCases){
 return {population,generations,cases,trainingBanks,validationCases};
}
const pilotSize=transportSizeSpec(6,2,10,1,40);
export const searchSizes={
 planar:{
  pilot:pilotSize,
  quick:transportSizeSpec(24,20,150,3,3000),
  thorough:transportSizeSpec(48,60,600,3,9000),
  explore:transportSizeSpec(96,40,75,2,1500),
  precision:transportSizeSpec(12,12,1200,4,15000),
  extensive:transportSizeSpec(48,60,1200,4,15000)
 },
 physical:{
  pilot:pilotSize,
  quick:transportSizeSpec(12,6,150,3,3000),
  thorough:transportSizeSpec(24,20,600,3,9000)
 },
 formula:{
  pilot:{population:12,generations:10},
  quick:{population:24,generations:40},
  thorough:{population:24,generations:160}
 }
};
export function matchSearchSize(mode,values){
 return Object.keys(searchSizes[mode]).find(key=>
  Object.entries(searchSizes[mode][key]).every(([field,n])=>values[field]===n));
}
