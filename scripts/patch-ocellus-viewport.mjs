#!/usr/bin/env node
/** Ocellus-only viewport optimisation for the temporary pinned SDK checkout.
 * Keep logical entities in Region.entities; only skip their known no-op 3D
 * rendering/projection path. Sol's SDK build is not changed.
 */
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
/** Compare rendered RGB, ignoring tiny antialias/quantization variations.
 * This helper is also injected into the temporary Ocellus SDK diagnostics. */
export function countOcellusChangedPixels(a,b,threshold=12){
 if(a.length!==b.length||a.length===0||a.length%4!==0||!Number.isFinite(threshold)||threshold<0||threshold>255)throw Error("Invalid scenery pixel buffers");
 let changed=0;
 for(let i=0;i<a.length;i+=4){
  if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>threshold)changed++;
 }
 return changed;
}
export function patchOcellusViewport(source){
  let next=source;
  const replace=(from,to)=>{
    if(next.split(from).length!==2)throw Error("Pinned SDK viewport anchor changed: "+from);
    next=next.replace(from,to);
  };
  replace('const FLOOR_Y_POS = -0.5;',`const FLOOR_Y_POS = -0.5;

function omitOcellusRenderActor(renderable:Renderable):boolean {
  return (renderable as Renderable & {omitFromOcellus3d?:boolean}).omitFromOcellus3d === true;
}
function ocellusViewportDiagnostics():boolean {
  return window.location.hostname === "127.0.0.1" && window.location.search === "?ocellus-ci=1";
}
${countOcellusChangedPixels.toString().replace("a,b,threshold=12","a:Uint8Array,b:Uint8Array,threshold=12")}`);
  replace("  setMapRotation(direction: CardinalDirection) {",`  setOcellusOpeningBearing() {
    this.yaw.rotation.y = Math.PI + .36;
  }

  setMapRotation(direction: CardinalDirection) {`);
  // Warm the late-spawning NPC's actual decoded payload and native frame
  // sounds before the first encounter. Keep the real actor creation at spawn.
  replace('import { FirstFrame } from "./FirstFrame";',`import { FirstFrame } from "./FirstFrame";
import { CacheRender } from "./rendering/CacheRenderBundle";
import { CacheRenderReferences } from "./rendering/CacheRenderReference";
import { cachedPayload } from "./rendering/utils/payloadUtils";
import { preloadAnimationFrameSounds } from "./rendering/AnimationFrameSounds";`);
  replace('    await Trainer.player.region.preload();',`    await Promise.all([
      Trainer.player.region.preload(),
      (async () => {
        const bundle=await CacheRender.bundle();
        const ids=bundle.assetIds(CacheRenderReferences.npc(16678));
        const payloads=await Promise.all(ids.map(id=>cachedPayload(bundle,id)));
        await preloadAnimationFrameSounds(payloads.flatMap(p=>Object.values(p.animations??{})));
      })(),
    ]);`);
  // Native integer-pixel HUD projection; picking and camera unchanged.
  replace('const translator = (pos: Location, z = 0) => this.projectToScreen(new THREE.Vector3(pos.x, z, pos.y));',
    'const translator = (pos: Location, z = 0) => this.projectToClientScreen(new THREE.Vector3(pos.x, z, pos.y));');
  // Project the actual posed cache actor root, not the displaced tile origin.
  // Leave fallback/sprite projectors and the camera untouched.
  replace(`      const center = {
        x: perceivedLocation.x + r.size / 2,
        y: perceivedLocation.y - r.size / 2,
      };`,`      const root=modelLogicalHeight!=null?model?.getWorldPosition():undefined;
      const anchored=!!root&&[root.x,root.y,root.z].every(Number.isFinite);
      const center=anchored?{x:root!.x,y:root!.z}:{
        x:perceivedLocation.x+r.size/2,y:perceivedLocation.y-r.size/2,
      };
      const baseY=anchored?root!.y:perceivedLocation.z;`);
  replace("new THREE.Vector3(center.x, perceivedLocation.z, center.y)","new THREE.Vector3(center.x, baseY, center.y)");
  replace("new THREE.Vector3(center.x, perceivedLocation.z + logicalHeight, center.y)","new THREE.Vector3(center.x, baseY + logicalHeight, center.y)");
  replace("atHeight: (height) => translator(center, perceivedLocation.z + height),","atHeight: (height) => translator(center, baseY + height),");
  // Match the arena's abyss without a finite world plane/horizon.
  replace('    this.scene = new THREE.Scene();','    this.scene = new THREE.Scene();\n    this.scene.background = new THREE.Color(0x000000);');
  replace('    document.body.appendChild(this.stats.dom);', '    if (ocellusViewportDiagnostics()) document.body.appendChild(this.stats.dom);');
  replace('      this.stats.update();', '      if (ocellusViewportDiagnostics()) this.stats.update();');
  replace('    for (const renderable of Trainer.player.region.getRenderables()) {', '    for (const renderable of Trainer.player.region.getRenderables()) {\n      if (omitOcellusRenderActor(renderable)) continue;');
  replace('    const activeRenderables = new Set(region.getRenderables());', '    const activeRenderables = new Set(region.getRenderables().filter(renderable=>!omitOcellusRenderActor(renderable)));');
  replace('    renderables.forEach((r) => {\n      r.drawUILayer(world.tickPercent, getUILayerProjector(r), this.uiCanvasContext, SPRITE_SCALE);', '    renderables.forEach((r) => {\n      if (omitOcellusRenderActor(r)) return;\n      r.drawUILayer(world.tickPercent, getUILayerProjector(r), this.uiCanvasContext, SPRITE_SCALE);');
  replace('      this.lastRenderTime = now;', `      if (ocellusViewportDiagnostics()) {
        const debugWindow = window as Window & {__ocellusSceneryPixels?:()=>{width:number;height:number;layers:Array<{name:string;changed:number;fraction:number}>;flame:{changed:number;fraction:number;restored:boolean}|null;cut:{actual:number[]|null;expected:number[]|null;shader:string|null}};__ocellusViewportMetrics?: {
          actors:number; calls:number; triangles:number; abyss:string|null;
          finiteAbyss:boolean; innerVoid:boolean; outerVoid:boolean;
          rims:Array<{name:string;vertices:number;channels:number;colour:string;alphaEdge:number;alphaFade:number;normalBlend:boolean;depthWrite:boolean}>;
          scenery:Array<{name:string;vertices:number;triangles:number;colourVertices:number;finite:boolean;visible:boolean;indexCount:number;indexBytes:number;lipVertices:number;bufferBytes:number}>;
          nativeRockPrograms:Array<{name:string;linked:boolean}>;
          groundTextures:Array<{name:string;anisotropy:number;appliedAnisotropy:number;maxAnisotropy:number;magFilter:number;minFilter:number;colourSpace:string;width:number;height:number}>;
          camera:{focusX:number;focusY:number;targetX:number|null;targetY:number|null;yaw:number;pitch:number;distance:number;canvasWidth:number;canvasHeight:number;projection:{fov:number;near:number;far:number;scalePixels:number;focalPixel:{x:number;y:number};playerPixel:{x:number;y:number}|null;playerRoot:{x:number;y:number;z:number}|null;floorPick:{x:number;y:number}|null;floorTile:{x:number;y:number}|null}};
        }};
        const renderInfo = this.renderer.info.render;
        const rims=["ocellus-inner-void","ocellus-outer-void"].flatMap(name=>{
          const rim=this.scene.getObjectByName(name)?.getObjectByName("ocellus-void-rim") as THREE.Mesh|undefined;
          if(!rim)return [];
          const c=rim.geometry.getAttribute("color"),m=rim.material as THREE.MeshBasicMaterial;
          return [{name,vertices:c.count,channels:c.itemSize,colour:new THREE.Color(c.getX(0),c.getY(0),c.getZ(0)).getHexString(),alphaEdge:c.getW(0),alphaFade:c.getW(17),normalBlend:m.blending===THREE.NormalBlending,depthWrite:m.depthWrite}];
        });
        const scenery=["ocellus-native-backdrop","ocellus-native-surrounding","ocellus-native-rock-foundation","ocellus-native-curb","ocellus-native-stone-floor","ocellus-native-flat-floor","ocellus-recessed-cliff-backing"].flatMap(name=>{
          const mesh=this.scene.getObjectByName(name) as THREE.Mesh|undefined;
          if(!mesh)return [];
          const p=mesh.geometry.getAttribute("position"),c=mesh.geometry.getAttribute("color"),lip=mesh.geometry.getAttribute("lipDistance"),index=mesh.geometry.getIndex();
          const finite=!!p&&p.array.every(Number.isFinite)&&(!c||c.array.every(Number.isFinite))&&(!lip||lip.array.every(Number.isFinite));
          return [{name,vertices:p?.count??0,triangles:(index?.count??p?.count??0)/3,colourVertices:c?.count??0,finite,visible:mesh.visible,side:(mesh.material as THREE.Material).side,indexCount:index?.count??0,indexBytes:index?.array.BYTES_PER_ELEMENT??0,lipVertices:lip?.count??0,bufferBytes:(p?.array.byteLength??0)+(c?.array.byteLength??0)+(lip?.array.byteLength??0)+(index?.array.byteLength??0)}];
        });
        const groundTextures=["ocellus-native-stone-floor","ocellus-inner-void"].flatMap(name=>{
          const node=this.scene.getObjectByName(name);
          const mesh=(name==="ocellus-inner-void"?node?.getObjectByName("ocellus-void-surface"):node) as THREE.Mesh|undefined;
          const map=(mesh?.material as THREE.MeshBasicMaterial|undefined)?.map;
          return map?[{name,anisotropy:map.anisotropy,appliedAnisotropy:this.renderer.properties.get(map).__currentAnisotropy??0,maxAnisotropy:this.renderer.capabilities.getMaxAnisotropy(),magFilter:map.magFilter,minFilter:map.minFilter,colourSpace:map.colorSpace,width:map.image?.width??0,height:map.image?.height??0}]:[];
        });
        // A mesh existing in the scene is not evidence it was drawn. Verify
        // actual WebGL program link status for the visible native rock shader.
        const gl=this.renderer.getContext();
        const nativeRockPrograms=["ocellus-native-rock-foundation"].map(name=>{
          const mesh=this.scene.getObjectByName(name) as THREE.Mesh|undefined;
          const program=mesh?this.renderer.properties.get(mesh.material as THREE.Material).currentProgram?.program:undefined;
          return {name,linked:!!program&&gl.getProgramParameter(program,gl.LINK_STATUS)===true};
        });
        // Test actual raster contribution, not merely mesh presence or a linked
        // shader. Run on demand in the localhost CI viewport only, rendering
        // identical camera/actor poses into an offscreen framebuffer.
        debugWindow.__ocellusSceneryPixels=()=>{
          const width=Math.max(1,Math.round(this.canvasDimensions.width));
          const height=Math.max(1,Math.round(this.canvasDimensions.height));
          const target=new THREE.WebGLRenderTarget(width,height,{depthBuffer:true,stencilBuffer:false});
          // WebGL targets default to linear RGB. Compare the same display-space
          // colours as the visible canvas, particularly the dark skull wall.
          target.texture.colorSpace=this.renderer.outputColorSpace;
          const previous=this.renderer.getRenderTarget();
          const base=new Uint8Array(width*height*4),sample=new Uint8Array(base.length);
          const layers:Array<{name:string;changed:number;fraction:number}>=[];
          const renderPixels=(pixels:Uint8Array)=>{
            this.renderer.setRenderTarget(target);
            this.renderer.clear();
            this.renderer.render(this.scene,this.camera);
            this.renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
          };
          try{
            renderPixels(base);
            for(const name of ["ocellus-native-rock-foundation","ocellus-native-curb","ocellus-native-backdrop"]){
              const mesh=this.scene.getObjectByName(name);
              if(!mesh?.visible){layers.push({name,changed:0,fraction:0});continue;}
              const visible=mesh.visible;
              try{mesh.visible=false;renderPixels(sample);}
              finally{mesh.visible=visible;}
              const changed=countOcellusChangedPixels(base,sample,6);
              layers.push({name,changed,fraction:changed/(width*height)});
            }
            // Keep geometry and the flame sprite untouched. Isolate the
            // actual warm-light contribution at the exact same pose.
            const intensity=this.scene.getObjectByName("ocellus-arena")?.userData.ocellusFlameIntensity;
            let flame:{changed:number;fraction:number;restored:boolean}|null=null;
            if(intensity instanceof THREE.Vector3&&intensity.z>0){
              const original=intensity.z;
              try{intensity.z=0;renderPixels(sample);}
              finally{intensity.z=original;}
              const changed=countOcellusChangedPixels(base,sample,3);
              flame={changed,fraction:changed/(width*height),restored:intensity.z===original};
            }
            const arena=this.scene.getObjectByName("ocellus-arena");
            const backdrop=arena?.getObjectByName("ocellus-native-backdrop") as THREE.Mesh|undefined;
            const anchor=arena?.userData.ocellusBackdropCut;
            const player=Trainer.player?.getPerceivedLocation(0);
            const cut={actual:anchor instanceof THREE.Vector2?anchor.toArray():null,
              expected:player?[player.x+.5,player.y-.5]:null,
              shader:backdrop?(backdrop.material as THREE.Material).customProgramCacheKey():null};
            return {width,height,layers,flame,cut};
          }finally{
            this.renderer.setRenderTarget(previous);
            target.dispose();
          }
        };
        const player=Trainer.player;
        const playerRoot=player?this.knownActors.get(player)?.getModel()?.getWorldPosition():undefined;
        const floorTile=player?{x:Math.floor(player.perceivedLocation.x),y:Math.floor(player.perceivedLocation.y)}:null;
        const tileCenter=floorTile?new THREE.Vector3(floorTile.x+.5,FLOOR_Y_POS,floorTile.y-.5):null;
        const ray=new THREE.Raycaster();
        let floorPick:{x:number;y:number}|null=null;
        if(tileCenter&&this.isInFrontOfCameraNearPlane(tileCenter)){
          const projected=tileCenter.clone().project(this.camera);
          if(Math.abs(projected.x)<=1&&Math.abs(projected.y)<=1){
            ray.setFromCamera(new THREE.Vector2(projected.x,projected.y),this.camera);
            const hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,-1,0),FLOOR_Y_POS),new THREE.Vector3());
            if(hit)floorPick={x:Math.floor(hit.x),y:Math.floor(hit.z)+1};
          }
        }
        const projection={fov:this.camera.fov,near:this.camera.near,far:this.camera.far,
          scalePixels:this.camera.projectionMatrix.elements[5]*this.canvasDimensions.height/2,
          viewOffsetY:this.camera.view?.enabled?-this.camera.view.offsetY:0,
          focalPixel:this.projectToClientScreen(this.pivot.position),
          playerPixel:playerRoot&&this.isInFrontOfCameraNearPlane(playerRoot)?this.projectToClientScreen(playerRoot):null,
          playerRoot:playerRoot?{x:playerRoot.x,y:playerRoot.y,z:playerRoot.z}:null,floorPick,floorTile};
        debugWindow.__ocellusViewportMetrics = {
          scenery,groundTextures,nativeRockPrograms,
          actors:this.knownActors.size, calls:renderInfo.calls, triangles:renderInfo.triangles,
          abyss:this.scene.background instanceof THREE.Color ? this.scene.background.getHexString() : null,
          finiteAbyss:!!this.scene.getObjectByName("ocellus-abyss"),
          innerVoid:this.scene.getObjectByName("ocellus-inner-void")?.visible===true,
          outerVoid:this.scene.getObjectByName("ocellus-outer-void")?.visible===true,
          rims,
          camera:{
            focusX:this.pivot.position.x,focusY:this.pivot.position.z,
            targetX:Trainer.player?Trainer.player.perceivedLocation.x+.5:null,
            targetY:Trainer.player?Trainer.player.perceivedLocation.y-.5:null,
            yaw:this.yaw.rotation.y,pitch:this.pitch.rotation.x,distance:this.camera.position.z,
            canvasWidth:this.canvasDimensions.width,canvasHeight:this.canvasDimensions.height,projection,
          },
        };
      }
      this.lastRenderTime = now;`);
  return next;
}
/** Isolate camera controls from settings fields and modal UI. */
export function patchOcellusViewportInput(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned SDK viewport input anchor changed: "+a);next=next.replace(a,b);};
 replace("  onKeyDown(e: KeyboardEvent) {",`  onKeyDown(e: KeyboardEvent) {
    const target=e.target;
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||
       (target instanceof Element&&target.closest('input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),[role="dialog"]')))return;`);
 replace("  onWindowBlur() {\n    this.clientCameraRotation.setMiddleMouseDown(false);",`  onWindowBlur() {
    this.clientCameraRotation.setMiddleMouseDown(false);
    this.yawDelta=0;
    this.pitchDelta=0;
    this.touchStart=null;
    this.touchStart2=null;`);
 replace('      if (document.visibilityState === "hidden") {','      if (document.visibilityState === "hidden") {\n        this.onWindowBlur();');
 replace('    canvas.addEventListener("touchend", this.onDocumentTouchEnd.bind(this), false);','    canvas.addEventListener("touchend", this.onDocumentTouchEnd.bind(this), false);\n    canvas.addEventListener("touchcancel", this.onDocumentTouchEnd.bind(this), false);');
 replace("  resize(width: number, height: number) {",`  resize(width: number, height: number) {
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return;
    width=Math.max(1,Math.round(width));
    height=Math.max(1,Math.round(height));`);
 replace("      this.renderer.render(this.scene, this.camera);\n      return { kind: \"rendered\" };","      this.renderer.render(this.scene, this.camera);\n      this.renderFailureLogged=false;\n      return { kind: \"rendered\" };");
 replace('      console.warn("[osrs-sdk] WebGL context restored; Three.js resources may need rebuilding");\n      this.nextRenderTime = 0;',`      console.warn("[osrs-sdk] WebGL context restored; Three.js resources may need rebuilding");
      this.renderFailureLogged=false;
      this.nextRenderTime=0;`);
 return next;
}
/** Keep native player-follow and default camera settings; improve input
 * continuity at the existing orbit limits and between one/two fingers. */
export function patchOcellusViewportGestures(source){
 const old="  onDocumentMouseWheel(e: WheelEvent) {\n    if (this.outsideGameView(e.clientX, e.clientY)) return;\n    const v = this.camera.position.z + e.deltaY * ZOOM_MULT;\n    if (v >= 2 && v <= 20) {\n      this.camera.position.z = v;\n      this.orbitZoomOffset = v - cameraOrbitDistance(this.pitch.rotation.x);\n    }\n    e.preventDefault();\n    return false;\n  }\n\n  onDocumentTouchStart(e: TouchEvent) {\n    if (e.touches.length >= 1 && this.outsideGameView(e.touches[0].clientX, e.touches[0].clientY)) {\n      this.touchStart = null;\n      this.touchStart2 = null;\n      return;\n    }\n    if (e.touches.length >= 1) {\n      this.touchStart = e.touches[0];\n    }\n    if (e.touches.length === 2) {\n      this.touchStart2 = e.touches[1];\n    }\n  }\n\n  onDocumentTouchMove(e: TouchEvent) {\n    if (!this.touchStart) {\n      return;\n    }\n    if (e.touches.length === 1) {\n      // drag - rotate\n      const deltaX = (e.touches[0].clientX - this.touchStart.clientX) * TOUCH_MULT;\n      const deltaY = (e.touches[0].clientY - this.touchStart.clientY) * TOUCH_MULT;\n      this.yaw.rotation.y -= deltaX * ROTATE_MULT;\n      const v = this.pitch.rotation.x - deltaY * ROTATE_MULT;\n      this.pitch.rotation.x = Math.max(this.minimumCameraPitch, Math.min(this.maximumCameraPitch, v));\n      this.touchStart = e.touches[0];\n    } else if (e.touches.length === 2 && this.touchStart2 !== null) {\n      // pinch - zoom\n      const oldDist = Pathing.dist(\n        this.touchStart.clientX,\n        this.touchStart.clientY,\n        this.touchStart2.clientX,\n        this.touchStart2.clientY,\n      );\n      const currentDist = Pathing.dist(\n        e.touches[0].clientX,\n        e.touches[0].clientY,\n        e.touches[1].clientX,\n        e.touches[1].clientY,\n      );\n      const delta = (oldDist - currentDist) * TOUCH_MULT;\n      const v = this.camera.position.z + delta * ZOOM_MULT;\n      if (v >= 2 && v <= 20) {\n        this.camera.position.z = v;\n        this.orbitZoomOffset = v - cameraOrbitDistance(this.pitch.rotation.x);\n      }\n      this.touchStart = e.touches[0];\n      this.touchStart2 = e.touches[1];\n    }\n    e.preventDefault();\n    return false;\n  }\n\n  onDocumentTouchEnd(e: TouchEvent) {\n    this.touchStart = null;\n    this.touchStart2 = null;\n  }\n\n";
 const next="  private applyOcellusZoom(delta: number) {\n    if(!Number.isFinite(delta)||delta===0)return;\n    const distance=Math.max(2,Math.min(20,this.camera.position.z+delta));\n    this.camera.position.z=distance;\n    this.orbitZoomOffset=distance-cameraOrbitDistance(this.pitch.rotation.x);\n  }\n\n  onDocumentMouseWheel(e: WheelEvent) {\n    if(e.ctrlKey||e.metaKey||this.outsideGameView(e.clientX,e.clientY))return;\n    const unit=e.deltaMode===1?16:e.deltaMode===2?this.canvasDimensions.height:1;\n    this.applyOcellusZoom(e.deltaY*unit*ZOOM_MULT);\n    e.preventDefault();\n    return false;\n  }\n\n  private rebaseOcellusTouch(e: TouchEvent) {\n    const first=e.touches[0],second=e.touches[1];\n    if(e.touches.length<1||e.touches.length>2||\n       this.outsideGameView(first.clientX,first.clientY)||\n       (second&&this.outsideGameView(second.clientX,second.clientY))){\n      this.touchStart=null;this.touchStart2=null;return;\n    }\n    this.touchStart=first;\n    this.touchStart2=second??null;\n  }\n\n  onDocumentTouchStart(e: TouchEvent) {\n    this.rebaseOcellusTouch(e);\n  }\n\n  onDocumentTouchMove(e: TouchEvent) {\n    if(!this.touchStart)return;\n    const touches=Array.from(e.touches);\n    const first=touches.find(t=>t.identifier===this.touchStart!.identifier);\n    const second=this.touchStart2?touches.find(t=>t.identifier===this.touchStart2!.identifier):undefined;\n    if(!first||touches.length!==(this.touchStart2?2:1)||(this.touchStart2&&!second)){\n      this.rebaseOcellusTouch(e);\n      return;\n    }\n    if(!second||!this.touchStart2){\n      const dx=(first.clientX-this.touchStart.clientX)*TOUCH_MULT;\n      const dy=(first.clientY-this.touchStart.clientY)*TOUCH_MULT;\n      this.yaw.rotation.y-=dx*ROTATE_MULT;\n      this.pitch.rotation.x=Math.max(this.minimumCameraPitch,Math.min(this.maximumCameraPitch,this.pitch.rotation.x-dy*ROTATE_MULT));\n    }else{\n      const oldDistance=Math.hypot(this.touchStart.clientX-this.touchStart2.clientX,this.touchStart.clientY-this.touchStart2.clientY);\n      const distance=Math.hypot(first.clientX-second.clientX,first.clientY-second.clientY);\n      this.applyOcellusZoom((oldDistance-distance)*TOUCH_MULT*ZOOM_MULT);\n    }\n    this.touchStart=first;\n    this.touchStart2=second??null;\n    e.preventDefault();\n    return false;\n  }\n\n  onDocumentTouchEnd(e: TouchEvent) {\n    if(e.type===\"touchcancel\"){this.touchStart=null;this.touchStart2=null;return;}\n    this.rebaseOcellusTouch(e);\n  }\n\n";
 if(source.split(old).length!==2)throw Error("Pinned SDK camera gesture anchor changed");
 return source.replace(old,next);
}

/** Upload decoded native maps before the first visible frame, including
 * initially hidden flood layers. Three compileAsync only compiles shaders. */
export function patchOcellusTextureWarmup(source){
 const anchor="    await this.renderer.compileAsync(this.scene, this.camera);";
 if(source.split(anchor).length!==2)throw Error("Pinned SDK texture warmup anchor changed");
 return source.replace(anchor,`    const warmedTextures=new Set<THREE.Texture>();
    const shaderTextures=new Set<THREE.Texture>();
    const warm=(map:THREE.Texture|undefined)=>{
      if(map?.image&&!warmedTextures.has(map)){
        this.renderer.initTexture(map);
        warmedTextures.add(map);
      }
    };
    for(const root of preloadedRoots){
      root.traverse(object=>{
        const explicit=object.userData?.ocellusWarmTextures;
        if(Array.isArray(explicit))for(const map of explicit){
          if(map instanceof THREE.Texture&&map.image){
            warm(map);
            shaderTextures.add(map);
          }
        }
        if(!(object instanceof THREE.Mesh)&&!(object instanceof THREE.Sprite))return;
        const materials=Array.isArray(object.material)?object.material:[object.material];
        for(const material of materials)warm((material as THREE.MeshBasicMaterial).map??undefined);
      });
    }
    if(ocellusViewportDiagnostics()){
      (window as Window&{__ocellusWarmup?:{roots:number;textures:number;shaderTextures:number;arena:boolean}}).__ocellusWarmup={
        roots:preloadedRoots.length,textures:warmedTextures.size,shaderTextures:shaderTextures.size,
        arena:preloadedRoots.some(root=>root.name==="ocellus-arena")
      };
    }
    await this.renderer.compileAsync(this.scene, this.camera);`);
}


/** Sample the actual SDK render call before per-frame diagnostics. */
/** Attribute renderer-list submissions without rendering another frame.
 * Count list entries, not GL draws: double-sided/multipass materials
 * may issue more than one draw for an entry. */
export function summarizeOcellusRenderList(list){
 const groups=new Map();
 for(const pass of ["opaque","transparent","transmissive"]){
  for(const entry of list[pass]??[]){
   const object=entry.object,material=entry.material;
   const names=[];
   for(let node=object;node;node=node.parent)if(node.name)names.push(node.name);
   const name=names.slice(0,3).join(" / ")||object.type||"unnamed";
   const key=JSON.stringify([name,pass,material.type]);
   const row=groups.get(key)??{name,pass,material:material.type,entries:0,groupEntries:0,instancedEntries:0,doubleSidedTransparent:0};
   row.entries++;
   if(entry.group)row.groupEntries++;
   if(object.isInstancedMesh)row.instancedEntries++;
   if(material.transparent&&material.side===2&&!material.forceSinglePass)row.doubleSidedTransparent++;
   groups.set(key,row);
  }
 }
 return [...groups.values()].sort((a,b)=>b.entries-a.entries);
}

export function patchOcellusFrameTiming(source){
 const anchor="      const outcome = this.render();";
 if(source.split(anchor).length!==2)throw Error("Pinned frame timing anchor changed");
 return source.replace(anchor,`      const outcome = this.render();
      if(ocellusViewportDiagnostics()){
        const ended=window.performance.now();
        type FrameTiming={at:number;renderMs:number;width:number;height:number;dpr:number;stage:string;tick:number;live:boolean;calls:number;triangles:number;attempt:number;sequence:number};
        type TimingCursor={player:object|null;attempt:number;sequence:number};
        type SubmissionRow={name:string;pass:string;material:string;entries:number;groupEntries:number;instancedEntries:number;doubleSidedTransparent:number};
        type Peak={stage:string;tick:number;calls:number;triangles:number;width:number;height:number;rows:SubmissionRow[]};
        const w=window as Window&{__ocellusFrameSamples?:FrameTiming[];__ocellusFrameCursor?:TimingCursor;__ocellusRenderPeaks?:Record<string,Peak>};
        const cursor=w.__ocellusFrameCursor??={player:null,attempt:0,sequence:0};
        const player=Trainer.player;
        if(player&&cursor.player!==player){cursor.player=player;cursor.attempt++;}
        cursor.sequence++;
        const r=player?.region as unknown as {world?:{isPaused:boolean};getSnapshot?:()=>{frame:{stage:string;tick:number};bossHp:number;playerHp:number;result:unknown}}|undefined;
        const view=r?.getSnapshot?.();
        if(outcome.kind==="rendered"&&r?.world?.isPaused===false&&view&&view.frame.tick>=8&&view.frame.tick<=59&&!view.result&&view.bossHp>0&&view.playerHp>0){
          const samples=w.__ocellusFrameSamples??=[];
          const info=this.renderer.info.render;
          if(samples.length<4096)samples.push({at:now,renderMs:ended-now,width:this.renderer.domElement.width,height:this.renderer.domElement.height,
            dpr:window.devicePixelRatio,stage:view.frame.stage,tick:view.frame.tick,live:true,calls:info.calls,triangles:info.triangles,attempt:cursor.attempt,sequence:cursor.sequence});
          const width=this.renderer.domElement.width,height=this.renderer.domElement.height,stage=view.frame.stage;
          const peaks=w.__ocellusRenderPeaks??={};
          const key=[width,height,stage,cursor.attempt].join(":");
          if(!peaks[key]||info.calls>peaks[key].calls){
            const lists=this.renderer.renderLists.get(this.scene,0);
            ${summarizeOcellusRenderList.toString().replace("function summarizeOcellusRenderList(list)","function summarizeOcellusRenderList(list:Record<string,any[]>)").replace("const groups=new Map();","const groups=new Map<string,SubmissionRow>();")}
            peaks[key]={stage,tick:view.frame.tick,calls:info.calls,triangles:info.triangles,width,height,rows:summarizeOcellusRenderList(lists as unknown as Record<string,any[]>)};
          }
        }
      }`);
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const path=process.argv[2];
 if(!path)throw Error("Expected pinned SDK Viewport3d.ts");
 let patched=patchOcellusViewport(readFileSync(path,"utf8"));
 patched=patchOcellusViewportGestures(patched);
 patched=patchOcellusViewportInput(patched);
 patched=patchOcellusTextureWarmup(patched);
 writeFileSync(path,patchOcellusFrameTiming(patched));
 const controls=process.argv[3];
 if(controls){
   const source=readFileSync(controls,"utf8");
   const start="  controlPanelRightClick(e: MouseEvent): boolean {";
   if(source.split(start).length!==2)throw Error("Pinned control panel input changed");
   writeFileSync(controls,source.replace(start,start+"\n    if (!this.selectedControl) return false;"));
 }
 console.log("Ocellus-only viewport: skip logical tile actors, suppress public FPS overlay, retain loopback metrics");
}
