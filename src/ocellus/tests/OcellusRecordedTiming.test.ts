import {stageAt} from "../Phase4Rules";
import {presentationAt} from "../OcellusPresentation";
import {Phase4Simulation} from "../Phase4Simulation";

/** Independent, normalized observations from the Oct 23 RuneLite logs,
 * ArchiveOcellusTrainer revision 1727143bb794cfed370b5cb0a29022790320d3f7.
 * Log P4+4 is rise; trainer P4 tick 8 is rise. Do not derive fixture
 * expectations from stageAt, so a shifted schedule is actually detectable.
 * L6 is a seven-player raid, not a solo verification. */
const rise=8;
const recorded={
  14863:[0,60,120,180,240],
  14865:[21,81,141,201,261],
  14844:[24,52,84,112,144,172,204,232,264],
  14855:[34,94,154,214],
  14856:[50,110,170,230],
};
test("all recorded L6 boss animation transitions match the trainer for five observed cycles",()=>{
 for(const [id,offsets] of Object.entries(recorded)){
  const observed=Array.from({length:265},(_,s)=>s).filter(s=>presentationAt(stageAt(rise+s),42).bossAnimation===Number(id));
  expect(observed).toEqual(offsets);
 }
});
test("recorded L6 personal marks and predicted repeats retain exact cadence across four cycles",()=>{
 const observedMarks=[9,11,13,15,17,19,40,42,44,46,48,50,69,71,73,75,77,79,100,102,104,106,108,110,129,131,133,135,137,139];
 const laterPredicted=[160,162,164,166,168,170,189,191,193,195,197,199,220,222,224,226,228,230];
 const marks=[...observedMarks,...laterPredicted];
 const ticks=Array.from({length:240},(_,s)=>s);
 expect(ticks.filter(s=>s<=139&&stageAt(rise+s).events.some(e=>e.kind==="explosion-mark"))).toEqual(observedMarks);
 expect(ticks.filter(s=>stageAt(rise+s).events.some(e=>e.kind==="explosion-mark"))).toEqual(marks);
 expect(ticks.filter(s=>stageAt(rise+s).events.some(e=>e.kind==="explosion-hit"))).toEqual(marks.map(s=>s+1));
 expect(ticks.filter(s=>presentationAt(stageAt(rise+s),42).playerSpotAnims.includes(4340))).toEqual([6,37,66,97,126,157,186,217]);
 expect(ticks.filter(s=>presentationAt(stageAt(rise+s),42).playerSpotAnims.includes(4313))).toEqual([3,34,63,94,123,154,183,214]);
});
test("recorded orb packets have one tick delay, mature and expire at the observed offsets",()=>{
 const sim=new Phase4Simulation(42),safe={x:5,y:1};
 const creates:number[]=[],matures:number[]=[],expires:number[]=[];
 for(let t=0;t<=rise+173;t++){
  const frame=sim.step(safe,100,null);
  if(frame.effects.some(e=>e.kind==="orb-spawn"))creates.push(t-rise);
  if(frame.frame.events.some(e=>e.kind==="orb-mature"))matures.push(t-rise);
  if(frame.frame.events.some(e=>e.kind==="orb-expire"))expires.push(t-rise);
 }
 // Floor 4311 and 4309 packets were sent at S+3 and S+34 with 30 client-cycle delays.
 expect(creates).toEqual([4,35,64,95,124,155]);
 expect(matures).toEqual([16,41,76,101,136,161]);
 expect(expires).toEqual([28,53,88,113,148,173]);
});
