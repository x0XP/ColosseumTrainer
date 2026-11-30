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

/** Toxic Siphon must not erase an above-base lifeforce balance. Preserve
 * the raw-roll heal amount and launch timing; use the SDK's existing
 * normal heal cap (which does not lower above-base HP). */
export function patchBlowpipeHealing(source){
 return replaceOnce(source,`    from.currentStats.hitpoint += healAttackerBy;
    from.currentStats.hitpoint = Math.min(from.currentStats.hitpoint, from.stats.hitpoint);`,
 `    if(didAttack&&healAttackerBy>0)from.restoreHitpoints(healAttackerBy);`);
}
export function verifyBlowpipeHealing(){
 const fixture=`function heal(from,damageRoll,didAttack){
    const healAttackerBy = Math.floor(damageRoll / 2);
    from.currentStats.hitpoint += healAttackerBy;
    from.currentStats.hitpoint = Math.min(from.currentStats.hitpoint, from.stats.hitpoint);
    return didAttack;
 }`;
 const heal=new Function(patchBlowpipeHealing(fixture)+"\nreturn heal;")();
 const cases=[
  [50,40,true,70,1],[90,40,true,99,1],[130,40,true,130,1],
  [130,0,true,130,0],[130,-1,false,130,0],[50,40,false,50,0],
  [99,40,true,99,1],[50,41,true,70,1],
 ];
 for(const [hp,roll,ok,expected,calls] of cases){
  let n=0;
  const from={currentStats:{hitpoint:hp},stats:{hitpoint:99},restoreHitpoints(amount){
   n++;if(this.currentStats.hitpoint<this.stats.hitpoint)
    this.currentStats.hitpoint=Math.min(this.currentStats.hitpoint+amount,this.stats.hitpoint);
  }};
  if(heal(from,roll,ok)!==ok||from.currentStats.hitpoint!==expected||n!==calls)
   throw Error("Blowpipe heal fixture failed: "+JSON.stringify([hp,roll,ok]));
 }
 return cases.length;
}


/** Use the selected ranged style for the existing effective-level formulas.
 * Both normal attacks and Toxic Siphon pass through this base method. */
export function patchRangedStyleBonus(source){
 source=replaceOnce(source,'import { AttackStylesController } from "../AttackStylesController";',
  'import { AttackStyle, AttackStylesController } from "../AttackStylesController";');
 return replaceOnce(source,"export class RangedWeapon extends Weapon {",`export class RangedWeapon extends Weapon {
  override attack(from:Unit,to:Unit,bonuses:AttackBonuses={},options:ProjectileOptions={}):boolean{
    if(from.type===UnitTypes.PLAYER){
      bonuses={...bonuses,isAccurate:this.attackStyle()===AttackStyle.ACCURATE};
    }
    return super.attack(from,to,bonuses,options);
  }`);
}
/** The Scythe's four UI choices must determine damage type and accuracy.
 * Strength style is already read by the SDK's melee strength calculator. */
export function patchScytheStyleBonus(source){
 const anchor="  override attack(from: Unit, to: Unit, bonuses: AttackBonuses) {";
 return replaceOnce(source,anchor,anchor+`
    if(from instanceof Player){
      const style=this.attackStyle();
      bonuses={...bonuses,
        attackStyle:style===AttackStyle.AGGRESSIVECRUSH?"crush":"slash",
        styleBonus:style===AttackStyle.REAP?3:0,
      };
    }`);
}


/** An underfunded special falls through to an ordinary attack on the same
 * tick. A funded special that fails retains its existing retry semantics. */
export function patchInsufficientSpecialEnergy(source){
 const before=`          this.useSpecialAttack = false;
        } else {
          const bonuses: AttackBonuses = {};`;
 const after=`          return this.equipment.weapon.attack(this, this.aggro /* hack */, bonuses);
        }
      } else {`;
 source=replaceOnce(source,before,`          this.useSpecialAttack = false;
        }
        {
          const bonuses: AttackBonuses = {};`);
 // Existing lexical block and ordinary attack return stay intact.
 if(!source.includes(after))throw Error("Pinned normal attack return changed");
 return source;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const dir=process.argv[2];if(!dir)throw Error("Expected pinned SDK weapon directory");
 for(const weapon of ["TwistedBow","Blowpipe","ScytheOfVitur"]){
  const path=dir+"/"+weapon+".ts",source=readFileSync(path,"utf8");
  let patched=weapon==="ScytheOfVitur"?patchScytheTargets(source):patchRangedSpeed(source,weapon);
  if(weapon==="ScytheOfVitur")patched=patchScytheStyleBonus(patched);
  if(weapon==="Blowpipe"){
   patched=patchBlowpipeHealing(patched);
   console.log("Ocellus Blowpipe heal fixture: "+verifyBlowpipeHealing()+" checks passed");
  }
  writeFileSync(path,patched);
 }
 const rangedPath=dir+"/../../sdk/weapons/RangedWeapon.ts";
 writeFileSync(rangedPath,patchRangedStyleBonus(readFileSync(rangedPath,"utf8")));
 const playerPath=dir+"/../../sdk/Player.ts";
 writeFileSync(playerPath,patchInsufficientSpecialEnergy(readFileSync(playerPath,"utf8")));
}
