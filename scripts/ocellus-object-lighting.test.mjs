import {test} from "node:test";
import assert from "node:assert/strict";
import {nativeFaceRgb,shadePacked,objectFaceLighting,interpolateRgb,triangleColorAt} from "./ocellus-object-lighting.mjs";
const upward={"vertexCount":3,"faceCount":1,"vertexPositionsX":[0,128,0],"vertexPositionsY":[0,0,0],"vertexPositionsZ":[0,0,128],"faceVertexIndices1":[0],"faceVertexIndices2":[1],"faceVertexIndices3":[2],"faceColors":[16553],"faceRenderTypes":[0]},definition={"ambient":20,"contrast":1750};
test("the native object ambient and contrast illuminate upward-facing stone using the original HSL hue",()=>{
 const lit=objectFaceLighting(upward,{orientation:0},definition)(0);
 assert.deepEqual(lit,Array(3).fill(nativeFaceRgb(shadePacked(16553,87))));
 assert.notEqual(lit[0],nativeFaceRgb(16553));
 assert.equal(shadePacked(16553,87)&0xff80,16553&0xff80);
});
test("vertical native faces react to original map orientation",()=>{
 const model={...upward,vertexPositionsY:[0,0,128],vertexPositionsZ:[0,0,0],faceRenderTypes:[1]};
 const a=objectFaceLighting(model,{orientation:0},definition)(0);
 const b=objectFaceLighting(model,{orientation:2},definition)(0);
 assert.notEqual(a[0],b[0]);
 assert.equal(new Set(a).size,1);
 assert.equal(new Set(b).size,1);
});
test("clipping preserves the source vertex colours and interpolates in linear colour space",()=>{
 const triangle=[[0,0,0],[1,0,0],[0,0,1]],colours=[0,0xffffff,0xff0000];
 assert.equal(triangleColorAt(triangle,colours,triangle[1]),0xffffff);
 assert.equal(triangleColorAt(triangle,colours,[.5,0,0]),0xbcbcbc);
 assert.equal(interpolateRgb([0,0xffffff],[.5,.5]),0xbcbcbc);
});

import {readFileSync} from "node:fs";
test("native floor shadow raster is shared by source identity, GPU textures are not",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusFloorLighting.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("const shadowCanvases"),source.indexOf("/** Project the original curb"))
  .replace("new WeakMap<readonly number[],HTMLCanvasElement>()","new WeakMap()")
  .replace("export function","function").replace("(positions: readonly number[]): THREE.CanvasTexture","(positions)");
 let bakes=0;
 class Texture{constructor(image){this.image=image;}dispose(){this.disposed=true;}}
 const floor=new Function("THREE","bakeFloorLighting",body+"\nreturn floorLighting;")(
  {CanvasTexture:Texture,SRGBColorSpace:"srgb"},()=>({id:++bakes}));
 const sourcePositions=[0,0,0],first=floor(sourcePositions),second=floor(sourcePositions);
 first.dispose();const third=floor([0,0,0]);
 assert.equal(bakes,2);assert.notEqual(first,second);assert.equal(first.image,second.image);
 assert.equal(second.disposed,undefined);assert.notEqual(third.image,first.image);
 assert.equal(second.flipY,false);assert.equal(second.colorSpace,"srgb");
});
test("rim reflection uses one static raster and independent upload buffers",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusArena.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("let rimReflectionData:"),source.indexOf("type ArenaLightUniforms"))
  .replace("let rimReflectionData:ReturnType<typeof rimReflectionPixels>|undefined;","let rimReflectionData;")
  .replace("():THREE.DataTexture","()");
 let rasters=0;class Texture{constructor(p,w,h){this.data=p;this.width=w;this.height=h;}}
 const make=new Function("THREE","rimReflectionPixels","BOARD_WIDTH","BOARD_HEIGHT","REFLECTION_PADDING","voidRimSegments","floorMask",body+"\nreturn makeRimReflectionTexture;")(
  {DataTexture:Texture,RGBAFormat:1,LinearFilter:2},
  ()=>{rasters++;return{pixels:new Uint8Array([1,2,3,255]),width:1,height:1};},14,13,2,x=>x,x=>x);
 const first=make(),second=make();first.data[0]=99;
 assert.equal(rasters,1);assert.notEqual(first,second);assert.notEqual(first.data,second.data);
 assert.equal(second.data[0],1);assert.equal(second.needsUpdate,true);
});
