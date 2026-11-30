import {test} from "node:test";
import assert from "node:assert/strict";
import {verifyFragmentContinuity} from "./ocellus-fragment-proof.mjs";
const start={loop:true,key:"orb-outer-43-ready",slot:1,elapsed:2.1};
const sample=(elapsed,extra={})=>({cueKey:start.key,key:start.key,loop:true,sameInstance:true,sameSlot:true,elapsed,...extra});
test("legitimate departure after a complete native loop does not fail the proof",()=>{
 const result=verifyFragmentContinuity(start,[sample(2.2),sample(2.8),sample(0,{cueKey:"orb-outer-43:leaving",key:"orb-outer-43:leaving",loop:false,sameInstance:false})]);
 assert.equal(result.matureSamples,2);assert.ok(result.elapsedIncrease>=.64);
});
test("reject replacement or slot change during the same mature cue",()=>{
 for(const extra of [{sameInstance:false},{sameSlot:false},{key:"other"},{loop:false}]){
  assert.throws(()=>verifyFragmentContinuity(start,[sample(2.2),sample(3,extra)]),/recreated or rewound/);
 }
});
test("reject a rewound clock, missing draws or insufficient loop span",()=>{
 assert.throws(()=>verifyFragmentContinuity(start,[sample(2.4),sample(2.3),sample(3)]),/rewound/);
 assert.throws(()=>verifyFragmentContinuity(start,[sample(3)]),/Missing mature/);
 assert.throws(()=>verifyFragmentContinuity(start,[sample(2.2),sample(2.4)]),/complete loop/);
});
