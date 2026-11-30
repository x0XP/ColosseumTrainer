import {validateNativeArenaMesh,NATIVE_FOUNDATION_TOP_Y,cliffVisibility,nativeCliffSampler,CLIFF_BOTTOM_Y,CLIFF_FALLBACK_RGB,cliffDepthProfile,NATIVE_FOUNDATION_MIN_Y,cliffBackingDepthProfile,flatFloorCoverageError} from "../OcellusNativeMesh";
import {WALKWAY_TILES} from "../OcellusArenaTopology";
import {FLOOR_TILES} from "../Phase4Rules";
const base={cache:2746,square:16472,plane:1,lighting:"cache-object",sources:[62274,62275,62277].map(model=>({model})),
 positions:[0,0,0,1,0,0,1,.5,0],colors:[0x123456],vertexColors:[0,0x123456,0xffffff],tiles:29,reliefTiles:84,raisedFloorFaces:0,overhangBoxes:3,overhangFaces:0,floorEdgeFaces:0,curbFaces:1,tall:{faces:0,components:0,discardedComponents:0,maxHeight:.75}};
test("native curb payload accepts its verified geometry and rejects corrupted data",()=>{
 expect(validateNativeArenaMesh(base,"curb").positions).toEqual(base.positions);
 for(const change of [{cache:1},{square:1},{plane:0},{lighting:"invented"},{sources:[]},{positions:[1]},{vertexColors:[0,0,0x1000000]},{colors:[-1]},{positions:[99,0,0,1,0,0,1,.5,0]},{positions:[-.49,0,0,1,0,0,1,.5,0]},{positions:[0,NaN,0,1,0,0,1,.5,0]},{tiles:28},{reliefTiles:83},{raisedFloorFaces:-1},{raisedFloorFaces:2},{raisedFloorFaces:undefined},{overhangBoxes:0},{overhangFaces:-1},{overhangFaces:2},{floorEdgeFaces:-1},{floorEdgeFaces:1}]){
   expect(()=>validateNativeArenaMesh({...base,...change},"curb")).toThrow("Invalid native curb");
 }
});
test("foundation must remain within the below-floor native bounds and supported curb footprint",()=>{
 const data={...base,topY:NATIVE_FOUNDATION_TOP_Y,positions:[-.75,-2,0,1,NATIVE_FOUNDATION_TOP_Y,-1,1,NATIVE_FOUNDATION_MIN_Y,0],backingTiles:WALKWAY_TILES.slice(0,24)};
 expect(validateNativeArenaMesh(data,"foundation").backingTiles).toHaveLength(24);
 expect(()=>validateNativeArenaMesh({...data,topY:-.015},"foundation")).toThrow("foundation top plane");
 expect(()=>validateNativeArenaMesh({...data,positions:[0,-1/128,0,1,-1,-1,1,-1.69,0]},"foundation")).toThrow("vertex bounds");
 expect(()=>validateNativeArenaMesh({...data,backingTiles:Array(24).fill(WALKWAY_TILES[0])},"foundation")).toThrow("backing footprint");
 expect(()=>validateNativeArenaMesh({...data,positions:base.positions},"foundation")).toThrow("vertex bounds");
 expect(()=>validateNativeArenaMesh({...data,positions:[-.76,-2,0,1,-1,-1,1,-3.19,0]},"foundation")).toThrow("vertex bounds");
 expect(()=>validateNativeArenaMesh({...data,positions:[0,-11.76,0,1,-1,-1,1,-3.19,0]},"foundation")).toThrow("vertex bounds");
});

test("cliff lip preserves native lighting while its lower edge fades into the abyss",()=>{
 expect(cliffVisibility(NATIVE_FOUNDATION_TOP_Y)).toBe(1);
 expect(cliffVisibility(CLIFF_BOTTOM_Y)).toBe(0);
 expect(cliffVisibility(-100)).toBe(0);
 expect(cliffVisibility(NaN)).toBe(0);
 expect(cliffVisibility((NATIVE_FOUNDATION_TOP_Y+CLIFF_BOTTOM_Y)/2)).toBeCloseTo(1-Math.pow(.5,2.5),10);
 let last=0;
 for(let i=0;i<=100;i++){const value=cliffVisibility(CLIFF_BOTTOM_Y+i*(NATIVE_FOUNDATION_TOP_Y-CLIFF_BOTTOM_Y)/100);expect(value).toBeGreaterThanOrEqual(last);last=value;}
});
test("native cliff backing samples local original colours, not one uniform slab",()=>{
 const y=NATIVE_FOUNDATION_TOP_Y;
 const sampler=nativeCliffSampler([0,y,0,0,y,0,1,y,0,5,y,5,0,-1,0],[0x102030,0x102030,0x506070,0x809090,0xff0000]);
 expect(sampler(.5,0)).toBe(0x304050);
 expect(sampler(5,5)).toBe(0x809090);
 expect(sampler(20,20)).toBe(CLIFF_FALLBACK_RGB);
 expect(sampler(NaN,0)).toBe(CLIFF_FALLBACK_RGB);
 expect(nativeCliffSampler([],[])(0,0)).toBe(CLIFF_FALLBACK_RGB);
});

test("backing uses the same native depth curve at every shared horizontal level",()=>{
 const profile=cliffDepthProfile();
 expect(profile).toHaveLength(9);
 expect(profile[0]).toEqual({y:NATIVE_FOUNDATION_TOP_Y,visibility:1});
 expect(profile[8]).toEqual({y:CLIFF_BOTTOM_Y,visibility:0});
 for(let i=1;i<profile.length;i++){
  expect(profile[i].y).toBeLessThan(profile[i-1].y);
  expect(profile[i].visibility).toBeLessThan(profile[i-1].visibility);
  expect(profile[i].visibility).toBe(cliffVisibility(profile[i].y));
 }
 expect(profile[2].visibility).toBeCloseTo(1-Math.pow(.25,2.5),10);
 expect(profile[6].visibility).toBeCloseTo(1-Math.pow(.75,2.5),10);
});

test("flat source stone rejects altered heights, winding, footprint and incomplete per-tile coverage",()=>{
 const h=-1/128;
 const positions=FLOOR_TILES.flatMap(({x,y})=>[x,h,y-1,x,h,y,x+1,h,y-1,x+1,h,y-1,x,h,y,x+1,h,y]);
 const colours=Array(positions.length/9).fill(0x123456);
 const data={...base,tiles:84,floorY:h,positions,colors:colours,vertexColors:Array(positions.length/3).fill(0x123456)};
 expect(validateNativeArenaMesh(data,"flat-floor").positions).toEqual(positions);
 expect(flatFloorCoverageError(positions)).toBeNull();
 expect(flatFloorCoverageError(positions.slice(9))).toBe("flat floor tile coverage");
 expect(flatFloorCoverageError([...positions,...positions.slice(0,9)])).toBe("flat floor tile coverage");
 const inverted=[...positions];inverted.splice(0,9,...positions.slice(3,6),...positions.slice(0,3),...positions.slice(6,9));
 expect(flatFloorCoverageError(inverted)).toBe("flat floor winding");
 const raised=[...positions];raised[1]=0;
 expect(flatFloorCoverageError(raised)).toBe("flat floor height");
 const outside=[...positions];outside[0]=0;
 expect(flatFloorCoverageError(outside)).toBe("flat floor footprint");
 expect(()=>validateNativeArenaMesh({...data,tiles:83},"flat-floor")).toThrow("flat floor metadata");
});

test("fallback cliff stays behind the original lip and recedes into the native rock",()=>{
 const native=cliffDepthProfile(),backing=cliffBackingDepthProfile(.2);
 expect(backing[0]).toEqual({y:NATIVE_FOUNDATION_TOP_Y,inset:.2,visibility:1});
 expect(backing[8].inset).toBeCloseTo(.45,10);
 expect(backing[8].visibility).toBe(0);
 for(let i=1;i<backing.length;i++){
  expect(backing[i].inset).toBeGreaterThan(backing[i-1].inset);
  expect(backing[i].y).toBe(native[i].y);
  expect(backing[i].visibility).toBeLessThanOrEqual(native[i].visibility);
 }
 expect(backing[4].visibility).toBeCloseTo(Math.pow(1-Math.pow(.5,2.5),2),10);
});

test("native upper scenery preserves anchored high faces without relaxing lower curb bounds",()=>{
 const data={...base,positions:[...base.positions,1,.75,0,1,2,0,2,3,0],colors:[0x123456,0x456789],vertexColors:[...base.vertexColors,0x456789,0x456789,0x456789],tall:{faces:1,components:1,discardedComponents:0,maxHeight:3}};
 expect(validateNativeArenaMesh(data,"curb").positions).toEqual(data.positions);
 expect(()=>validateNativeArenaMesh({...data,tall:{...data.tall,maxHeight:2}},"curb")).toThrow("tall scenery heights");
 expect(()=>validateNativeArenaMesh({...data,tall:{...data.tall,maxHeight:NaN}},"curb")).toThrow("tall scenery proof");
 expect(()=>validateNativeArenaMesh({...data,tall:{...data.tall,components:0}},"curb")).toThrow("tall scenery proof");
 expect(()=>validateNativeArenaMesh({...data,positions:[-.6,.75,0,...data.positions.slice(3)]},"curb")).toThrow("vertex bounds");
 expect(()=>validateNativeArenaMesh({...data,positions:[...base.positions,1,.7,0,1,2,0,2,3,0]},"curb")).toThrow("tall scenery heights");
});

import {nativeCliffSection,nativeBackingPoint} from "../OcellusNativeMesh";
test("native rock sections determine a bounded inward-only fallback setback",()=>{
 const points=[.32,-1,0,.32,-3,0,.32,-1,2, .32,-3,0,.32,-3,2,.32,-1,2];
 const section=nativeCliffSection(points,-2);
 expect(section).toHaveLength(2);
 expect(section.flat().every(p=>Math.abs(p.x-.32)<1e-10)).toBe(true);
 const edge={x:0,z:1},point={x:.2,z:1};
 const moved=nativeBackingPoint(edge,point,section);
 expect(moved.x).toBeCloseTo(.36);expect(moved.z).toBe(1);
 expect(nativeBackingPoint(edge,point,[])).toEqual(point);
 expect(nativeBackingPoint(edge,point,[[{x:.1,z:0},{x:.1,z:2}]])).toEqual(point);
 expect(nativeCliffSection(points,-5)).toEqual([]);
 expect(nativeCliffSection([0,-2,0,1,-2,0,0,-2,1],-2)).toEqual([]);
});

import {nativeCliffVisibility,NATIVE_CLIFF_FADE_END} from "../OcellusNativeMesh";
test("native cliff extends deeper than the reconstructed backing and fades continuously",()=>{
 expect(nativeCliffVisibility(NATIVE_FOUNDATION_TOP_Y)).toBe(1);
 expect(nativeCliffVisibility(CLIFF_BOTTOM_Y)).toBeCloseTo(.28);
 expect(nativeCliffVisibility(CLIFF_BOTTOM_Y-.001)).toBeCloseTo(.28);
 expect(nativeCliffVisibility(-8)).toBeGreaterThan(0);
 expect(nativeCliffVisibility(NATIVE_CLIFF_FADE_END)).toBe(0);
 expect(nativeCliffVisibility(NaN)).toBe(0);
});

import {indexNativeStone} from "../OcellusNativeMesh";
test("native stone indexing preserves every triangle and exact colour seam",()=>{
 const positions=new Float32Array([0,0,0,1,0,0,0,0,1,0,0,0,0,0,1,1,0,0]);
 const colours=new Float32Array([.1,.2,.3,.4,.5,.6,.7,.8,.9,.1,.2,.3,.7,.8,.9,.4,.5,.7]);
 const indexed=indexNativeStone(positions,colours);
 expect(indexed.positions.length/3).toBe(4);
 expect(Array.from(indexed.indices)).toEqual([0,1,2,0,2,3]);
 expect(indexed.indices).toBeInstanceOf(Uint16Array);
 for(let i=0;i<indexed.indices.length;i++)for(let j=0;j<3;j++){
  const k=indexed.indices[i]*3+j;
  expect(indexed.positions[k]).toBe(positions[i*3+j]);
  expect(indexed.colours[k]).toBe(colours[i*3+j]);
 }
 expect(()=>indexNativeStone(new Float32Array(3),new Float32Array(3))).toThrow("Invalid stone triangle attributes");
});
test("large indexed stone meshes avoid the WebGL2 fixed primitive-restart index",()=>{
 const positions=new Float32Array(65538*3),colours=new Float32Array(positions.length);
 for(let i=0;i<65538;i++)positions[i*3]=i;
 const indexed=indexNativeStone(positions,colours);
 expect(indexed.indices).toBeInstanceOf(Uint32Array);
 expect(indexed.indices[65535]).toBe(65535);
 expect(indexed.indices[65537]).toBe(65537);
});

test("native cliff indexing keeps distinct per-face shelf distances at coincident vertices",()=>{
 const p=new Float32Array([0,0,0,1,0,0,0,0,1,0,0,0,0,0,1,1,0,0]);
 const c=new Float32Array(p.length).fill(.5),lip=new Float32Array(p.length).fill(10);
 lip[9]=0; // identical position and colour, different shelf distance
 const indexed=indexNativeStone(p,c,lip);
 expect(Array.from(indexed.indices)).toEqual([0,1,2,3,2,1]);
 expect(indexed.lipDistances).toBeDefined();
 for(let i=0;i<indexed.indices.length;i++)for(let j=0;j<3;j++){
  const k=indexed.indices[i]*3+j;
  expect(indexed.positions[k]).toBe(p[i*3+j]);
  expect(indexed.colours[k]).toBe(c[i*3+j]);
  expect(indexed.lipDistances![k]).toBe(lip[i*3+j]);
 }
 expect(()=>indexNativeStone(p,c,new Float32Array(3))).toThrow("Invalid stone triangle attributes");
});

import {createNativeStoneCache} from "../OcellusNativeMesh";
test("prepared native stone is reused by source identity with independent attempt arrays",()=>{
 const cached=createNativeStoneCache(),source=[0,0,0,1,0,0,0,0,1];
 const p=new Float32Array(source),c=new Float32Array(9).fill(.5),lip=new Float32Array(9).fill(10);
 let prepares=0;
 const prepare=()=>{prepares++;return indexNativeStone(p,c,lip);};
 const first=cached(source,prepare),second=cached(source,prepare);
 expect(prepares).toBe(1);
 expect(first).toEqual(second);
 expect(first.positions).not.toBe(second.positions);
 expect(first.colours).not.toBe(second.colours);
 expect(first.lipDistances).not.toBe(second.lipDistances);
 expect(first.indices).not.toBe(second.indices);
 first.positions[0]=999;first.colours[0]=1;first.lipDistances![0]=0;first.indices[0]=2;
 const third=cached(source,prepare);
 expect(third).toEqual(second);
 expect(prepares).toBe(1);
 cached([...source],prepare);expect(prepares).toBe(2);
});
test("prepared mesh cache retains index width and retries failed preparations",()=>{
 const cached=createNativeStoneCache(),source=[1];
 expect(()=>cached(source,()=>{throw Error("retry");})).toThrow("retry");
 const p=new Float32Array(65538*3),c=new Float32Array(p.length);
 for(let i=0;i<65538;i++)p[i*3]=i;
 const first=cached(source,()=>indexNativeStone(p,c)),second=cached(source,()=>{throw Error("unexpected rebuild");});
 expect(first.indices).toBeInstanceOf(Uint32Array);
 expect(second.indices).toBeInstanceOf(Uint32Array);
 expect(second.indices[65537]).toBe(65537);
 expect(second.lipDistances).toBeUndefined();
 expect(second.indices).not.toBe(first.indices);
});

import {createNativeBackingCache} from "../OcellusNativeMesh";
test("native backing preparations are reused per original source and inset, with isolated arrays",()=>{
 const cached=createNativeBackingCache(),source=[0,1,2];
 let prepares=0;
 const prepare=()=>{prepares++;return {positions:new Float32Array([1,2,3]),colours:new Float32Array([.2,.3,.4])};};
 const first=cached(source,.2,prepare),second=cached(source,.2,prepare);
 expect(prepares).toBe(1);
 expect(first).toEqual(second);
 expect(first.positions).not.toBe(second.positions);
 expect(first.colours).not.toBe(second.colours);
 first.positions[0]=99;first.colours[0]=99;
 expect(cached(source,.2,prepare)).toEqual(second);
 cached(source,.3,prepare);cached([...source],.2,prepare);
 expect(prepares).toBe(3);
 expect(()=>cached(source,.4,()=>{throw Error("retry");})).toThrow("retry");
 expect(cached(source,.4,prepare)).toEqual(second);
 expect(prepares).toBe(4);
 expect(()=>cached(source,NaN,prepare)).toThrow("Invalid cliff backing inset");
});
