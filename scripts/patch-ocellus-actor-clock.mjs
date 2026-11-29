#!/usr/bin/env node
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

/** Cache poses use thirty native client cycles per 600ms game tick.
 * Keep SDK movement, camera and input on the physical 20ms clock:
 * movement already scales by Settings.tickMs. Only advance the
 * visual actor clock at the encounter's playback rate.
 */
export function actorClockRate(tickMs){
 return Number.isFinite(tickMs)&&tickMs>0?Math.min(30,600/tickMs):1;
}
export function actorClockStep(remainder,tickMs){
 const cycles=remainder+actorClockRate(tickMs);
 const nearest=Math.round(cycles);
 const exact=Math.abs(cycles-nearest)<1e-9?nearest:cycles;
 const whole=Math.floor(exact);
 return {whole,remainder:exact-whole};
}
export function actorClockFraction(remainder,physicalFraction,tickMs){
 return Math.max(0,Math.min(1,remainder+Math.max(0,Math.min(1,physicalFraction))*actorClockRate(tickMs)));
}
export function patchOcellusActorClock(source){
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error("Pinned actor clock anchor changed: "+a);source=source.replace(a,b);};
 const helpers=[actorClockRate.toString().replace("tickMs)","tickMs:number)"),actorClockStep.toString().replace("remainder,tickMs)","remainder:number,tickMs:number)"),actorClockFraction.toString().replace("remainder,physicalFraction,tickMs)","remainder:number,physicalFraction:number,tickMs:number)")].join("\n");
 replace("const FLOOR_Y_POS = -0.5;","const FLOOR_Y_POS = -0.5;\n"+helpers);
 replace("  private knownActors: Map<Renderable, Actor> = new Map();","  private knownActors: Map<Renderable, Actor> = new Map();\n  private ocellusActorRemainder=0;\n  private ocellusPhysicalCycles=0;\n  private ocellusNativeCycles=0;");
 replace("    this.knownActors = new Map();","    this.knownActors = new Map();\n    this.ocellusActorRemainder=0;\n    this.ocellusPhysicalCycles=0;\n    this.ocellusNativeCycles=0;");
 replace("    this.knownActors.forEach((actor) => actor.clientTick());",`    const actorClock=actorClockStep(this.ocellusActorRemainder,Settings.tickMs);
    this.ocellusActorRemainder=actorClock.remainder;
    for(let cycle=0;cycle<actorClock.whole;cycle++)
      this.knownActors.forEach(actor=>actor.clientTick());
    if(window.location.hostname==="127.0.0.1"&&window.location.search==="?ocellus-ci=1"){
      this.ocellusPhysicalCycles++;
      this.ocellusNativeCycles+=actorClock.whole;
      (window as Window&{__ocellusActorClockProof?:{tickMs:number;physical:number;native:number;remainder:number;actors:number}}).__ocellusActorClockProof={tickMs:Settings.tickMs,physical:this.ocellusPhysicalCycles,native:this.ocellusNativeCycles,remainder:this.ocellusActorRemainder,actors:this.knownActors.size};
    }`);
 replace("    this.knownActors.forEach((actor) => actor.draw(this.scene, delta, world.tickPercent, world.clientTickPercent ?? 0));",`    const actorFraction=actorClockFraction(this.ocellusActorRemainder,world.clientTickPercent??0,Settings.tickMs);
    this.knownActors.forEach((actor)=>actor.draw(this.scene,delta,world.tickPercent,actorFraction));`);
 return source;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const path=process.argv[2];if(!path)throw Error("Expected pinned SDK Viewport3d.ts");
 writeFileSync(path,patchOcellusActorClock(readFileSync(path,"utf8")));
}
