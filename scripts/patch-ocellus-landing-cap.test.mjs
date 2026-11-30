import test from "node:test";
import assert from "node:assert/strict";
import {patchOcellusLandingCap,verifyOcellusLaunchCap,verifyOcellusCanceledHits} from "./patch-ocellus-landing-cap.mjs";
import {verifyBlowpipeHealing} from "./patch-ocellus-weapons.mjs";

// Exercise actual insertion relative to the queue's hit processing and
// post-hit callback. The rest of the SDK queue is unchanged.
const fixture=`function resolve(projectiles){
 const landed=[];
 projectiles.forEach(projectile=>{
  if(projectile.remainingDelay!==0)return;
  projectile.beforeHit();
  if(projectile.options.cancelOnDeath&&projectile.from.isDying())return;
        landed.push({ damage: projectile.damage, attackStyle: projectile.attackStyle, from: projectile.from });
  if(projectile.damage<0)this.restoreHitpoints(-projectile.damage);
  else this.currentStats.hitpoint-=projectile.damage;
  projectile.from.equipment.necklace?.onDealtHit(projectile);
 });
 this.currentStats.hitpoint=Math.max(0,this.currentStats.hitpoint);
 return landed.map(x=>x.damage);
}`;
const UnitTypes={PLAYER:1,MOB:2};
const resolve=new Function("UnitTypes",patchOcellusLandingCap(fixture)+"\nreturn resolve;")(UnitTypes);
function fight(hp,damages,{target=2,attacker=1,reduce=1,dead=false,cancel=false}={}){
 const reported=[],before=[];
 const from={type:attacker,isDying:()=>dead,equipment:{necklace:{onDealtHit:p=>reported.push(p.damage)}}};
 const unit={type:target,currentStats:{hitpoint:hp},restoreHitpoints(n){this.currentStats.hitpoint+=n;}};
 const hits=damages.map(d=>({damage:d,from,remainingDelay:0,attackStyle:"slash",options:{cancelOnDeath:cancel},
  beforeHit(){before.push(unit.currentStats.hitpoint);if(this.damage>0)this.damage=Math.floor(this.damage*reduce);}}));
 const landed=resolve.call(unit,hits);
 return {landed,reported,before,hp:unit.currentStats.hitpoint};
}
test("three queued Scythe hits cannot report more damage than target HP",()=>{
 assert.deepEqual(fight(19,[15,10,5]),{landed:[15,4,0],reported:[15,4,0],before:[19,4,0],hp:0});
});
test("cap is applied after reduction; later weapon callbacks see nonnegative HP",()=>{
 assert.deepEqual(fight(9,[15,15,15],{reduce:.4}),{landed:[6,3,0],reported:[6,3,0],before:[9,3,0],hp:0});
});
test("ordinary nonlethal hits, misses and healing remain distinct",()=>{
 assert.deepEqual(fight(10,[0,-8,7]),{landed:[0,-8,7],reported:[0,-8,7],before:[10,10,18],hp:11});
});
test("non-player attacks and scripted player health queues are unaffected",()=>{
 assert.deepEqual(fight(4,[10,10],{attacker:2,target:1}).landed,[10,10]);
 assert.deepEqual(fight(4,[10],{attacker:2,target:2}).landed,[10]);
});
test("cancel-on-death is preserved and the cap cannot be installed twice",()=>{
 assert.deepEqual(fight(20,[10],{dead:true,cancel:true}).landed,[]);
 const patched=patchOcellusLandingCap(fixture);
 assert.throws(()=>patchOcellusLandingCap(patched),/anchor changed/);
});


test("ordinary Ocellus damage retains the raw roll across both launch caps",()=>{
 assert.equal(verifyOcellusLaunchCap(),12);
});
test("Toxic Siphon never reduces existing lifeforce overheal",()=>{
 assert.equal(verifyBlowpipeHealing(),8);
});


test("canceled hits cannot invoke impact callbacks or occupy hitsplat slots",()=>{
 assert.equal(verifyOcellusCanceledHits(),9);
});
