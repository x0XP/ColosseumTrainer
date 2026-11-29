#!/usr/bin/env node
/** Only the temporary, pinned Ocellus SDK is patched. Sol is unchanged. */
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
function replaceOnce(source,from,to){
 if(source.split(from).length!==2)throw Error("Pinned Ocellus weapon anchor changed: "+from);
 return source.replace(from,to);
}
export function patchRangedSpeed(source,weapon){
 if(!["TwistedBow","Blowpipe"].includes(weapon))throw Error("Unknown weapon "+weapon);
 const slow=weapon==="TwistedBow"?6:3,rapid=slow-1;
 const anchor=`  get attackSpeed() {
    if (this.attackStyle() === AttackStyle.LONGRANGE) {
      return ${slow};
    }
    return ${rapid};
  }`;
 return replaceOnce(source,anchor,`  get attackSpeed() {
    return this.attackStyle() === AttackStyle.RAPID ? ${rapid} : ${slow};
  }`);
}
/** A single large primary gets 2/3 independently rolled hits; a one-tile
 * primary gets one hit plus distinct targets actually in the existing arc.
 * Use combat targetability, not movement-blocking, for rifts and Ocellus. */
export function patchScytheTargets(source){
 const start="    // Full damage attack, but each subsequent hit does half of the last.";
 const end="    return true;\n  }\n\n  override get attackAnimationId()";
 if(source.split(start).length!==2||source.split(end).length!==2)throw Error("Pinned Scythe attack anchor changed");
 const i=source.indexOf(start),j=source.indexOf(end,i);
 if(j<i)throw Error("Pinned Scythe attack order changed");
 return source.slice(0,i)+`    if (!super.attack(from,to,bonuses)) return false;
    const baseMultiplier=bonuses.overallMultiplier??1;
    const targets:Unit[]=[];
    if(to.size>=2){
      for(let hit=1;hit<Math.min(3,to.size);hit++)targets.push(to);
    }else{
      const seen=new Set<Unit>([to]);
      for(const [dx,dy] of EXTRA_HIT_LOCATIONS[direction]){
        const secondary=region.mobs.find(mob=>!seen.has(mob)&&mob.canBeAttacked()&&
          Collision.collidesWithMob(region,from.location.x+dx,from.location.y+dy,from.size,mob));
        if(secondary){seen.add(secondary);targets.push(secondary);}
      }
    }
    targets.forEach((target,index)=>{
      super.attack(from,target,{...bonuses,overallMultiplier:baseMultiplier*Math.pow(.5,index+1)},{hitSound:null});
    });
`+source.slice(j);
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const dir=process.argv[2];if(!dir)throw Error("Expected pinned SDK weapon directory");
 for(const weapon of ["TwistedBow","Blowpipe","ScytheOfVitur"]){
  const path=dir+"/"+weapon+".ts",source=readFileSync(path,"utf8");
  writeFileSync(path,weapon==="ScytheOfVitur"?patchScytheTargets(source):patchRangedSpeed(source,weapon));
 }
}
