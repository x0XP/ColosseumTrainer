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
test("native floor shadow raster packs independent contact coverage and owns upload buffers",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusFloorLighting.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("export function packFloorShadow"),source.indexOf("/** Project the original curb"))
  .replaceAll("export function","function")
  .replace("directional:Uint8ClampedArray,contact:Uint8ClampedArray):Uint8Array","directional,contact)")
  .replace("type ShadowRaster={width:number;height:number;pixels:Uint8Array};","")
  .replace("new WeakMap<readonly number[],ShadowRaster>()","new WeakMap()")
  .replace("(positions: readonly number[]): THREE.DataTexture","(positions)");
 let bakes=0;
 class Texture{constructor(data,width,height){this.image={data,width,height};}dispose(){this.disposed=true;}}
 const {floorLighting:floor,packFloorShadow:pack}=new Function("THREE","bakeFloorLighting",body+"\nreturn {floorLighting,packFloorShadow};")(
  {DataTexture:Texture,NoColorSpace:"",RGBAFormat:1,LinearFilter:2,LinearMipmapLinearFilter:3},
  ()=>{bakes++;return {width:2,height:1,pixels:new Uint8Array([230,229,228,0,200,199,198,38])};});
 assert.deepEqual(Array.from(pack(new Uint8ClampedArray([230,229,228,255,200,199,198,255]),new Uint8ClampedArray([0,0,0,0,48,45,41,38]))),[230,229,228,0,200,199,198,38]);
 assert.throws(()=>pack(new Uint8ClampedArray(4),new Uint8ClampedArray(8)),/Invalid/);
 const sourcePositions=[0,0,0],first=floor(sourcePositions),second=floor(sourcePositions);
 first.image.data[0]=0;first.dispose();const third=floor([0,0,0]);
 assert.equal(bakes,2);assert.notEqual(first,second);assert.notEqual(first.image.data,second.image.data);
 assert.equal(second.image.data[0],230);assert.equal(third.image.data[0],230);
 assert.equal(second.disposed,undefined);assert.equal(second.flipY,false);assert.equal(second.colorSpace,"");
 assert.equal(second.generateMipmaps,true);assert.equal(second.needsUpdate,true);
});
test("rim reflection uses one static raster and independent upload buffers",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusArena.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("let rimReflectionData:"),source.indexOf("type ArenaLightUniforms"))
  .replace("let rimReflectionData:ReturnType<typeof rimReflectionPixels>|undefined;","let rimReflectionData;")
  .replace("():THREE.DataTexture","()");
 let rasters=0;class Texture{constructor(p,w,h){this.data=p;this.width=w;this.height=h;}}
 const make=new Function("THREE","rimReflectionPixels","BOARD_WIDTH","BOARD_HEIGHT","REFLECTION_PADDING","voidRimSegments","floorMask","HOLE_TILES",body+"\nreturn makeRimReflectionTexture;")(
  {DataTexture:Texture,RGBAFormat:1,LinearFilter:2},
  ()=>{rasters++;return{pixels:new Uint8Array([1,2,3,255]),width:1,height:1};},14,13,2,x=>x,x=>x,[{x:1,y:5}]);
 const first=make(),second=make();first.data[0]=99;
 assert.equal(rasters,1);assert.notEqual(first,second);assert.notEqual(first.data,second.data);
 assert.equal(second.data[0],1);assert.equal(second.needsUpdate,true);
});

import {ShaderLib as threeShaderLib} from "three";

test("arena shader composes map, vertex colour, base shadow, reflections and cliff fade in order",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusArena.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("function appendArenaLighting("),source.indexOf("async function loadNativeFoundation"))
  .replace("fragmentShader:string,code:string):string","fragmentShader,code)")
  .replaceAll("shader:{uniforms:Record<string,THREE.IUniform>;vertexShader:string;fragmentShader:string},lights:ArenaLightUniforms,strength:number","shader,lights,strength")
  .replaceAll("shader:{uniforms:Record<string,THREE.IUniform>;vertexShader:string;fragmentShader:string},lights:ArenaLightUniforms","shader,lights")
  .replace("shader:{vertexShader:string;fragmentShader:string}","shader");
 const api=new Function("GROUND_OVERLAY_Y","REFLECTION_PADDING","BOARD_WIDTH","BOARD_HEIGHT","CLIFF_BOTTOM_Y","NATIVE_FOUNDATION_TOP_Y","NATIVE_CLIFF_FADE_END","nativeRockHeightAssignment",body+"\nreturn {appendArenaLighting,addFragmentLighting,addEnvironmentLighting,nativeRockDepth};")(-.49,2,14,13,-4,-.0078,-6,y=>"nativeRockY=position.y-("+y+");");
 // The installed Three.js MeshBasic shader is the actual production anchor.
 const ShaderLib=threeShaderLib;
 const shader={vertexShader:ShaderLib.basic.vertexShader,fragmentShader:ShaderLib.basic.fragmentShader,uniforms:{}};
 const lights={rimField:{value:1},environment:{value:2},innerFragment:{value:3},outerFragment:{value:4},playerContact:{value:5},holeReflection:{value:.36},explosion:{value:6}};
 shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\n// native shadow and lip");
 api.addEnvironmentLighting(shader,lights);api.nativeRockDepth(shader);
 let previous=-1;
 for(const token of ["#include <map_fragment>","#include <color_fragment>","// native shadow and lip","float reflected=","vec2 playerOffset=","float rockVisibility=","#include <alphamap_fragment>"]){
  const at=shader.fragmentShader.indexOf(token);assert.ok(at>previous,token);previous=at;
 }
 assert.equal(shader.uniforms.ocellusInnerFragment,lights.innerFragment);
 assert.equal(shader.uniforms.ocellusHoleReflection,lights.holeReflection);
 assert.equal(shader.uniforms.ocellusExplosion,lights.explosion);
 assert.ok(shader.fragmentShader.indexOf("if(light.z<=0.)return 0.;")<shader.fragmentShader.indexOf("float d=length("));
 assert.ok(shader.fragmentShader.indexOf("if(ocellusPlayerContact.z>0.&&abs(fragmentReceiver.y)<.12)")<shader.fragmentShader.indexOf("vec2 playerOffset="));
 assert.equal(shader.vertexShader.split("varying vec3 fragmentReceiver;").length,2);
 assert.equal(shader.fragmentShader.split("varying vec3 fragmentReceiver;").length,2);
 assert.ok(!shader.vertexShader.includes("ocellusReceiver"));
 assert.ok(!shader.fragmentShader.includes("ocellusReceiver"));
 assert.ok(shader.fragmentShader.includes("vec2 rimUV=(fragmentReceiver.xz"));
 assert.ok(shader.fragmentShader.indexOf("if(abs(fragmentReceiver.y)<.8)")<shader.fragmentShader.indexOf("vec2 rimUV="));
 assert.ok(shader.fragmentShader.indexOf("float reliefFade=")<shader.fragmentShader.indexOf("vec2 playerOffset="));
 assert.ok(shader.fragmentShader.includes("vec3(.037,.008,.063)*fragmentReflection(ocellusExplosion)"));
 assert.ok(shader.fragmentShader.includes("float holeLight=rimField.b*ocellusHoleReflection;"));
 assert.ok(shader.fragmentShader.includes("floodReflection+(1.-floodReflection)*holeLight"));
 const flood={vertexShader:ShaderLib.basic.vertexShader,fragmentShader:ShaderLib.basic.fragmentShader,uniforms:{}};
 api.addFragmentLighting(flood,lights,.65);
 assert.ok(flood.fragmentShader.indexOf("vec2 playerOffset=")>flood.fragmentShader.indexOf("#include <color_fragment>"));
 assert.throws(()=>api.appendArenaLighting("","test"),/anchor changed/);
});

test("native stone illumination shares the posed flame anchor without changing the floor bounce",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusArena.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("function stoneLightingMaterial("),source.indexOf("/** Draw original face boundaries"))
  .replace("lighting: THREE.Texture,lights:ArenaLightUniforms): THREE.MeshBasicMaterial","lighting,lights)");
 class Material{constructor(options){this.options=options;}}
 const material=new Function("THREE","GROUND_OVERLAY_Y","SHADOW_PADDING_TILES","SHADOW_RAY_X","SHADOW_RAY_Z","BOARD_WIDTH","BOARD_HEIGHT","addEnvironmentLighting",body+"\nreturn stoneLightingMaterial;")(
  {MeshBasicMaterial:Material,FrontSide:0},-.49,2,.46,.32,14,13,(s,l)=>{s.uniforms.ocellusEnvironment=l.environment;s.fragmentShader="uniform vec3 ocellusEnvironment;\n"+s.fragmentShader;});
 const lights={flamePosition:{value:{x:8.5,y:2.2,z:7.5}},environment:{value:{z:1}}};
 const shadow={},first=material(shadow,lights),second=material(shadow,lights);
 const compile=m=>{const shader={uniforms:{},vertexShader:threeShaderLib.basic.vertexShader,fragmentShader:threeShaderLib.basic.fragmentShader};m.onBeforeCompile(shader);return shader;};
 const a=compile(first),b=compile(second);
 assert.equal(a.uniforms.flamePosition,lights.flamePosition);
 assert.equal(b.uniforms.flamePosition,lights.flamePosition);
 lights.flamePosition.value.y=2.5;assert.equal(a.uniforms.flamePosition.value.y,2.5);
 assert.equal(a.uniforms.stoneShadow.value,shadow);
 assert.ok(a.fragmentShader.includes("uniform vec3 flamePosition;"));
 assert.ok(a.fragmentShader.includes("mix(.65, flamePosition.y, smoothstep(.45, 1.4, h))"));
 assert.ok(a.fragmentShader.includes("fragmentReceiver.xz - flamePosition.xz"));
 assert.ok(!a.vertexShader.includes("stonePosition"));
 assert.ok(!a.fragmentShader.includes("stonePosition"));
 assert.ok(a.fragmentShader.includes("warmth * warmth * ocellusEnvironment.z;"));
 assert.equal(first.customProgramCacheKey(),"ocellus-stone-lighting-v8");
 assert.ok(a.fragmentShader.includes("texture2D(stoneShadow, clamp(contactUv, 0., 1.)).a"));
 assert.ok(a.fragmentShader.includes("mix(directionalShade,vec3(48.,45.,41.)/255.,contactCoverage)"));
 assert.ok(a.fragmentShader.includes("pow((shadeSrgb + .055)/1.055,vec3(2.4))"));
 assert.ok(source.includes("this.lights.flamePosition.value.set(flameAnchor.x,flameAnchor.y,flameAnchor.z)"));
});

test("native CPU preparation timing records initial builds and retry copies separately",()=>{
 const source=readFileSync(new URL("../src/ocellus/OcellusArena.ts",import.meta.url),"utf8");
 const body=source.slice(source.indexOf("function nativePreparationStart()"),source.indexOf("const preparedCliffBacking"))
  .replace("():number|null","()").replace('kind:"stone"|"backing",built:boolean,started:number|null','kind,built,started')
  .replace('type Counts={built:number;reused:number;builtMs:number;reusedMs:number};','')
  .replace('window as Window&{__ocellusNativePreparations?:Record<"stone"|"backing",Counts>}','window');
 let now=100;
 const w={location:{hostname:"127.0.0.1",search:"?ocellus-ci=1"},performance:{now:()=>now}};
 const api=new Function("window",body+"\nreturn {nativePreparationStart,recordNativePreparation};")(w);
 let started=api.nativePreparationStart();now+=25;api.recordNativePreparation("stone",true,started);
 started=api.nativePreparationStart();now+=3;api.recordNativePreparation("stone",false,started);
 started=api.nativePreparationStart();now+=12;api.recordNativePreparation("backing",true,started);
 assert.deepEqual(w.__ocellusNativePreparations,{stone:{built:1,reused:1,builtMs:25,reusedMs:3},backing:{built:1,reused:0,builtMs:12,reusedMs:0}});
 w.location.hostname="example.com";
 assert.equal(api.nativePreparationStart(),null);
 api.recordNativePreparation("backing",false,null);
 assert.equal(w.__ocellusNativePreparations.backing.reused,0);
});
