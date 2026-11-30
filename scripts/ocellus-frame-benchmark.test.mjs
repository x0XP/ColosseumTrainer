import {test} from "node:test";
import assert from "node:assert/strict";
import {summarizeFrameBenchmark} from "./ocellus-frame-benchmark.mjs";
import {compareFrameBenchmarks} from "./compare-ocellus-frame-benchmarks.mjs";
const sample=(sequence,at,extra={})=>({sequence,at,attempt:1,width:100,height:200,dpr:1,stage:"inner-void",tick:8,renderMs:5,live:true,calls:10,triangles:200,...extra});
test("exclude gaps across resets, filtered frames, resolution and stage changes",()=>{
 const rows=summarizeFrameBenchmark([
  sample(1,0),sample(2,20),sample(4,60),sample(5,80,{live:false}),
  sample(6,100),sample(7,120),sample(8,140,{attempt:2}),sample(9,160,{attempt:2}),
  sample(10,180,{attempt:2,width:101}),sample(11,200,{attempt:2,width:101,stage:"after-inner",tick:30}),
  sample(12,220,{attempt:2,width:101,stage:"after-inner",tick:30}),
 ]);
 assert.equal(rows[0].frames,7);assert.equal(rows[0].intervals,3);assert.equal(rows[0].observedFps,50);
 assert.equal(rows[1].intervals,0);assert.equal(rows[2].intervals,1);
});
test("reject reversed chronology and duplicate sequences; skip equal timestamps",()=>{
 assert.throws(()=>summarizeFrameBenchmark([sample(1,20),sample(2,10)]),/Invalid render/);
 assert.throws(()=>summarizeFrameBenchmark([sample(1,20),sample(1,30)]),/Invalid render/);
 const [row]=summarizeFrameBenchmark([sample(1,20),sample(2,20)]);
 assert.equal(row.intervals,0);assert.equal(row.observedFps,null);
});
const group=(extra={})=>({width:100,height:200,dpr:1,stage:"inner-void",frames:12,intervals:11,observedFps:10,renderMedianMs:15,renderP95Ms:30,intervalMedianMs:100,intervalP95Ms:120,medianDrawCalls:100,medianTriangles:500,...extra});
const report=(source,desktop,portrait=[])=>({source,renderer:"software",scope:"same",desktop:{groups:desktop},portrait:{groups:portrait}});
test("compare matching phases and dimensions; disclose missing and undersampled groups",()=>{
 const a=report("a",[group(),group({stage:"after-inner"}),group({stage:"outer-void",intervals:1})],[group({dpr:2})]);
 const b=report("b",[group({observedFps:15,medianDrawCalls:40}),group({stage:"after-inner",width:101}),group({stage:"outer-void"})],[group({dpr:2})]);
 const r=compareFrameBenchmarks(a,b);
 assert.equal(r.matched.length,2);assert.equal(r.unmatched.length,2);assert.equal(r.insufficient.length,1);
 assert.equal(r.matched[0].changes.observedFps.percent,50);assert.equal(r.matched[0].changes.medianDrawCalls.percent,-60);
 assert.equal(r.beforeSource,"a");assert.equal(r.afterSource,"b");
});
test("reject incompatible measurements and duplicate groups; never divide by zero",()=>{
 const a=report("a",[group({medianDrawCalls:0})]),b=report("b",[group()]);
 assert.equal(compareFrameBenchmarks(a,b).matched[0].changes.medianDrawCalls.percent,null);
 assert.throws(()=>compareFrameBenchmarks(a,{...b,renderer:"hardware"}),/Incompatible/);
 assert.throws(()=>compareFrameBenchmarks(a,{...b,scope:"different"}),/Incompatible/);
 assert.throws(()=>compareFrameBenchmarks(a,report("b",[group(),group()])),/Duplicate/);
 assert.throws(()=>compareFrameBenchmarks(a,b,0),/minimum/);
});
