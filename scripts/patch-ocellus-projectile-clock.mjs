#!/usr/bin/env node
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

// ProjectileGraphic has its own region-owned clock, independent of the
// viewport actor animation clock. Fixed offsets are native 20ms cycles.
export function advanceNativeProjectileCycle(elapsed,tickMs){
 const rate=Number.isFinite(tickMs)&&tickMs>0?600/tickMs:1;
 const next=elapsed+rate;
 const nearest=Math.round(next);
 return Math.abs(next-nearest)<1e-9?nearest:next;
}
export function patchOcellusProjectileClock(source){
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error("Pinned projectile clock anchor changed: "+a);source=source.replace(a,b);};
 const helper=advanceNativeProjectileCycle.toString().replace("elapsed,tickMs)","elapsed:number,tickMs:number)");
 replace("export class ProjectileGraphic extends Renderable {",helper+"\n\nexport class ProjectileGraphic extends Renderable {");
 replace("const clientTicksPerGameTick = Math.max(1, Math.round(Settings.tickMs / CLIENT_CYCLE_MS));","const clientTicksPerGameTick = 600 / CLIENT_CYCLE_MS;");
 replace("    this.elapsedCycles++;","    this.elapsedCycles=advanceNativeProjectileCycle(this.elapsedCycles,Settings.tickMs);");
 return source;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const path=process.argv[2];if(!path)throw Error("Expected pinned SDK Projectile.ts");
 writeFileSync(path,patchOcellusProjectileClock(readFileSync(path,"utf8")));
}
