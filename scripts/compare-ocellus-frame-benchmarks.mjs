/** Compare retained Chromium frame reports, never unlike resolutions or renderers. */
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const metrics=["observedFps","renderMedianMs","renderP95Ms","intervalMedianMs","intervalP95Ms","medianDrawCalls","medianTriangles"];
function indexGroups(report,label){
 const groups=report[label]?.groups;
 if(!Array.isArray(groups))throw Error("Missing "+label+" groups");
 const byKey=new Map();
 for(const g of groups){
  if(![g.width,g.height,g.dpr].every(v=>Number.isFinite(v)&&v>0)||typeof g.stage!=="string"||
    !Number.isSafeInteger(g.frames)||g.frames<1||!Number.isSafeInteger(g.intervals)||g.intervals<0||g.intervals>=g.frames||
    metrics.some(m=>g[m]!==null&&(!Number.isFinite(g[m])||g[m]<0)))throw Error("Invalid benchmark group");
  const key=[g.width,g.height,g.dpr,g.stage].join(":");
  if(byKey.has(key))throw Error("Duplicate benchmark group: "+key);
  byKey.set(key,g);
 }
 return byKey;
}
export function compareFrameBenchmarks(before,after,minIntervals=5){
 if(!before.renderer||before.renderer!==after.renderer||!before.scope||before.scope!==after.scope)
  throw Error("Incompatible renderer or measurement scope");
 if(!Number.isSafeInteger(minIntervals)||minIntervals<1)throw Error("Invalid minimum intervals");
 const matched=[],unmatched=[],insufficient=[];
 for(const label of ["desktop","portrait"]){
  const a=indexGroups(before,label),b=indexGroups(after,label);
  for(const key of new Set([...a.keys(),...b.keys()])){
   const old=a.get(key),next=b.get(key);
   if(!old||!next){unmatched.push({label,key,missing:old?"after":"before"});continue;}
   if(old.intervals<minIntervals||next.intervals<minIntervals){insufficient.push({label,key,beforeIntervals:old.intervals,afterIntervals:next.intervals});continue;}
   const changes=Object.fromEntries(metrics.map(m=>{
    const x=old[m],y=next[m];
    return [m,{before:x,after:y,delta:x===null||y===null?null:y-x,percent:x===null||y===null||x===0?null:(y-x)/x*100}];
   }));
   matched.push({label,key,width:old.width,height:old.height,dpr:old.dpr,stage:old.stage,
    beforeFrames:old.frames,afterFrames:next.frames,beforeIntervals:old.intervals,afterIntervals:next.intervals,changes});
  }
 }
 return {renderer:before.renderer,scope:before.scope,beforeSource:before.source??null,afterSource:after.source??null,
  minIntervals,matched,unmatched,insufficient};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [before,after,min]=process.argv.slice(2);
 if(!before||!after)throw Error("Usage: node scripts/compare-ocellus-frame-benchmarks.mjs BEFORE.json AFTER.json [MIN_INTERVALS]");
 console.log(JSON.stringify(compareFrameBenchmarks(JSON.parse(readFileSync(before,"utf8")),JSON.parse(readFileSync(after,"utf8")),min===undefined?5:Number(min)),null,2));
}
