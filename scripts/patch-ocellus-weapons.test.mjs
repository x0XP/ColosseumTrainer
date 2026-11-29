import test from "node:test";
import assert from "node:assert/strict";
import {patchRangedSpeed,patchScytheTargets} from "./patch-ocellus-weapons.mjs";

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
