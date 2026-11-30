/** Frame-cadence and synchronous render-call timing, NOT isolated GPU
 * time. The CI browser uses SwiftShader and loopback diagnostics. */
const phases=["inner-void","after-inner","outer-void","after-outer"];
function percentile(values,p){
 const sorted=[...values].sort((a,b)=>a-b);
 return sorted[Math.max(0,Math.ceil(sorted.length*p)-1)];
}
export function summarizeFrameBenchmark(samples){
 if(!Array.isArray(samples)||samples.length<2)throw Error("Missing render timing samples");
 const groups=new Map();
 let previous;
 for(const s of samples){
  if(![s.at,s.renderMs,s.width,s.height,s.dpr,s.tick,s.calls,s.triangles].every(Number.isFinite)||
    s.renderMs<0||s.width<1||s.height<1||s.dpr<=0||s.tick<0||
    s.calls<0||s.triangles<0||!Number.isSafeInteger(s.attempt)||s.attempt<1||!Number.isSafeInteger(s.sequence)||s.sequence<1||typeof s.stage!=="string"||typeof s.live!=="boolean"||
    (previous&&(s.at<previous.at||s.sequence<=previous.sequence||s.attempt<previous.attempt)))throw Error("Invalid render timing sample: "+JSON.stringify(s));
  const p=previous;previous=s;
  if(!s.live||!phases.includes(s.stage)||s.tick<8||s.tick>59)continue;
  const key=[s.width,s.height,s.dpr,s.stage].join(":");
  const g=groups.get(key)??{width:s.width,height:s.height,dpr:s.dpr,stage:s.stage,render:[],interval:[],calls:[],triangles:[]};
  groups.set(key,g);
  g.render.push(s.renderMs);g.calls.push(s.calls);g.triangles.push(s.triangles);
  // Do not treat a resize, phase change, or reset as a frame interval.
  if(p?.live&&p.attempt===s.attempt&&s.sequence===p.sequence+1&&s.at>p.at&&p.stage===s.stage&&p.width===s.width&&p.height===s.height&&p.dpr===s.dpr&&s.tick>=p.tick&&p.tick>=8)
   g.interval.push(s.at-p.at);
 }
 return [...groups.values()].map(g=>({
  width:g.width,height:g.height,dpr:g.dpr,stage:g.stage,frames:g.render.length,intervals:g.interval.length,
  renderMedianMs:percentile(g.render,.5),renderP95Ms:percentile(g.render,.95),
  intervalMedianMs:g.interval.length?percentile(g.interval,.5):null,
  intervalP95Ms:g.interval.length?percentile(g.interval,.95):null,
  observedFps:g.interval.length?1000*g.interval.length/g.interval.reduce((a,b)=>a+b,0):null,
  medianDrawCalls:percentile(g.calls,.5),medianTriangles:percentile(g.triangles,.5)
 }));
}
