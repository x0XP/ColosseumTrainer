import test from "node:test";
import assert from "node:assert/strict";
import {actorClockRate,actorClockStep,actorClockFraction,patchOcellusActorClock} from "./patch-ocellus-actor-clock.mjs";
const source=`const FLOOR_Y_POS = -0.5;
  private knownActors: Map<Renderable, Actor> = new Map();
    this.knownActors = new Map();
    this.knownActors.forEach((actor) => actor.clientTick());
    this.clientCameraRotation.clientTick();
    this.knownActors.forEach((actor) => actor.draw(this.scene, delta, world.tickPercent, world.clientTickPercent ?? 0));`;
test("normal speed retains exactly one client step and the original interpolation",()=>{
 for(let i=0;i<100;i++)assert.deepEqual(actorClockStep(0,600),{whole:1,remainder:0});
 for(const fraction of [0,.1,.5,.9,1])assert.equal(actorClockFraction(0,fraction,600),fraction);
});
test("native animation counts stay locked to 30 cycles per encounter tick across playback rates",()=>{
 for(const tickMs of [200,300,400,450,600,800,900,1200,1800]){
  let remainder=0,whole=0;
  // Twenty game ticks are a whole number of physical client cycles at all these rates.
  for(let i=0;i<tickMs;i++){
   const step=actorClockStep(remainder,tickMs);
   whole+=step.whole;remainder=step.remainder;
  }
  assert.equal(whole,600,"tickMs="+tickMs);
  assert.ok(Math.abs(remainder)<1e-8);
 }
});
test("slow speed accumulates fractional cycles, fast speed never replays the same callback",()=>{
 assert.deepEqual(actorClockStep(0,1200),{whole:0,remainder:.5});
 assert.deepEqual(actorClockStep(.5,1200),{whole:1,remainder:0});
 assert.equal(actorClockFraction(.5,.5,1200),.75);
 assert.deepEqual(actorClockStep(0,300),{whole:2,remainder:0});
 assert.equal(actorClockFraction(0,.8,300),1);
 assert.equal(actorClockRate(0),1);
 assert.equal(actorClockRate(NaN),1);
});
test("patched actor loop is isolated from movement, camera and server fraction",()=>{
 const out=patchOcellusActorClock(source);
 assert.match(out,/actorClockStep\(this.ocellusActorRemainder,Settings.tickMs\)/);
 assert.match(out,/for\(let cycle=0;cycle<actorClock.whole;cycle\+\+\)/);
 assert.match(out,/this.ocellusActorRemainder=0;/);
 assert.match(out,/__ocellusActorClockProof/);
 assert.match(out,/this.ocellusNativeCycles\+=actorClock.whole/);
 assert.match(out,/this.clientCameraRotation.clientTick\(\)/);
 assert.match(out,/world.tickPercent,actorFraction/);
 assert.throws(()=>patchOcellusActorClock(out),/anchor changed/);
});
