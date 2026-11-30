import test from "node:test";
import assert from "node:assert/strict";
import {normalHitChance,successfulDamage,twistedBowPercent,patchWeaponMath,patchRangedMath,patchTwistedBowMath,patchDefenderStyle,patchMeleeDefence,patchRangedDefence,prayerDefenceLevels,patchMagicDefence,patchPrayerDefenceHelper,patchMagicOffence,patchShadowCap,magicPrayerDamagePercent} from "./patch-ocellus-combat-math.mjs";

test("normal hit chance matches enumeration of every inclusive attack/defence pair",()=>{
 for(let attack=0;attack<=25;attack++)for(let defence=0;defence<=25;defence++){
  let wins=0;
  for(let a=0;a<=attack;a++)for(let d=0;d<=defence;d++)if(a>d)wins++;
  assert.ok(Math.abs(normalHitChance(attack,defence)-wins/((attack+1)*(defence+1)))<1e-12);
 }
});
test("successful player hits retain the original uniform roll with zero promoted to one",()=>{
 assert.deepEqual([0,.25,.5,.75].map(r=>successfulDamage(3,r,true)),[1,1,2,3]);
 assert.equal(successfulDamage(0,0,true),0);
 assert.equal(successfulDamage(10,0,false),0);
 for(let max=1;max<=120;max++){
  assert.equal(successfulDamage(max,0,true),1);
  assert.equal(successfulDamage(max,.999999,true),max);
 }
});
test("Twisted Bow uses intermediate integer rounding and outside-CoX cap",()=>{
 const vectors=[[0,0,40,54],[100,0,93,131],[150,0,114,164],[200,0,129,191],[244,0,140,213],[250,0,140,215],[300,0,140,215],[150,250,140,215]];
 for(const [level,bonus,acc,dmg] of vectors){
  assert.equal(twistedBowPercent(level,bonus,true),acc,"accuracy at "+level+"/"+bonus);
  assert.equal(twistedBowPercent(level,bonus,false),dmg,"damage at "+level+"/"+bonus);
 }
});
test("Twisted Bow scaling uses the greater of magic level and attack bonus",()=>{
 for(let magic=0;magic<=400;magic++)for(const mode of [true,false]){
  assert.equal(twistedBowPercent(magic,0,mode),twistedBowPercent(0,magic,mode));
  assert.equal(twistedBowPercent(magic,0,mode),twistedBowPercent(Math.min(250,magic),0,mode));
 }
});
test("integer Tbow percent avoids binary-float truncation on exact boundaries",()=>{
 assert.equal(Math.trunc(90*twistedBowPercent(300,0,true)/100),126);
 assert.equal(Math.trunc(100*twistedBowPercent(300,0,false)/100),215);
 assert.equal(Math.trunc(60*twistedBowPercent(300,0,false)/100),129);
});
test("patched base weapon distinguishes failed accuracy, minimum hit and guaranteed max",()=>{
 const source=`export class Weapon extends Equipment {
 _rollAttack(from,to,bonuses){
    this.lastHitHit=false;
    const modifiers=to.incomingAttackRollModifiers({attacker:from,weapon:this,bonuses});
    const didHit=modifiers.guaranteedHit || Random.get() <= this._hitChance(from, to, bonuses);
    return didHit ? this._calculateHitDamage(from, to, bonuses) : 0;
 }
 _calculateHitDamage(from,to,bonuses){
    this.lastHitHit=true;
    if(to.incomingAttackRollModifiers({attacker:from,weapon:this,bonuses}).maxDamage)return this._maxHit(from,to,bonuses);
    return Math.floor(Random.get() * (this._maxHit(from, to, bonuses) + 1));
 }
 _hitChance(){
    const attackRoll=this.attackRoll,defenceRoll=this.defenceRoll;
    return attackRoll > defenceRoll ? 1 - (defenceRoll + 2) / (2 * attackRoll + 1) : attackRoll / (2 * defenceRoll + 1);
 }
 _maxHit(){return this.maxHit;}
 }`;
 const body=patchWeaponMath(source).replace("export class","class").replaceAll(":number","").replaceAll(":boolean","");
 const W=new Function("Equipment","Random","UnitTypes",body+"\nreturn Weapon;")(class {},{get:()=>0},{PLAYER:1,MOB:2});
 const w=new W();w.maxHit=20;w.attackRoll=0;w.defenceRoll=0;
 const from={type:1},target={type:2,incomingAttackRollModifiers:()=>({})};
 assert.equal(w._rollAttack(from,target,{}),0);assert.equal(w.lastHitHit,false);
 w.attackRoll=20;
 assert.equal(w._rollAttack(from,target,{}),1);assert.equal(w.lastHitHit,true);
 target.incomingAttackRollModifiers=()=>({guaranteedHit:true,maxDamage:true});
 assert.equal(w._rollAttack(from,target,{}),20);
});

test("defence bonus reads the target style and is absent for NPCs and unarmed players",()=>{
 const s="class Weapon {\n  grantXp(from: Unit, to: Unit) {\n}\n}";
 const body=patchDefenderStyle(s).replace("protected defenderStyleBonus(to:Unit):number","defenderStyleBonus(to)").replaceAll(": Unit","");
 const E={DEFENSIVE:"defensive",LONGRANGE:"longrange",CONTROLLED:"controlled",STAB:"stab"};
 const W=new Function("UnitTypes","AttackStyle",body+"\nreturn Weapon;")({PLAYER:1},E);
 const weapon=new W();
 for(const [style,expected] of [["defensive",3],["longrange",3],["controlled",1],["stab",1],["rapid",0],["accurate",0]]){
  const target={type:1,equipment:{weapon:{attackStyle:()=>style}}};
  assert.equal(weapon.defenderStyleBonus(target),expected);
  assert.equal(weapon.defenderStyleBonus({...target,type:2}),0);
 }
 assert.equal(weapon.defenderStyleBonus({type:1,equipment:{}}),0);
});
test("melee defence uses the defender's boosted level and style, not the attacker's",()=>{
 const s="return Math.floor(from.currentStats.defence * prayerMultiplier) + bonuses.styleBonus + 8;";
 const roll=new Function("from","to","prayerMultiplier","bonuses","UnitTypes",patchMeleeDefence(s));
 const ctx={defenderStyleBonus:()=>3,playerPrayerDefence:to=>prayerDefenceLevels(to.currentStats.defence,99,to.prayers)};
 assert.equal(roll.call(ctx,{currentStats:{defence:300}},{type:1,currentStats:{defence:99},prayers:["Piety"]},1.25,{styleBonus:1},{PLAYER:1}),134);
 assert.equal(roll.call(ctx,{currentStats:{defence:1}},{type:1,currentStats:{defence:99},prayers:[]},1,{styleBonus:0},{PLAYER:1}),110);
});
test("ranged player defence is integer-rounded and NPC calculation is unchanged",()=>{
 const s="    return (to.currentStats.defence * prayerMultiplier + 9) * (to.bonuses.defence.range + 64);";
 const roll=new Function("to","prayerMultiplier","UnitTypes",patchRangedDefence(s));
 const ctx={defenderStyleBonus:()=>3,playerPrayerDefence:to=>prayerDefenceLevels(to.currentStats.defence,99,to.prayers??[])};
 const target={type:1,currentStats:{defence:99},bonuses:{defence:{range:36}}};
 assert.equal(roll.call(ctx,{...target,prayers:["Rigour"]},1.25,{PLAYER:1}),13400);
 assert.equal(roll.call(ctx,target,1,{PLAYER:1}),11000);
 assert.equal(roll.call(ctx,{...target,type:2},1,{PLAYER:1}),10800);
});

test("separate defensive and magical prayer levels use integer factors",()=>{
 for(const [names,expected] of [
  [[],{defence:99,magic:99}],
  [["Mystic Might"],{defence:99,magic:113}],
  [["Steel Skin"],{defence:113,magic:99}],
  [["Steel Skin","Mystic Might"],{defence:113,magic:113}],
  [["Piety"],{defence:123,magic:99}],
  [["Augury"],{defence:123,magic:123}],
  [["Rigour","Rigour"],{defence:123,magic:99}],
 ])assert.deepEqual(prayerDefenceLevels(99,99,names),expected);
});
test("magic defence uses independently rounded 70/30 levels and preserves NPC calculation",()=>{
 const source="    return (9 + to.currentStats.magic * prayerMultiplier) * (to.bonuses.defence.magic + 64);";
 const roll=new Function("to","prayerMultiplier","UnitTypes",patchMagicDefence(source));
 const target={type:1,currentStats:{defence:70,magic:99},bonuses:{defence:{magic:36}}};
 const ctx={playerPrayerDefence:to=>prayerDefenceLevels(to.currentStats.defence,to.currentStats.magic,to.prayers??[]),defenderStyleBonus:()=>3};
 assert.equal(roll.call(ctx,target,1,{PLAYER:1}),10100);
 assert.equal(roll.call(ctx,{...target,prayers:["Augury"]},1.25,{PLAYER:1}),12300);
 assert.equal(roll.call(ctx,{...target,type:2},1,{PLAYER:1}),10800);
});

test("magic damage prayers are added after equipment scaling and Augury boosts accuracy 25%",()=>{
 const source=`export class MagicWeapon extends Weapon {
  _magicLevel(magicPrayer){
    let prayerMultiplier=1;
    if(false){} else if (magicPrayer.name === "Augury") {
        prayerMultiplier = 1.2;
    }
    return prayerMultiplier;
  }
  _maxHit(from,to,bonuses){
    return Math.floor(this._baseSpellDamage(from, to, bonuses) * this._magicDamageBonusMultiplier(from, to, bonuses));
  }
 }`;
 const body=patchMagicOffence(source).replace("export class","class").replace("name:string|undefined","name");
 const W=new Function("Weapon","UnitTypes",body+"\nreturn MagicWeapon;")(class {},{PLAYER:1});
 const w=new W();w._baseSpellDamage=()=>50;w._magicDamageBonusMultiplier=()=>1.3;
 for(const [name,expected] of [[undefined,65],["Mystic Lore",65],["Mystic Might",66],["Augury",67]])assert.equal(w._maxHit({type:1},{},{effectivePrayers:{magic:{name}}}),expected);
 assert.equal(w._maxHit({type:2},{},{effectivePrayers:{magic:{name:"Augury"}}}),65);
 assert.equal(w._magicLevel({name:"Augury"}),1.25);
});
test("Shadow triples only equipment damage, capped at 100% before prayer",()=>{
 const source="return (from.bonuses.other.magicDamage - 1.0) * TUMEKEN_MULTIPLIER + 1.0;";
 const scale=new Function("from","TUMEKEN_MULTIPLIER",patchShadowCap(source));
 assert.ok(Math.abs(scale({bonuses:{other:{magicDamage:1.2}}},3)-1.6)<1e-12);
 assert.equal(scale({bonuses:{other:{magicDamage:1.5}}},3),2);
 assert.equal(scale({bonuses:{other:{magicDamage:1}}},3),1);
});
