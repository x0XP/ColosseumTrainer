import test from "node:test";
import assert from "node:assert/strict";
import {advanceNativeProjectileCycle,patchOcellusProjectileClock} from "./patch-ocellus-projectile-clock.mjs";

// The fixture retains the pinned constructor's offset expressions, sound
// gate, lifetime and visibility predicates; execute the patched methods.
const fixture=`export class ProjectileGraphic extends Renderable {
 elapsedCycles=0;
 projectileSoundPlayed=false;
 constructor(projectile){
  super();this.projectile=projectile;
  const visuals=projectile.options.visuals;
  const clientTicksPerGameTick = Math.max(1, Math.round(Settings.tickMs / CLIENT_CYCLE_MS));
  this.startCycle = visuals.startCycleOffset ?? visuals.visualDelayTicks * clientTicksPerGameTick;
  this.endCycle =
      visuals.endCycleOffset ??
      projectile.totalDelay * clientTicksPerGameTick -
        (visuals.hitEarlyCycleOffset ?? visuals.visualHitEarlyTicks * clientTicksPerGameTick);
  this.playProjectileSound();
 }
 clientTick() {
    this.elapsedCycles++;
    this.playProjectileSound();
 }
 playProjectileSound(){
  const sound=this.projectile.options.visuals.projectileSound;
  if(this.projectileSoundPlayed||this.elapsedCycles<this.startCycle||!Settings.playsAudio||!sound)return;
  this.projectileSoundPlayed=true;SoundCache.play(sound);
 }
 visible(){return !this.projectile.options.visuals.hidden&&this.elapsedCycles>this.startCycle&&this.elapsedCycles<=this.endCycle;}
 shouldDestroy(){return this.elapsedCycles>Math.max(this.startCycle,this.endCycle);}
}`;
function make(tickMs,totalDelay,offsets){
 const settings={tickMs,playsAudio:true},sounds=[];
 const src=patchOcellusProjectileClock(fixture).replace("export class","class").replaceAll(":number","");
 const G=new Function("Renderable","Settings","CLIENT_CYCLE_MS","SoundCache",src+"\nreturn ProjectileGraphic;")(class {},settings,20,{play:s=>sounds.push(s)});
 const graphic=new G({totalDelay,options:{visuals:{visualDelayTicks:0,visualHitEarlyTicks:0,...offsets}}});
 return {settings,sounds,graphic};
}
for(const tickMs of [200,300,400,600,900,1200,1800]){
 test("Twisted Bow native flight and sound at "+tickMs+"ms",()=>{
  const {graphic:g,sounds}=make(tickMs,3,{startCycleOffset:30,hitEarlyCycleOffset:30,projectileSound:"launch"});
  assert.equal(g.startCycle,30);assert.equal(g.endCycle,60);
  let visible=0;
  for(let i=0;i<tickMs/20*3;i++){g.clientTick();if(g.visible())visible++;}
  assert.ok(visible>0);assert.equal(sounds.length,1);
  assert.equal(g.elapsedCycles,90);assert.equal(g.shouldDestroy(),true);
 });
}
test("Blowpipe and explicit end offsets share the same native units",()=>{
 const {graphic:g}=make(400,2,{startCycleOffset:30});
 assert.equal(g.endCycle,60);
 const {graphic:h}=make(900,4,{startCycleOffset:10,endCycleOffset:50});
 assert.equal(h.startCycle,10);assert.equal(h.endCycle,50);
});
test("legacy game tick offsets retain their native timing at every speed",()=>{
 const {graphic:g}=make(900,4,{visualDelayTicks:1,visualHitEarlyTicks:2});
 assert.equal(g.startCycle,30);assert.equal(g.endCycle,60);
});
test("changing playback speed mid-flight preserves elapsed native age and a single sound",()=>{
 const {graphic:g,settings,sounds}=make(600,3,{startCycleOffset:30,hitEarlyCycleOffset:30,projectileSound:"launch"});
 for(let i=0;i<15;i++)g.clientTick();
 settings.tickMs=300;
 for(let i=0;i<8;i++)g.clientTick();
 assert.equal(g.elapsedCycles,31);assert.equal(g.visible(),true);assert.equal(sounds.length,1);
 settings.tickMs=1200;
 for(let i=0;i<58;i++)g.clientTick();
 assert.equal(g.elapsedCycles,60);assert.equal(g.visible(),true);assert.equal(sounds.length,1);
 g.clientTick();assert.equal(g.shouldDestroy(),true);
});
test("normal speed preserves the exact original one-cycle step",()=>{
 for(let i=0;i<100;i++)assert.equal(advanceNativeProjectileCycle(i,600),i+1);
 assert.throws(()=>patchOcellusProjectileClock(patchOcellusProjectileClock(fixture)),/anchor changed/);
});
