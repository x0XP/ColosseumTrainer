import {OcellusCueClock} from "../OcellusCueClock";
const tile={x:5,y:1};
test("fractional transition cues are dispatched once, in native order",()=>{
 const c=new OcellusCueClock();
 c.schedule(32,12572,60,.1,tile);c.schedule(32,999,0,.1,tile);
 expect(c.takeDue(32,0).map(x=>x.id)).toEqual([999]);
 expect(c.takeDue(32,.0999)).toEqual([]);
 expect(c.takeDue(32,.1).map(x=>x.id)).toEqual([12572]);
 expect(c.takeDue(32,.1)).toEqual([]);
 expect(c.takeDue(32,.05)).toEqual([]);
});
test("paused, stale, and reset cues do not leak into another mechanic or attempt",()=>{
 const c=new OcellusCueClock();
 c.schedule(36,12555,240,.1,tile);
 for(let i=0;i<200;i++)expect(c.takeDue(36,.2)).toEqual([]);
 expect(c.takeDue(36,.4).map(x=>x.id)).toEqual([12555]);
 c.schedule(37,12556,60,.1,tile);expect(c.takeDue(38,0)).toEqual([]);
 c.schedule(42,12638,0,.1,tile);c.reset();expect(c.takeDue(42,1)).toEqual([]);
});
test("cue keeps the emission tile even if the player moves before it plays",()=>{
 const c=new OcellusCueClock(),at={...tile};
 c.schedule(34,12554,120,.1,at);at.x=8;
 expect(c.takeDue(34,.2)[0].tile).toEqual(tile);
});
for(const fps of [30,60,120,144])for(const tickMs of [300,600,1200]){
 test("logical cue phase at "+fps+" FPS and "+tickMs+"ms ticks",()=>{
  const c=new OcellusCueClock();
  c.schedule(36,12555,240,.1,tile);
  let seen:number[]=[];
  for(let ms=0;ms<tickMs;ms+=1000/fps){
   if(c.takeDue(36,ms/tickMs).length)seen.push(ms/tickMs);
  }
  expect(seen).toHaveLength(1);
  expect(seen[0]).toBeGreaterThanOrEqual(.4-1e-9);
  expect(seen[0]-.4).toBeLessThanOrEqual(1000/fps/tickMs+1e-9);
 });
}
test("a late render within the same tick plays once without reordering; malformed schedules fail",()=>{
 const c=new OcellusCueClock();
 c.schedule(32,1,240,.1,tile);c.schedule(32,2,60,.1,tile);
 expect(c.takeDue(32,.75).map(x=>x.id)).toEqual([2,1]);
 expect(c.takeDue(32,1)).toEqual([]);
 expect(()=>c.schedule(32,1,600,.1,tile)).toThrow("Invalid");
});
