import {test} from "node:test";
import assert from "node:assert/strict";
import {patchOcellusViewport,patchOcellusViewportInput,patchOcellusViewportGestures,patchOcellusTextureWarmup} from "./patch-ocellus-viewport.mjs";
const original=`
  setMapRotation(direction: CardinalDirection) {
import { FirstFrame } from "./FirstFrame";
const FLOOR_Y_POS = -0.5;
    await Trainer.player.region.preload();
    this.scene = new THREE.Scene();
    const translator = (pos: Location, z = 0) => this.projectToScreen(new THREE.Vector3(pos.x, z, pos.y));
      const center = {
        x: perceivedLocation.x + r.size / 2,
        y: perceivedLocation.y - r.size / 2,
      };
      const visibilityPoints=[
        new THREE.Vector3(center.x, perceivedLocation.z, center.y),
        new THREE.Vector3(center.x, perceivedLocation.z + logicalHeight, center.y),
      ];
      return {visibilityPoints,atHeight: (height) => translator(center, perceivedLocation.z + height),};
    document.body.appendChild(this.stats.dom);
      this.stats.update();
    for (const renderable of Trainer.player.region.getRenderables()) {
    const activeRenderables = new Set(region.getRenderables());
    renderables.forEach((r) => {
      r.drawUILayer(world.tickPercent, getUILayerProjector(r), this.uiCanvasContext, SPRITE_SCALE);
      this.lastRenderTime = now;
`;
test("viewport patch preserves region state and excludes only explicit no-op markers",()=>{
 const result=patchOcellusViewport(original);
 assert.match(result,/omitFromOcellus3d === true/);
 assert.match(result,/new Set\(region.getRenderables\(\).filter/);
 assert.match(result,/if \(omitOcellusRenderActor\(r\)\) return/);
 assert.match(result,/if \(ocellusViewportDiagnostics\(\)\) document.body.appendChild/);
 assert.match(result,/__ocellusViewportMetrics/);
 assert.match(result,/this.scene.background = new THREE.Color\(0x000000\)/);
 assert.match(result,/finiteAbyss/);
 assert.match(result,/ocellus-native-rock-foundation/);
 assert.match(result,/ocellus-native-curb/);
 assert.match(result,/scenery,groundTextures,/);
 assert.match(result,/anisotropy:map.anisotropy/);
 assert.match(result,/focalPixel:this.projectToClientScreen\(this.pivot.position\)/);
 assert.match(result,/const ray=new THREE.Raycaster\(\)/);
 assert.match(result,/targetX:Trainer.player\?Trainer.player.perceivedLocation.x\+\.5:null/);
 assert.match(result,/focusX:this.pivot.position.x/);
 assert.match(result,/distance:this.camera.position.z/);
 assert.match(result,/bundle.assetIds\(CacheRenderReferences.npc\(16678\)\)/);
 assert.match(result,/cachedPayload\(bundle,id\)/);
 assert.match(result,/preloadAnimationFrameSounds\(payloads.flatMap/);
 assert.match(result,/const translator = .*this.projectToClientScreen/);
 assert.doesNotMatch(result,/cameraFocalPoint|setViewOffset/);
 assert.throws(()=>patchOcellusViewport(result),/anchor changed/);
 assert.throws(()=>patchOcellusViewport(original.replace("this.stats.update();","unknown();")),/anchor changed/);
});

test("native overhead and hitsplat anchors follow the actual posed actor root",()=>{
 const out=patchOcellusViewport(original);
 const body=out.slice(out.indexOf("      const root=modelLogicalHeight"),out.indexOf("    if (ocellusViewportDiagnostics()) document.body.appendChild")).replaceAll("root!","root");
 const run=new Function("model","modelLogicalHeight","perceivedLocation","r","logicalHeight","THREE","translator",body);
 const THREE={Vector3:class{constructor(x,y,z){this.x=x;this.y=y;this.z=z;}}};
 const translator=(p,h)=>[p.x,h,p.y];
 const model={getWorldPosition:()=>({x:5.5,y:-.49,z:4.5})};
 const result=run(model,3,{x:4,y:6,z:0},{size:3},3,THREE,translator);
 assert.deepEqual(result.atHeight(3),[5.5,2.51,4.5]);
 assert.deepEqual(result.atHeight(1.5),[5.5,1.01,4.5]);
 assert.equal(result.visibilityPoints[0].y,-.49);
 const fallback=run(model,null,{x:4,y:6,z:0},{size:3},3,THREE,translator);
 assert.deepEqual(fallback.atHeight(3),[5.5,3,4.5]);
 const invalid=run({getWorldPosition:()=>({x:NaN,y:0,z:0})},3,{x:4,y:6,z:0},{size:3},3,THREE,translator);
 assert.deepEqual(invalid.atHeight(3),[5.5,3,4.5]);
});

const inputFixture=`class Viewport{
  yawDelta=0;pitchDelta=0;touchStart={};touchStart2={};
  clientCameraRotation={setMiddleMouseDown:()=>{}};
  onKeyDown(e: KeyboardEvent) {
    if(e.key==="ArrowLeft")this.yawDelta=-2;
    if(e.key==="ArrowUp")this.pitchDelta=-1;
  }
  onWindowBlur() {
    this.clientCameraRotation.setMiddleMouseDown(false);
  }
  visibility(){
      if (document.visibilityState === "hidden") {
        this.renderingSuspended=true;
      }
  }
  events(canvas){
    canvas.addEventListener("touchend", this.onDocumentTouchEnd.bind(this), false);
  }
  onDocumentTouchEnd(){this.touchStart=null;this.touchStart2=null;}
  resize(width: number, height: number) {
    this.dimensions={width,height};
  }
  render(){
      this.renderer.render(this.scene, this.camera);
      return { kind: "rendered" };
  }
  restore(){
      console.warn("[osrs-sdk] WebGL context restored; Three.js resources may need rebuilding");
      this.nextRenderTime = 0;
  }
}`;
function inputHarness(){
 class Element{constructor(editable=false){this.editable=editable;}closest(){return this.editable?this:null;}}
 const out=patchOcellusViewportInput(inputFixture).replace("e: KeyboardEvent","e").replaceAll(": number","");
 const Viewport=new Function("Element","document","console",out+";return Viewport")(Element,{visibilityState:"hidden"},{warn(){}});
 return {Viewport,Element,out};
}
test("camera keyboard remains active in gameplay, not while editing settings or using shortcuts",()=>{
 const {Viewport,Element}=inputHarness(),v=new Viewport();
 v.onKeyDown({key:"ArrowLeft",target:new Element(true)});assert.equal(v.yawDelta,0);
 v.onKeyDown({key:"ArrowUp",target:new Element(),ctrlKey:true});assert.equal(v.pitchDelta,0);
 v.onKeyDown({key:"ArrowUp",target:new Element(),defaultPrevented:true});assert.equal(v.pitchDelta,0);
 v.onKeyDown({key:"ArrowLeft",target:new Element()});assert.equal(v.yawDelta,-2);
 v.onKeyDown({key:"ArrowUp",target:new Element()});assert.equal(v.pitchDelta,-1);
 v.visibility();assert.equal(v.yawDelta,0);assert.equal(v.pitchDelta,0);
 assert.equal(v.touchStart,null);assert.equal(v.touchStart2,null);
});
test("cancelled touch and valid rounded dimensions survive context recovery",()=>{
 const {Viewport,out}=inputHarness(),v=new Viewport();
 v.resize(799.7,601.3);assert.deepEqual(v.dimensions,{width:800,height:601});
 v.resize(0,400);v.resize(NaN,600);assert.deepEqual(v.dimensions,{width:800,height:601});
 const handlers={};v.events({addEventListener:(name,fn)=>{handlers[name]=fn;}});handlers.touchcancel();
 assert.equal(v.touchStart,null);assert.equal(v.touchStart2,null);
 v.renderFailureLogged=true;v.renderer={render(){}};v.render();assert.equal(v.renderFailureLogged,false);
 v.renderFailureLogged=true;v.nextRenderTime=123;v.restore();assert.equal(v.renderFailureLogged,false);assert.equal(v.nextRenderTime,0);
 assert.throws(()=>patchOcellusViewportInput(out),/anchor changed/);
});

const gestureFixture="  onDocumentMouseWheel(e: WheelEvent) {\n    if (this.outsideGameView(e.clientX, e.clientY)) return;\n    const v = this.camera.position.z + e.deltaY * ZOOM_MULT;\n    if (v >= 2 && v <= 20) {\n      this.camera.position.z = v;\n      this.orbitZoomOffset = v - cameraOrbitDistance(this.pitch.rotation.x);\n    }\n    e.preventDefault();\n    return false;\n  }\n\n  onDocumentTouchStart(e: TouchEvent) {\n    if (e.touches.length >= 1 && this.outsideGameView(e.touches[0].clientX, e.touches[0].clientY)) {\n      this.touchStart = null;\n      this.touchStart2 = null;\n      return;\n    }\n    if (e.touches.length >= 1) {\n      this.touchStart = e.touches[0];\n    }\n    if (e.touches.length === 2) {\n      this.touchStart2 = e.touches[1];\n    }\n  }\n\n  onDocumentTouchMove(e: TouchEvent) {\n    if (!this.touchStart) {\n      return;\n    }\n    if (e.touches.length === 1) {\n      // drag - rotate\n      const deltaX = (e.touches[0].clientX - this.touchStart.clientX) * TOUCH_MULT;\n      const deltaY = (e.touches[0].clientY - this.touchStart.clientY) * TOUCH_MULT;\n      this.yaw.rotation.y -= deltaX * ROTATE_MULT;\n      const v = this.pitch.rotation.x - deltaY * ROTATE_MULT;\n      this.pitch.rotation.x = Math.max(this.minimumCameraPitch, Math.min(this.maximumCameraPitch, v));\n      this.touchStart = e.touches[0];\n    } else if (e.touches.length === 2 && this.touchStart2 !== null) {\n      // pinch - zoom\n      const oldDist = Pathing.dist(\n        this.touchStart.clientX,\n        this.touchStart.clientY,\n        this.touchStart2.clientX,\n        this.touchStart2.clientY,\n      );\n      const currentDist = Pathing.dist(\n        e.touches[0].clientX,\n        e.touches[0].clientY,\n        e.touches[1].clientX,\n        e.touches[1].clientY,\n      );\n      const delta = (oldDist - currentDist) * TOUCH_MULT;\n      const v = this.camera.position.z + delta * ZOOM_MULT;\n      if (v >= 2 && v <= 20) {\n        this.camera.position.z = v;\n        this.orbitZoomOffset = v - cameraOrbitDistance(this.pitch.rotation.x);\n      }\n      this.touchStart = e.touches[0];\n      this.touchStart2 = e.touches[1];\n    }\n    e.preventDefault();\n    return false;\n  }\n\n  onDocumentTouchEnd(e: TouchEvent) {\n    this.touchStart = null;\n    this.touchStart2 = null;\n  }\n\n";
function gestureHarness(){
 const body=patchOcellusViewportGestures(gestureFixture).replaceAll("private ","").replaceAll(": number","").replaceAll(": WheelEvent","").replaceAll(": TouchEvent","").replaceAll("this.touchStart!","this.touchStart").replaceAll("this.touchStart2!","this.touchStart2");
 const Viewport=new Function("cameraOrbitDistance","ZOOM_MULT","ROTATE_MULT","TOUCH_MULT",
  "return class { camera={position:{z:10}}; pitch={rotation:{x:-1}}; yaw={rotation:{y:0}}; touchStart=null;touchStart2=null; canvasDimensions={height:600};minimumCameraPitch=-1.5;maximumCameraPitch=-.3;outsideGameView(){return false;} "+body+"}")(x=>10,.005,.006,2);
 return new Viewport();
}
test("wheel zoom clamps at both existing limits, reverses immediately and preserves shortcut zoom",()=>{
 const v=gestureHarness(),event={preventDefault(){},deltaMode:0};
 v.onDocumentMouseWheel({...event,deltaY:9999});assert.equal(v.camera.position.z,20);
 v.onDocumentMouseWheel({...event,deltaY:-100});assert.equal(v.camera.position.z,19.5);
 v.onDocumentMouseWheel({...event,deltaY:-9999});assert.equal(v.camera.position.z,2);
 v.onDocumentMouseWheel({...event,deltaMode:1,deltaY:1});assert.equal(v.camera.position.z,2.08);
 v.onDocumentMouseWheel({...event,deltaMode:2,deltaY:1});assert.equal(v.camera.position.z,5.08);
 v.onDocumentMouseWheel({...event,deltaY:500,ctrlKey:true});assert.equal(v.camera.position.z,5.08);
});
test("pinch tracks touch identity and seamlessly rebases remaining finger",()=>{
 const v=gestureHarness(),touch=(identifier,clientX,clientY)=>({identifier,clientX,clientY});
 const event=(touches,type="touchmove")=>({touches,type,preventDefault(){}});
 v.onDocumentTouchStart(event([touch(1,0,0),touch(2,30,40)]));
 v.onDocumentTouchMove(event([touch(2,60,80),touch(1,0,0)]));
 assert.equal(v.camera.position.z,9.5);assert.equal(v.yaw.rotation.y,0);
 v.onDocumentTouchEnd(event([touch(2,60,80)],"touchend"));
 v.onDocumentTouchMove(event([touch(2,70,80)]));assert.equal(v.yaw.rotation.y,-.12);
 v.onDocumentTouchEnd(event([touch(2,70,80)],"touchcancel"));
 assert.equal(v.touchStart,null);assert.equal(v.touchStart2,null);
 assert.throws(()=>patchOcellusViewportGestures(patchOcellusViewportGestures(gestureFixture)),/anchor changed/);
});

test("native scene geometry diagnostics count actual submitted attributes and index coverage",()=>{
 const out=patchOcellusViewport(original);
 const code=out.slice(out.indexOf('        const scenery=['),out.indexOf('        const groundTextures=[')).replace(' as THREE.Mesh|undefined','').replace(' as THREE.Material','');
 const run=new Function(code+";return scenery");
 const attr=(count,array)=>({count,array:new Float32Array(array)});
 const p=attr(6,[0,0,0,1,0,0,1,1,0,0,0,0,1,1,0,0,1,0]);
 const c=attr(6,Array(18).fill(.5));
 const lip=attr(6,Array(18).fill(10));
 const mesh={visible:true,material:{side:0},geometry:{getAttribute:n=>n==="position"?p:n==="color"?c:undefined,getIndex:()=>null}};
 const state={scene:{getObjectByName:n=>n==="ocellus-native-curb"?mesh:undefined}};
 assert.deepEqual(run.call(state),[{name:"ocellus-native-curb",vertices:6,triangles:2,colourVertices:6,finite:true,visible:true,side:0,indexCount:0,indexBytes:0,lipVertices:0,bufferBytes:144}]);
 p.array[0]=NaN;assert.equal(run.call(state)[0].finite,false);p.array[0]=0;
 mesh.geometry.getIndex=()=>({count:3,array:new Uint16Array([0,1,2])});
 assert.equal(run.call(state)[0].triangles,1);
 assert.equal(run.call(state)[0].bufferBytes,150);
 assert.equal(run.call(state)[0].indexCount,3);
 assert.equal(run.call(state)[0].indexBytes,2);
 mesh.geometry.getAttribute=n=>n==="position"?p:n==="color"?c:n==="lipDistance"?lip:undefined;
 assert.equal(run.call(state)[0].lipVertices,6);
 assert.equal(run.call(state)[0].bufferBytes,222);
 lip.array[0]=NaN;assert.equal(run.call(state)[0].finite,false);
});

test("decoded native maps and shader-only textures upload once without changing visibility",()=>{
 const anchor="    await this.renderer.compileAsync(this.scene, this.camera);";
 const source=patchOcellusTextureWarmup(anchor);
 const code=source.slice(0,source.indexOf("    if(ocellusViewportDiagnostics())"))
  .replaceAll("new Set<THREE.Texture>()","new Set()").replace("map:THREE.Texture|undefined","map").replace("material as THREE.MeshBasicMaterial","material");
 class Texture{constructor(image){this.image=image;}}
 class Mesh{constructor(material){this.material=material;this.visible=false;}}
 class Sprite extends Mesh{}
 const THREE={Mesh,Sprite,Texture};
 const map=new Texture({width:128}),second=new Texture({width:896}),shadow=new Texture({width:864}),rim=new Texture({width:216}),spriteMap=new Texture({width:64}),empty=new Texture();
 const hidden=new Mesh([{map},{map:second}]),root={userData:{ocellusWarmTextures:[shadow,rim,empty,map]},traverse(fn){fn(this);fn(hidden);fn(new Mesh({map}));fn(new Mesh({map:empty}));fn(new Sprite({map:spriteMap}));}};
 const warmed=[];
 const counts=new Function("THREE","preloadedRoots",code+"\nreturn [warmedTextures.size,shaderTextures.size];").call({renderer:{initTexture:map=>warmed.push(map)}},THREE,[root,root]);
 assert.deepEqual(warmed,[shadow,rim,map,second,spriteMap]);
 assert.deepEqual(counts,[5,3]);assert.equal(hidden.visible,false);
 assert.throws(()=>patchOcellusTextureWarmup("invalid"),/anchor changed/);
});

import {countOcellusChangedPixels} from "./patch-ocellus-viewport.mjs";
test("raster contribution ignores alpha and small colour fluctuations but detects missing geometry",()=>{
 const a=Uint8Array.from([30,50,60,255,20,20,20,255,0,0,0,255]);
 const b=Uint8Array.from([40,40,50,0,20,7,20,255,0,0,0,255]);
 assert.equal(countOcellusChangedPixels(a,b),1);
 assert.equal(countOcellusChangedPixels(a,a),0);
 assert.throws(()=>countOcellusChangedPixels(a,new Uint8Array(4)),/Invalid scenery pixel/);
 const out=patchOcellusViewport(original);
 assert.match(out,/function countOcellusChangedPixels\(a:Uint8Array,b:Uint8Array,threshold=12\)/);
 assert.match(out,/target\.texture\.colorSpace=this\.renderer\.outputColorSpace/);
 assert.equal(countOcellusChangedPixels(a,b,6),2);
 assert.throws(()=>countOcellusChangedPixels(a,b,-1),/Invalid scenery pixel/);
 assert.match(out,/readRenderTargetPixels\(target,0,0,width,height,pixels\)/);
 assert.match(out,/finally\{mesh.visible=visible;\}/);
 assert.match(out,/this.renderer.setRenderTarget\(previous\)/);
});

import {verifyFlameRaster} from "./ocellus-scenery-pixel-proof.mjs";
test("native flame raster proof requires actual RGB changes and restores the live uniform",()=>{
 const view=(n)=>({width:20,height:20,flame:{changed:n,fraction:n/400,restored:true}});
 assert.equal(verifyFlameRaster([view(0),view(8),view(0),view(2)]).maximum,8);
 assert.throws(()=>verifyFlameRaster([view(0),view(0),view(0),view(0)]),/no visible raster contribution/);
 assert.throws(()=>verifyFlameRaster([view(1)]),/Four flame raster/);
 assert.throws(()=>verifyFlameRaster([view(1),view(0),view(401),view(0)]),/Malformed/);
 const unrestored=view(1);unrestored.flame.restored=false;
 assert.throws(()=>verifyFlameRaster([unrestored,view(0),view(0),view(0)]),/Malformed/);
 const wrong=view(1);wrong.flame.fraction=.5;
 assert.throws(()=>verifyFlameRaster([wrong,view(0),view(0),view(0)]),/Malformed/);
 const out=patchOcellusViewport(original);
 assert.match(out,/try\{intensity.z=0;renderPixels\(sample\);\}/);
 assert.match(out,/finally\{intensity.z=original;\}/);
 assert.match(out,/countOcellusChangedPixels\(base,sample,3\)/);
});

import {patchOcellusFrameTiming} from "./patch-ocellus-viewport.mjs";
import {summarizeFrameBenchmark} from "./ocellus-frame-benchmark.mjs";
test("render cadence groups consecutive same-phase frames and separates submission cost",()=>{
 let sequence=0;
 const sample=(at,over={})=>({at,renderMs:2,width:800,height:600,dpr:1,tick:10,stage:"inner-void",live:true,calls:20,triangles:1000,attempt:1,sequence:++sequence,...over});
 const samples=[sample(0),sample(20,{renderMs:4}),sample(60,{renderMs:6}),sample(80,{stage:"after-inner",tick:30}),sample(100,{stage:"after-inner",tick:30}),sample(150,{width:390,height:720,dpr:2,tick:31,stage:"after-inner"}),sample(180,{width:390,height:720,dpr:2,tick:32,stage:"after-inner"})];
 const out=summarizeFrameBenchmark(samples);
 assert.equal(out.length,3);assert.equal(out[0].frames,3);assert.equal(out[0].intervals,2);
 assert.equal(out[0].observedFps,1000/30);
 assert.equal(out[0].renderMedianMs,4);assert.equal(out[0].renderP95Ms,6);
 assert.equal(out[0].intervalMedianMs,20);assert.equal(out[0].intervalP95Ms,40);
 assert.equal(out[1].intervals,1);assert.equal(out[2].intervals,1);
 assert.throws(()=>summarizeFrameBenchmark([]),/Missing/);
 assert.throws(()=>summarizeFrameBenchmark([sample(1),sample(0)]),/Invalid/);
 const isolated=summarizeFrameBenchmark([sample(0,{sequence:100}),sample(20,{sequence:101}),sample(900,{sequence:103}),sample(920,{sequence:104}),sample(1900,{attempt:2,sequence:105}),sample(1920,{attempt:2,sequence:106}),sample(1920,{attempt:2,sequence:107})])[0];
 assert.equal(isolated.frames,7);assert.equal(isolated.intervals,3);assert.equal(isolated.observedFps,50);
 assert.throws(()=>summarizeFrameBenchmark([sample(0),sample(1,{renderMs:-1})]),/Invalid/);
 const patched=patchOcellusFrameTiming("      const outcome = this.render();");
 assert.match(patched,/if\(ocellusViewportDiagnostics\(\)\)/);
 assert.match(patched,/outcome.kind==="rendered"&&r\?\.world\?\.isPaused===false/);
 assert.match(patched,/cursor.sequence\+\+/);
 assert.match(patched,/const ended=window.performance.now\(\)/);
 assert.match(patched,/samples.length<4096/);
 assert.throws(()=>patchOcellusFrameTiming(""),/anchor changed/);
});

import {summarizeOcellusRenderList} from "./patch-ocellus-viewport.mjs";
test("render-list attribution keeps passes, group runs and double-sided transparency distinct",()=>{
 const parent={name:"ocellus-arena"},object={name:"floor",parent,type:"Mesh"},fx={name:"impact",type:"InstancedMesh",isInstancedMesh:true};
 const basic={type:"MeshBasicMaterial",transparent:false,side:0};
 const alpha={type:"MeshBasicMaterial",transparent:true,side:2,forceSinglePass:false};
 const rows=summarizeOcellusRenderList({opaque:[{object,material:basic},{object,material:basic,group:{start:0}}],transparent:[{object:fx,material:alpha,group:{start:3}},{object:fx,material:{...alpha,forceSinglePass:true}}],transmissive:[]});
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0],{name:"floor / ocellus-arena",pass:"opaque",material:"MeshBasicMaterial",entries:2,groupEntries:1,instancedEntries:0,doubleSidedTransparent:0});
 assert.deepEqual(rows[1],{name:"impact",pass:"transparent",material:"MeshBasicMaterial",entries:2,groupEntries:1,instancedEntries:2,doubleSidedTransparent:1});
 assert.deepEqual(summarizeOcellusRenderList({}),[]);
});
