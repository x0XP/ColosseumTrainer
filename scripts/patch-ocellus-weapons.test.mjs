import test from "node:test";
import assert from "node:assert/strict";
import {patchRangedSpeed,patchScytheTargets,patchRangedStyleBonus,patchScytheStyleBonus,patchInsufficientSpecialEnergy} from "./patch-ocellus-weapons.mjs";

for(const [weapon,slow] of [["TwistedBow",6],["Blowpipe",3]]){
 test(weapon+" accurate/longrange use base speed, rapid is one tick faster",()=>{
  const source=`  get attackSpeed() {
    if (this.attackStyle() === AttackStyle.LONGRANGE) {
      return ${slow};
    }
    return ${slow-1};
  }`;
  const patched=patchRangedSpeed(source,weapon);
  const Speed=new Function("AttackStyle","return class {"+patched+"\nattackStyle(){return this.style;}}")({RAPID:"rapid"});
  const w=new Speed();
  for(const [style,expected] of [["accurate",slow],["rapid",slow-1],["longrange",slow]]){
   w.style=style;assert.equal(w.attackSpeed,expected);
  }
  assert.throws(()=>patchRangedSpeed(patched,weapon),/anchor changed/);
 });
}
const source=`    // Full damage attack, but each subsequent hit does half of the last.
    super.attack(from,to,bonuses);
    return true;
  }

  override get attackAnimationId()`;
const body=patchScytheTargets(source).split("\n  }\n\n  override get attackAnimationId()")[0].replace("const targets:Unit[]=[];","const targets=[];").replace("new Set<Unit>","new Set").replaceAll("super.attack","attack");
const run=new Function("from","to","bonuses","region","direction","EXTRA_HIT_LOCATIONS","Collision","attack",body);
const mob=(name,size,x,y,alive=true)=>({name,size,location:{x,y},canBeAttacked:()=>alive,consumesSpace:false});
const primary=mob("primary",1,1,1),left=mob("left",1,0,1),right=mob("right",1,2,1);
function simulate(target,mobs,ok=true,multiplier=1){
 const hits=[];
 const result=run({location:{x:1,y:0},size:1},target,{overallMultiplier:multiplier},{mobs},0,[[[-1,1],[1,1]]],{collidesWithMob:(_r,x,y,_s,m)=>m.location.x===x&&m.location.y===y},(_from,t,b)=>{hits.push([t.name,b.overallMultiplier]);return ok;});
 return {result,hits};
}
test("isolated one-tile rift receives exactly one hit",()=>{
 assert.deepEqual(simulate(primary,[primary]),{result:true,hits:[["primary",1]]});
});
test("cleave hits distinct attackable nonblocking mobs, never phantom or dead ones",()=>{
 assert.deepEqual(simulate(primary,[primary,left,right]).hits,[["primary",1],["left",.5],["right",.25]]);
 assert.deepEqual(simulate(primary,[primary,mob("dead",1,0,1,false),right]).hits,[["primary",1],["right",.5]]);
});
test("large primary gets exactly size-capped independent hits; no diversion to rifts",()=>{
 assert.deepEqual(simulate(mob("medium",2,1,1),[left,right]).hits,[["medium",1],["medium",.5]]);
 assert.deepEqual(simulate(mob("boss",3,1,1),[left,right]).hits,[["boss",1],["boss",.5],["boss",.25]]);
 assert.deepEqual(simulate(mob("boss",5,1,1),[left,right],true,.8).hits,[["boss",.8],["boss",.4],["boss",.2]]);
});
test("failed primary attack does not create extra projectiles",()=>{
 assert.deepEqual(simulate(primary,[left,right],false),{result:false,hits:[["primary",1]]});
});

test("ranged attack style bonus is set for normal and special attacks and never leaks",()=>{
 const source='import { AttackStylesController } from "../AttackStylesController";\nexport class RangedWeapon extends Weapon {\n}';
 const body=patchRangedStyleBonus(source).split("\n").slice(1).join("\n").replace("export class","class").replace("override attack","attack").replaceAll(":Unit","").replace(":AttackBonuses","").replace(":ProjectileOptions","").replace("):boolean",")");
 const W=new Function("Weapon","UnitTypes","AttackStyle",body+"\nreturn RangedWeapon;")(class {attack(from,to,bonuses,options){return {bonuses,options};}},{PLAYER:1,MOB:2},{ACCURATE:"accurate"});
 const w=new W();w.attackStyle=()=>w.style;
 const input={isSpecialAttack:true,overallMultiplier:1.5,isAccurate:true};const options={reduceDelay:-1};
 for(const [style,expected] of [["accurate",true],["rapid",false],["longrange",false]]){
  w.style=style;const hit=w.attack({type:1},{},input,options);
  assert.equal(hit.bonuses.isAccurate,expected);assert.equal(hit.bonuses.isSpecialAttack,true);
  assert.equal(hit.bonuses.overallMultiplier,1.5);assert.equal(hit.options,options);
  assert.equal(input.isAccurate,true);
 }
 w.style="rapid";assert.equal(w.attack({type:2},{},input,options).bonuses,input);
});
test("Scythe uses slash/crush and +3 accurate attack without altering shared bonuses",()=>{
 const source="class Scythe {\n  override attack(from: Unit, to: Unit, bonuses: AttackBonuses) {\nreturn bonuses;\n}\n}";
 const body=patchScytheStyleBonus(source).replace("override attack","attack").replaceAll(": Unit","").replace(": AttackBonuses","");
 class Player{}
 const W=new Function("Player","AttackStyle",body+"\nreturn Scythe;")(Player,{REAP:"reap",AGGRESSIVECRUSH:"crush"});
 const w=new W();w.attackStyle=()=>w.style;const input={overallMultiplier:.8};
 for(const [style,attackStyle,styleBonus] of [["reap","slash",3],["slash","slash",0],["crush","crush",0],["defensive","slash",0]]){
  w.style=style;assert.deepEqual(w.attack(new Player(),{},input),{overallMultiplier:.8,attackStyle,styleBonus});
 }
 assert.deepEqual(input,{overallMultiplier:.8});assert.equal(w.attack({}, {},input),input);
});

test("underfunded special falls back to an ordinary attack on the same tick",()=>{
 const source="  attack(): boolean {\n    if (this.manualSpellCastSelection) {\n      const target = this.aggro;\n      this.manualSpellCastSelection.cast(this, target);\n      this.manualSpellCastSelection = null;\n      this.interruptCombat();\n      this.destinationLocation = this.location;\n    } else {\n      // use equipped weapon\n      if (this.equipment.weapon) {\n        if (this.equipment.weapon.hasSpecialAttack() && this.useSpecialAttack) {\n          if (this.currentStats.specialAttack >= this.equipment.weapon.specialAttackDrain()) {\n            const didSpecialAttack = this.equipment.weapon.specialAttack(this, this.aggro as Unit /* hack */);\n            if (didSpecialAttack) {\n              this.currentStats.specialAttack -= this.equipment.weapon.specialAttackDrain();\n              this.regenTimer.specUsed();\n            }\n            return didSpecialAttack;\n          }\n          this.useSpecialAttack = false;\n        } else {\n          const bonuses: AttackBonuses = {};\n          if (this.equipment.helmet && this.equipment.helmet.itemName === ItemName.SLAYER_HELMET_I) {\n            bonuses.gearMeleeMultiplier = 7 / 6;\n            bonuses.gearRangeMultiplier = 1.15;\n            bonuses.gearMageMultiplier = 1.15;\n          }\n\n          return this.equipment.weapon.attack(this, this.aggro /* hack */, bonuses);\n        }\n      } else {\n        return false;\n      }\n    }\n\n    return true;\n  }\n";
 const body=patchInsufficientSpecialEnergy(source).replace("attack(): boolean","attack()").replace(" as Unit /* hack */","").replace(": AttackBonuses","");
 const Player=new Function("ItemName","return class {"+body+"}")({SLAYER_HELMET_I:"slayer"});
 for(const [energy,toggled,hasSpec,specOK,normalOK,expected] of [
  [49,true,true,true,true,[true,1,0,49,false,0]],
  [0,true,true,true,false,[false,1,0,0,false,0]],
  [50,true,true,true,true,[true,0,1,0,true,1]],
  [100,true,true,false,true,[false,0,1,100,true,0]],
  [100,false,true,true,true,[true,1,0,100,false,0]],
  [100,true,false,true,true,[true,1,0,100,true,0]],
 ]){
  let normals=0,specials=0,regen=0;
  const player=new Player();player.currentStats={specialAttack:energy};player.useSpecialAttack=toggled;
  player.regenTimer={specUsed(){regen++;}};player.aggro={};
  player.equipment={weapon:{hasSpecialAttack:()=>hasSpec,specialAttackDrain:()=>50,
   specialAttack(){specials++;return specOK;},attack(){normals++;return normalOK;}}};
  const actual=[player.attack(),normals,specials,player.currentStats.specialAttack,player.useSpecialAttack,regen];
  assert.deepEqual(actual,expected);
 }
});
