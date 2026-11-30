import test from "node:test";
import assert from "node:assert/strict";
import {patchRangedSpeed,patchScytheTargets,patchRangedStyleBonus,patchScytheStyleBonus} from "./patch-ocellus-weapons.mjs";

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
