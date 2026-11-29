import type {Tile} from "./Phase4Rules";
import {NATIVE_GAME_TICK_MS} from "./OcellusVisualCues";

export type ScheduledCue=Readonly<{id:number;tick:number;phase:number;volume:number;tile:Tile}>;

/** Server-authored fractional cues follow the game tick, not a wall-clock
 * timeout. A pause does not consume time, and a reset cannot leak old cues.
 * Native animation frame sounds use their independent cache-cycle sampler. */
export class OcellusCueClock {
 private queue:ScheduledCue[]=[];
 reset(){this.queue=[];}
 schedule(tick:number,id:number,delayMs:number,volume:number,tile:Tile){
  if(!Number.isInteger(tick)||tick<0||!Number.isFinite(delayMs)||delayMs<0||delayMs>=NATIVE_GAME_TICK_MS||
     !Number.isFinite(volume)||volume<0)throw Error("Invalid Ocellus server cue");
  this.queue.push({tick,id,phase:delayMs/NATIVE_GAME_TICK_MS,volume,tile:{...tile}});
  this.queue.sort((a,b)=>a.tick-b.tick||a.phase-b.phase);
 }
 takeDue(tick:number,percent:number):ScheduledCue[]{
  if(!Number.isInteger(tick)||tick<0||!Number.isFinite(percent))return [];
  const phase=Math.max(0,Math.min(1,percent));
  const due=this.queue.filter(c=>c.tick===tick&&c.phase<=phase+1e-9);
  // If rendering skipped a full tick, do not play the previous attack's
  // warning on a different mechanic. Immediate cues are flushed at onset.
  this.queue=this.queue.filter(c=>c.tick>tick||(c.tick===tick&&c.phase>phase+1e-9));
  return due;
 }
}
