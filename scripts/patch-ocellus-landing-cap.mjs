#!/usr/bin/env node
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

/** Each positive player-to-NPC hit must account for damage already dealt
 * by earlier queued hits, including Scythe multi-hits. Resolve the cap
 * after beforeHit modifiers, before hitsplats and post-hit callbacks.
 * Do not change the raw weapon roll, spec heal, or scripted HP recovery. */
export function patchOcellusLandingCap(source){
 const anchor="        landed.push({ damage: projectile.damage, attackStyle: projectile.attackStyle, from: projectile.from });";
 if(source.includes("projectile.damage=Math.min(projectile.damage,Math.max(0,this.currentStats.hitpoint))")||source.split(anchor).length!==2)throw Error("Pinned landing cap anchor changed");
 return source.replace(anchor,`        if(this.type===UnitTypes.MOB&&projectile.from?.type===UnitTypes.PLAYER&&projectile.damage>0){
          projectile.damage=Math.min(projectile.damage,Math.max(0,this.currentStats.hitpoint));
        }
`+anchor);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const path=process.argv[2];if(!path)throw Error("Expected pinned SDK Unit.ts");
 writeFileSync(path,patchOcellusLandingCap(readFileSync(path,"utf8")));
}
