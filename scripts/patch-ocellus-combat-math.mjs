#!/usr/bin/env node
/** Ocellus-only patches to the pinned SDK combat math. */
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
function replaceOnce(source,from,to){
 if(source.split(from).length!==2)throw Error("Pinned combat math anchor changed: "+from);
 return source.replace(from,to);
}
// OSRS rolls inclusive integers 0..A and 0..D. Attacker must beat defender.
export function normalHitChance(attack,defence){
 return attack>defence?1-(defence+2)/(2*(attack+1)):attack/(2*(defence+1));
}
// 29 May 2024: successful 0 rolls become 1; do not turn misses into hits.
// Preserve a true zero maximum, guaranteed max rolls and NPC attack rules.
export function successfulDamage(max,random,playerVsNpc){
 const roll=Math.floor(random*(max+1));
 return playerVsNpc&&max>0?Math.max(1,roll):roll;
}
export function twistedBowPercent(magicLevel,magicAttack,accuracy){
 const magic=Math.min(250,Math.max(magicLevel,magicAttack));
 const factor=accuracy?10:14,base=accuracy?140:250;
 const linear=Math.trunc((3*magic-factor)/100);
 const quadratic=Math.trunc((Math.trunc(3*magic/10)-10*factor)**2/100);
 return Math.max(0,Math.min(base,base+linear-quadratic));
}
export function patchWeaponMath(source){
 const helper=successfulDamage.toString().replace("max,random,playerVsNpc)","max:number,random:number,playerVsNpc:boolean)");
 const chance=normalHitChance.toString().replace("attack,defence)","attack:number,defence:number)");
 source=replaceOnce(source,"export class Weapon extends Equipment {",helper+"\n"+chance+"\n\nexport class Weapon extends Equipment {");
 source=replaceOnce(source,"Random.get() <= this._hitChance(from, to, bonuses)","Random.get() < this._hitChance(from, to, bonuses)");
 source=replaceOnce(source,"return Math.floor(Random.get() * (this._maxHit(from, to, bonuses) + 1));","return successfulDamage(this._maxHit(from,to,bonuses),Random.get(),from.type===UnitTypes.PLAYER&&to.type===UnitTypes.MOB);");
 source=replaceOnce(source,"attackRoll > defenceRoll ? 1 - (defenceRoll + 2) / (2 * attackRoll + 1) : attackRoll / (2 * defenceRoll + 1)","normalHitChance(attackRoll,defenceRoll)");
 return source;
}
export function patchRangedMath(source){
 source=replaceOnce(source,`    const max = Math.floor(
      Math.floor(
        0.5 + ((rangedStrength * (from.bonuses.other.rangedStrength + 64)) / 640) * bonuses.gearRangeMultiplier,
      ) * this._damageMultiplier(from, to, bonuses),
    );`,`    const base = Math.floor(
      0.5 + ((rangedStrength * (from.bonuses.other.rangedStrength + 64)) / 640) * bonuses.gearRangeMultiplier,
    );
    const max = this.scaleRangedDamage(base,from,to,bonuses);`);
 source=replaceOnce(source,`    return Math.floor(
      Math.floor(
        this._rangedAttack(from, to, bonuses) * (from.bonuses.attack.range + 64) * bonuses.gearRangeMultiplier,
      ) * this._accuracyMultiplier(from, to, bonuses),
    );`,`    const base=Math.floor(this._rangedAttack(from,to,bonuses)*(from.bonuses.attack.range+64)*bonuses.gearRangeMultiplier);
    return this.scaleRangedAccuracy(base,from,to,bonuses);`);
 return replaceOnce(source,"  _accuracyMultiplier(from: Unit, to: Unit, bonuses: AttackBonuses) {",`  protected scaleRangedDamage(base:number,from:Unit,to:Unit,bonuses:AttackBonuses){
    return Math.floor(base*this._damageMultiplier(from,to,bonuses));
  }
  protected scaleRangedAccuracy(base:number,from:Unit,to:Unit,bonuses:AttackBonuses){
    return Math.floor(base*this._accuracyMultiplier(from,to,bonuses));
  }
  _accuracyMultiplier(from: Unit, to: Unit, bonuses: AttackBonuses) {`);
}
export function patchTwistedBowMath(source){
 const helper=twistedBowPercent.toString().replace("magicLevel,magicAttack,accuracy)","magicLevel:number,magicAttack:number,accuracy:boolean)");
 source=replaceOnce(source,"export class TwistedBow extends RangedWeapon {",helper+"\n\nexport class TwistedBow extends RangedWeapon {");
 const start="  _accuracyMultiplier(from: Unit, to: Unit, bonuses: AttackBonuses) {";
 const end="  get attackAnimationId() {";
 if(source.split(start).length!==2||source.split(end).length!==2)throw Error("Pinned Twisted Bow formula anchor changed");
 const i=source.indexOf(start),j=source.indexOf(end,i);
 if(j<i)throw Error("Twisted Bow formula order changed");
 return source.slice(0,i)+`  _accuracyMultiplier(from:Unit,to:Unit,bonuses:AttackBonuses){
    return twistedBowPercent(to.currentStats.magic,to.bonuses.attack.magic,true)/100;
  }
  _damageMultiplier(from:Unit,to:Unit,bonuses:AttackBonuses){
    return twistedBowPercent(to.currentStats.magic,to.bonuses.attack.magic,false)/100;
  }
  protected override scaleRangedDamage(base:number,from:Unit,to:Unit,bonuses:AttackBonuses){
    return Math.trunc(base*twistedBowPercent(to.currentStats.magic,to.bonuses.attack.magic,false)/100);
  }
  protected override scaleRangedAccuracy(base:number,from:Unit,to:Unit,bonuses:AttackBonuses){
    return Math.trunc(base*twistedBowPercent(to.currentStats.magic,to.bonuses.attack.magic,true)/100);
  }

`+source.slice(j);
}

/** Use the defender's stats and chosen style. NPC rolls remain unchanged. */
export function patchDefenderStyle(source){
 return replaceOnce(source,"  grantXp(from: Unit, to: Unit) {",`  protected defenderStyleBonus(to:Unit):number{
    if(to.type!==UnitTypes.PLAYER)return 0;
    const style=to.equipment.weapon?.attackStyle();
    if(style===AttackStyle.DEFENSIVE||style===AttackStyle.LONGRANGE)return 3;
    if(style===AttackStyle.CONTROLLED||style===AttackStyle.STAB)return 1;
    return 0;
  }
  grantXp(from: Unit, to: Unit) {`);
}
export function patchMeleeDefence(source){
 return replaceOnce(source,"return Math.floor(from.currentStats.defence * prayerMultiplier) + bonuses.styleBonus + 8;",
 "return (to.type===UnitTypes.PLAYER?this.playerPrayerDefence(to).defence:Math.floor(to.currentStats.defence*prayerMultiplier))+this.defenderStyleBonus(to)+8;");
}
export function patchRangedDefence(source){
 return replaceOnce(source,"    return (to.currentStats.defence * prayerMultiplier + 9) * (to.bonuses.defence.range + 64);",
 `    if(to.type===UnitTypes.PLAYER){
      return (this.playerPrayerDefence(to).defence+this.defenderStyleBonus(to)+8)*(to.bonuses.defence.range+64);
    }
    return (to.currentStats.defence * prayerMultiplier + 9) * (to.bonuses.defence.range + 64);`);
}


/** Integer prayer factors for the supported SDK prayer set. Magic prayers
 * boost magical defence, not the ordinary Defence skill (except Augury). */
export function prayerDefenceLevels(defence,magic,names){
 const ordinary={"Thick Skin":5,"Rock Skin":10,"Steel Skin":15,Chivalry:20,Piety:25,Rigour:25,Augury:25};
 const magical={"Mystic Will":5,"Mystic Lore":10,"Mystic Might":15,Augury:25};
 let defencePct=100,magicLevel=magic;
 for(const name of new Set(names)){
  defencePct+=ordinary[name]??0;
  magicLevel=Math.trunc(magicLevel*(100+(magical[name]??0))/100);
 }
 return {defence:Math.trunc(defence*defencePct/100),magic:magicLevel};
}
export function patchPrayerDefenceHelper(source){
 const fn=prayerDefenceLevels.toString().replace("defence,magic,names)","defence:number,magic:number,names:string[])").replace("const ordinary=","const ordinary:Record<string,number>=").replace("const magical=","const magical:Record<string,number>=");
 return replaceOnce(source,"export class Weapon extends Equipment {",fn+"\n\nexport class Weapon extends Equipment {\n  protected playerPrayerDefence(to:Unit){\n    return prayerDefenceLevels(to.currentStats.defence,to.currentStats.magic,to.prayerController?.activePrayers().map(p=>p.name)??[]);\n  }");
}
export function patchMagicDefence(source){
 return replaceOnce(source,"    return (9 + to.currentStats.magic * prayerMultiplier) * (to.bonuses.defence.magic + 64);",`    if(to.type===UnitTypes.PLAYER){
      const levels=this.playerPrayerDefence(to);
      const effective=Math.trunc(levels.magic*7/10)+Math.trunc(levels.defence*3/10)+this.defenderStyleBonus(to)+8;
      return effective*(to.bonuses.defence.magic+64);
    }
    return (9 + to.currentStats.magic * prayerMultiplier) * (to.bonuses.defence.magic + 64);`);
}


/** Magic damage prayers are additive after equipment-specific multipliers,
 * so the Shadow passive never triples a prayer boost. */
export function magicPrayerDamagePercent(name){
 switch(name){case "Mystic Lore":return 1;case "Mystic Might":return 2;case "Augury":return 4;default:return 0;}
}
export function patchMagicOffence(source){
 source=replaceOnce(source,'} else if (magicPrayer.name === "Augury") {\n        prayerMultiplier = 1.2;', '} else if (magicPrayer.name === "Augury") {\n        prayerMultiplier = 1.25;');
 const fn=magicPrayerDamagePercent.toString().replace("name)","name:string|undefined)");
 source=replaceOnce(source,"export class MagicWeapon extends Weapon {",fn+"\n\nexport class MagicWeapon extends Weapon {");
 return replaceOnce(source,"    return Math.floor(this._baseSpellDamage(from, to, bonuses) * this._magicDamageBonusMultiplier(from, to, bonuses));",`    const base=this._baseSpellDamage(from,to,bonuses);
    const gear=this._magicDamageBonusMultiplier(from,to,bonuses);
    if(from.type!==UnitTypes.PLAYER)return Math.floor(base*gear);
    const prayer=magicPrayerDamagePercent(bonuses.effectivePrayers?.magic?.name);
    // Equipment Magic damage uses tenths of a percent. Avoid binary
    // floating-point truncation at integral max-hit boundaries.
    return Math.floor(base*(Math.round(gear*1000)+prayer*10)/1000);`);
}
export function patchShadowCap(source){
 return replaceOnce(source,"return (from.bonuses.other.magicDamage - 1.0) * TUMEKEN_MULTIPLIER + 1.0;",
 "return Math.min(2,(from.bonuses.other.magicDamage-1)*TUMEKEN_MULTIPLIER+1);");
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const root=process.argv[2];if(!root)throw Error("Expected pinned SDK root");
 for(const [name,fn] of [["src/sdk/gear/Weapon.ts",s=>patchPrayerDefenceHelper(patchDefenderStyle(patchWeaponMath(s)))],["src/sdk/weapons/MeleeWeapon.ts",patchMeleeDefence],["src/sdk/weapons/MagicWeapon.ts",s=>patchMagicOffence(patchMagicDefence(s))],["src/sdk/weapons/RangedWeapon.ts",s=>patchRangedDefence(patchRangedMath(s))],["src/content/weapons/TwistedBow.ts",patchTwistedBowMath],["src/content/weapons/TumekensShadow.ts",patchShadowCap]]){
  const path=root+"/"+name;
  writeFileSync(path,fn(readFileSync(path,"utf8")));
 }
}
