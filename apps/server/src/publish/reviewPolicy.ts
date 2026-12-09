export function canMerge(eligible:boolean, current:string, requested:string, approved:boolean, quality:string|null){
  return eligible && current===requested && approved && quality==='success';
}
