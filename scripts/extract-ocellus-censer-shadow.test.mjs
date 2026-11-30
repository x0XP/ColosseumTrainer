import {test} from "node:test";
import assert from "node:assert/strict";
import {nativeCenserShadowAsset} from "./extract-ocellus-censer-shadow.mjs";
test("censer shadow asset preserves indexed triangle order and rejects unexpected cache geometry",()=>{
 const positions=[-1,0,0,1,.5,0,0,1,1],indices=Array.from({length:568},()=>[2,0,1]).flat();
 const asset=nativeCenserShadowAsset({positions,indices});
 assert.equal(asset.model,62357);assert.equal(asset.positions.length,568*9);
 assert.deepEqual(asset.positions.slice(0,9),[0,1,1,-1,0,0,1,.5,0]);
 assert.throws(()=>nativeCenserShadowAsset({positions,indices:[3,0,1]}),/Invalid/);
 assert.throws(()=>nativeCenserShadowAsset({positions,indices:[2,0,1]}),/geometry changed/);
 assert.throws(()=>nativeCenserShadowAsset({positions:[NaN,...positions.slice(1)],indices}),/Invalid/);
});
