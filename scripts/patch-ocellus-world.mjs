#!/usr/bin/env node
/** Process real movement before Ocellus samples the player's tile. Keep the
 * NPC/player hit queues in their original order and never move twice.
 * This is applied only to the temporary Ocellus SDK, not Sol's SDK. */
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

export function patchOcellusWorld(source) {
  const replace=(from,to)=>{
    if(source.split(from).length!==2) throw Error("Pinned SDK world anchor changed: "+from);
    source=source.replace(from,to);
  };
  replace('    region.entities.forEach((entity) => entity.tick());\n\n    if (this.getReadyTimer == 0) {', `    region.entities.forEach((entity) => entity.tick());

    // Phase 4 tile hazards sample the destination reached on this tick,
    // rather than the previous tick's tile. Ready countdown is unchanged.
    const earlyMovement = this.getReadyTimer === 0 &&
      (region as Region & {ocellusMovementBeforeHazards?: boolean}).ocellusMovementBeforeHazards === true;
    if (earlyMovement) {
      region.players.forEach((player: Player) => {
        player.timerStep();
        player.movementStep();
        region.refreshUnitChunk(player);
      });
    }

    if (this.getReadyTimer == 0) {`);
  replace('      player.timerStep();\n      player.movementStep();\n      region.refreshUnitChunk(player);\n      if (this.getReadyTimer <= 0) {', `      if (!earlyMovement) {
        player.timerStep();
        player.movementStep();
        region.refreshUnitChunk(player);
      }
      if (this.getReadyTimer <= 0) {`);
  return source;
}
/** Dispatch delayed area cues in the actual unpaused render loop, using
 * the exact same tick fraction as native floor effects. Not a setTimeout. */
export function patchOcellusCueClock(source){
 const anchor="    this.tickPercent = Math.min(1, Math.max(0, (now - this.tickTimer) / Settings.tickMs));\n    Viewport.viewport.draw(this);";
 if(source.split(anchor).length!==2)throw Error("Pinned SDK cue clock anchor changed");
 return source.replace(anchor,"    this.tickPercent = Math.min(1, Math.max(0, (now - this.tickTimer) / Settings.tickMs));\n    this.regions.forEach(region=>(region as Region & {ocellusCueTick?:(percent:number)=>void}).ocellusCueTick?.(this.tickPercent));\n    Viewport.viewport.draw(this);");
}

/** A new attempt must not inherit the previous attempt's flight models
 * or XP-drop overlay. Scoped to the temporary Ocellus SDK. */
export function patchOcellusAttemptReset(source){
 const anchor="    DelayedAction.reset();";
 if(source.split(anchor).length!==2)throw Error("Pinned region reset anchor changed");
 const importAnchor='import { DelayedAction } from "./DelayedAction";';
 if(source.split(importAnchor).length!==2)throw Error("Pinned region import anchor changed");
 return source.replace(importAnchor,importAnchor+'\nimport { XpDropController } from "./XpDropController";')
 .replace(anchor,anchor+`
    this.projectileGraphics = [];
    const xp=XpDropController.controller;
    if(xp){
      xp.drops=[{},{},{},{}];
      xp.lastDropSkill=null;
      xp.startupTimeout();
    }`);
}


/** Refresh the existing idle timeout on actual XP, not merely startup.
 * Do not change its duration or the XP amounts. */
export function patchOcellusXpOverlay(source){
 const anchor="      this.lastDropSkill = drop.skill;";
 if(source.split(anchor).length!==2)throw Error("Pinned XP overlay anchor changed");
 return source.replace(anchor,anchor+"\n      this.startupTimeout();");
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const path=process.argv[2];
 if(!path)throw Error("Expected pinned SDK World.ts");
 writeFileSync(path,patchOcellusCueClock(patchOcellusWorld(readFileSync(path,"utf8"))));
 const regionPath=path.slice(0,path.lastIndexOf("/"))+"/Region.ts";
 writeFileSync(regionPath,patchOcellusAttemptReset(readFileSync(regionPath,"utf8")));
 const xpPath=path.slice(0,path.lastIndexOf("/"))+"/XpDropController.ts";
 writeFileSync(xpPath,patchOcellusXpOverlay(readFileSync(xpPath,"utf8")));
 console.log("Ocellus world: resolve movement before tile hazards; retain hit queue order");
}
