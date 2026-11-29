import {Phase4Simulation} from "../Phase4Simulation";
import type {GamePrayer,FrameResult} from "../Phase4Simulation";
import {FLOOR_TILES,inNearSquare,stageAt,voidFloorHits,specialStyle} from "../Phase4Rules";
import type {AttackStyle,Tile} from "../Phase4Rules";

// These fixtures pin the documented trainer rules, not new live-game
// observations. In particular, the solo movement cutoff remains unconfirmed.
const a:Tile={x:5,y:1},b:Tile={x:6,y:1},c:Tile={x:7,y:1};
const styles:AttackStyle[]=["melee","range","magic"];
const damage=(r:FrameResult,reason:string)=>r.effects.find(e=>e.kind==="damage"&&e.reason===reason);
const soulHeal=(r:FrameResult)=>r.effects.find(e=>e.kind==="boss-heal"&&e.reason==="Soul Split");

describe("Phase 4 timing boundaries",()=>{
 for(const cycle of [1,2,3])for(const nth of [0,1] as const)for(const style of styles){
  const hit=8+(cycle-1)*60+(nth===0?29:57);
  test("prayer deadline "+style+" cycle "+cycle+" transition "+nth,()=>{
   const seed=Array.from({length:128},(_,i)=>i).find(i=>specialStyle(i,cycle,nth)===style);
   if(seed===undefined)throw Error("Missing deterministic attack style");
   // The prayer supplied to step is the one published by SDK pretick,
   // not the one selected at the attack tell.
   const replay=(switchAt:number,disableAt=Infinity)=>{
    const sim=new Phase4Simulation(seed);
    const frames:FrameResult[]=[];
    for(let t=0;t<=hit+2;t++){
     const prayer:GamePrayer=t>=switchAt&&t<disableAt?style:null;
     frames.push(sim.step(a,100,prayer));
    }
    return frames;
   };
   const correct=replay(hit),late=replay(hit+1),removed=replay(hit-5,hit);
   for(const frames of [correct,late,removed]){
    expect(damage(frames[hit-1],"Protected "+style+" special")).toBeUndefined();
    expect(damage(frames[hit-1],"Unprotected "+style+" special")).toBeUndefined();
    expect(soulHeal(frames[hit])).toBeUndefined();
    expect(soulHeal(frames[hit+1])).toBeUndefined();
   }
   expect(damage(correct[hit],"Protected "+style+" special")).toBeDefined();
   expect(soulHeal(correct[hit+2])).toBeUndefined();
   for(const frames of [late,removed]){
    const missed=damage(frames[hit],"Unprotected "+style+" special");
    expect(missed).toBeDefined();
    if(missed?.kind!=="damage")throw Error("Expected unprotected damage");
    expect(soulHeal(frames[hit+2])).toMatchObject({amount:missed.amount});
   }
  });
 }
 test("all 84 floor tiles follow exact grace and clear boundaries for three cycles",()=>{
  for(let cycle=0;cycle<3;cycle++)for(let offset=0;offset<60;offset++){
   const frame=stageAt(8+cycle*60+offset);
   for(const at of FLOOR_TILES){
    const expected=inNearSquare(at)?offset>=2&&offset<=21:offset>=36&&offset<=50;
    expect(voidFloorHits(frame,at)).toBe(expected);
   }
  }
 });
 for(const cycle of [0,1,2])test("every personal explosion pulse samples the correct start tile in cycle "+(cycle+1),()=>{
  for(const offset of [9,11,13,15,17,19,40,42,44,46,48,50]){
   const tick=8+cycle*60+offset;
   const replay=(destination:Tile,impactStart:Tile,impactEnd:Tile)=>{
    const sim=new Phase4Simulation(42);
    let previous=sim.step(a,100,null);
    for(let t=1;t<tick;t++)previous=sim.step(a,100,null);
    const mark=sim.step(destination,100,null,a);
    expect(mark.marks[0].tile).toEqual(a);
    const impact=sim.step(impactEnd,100,null,impactStart);
    expect(impact.impactMark?.tile).toEqual(a);
    expect(impact.stats.explosionsTotal-previous.stats.explosionsTotal).toBe(1);
    return {impact,previous};
   };
   const early=replay(b,b,b),late=replay(a,a,b),far=replay(c,c,c);
   expect(early.impact.effects).toContainEqual({kind:"attack-haste",ticks:3});
   expect(damage(late.impact,"Void explosion")).toBeDefined();
   expect(late.impact.effects.some(e=>e.kind==="attack-haste")).toBe(false);
   expect(far.impact.stats.explosionsDodged-far.previous.stats.explosionsDodged).toBe(1);
   expect(far.impact.effects.some(e=>e.kind==="attack-haste")).toBe(false);
  }
 });
 for(const [kind,created,expiry] of [["inner",12,36],["outer",43,61]] as const){
  test(kind+" fragment may be claimed on its last legal tick but not at expiry",()=>{
   const replay=(claimAt:number)=>{
    const sim=new Phase4Simulation(42);
    let orb:Tile|null=null;
    const frames:FrameResult[]=[];
    for(let t=0;t<=expiry+1;t++){
     const away=orb&&orb.x===a.x&&orb.y===a.y?b:a;
     const position=t===claimAt&&orb?orb:away;
     const r=sim.step(position,100,null,away);
     if(t===created){const createdOrb=r.orbs.find(o=>o.void===kind);if(!createdOrb)throw Error("Missing orb");orb=createdOrb.tile;}
     frames.push(r);
    }
    return frames;
   };
   const collected=replay(expiry-1),missed=replay(expiry);
   expect(collected[expiry-1].stats.fragmentsCollected-collected[expiry-2].stats.fragmentsCollected).toBe(1);
   expect(collected[expiry-1].departingOrbs).toHaveLength(0);
   expect(collected[expiry].effects.some(e=>e.kind==="heal"&&e.reason==="Lifeforce returned")).toBe(true);
   expect(collected[expiry].departingOrbs.some(o=>o.void===kind&&o.picked)).toBe(true);
   expect(missed[expiry].stats.fragmentsCollected-missed[expiry-1].stats.fragmentsCollected).toBe(0);
   expect(missed[expiry].stats.fragmentsExpired-missed[expiry-1].stats.fragmentsExpired).toBe(1);
   expect(missed[expiry].effects.some(e=>e.kind==="heal"&&e.reason==="Lifeforce returned")).toBe(false);
  });
 }
});
