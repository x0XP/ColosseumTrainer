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

/** Ordinary player attacks on an opted-in boss retain the actual roll
 * until its landing-time modifiers run. Toxic Siphon explicitly opts in:
 * it heals from damageRoll, not the capped projectile damage. Other specials
 * keep their current stat-drain semantics until independently audited. */
export function patchOcellusWeaponLaunchCap(source){
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error("Pinned weapon launch cap anchor changed: "+a);source=source.replace(a,b);};
 // The marker is set only on Toxic Siphon's local bonus copy.
 if(source.includes("export interface AttackBonuses {"))replace("export interface AttackBonuses {","export interface AttackBonuses {\n  ocellusDeferSpecialHpCap?: boolean;");
 replace("export class Weapon extends Equipment {",`function deferNpcHpCap(from:Unit,to:Unit,bonuses:AttackBonuses):boolean{
  return from.type===UnitTypes.PLAYER&&to.type===UnitTypes.MOB&&(!bonuses.isSpecialAttack||bonuses.ocellusDeferSpecialHpCap===true)&&
    (to as Unit&{ocellusLandingHpCap?:boolean}).ocellusLandingHpCap===true;
}
export class Weapon extends Equipment {`);
 replace("    this.damage = Math.min(this.damageRoll, to.currentStats.hitpoint);",
   "    this.damage=deferNpcHpCap(from,to,bonuses)?this.damageRoll:Math.min(this.damageRoll,to.currentStats.hitpoint);");
 replace("    // sanitize damage output", "    const deferHpCap=deferNpcHpCap(from,to,bonuses);\n    // sanitize damage output");
 replace("Math.max(Math.min(to.currentStats.hitpoint, this.damage, this.getMaxDamageCap(bonuses)), 0)",
   "Math.max(Math.min(deferHpCap?Infinity:to.currentStats.hitpoint,this.damage,this.getMaxDamageCap(bonuses)),0)");
 // XP drops remain at launch; preserve the existing capped XP calculation.
 replace("    this.grantXp(from, to);",`    const launchDamage=this.damage;
    if(deferHpCap)this.damage=Math.min(launchDamage,Math.max(0,to.currentStats.hitpoint));
    try{this.grantXp(from,to);}finally{this.damage=launchDamage;}`);
 replace("          consumeTargetMaxDamageRoll: modifiers.maxDamage && modifiers.consumeAfterDamage,",
   "          consumeTargetMaxDamageRoll: modifiers.maxDamage && modifiers.consumeAfterDamage,\n          deferTargetHpCap: deferHpCap,");
 return source;
}
export function patchOcellusProjectileLaunchCap(source){
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error("Pinned projectile launch cap anchor changed: "+a);source=source.replace(a,b);};
 replace("  consumeTargetMaxDamageRoll?: boolean;",
  "  consumeTargetMaxDamageRoll?: boolean;\n  /** Opted-in Ocellus hits are capped after landing modifiers. */\n  deferTargetHpCap?: boolean;");
 replace("    if (!targetIsLocation(to) && this.damage > to.currentStats.hitpoint) {",
  "    if (!options.deferTargetHpCap && !targetIsLocation(to) && this.damage > to.currentStats.hitpoint) {");
 return source;
}

export function patchOcellusToxicSiphonLaunchCap(source){
 const anchor="    bonuses.isSpecialAttack = true;";
 if(source.split(anchor).length!==2)throw Error("Pinned Toxic Siphon launch marker changed");
 // Copy rather than persist a marker on the caller's shared bonus object.
 return source.replace(anchor,"    bonuses={...bonuses,isSpecialAttack:true,ocellusDeferSpecialHpCap:true};");
}
export function verifyOcellusLaunchCap(){
 const weaponFixture=`export class Weapon extends Equipment {
  rollDamage(from,to,bonuses){
    this.damageRoll=from.roll;
    this.damage = Math.min(this.damageRoll, to.currentStats.hitpoint);
  }
  attack(from,to,bonuses){
    this.rollDamage(from,to,bonuses);
    if(this.damage===-1)return false;
    if(bonuses.blocked)this.damage=0;
    // sanitize damage output
    this.damage=Math.floor(
      Math.max(Math.min(to.currentStats.hitpoint, this.damage, this.getMaxDamageCap(bonuses)), 0),
    );
    this.grantXp(from, to);
    const modifiers={};
    this.projectile=new Projectile(this.damage,to,{
          consumeTargetMaxDamageRoll: modifiers.maxDamage && modifiers.consumeAfterDamage,
    });
    return true;
  }
  getMaxDamageCap(){return 100;}
  grantXp(from,to){this.xp=this.damage;}
 }`;
 const projectileFixture=`class Projectile {
  constructor(damage,to,options){
    this.damage=damage;
    if (!targetIsLocation(to) && this.damage > to.currentStats.hitpoint) {
      this.damage=to.currentStats.hitpoint;
    }
  }
 }`;
 const UnitTypes={PLAYER:1,MOB:2};
 const P=new Function("targetIsLocation",patchOcellusProjectileLaunchCap("  consumeTargetMaxDamageRoll?: boolean;\n"+projectileFixture).split("\n").filter(l=>!l.includes("?:")&&!l.includes("/**")).join("\n")+"\nreturn Projectile;")(()=>false);
 const W=new Function("Equipment","UnitTypes","Projectile",patchOcellusWeaponLaunchCap(weaponFixture).replace("export class","class").replace("from:Unit,to:Unit,bonuses:AttackBonuses):boolean","from,to,bonuses)").replace("(to as Unit&{ocellusLandingHpCap?:boolean})","to")+"\nreturn Weapon;")(class {},UnitTypes,P);
 const run=(roll,hp,{opt=true,attacker=1,target=2,special=false,siphon=false,blocked=false,impactHp=hp,reduction=0.4}={})=>{
  const w=new W();
  const to={type:target,ocellusLandingHpCap:opt,currentStats:{hitpoint:hp}};
  const ok=w.attack({roll,type:attacker},to,{isSpecialAttack:special,ocellusDeferSpecialHpCap:siphon,blocked});
  if(!ok)return false;
  const landed=Math.min(impactHp,Math.floor(w.projectile.damage*reduction));
  return [w.projectile.damage,w.xp,landed];
 };
 const cases=[
  ["low-HP reduction",run(50,15),[50,15,15]],
  ["normal damage",run(50,80),[50,50,20]],
  ["HP restored in flight",run(50,15,{impactHp:60,reduction:1}),[50,15,50]],
  ["remaining HP fell in flight",run(50,80,{impactHp:3}),[50,50,3]],
  ["miss",run(0,15),[0,0,0]],
  ["blocked",run(50,15,{blocked:true}),[0,0,0]],
  ["weapon hard cap",run(150,15),[100,15,15]],
  ["special attack opt-in and scope",[
    run(50,15,{special:true}),
    run(50,15,{special:true,siphon:true}),
    run(50,15,{special:true,siphon:true,opt:false}),
    run(50,15,{special:true,siphon:true,blocked:true}),
    run(150,15,{special:true,siphon:true}),
  ],[[15,15,6],[50,15,15],[15,15,6],[0,0,0],[100,15,15]]],
  ["rift or other unmarked target",run(50,15,{opt:false}),[15,15,6]],
  ["NPC attacker",run(50,15,{attacker:2}),[15,15,6]],
  ["player target",run(50,15,{target:1}),[15,15,6]],
  ["failed attack",run(-1,15),false],
 ];
 for(const [name,actual,expected] of cases){
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error("Launch cap fixture "+name+": "+JSON.stringify(actual));
 }
 const markerFixture=`function spec(bonuses){\n    bonuses.isSpecialAttack = true;\n    return bonuses;\n }`;
 const spec=new Function(patchOcellusToxicSiphonLaunchCap(markerFixture)+"\nreturn spec;")();
 const incoming={other:7};const marked=spec(incoming);
 if(incoming.isSpecialAttack!==undefined||incoming.ocellusDeferSpecialHpCap!==undefined||marked.other!==7||!marked.isSpecialAttack||!marked.ocellusDeferSpecialHpCap)throw Error("Toxic Siphon marker leaked or missing");
 return cases.length;
}


/** Cancel-on-death must precede weapon callbacks, and canceled projectiles
 * must never reach the hitsplat renderer. Preserve independent flight graphics. */
export function patchOcellusCanceledHits(source){
 const replace=(a,b)=>{if(source.split(a).length!==2)throw Error("Pinned canceled-hit anchor changed: "+a);source=source.replace(a,b);};
 replace("    const landed: AppliedHit[] = [];", "    const landed: AppliedHit[] = [];\n    const canceled=new Set<Projectile>();");
 replace(`        // may override damage etc
        projectile.beforeHit();
        // Some attacks can be nullified if they land after the attackers death.`, "        // Cancel before any impact sound, stat drain or other callback.");
 replace(`          projectile.from.isDying() === true
        ) {
          return;
        }`, `          projectile.from.isDying() === true
        ) {
          canceled.add(projectile);
          return;
        }
        projectile.beforeHit();`);
 replace("    this.landedHits = { tick: this.region.world?.globalTickCounter, hits: landed };",
 "    if(canceled.size)this.incomingProjectiles=this.incomingProjectiles.filter(p=>!canceled.has(p));\n    this.landedHits = { tick: this.region.world?.globalTickCounter, hits: landed };");
 return source;
}
export function verifyOcellusCanceledHits(){
 const fixture=`function resolve(){
    const landed: AppliedHit[] = [];
    this.incomingProjectiles.forEach(projectile=>{
      projectile.onTick();
      if(projectile.remainingDelay===0){
        // may override damage etc
        projectile.beforeHit();
        // Some attacks can be nullified if they land after the attackers death.
        if (
          projectile.options &&
          projectile.options.cancelOnDeath === true &&
          projectile.from &&
          projectile.from.isDying() === true
        ) {
          return;
        }
        landed.push({ damage: projectile.damage, attackStyle: projectile.attackStyle, from: projectile.from });
        this.currentStats.hitpoint-=projectile.damage;
        this.reported.push(projectile.id);
      }
    });
    this.currentStats.hitpoint=Math.max(0,this.currentStats.hitpoint);
    this.landedHits = { tick: this.region.world?.globalTickCounter, hits: landed };
 }`;
 const resolve=new Function("UnitTypes",patchOcellusCanceledHits(patchOcellusLandingCap(fixture)).replace(": AppliedHit[]","").replace("new Set<Projectile>()","new Set()")+"\nreturn resolve;")({PLAYER:1,MOB:2});
 const cases=[
  {id:1,dead:true,cancel:true,delay:1},
  {id:2,dead:false,cancel:true,delay:1},
  {id:3,dead:true,cancel:false,delay:1},
  {id:4,dead:true,cancel:true,delay:2},
  {id:5,dead:true,cancel:true,delay:0},
 ];
 const callbacks=[];
 const target={type:2,currentStats:{hitpoint:40},region:{world:{globalTickCounter:1}},reported:[],
  incomingProjectiles:cases.map(c=>({id:c.id,damage:5,attackStyle:"slash",remainingDelay:c.delay,
   from:{type:1,isDying:()=>c.dead},options:{cancelOnDeath:c.cancel},
   onTick(){this.remainingDelay--;},beforeHit(){callbacks.push(c.id);}}))};
 resolve.call(target);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const checks=[
  same(callbacks,[2,3]),same(target.reported,[2,3]),target.currentStats.hitpoint===30,
  same(target.incomingProjectiles.map(p=>p.id),[2,3,4,5]),target.landedHits.hits.length===2,
  target.incomingProjectiles.find(p=>p.id===4).remainingDelay===1,
 ];
 resolve.call(target);
 checks.push(same(callbacks,[2,3]),same(target.incomingProjectiles.map(p=>p.id),[2,3,5]),target.currentStats.hitpoint===30);
 if(checks.some(x=>!x))throw Error("Canceled hit fixture failed: "+JSON.stringify(checks));
 return checks.length;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const path=process.argv[2];if(!path)throw Error("Expected pinned SDK Unit.ts");
 const root=path.slice(0,path.lastIndexOf("/"));
 const weaponPath=root+"/gear/Weapon.ts";
 const projectilePath=root+"/weapons/Projectile.ts";
 const siphonPath=root+"/../content/weapons/Blowpipe.ts";
 // Validate all anchors and execute the fixture before mutating any file.
 const unit=patchOcellusCanceledHits(patchOcellusLandingCap(readFileSync(path,"utf8")));
 const weapon=patchOcellusWeaponLaunchCap(readFileSync(weaponPath,"utf8"));
 const projectile=patchOcellusProjectileLaunchCap(readFileSync(projectilePath,"utf8"));
 const siphon=patchOcellusToxicSiphonLaunchCap(readFileSync(siphonPath,"utf8"));
 console.log("Ocellus launch cap fixture: "+verifyOcellusLaunchCap()+" checks passed");
 console.log("Ocellus canceled-hit fixture: "+verifyOcellusCanceledHits()+" checks passed");
 writeFileSync(path,unit);
 writeFileSync(weaponPath,weapon);
 writeFileSync(projectilePath,projectile);
 writeFileSync(siphonPath,siphon);
}
