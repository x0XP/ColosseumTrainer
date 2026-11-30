import test from "node:test";
import assert from "node:assert/strict";
import {patchOcellusWorld} from "./patch-ocellus-world.mjs";

const fixture = `    region.entities.forEach((entity) => entity.tick());

    if (this.getReadyTimer == 0) {
      region.beforeNpcTurns();
      region.mobs.forEach((mob: Mob) => mob.queueStep());
    }
    region.players.forEach((player: Player) => {
      if (this.getReadyTimer <= 0) player.queueStep();
      player.timerStep();
      player.movementStep();
      region.refreshUnitChunk(player);
      if (this.getReadyTimer <= 0) {
        player.attackStep();
      }
    });`;

const patched = patchOcellusWorld(fixture);
// The fixture contains no runtime TS constructs other than these annotations.
const run = new Function("region",patched.replace(" as Region & {ocellusMovementBeforeHazards?: boolean}","").replaceAll(": Player","").replaceAll(": Mob",""));
function trace(flag,ready){
 const calls=[];
 const player={timerStep:()=>calls.push("timer"),movementStep:()=>calls.push("move"),queueStep:()=>calls.push("player-hit"),attackStep:()=>calls.push("attack")};
 run.call({getReadyTimer:ready},{ocellusMovementBeforeHazards:flag,players:[player],entities:[],mobs:[{queueStep:()=>calls.push("hazard")}],beforeNpcTurns:()=>calls.push("npc-turn"),refreshUnitChunk:()=>calls.push("chunk")});
 return calls;
}
test("marked Ocellus region: move once before the hazard, hits before attack",()=>{
 assert.deepEqual(trace(true,0),["timer","move","chunk","npc-turn","hazard","player-hit","attack"]);
});
test("unmarked regions keep original order, including Sol",()=>{
 assert.deepEqual(trace(false,0),["npc-turn","hazard","player-hit","timer","move","chunk","attack"]);
});
test("ready countdown moves once without running combat",()=>{
 assert.deepEqual(trace(true,1),["timer","move","chunk"]);
});
test("refuse unexpected SDK source",()=>{
 assert.throws(()=>patchOcellusWorld(""),/anchor changed/);
});

import {patchOcellusCueClock} from "./patch-ocellus-world.mjs";
test("cue hook uses the unpaused draw's actual world fraction and leaves non-Ocellus regions alone",()=>{
 const source=`if(this.isPaused){Viewport.viewport.draw(this);return;}
    this.tickPercent = Math.min(1, Math.max(0, (now - this.tickTimer) / Settings.tickMs));
    Viewport.viewport.draw(this);`;
 const patched=patchOcellusCueClock(source).replace(" as Region & {ocellusCueTick?:(percent:number)=>void}","");
 const calls=[];
 const run=new Function("now","Settings","Viewport",patched);
 const world={isPaused:false,tickTimer:100,regions:[{}, {ocellusCueTick:p=>calls.push(p)}]};
 const v={viewport:{draw:()=>calls.push("draw")}};
 run.call(world,340,{tickMs:600},v);assert.deepEqual(calls,[.4,"draw"]);
 world.isPaused=true;run.call(world,550,{tickMs:600},v);assert.deepEqual(calls,[.4,"draw","draw"]);
 assert.throws(()=>patchOcellusCueClock(""),/anchor changed/);
});

import {patchOcellusAttemptReset} from "./patch-ocellus-world.mjs";

test("attempt reset clears stale projectile graphics and XP overlay before new actors",()=>{
 const source='import { DelayedAction } from "./DelayedAction";\n    DelayedAction.reset();\n    this.initialiseRegion();';
 const run=new Function("DelayedAction","XpDropController",patchOcellusAttemptReset(source).replace(/^import .*$/gm,""));
 const calls=[];
 const xp={drops:[{skill:"range",xp:100}],lastDropSkill:"range",startupTimeout(){calls.push("timeout");}};
 const region={projectileGraphics:[{old:true}],initialiseRegion(){assert.deepEqual(this.projectileGraphics,[]);assert.equal(xp.lastDropSkill,null);calls.push("init");}};
 run.call(region,{reset(){calls.push("actions");}},{controller:xp});
 assert.deepEqual(xp.drops,[{},{},{},{}]);assert.deepEqual(calls,["actions","timeout","init"]);
 assert.throws(()=>patchOcellusAttemptReset(""),/anchor changed/);
});

import {patchOcellusXpOverlay} from "./patch-ocellus-world.mjs";
test("real XP drops renew the existing idle timer, empty entries do not",()=>{
 const source=`class Controller {
  registerXpDrop(drop: XpDrop) {
    this.drops.push(drop);
    if (drop.skill) {
      this.lastDropSkill = drop.skill;
    }
  }
 }`;
 const C=new Function(patchOcellusXpOverlay(source).replace(": XpDrop","")+"\nreturn Controller;")();
 const c=new C();c.drops=[];let refresh=0;c.startupTimeout=()=>refresh++;
 c.registerXpDrop({skill:"range",xp:100});assert.equal(c.lastDropSkill,"range");assert.equal(refresh,1);
 c.registerXpDrop({});assert.equal(refresh,1);
 c.registerXpDrop({skill:"magic",xp:50});assert.equal(c.lastDropSkill,"magic");assert.equal(refresh,2);
 assert.equal(c.drops.length,3);
 assert.throws(()=>patchOcellusXpOverlay(""),/anchor changed/);
});
