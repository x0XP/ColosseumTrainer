#!/usr/bin/env node
/** Once a cache pool is loaded, draw its frame synchronously before WebGL
 * submits the scene. The pinned SDK's always-async path presents the prior
 * frame even when no asset loading is necessary. Ocellus-only SDK patch. */
import {readFileSync,writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
export function patchOcellusInstancedFrames(source){
 const start="    this.ensurePool()\n      .then((pool) => {";
 const end='      })\n      .catch((error) => console.error("[osrs-sdk] Cache render instance preload failed", error));';
 if(source.split(start).length!==2||source.split(end).length!==2)throw Error("Pinned SDK instanced frame anchor changed");
 return source.replace(start,"    const request=++this.ocellusDrawRequest;\n    const present = (pool: Pool) => {\n        if(request!==this.ocellusDrawRequest)return;").replace(end,`    };
    // Preserve the initial async allocation path and stale-instance guard.
    // Warm, already-owned pools must update before renderer.render().
    if (this.pool) present(this.pool);
    else void this.ensurePool().then(present)
      .catch((error) => console.error("[osrs-sdk] Cache render instance preload failed", error));`).replace("  private destroyed = false;","  private destroyed = false;\n  private ocellusDrawRequest=0;");
}
export function patchOcellusSpotAge(source){
 const options="  onSpotAnimComplete?: () => void;";
 const clock=`        if (oneShot && visible) {
          if (this.started) this.elapsed += Math.max(0, clockDelta);
          else this.started = true;
        } else {`;
 if(source.split(options).length!==2||source.split(clock).length!==2)throw Error("Pinned SDK spot age anchor changed");
 return source.replace(options,options+"\n  ocellusElapsed?: () => number;").replace(clock,`        if (oneShot && visible) {
          const age=this.options.ocellusElapsed?.();
          if(typeof age==="number"&&Number.isFinite(age)) {
            this.elapsed=Math.max(0,age);
            this.started=true;
          } else if (this.started) this.elapsed += Math.max(0, clockDelta);
          else this.started = true;
        } else if (!oneShot) {`);
}
/** Select the material queue using every posed frame, not just bind-pose
 * alpha. Native animated fixture 62739 has 474 initially opaque vertices
 * but all 64 poses change transparency. Keep genuinely opaque pools opaque. */
export function patchOcellusPosedAlpha(source){
 const frameBlock=`        const frameData = posedFrames(
          payload.positions,
          baseAlphas,
          groups,
          sources,
          alphaGroups,
          payload.animayaGroups ?? [],
          payload.animayaScales ?? [],
          animation,
        );
`;
 const options="        const materialOptions = {";
 const transparency="          transparent: Boolean(payload.alphas?.some((alpha) => alpha !== 0)),";
 for(const anchor of [frameBlock,options,transparency])if(source.split(anchor).length!==2)throw Error("Pinned SDK posed alpha anchor changed");
 return source.replace(frameBlock,"").replace(options,frameBlock+options).replace(transparency,
   "          transparent: frameData.some((frame) => frame.alphas.some((alpha) => alpha !== 0)),");
}
/** Explicit native looping for the mature fragment only. Keep the
 * spot graphic's world basis and per-instance clock, not the scenery clock. */
export function patchOcellusSpotLoop(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned SDK spot loop anchor changed: "+a);next=next.replace(a,b);};
 replace("  ocellusElapsed?: () => number;","  ocellusElapsed?: () => number;\n  ocellusLoop?: boolean;");
 replace('        const oneShot = this.reference.kind === "spotAnim";',
   '        const oneShot = this.reference.kind === "spotAnim";\n        const nativeLoop=oneShot&&this.options.ocellusLoop===true;');
 replace("sampleAnimation(pool.animation, animationTime, !oneShot)","sampleAnimation(pool.animation, animationTime, !oneShot||nativeLoop)");
 replace("          oneShot &&\n          animationTime >= 0 &&","          oneShot && !nativeLoop &&\n          animationTime >= 0 &&");
 replace("              Math.min(animationTime, pool.animationTotal),\n              false,","              nativeLoop?animationTime:Math.min(animationTime, pool.animationTotal),\n              nativeLoop,");
 return next;
}
/** The pool uses baked BasicMaterial lighting. Preserve the actual indexed
 * texture assignment, share static UVs, and submit only occupied slot ranges. */
export function patchOcellusInstanceGeometry(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned SDK instance geometry anchor changed: "+a);next=next.replace(a,b);};
 replace("const split = splitTexturedFaces(payload.textureIds, indices, available);",
   "const split = splitTexturedFaces(payload.textureIds&&indices.map(index=>payload.textureIds![index]??-1), indices, available);");
 replace("        pool!.frames = frameData.map((frame) => {",
 `        const uv = uvs ? new THREE.Float32BufferAttribute(uvs,2) : null;
        // RGB and texture coordinates are invariant across native poses.
        // Convert cache display RGB once; alpha is still sampled per frame.
        const rgbaBase=payload.colors&&payload.colors.length*3===payload.positions.length
          ? new Float32Array(cacheColorsToRgba(payload.colors,baseAlphas,spotPayload?.faceColors,recolor)):null;
        pool!.frames = frameData.map((frame) => {`);
 replace(`          const colors =
            payload.colors && payload.colors.length * 3 === payload.positions.length
              ? cacheColorsToRgba(payload.colors, frame.alphas, spotPayload?.faceColors, recolor)
              : null;`,`          const colors=rgbaBase?.slice()??null;
          if(colors)for(let i=0;i<frame.alphas.length;i++)
            colors[i*4+3]=cacheAlphaToOpacity(frame.alphas[i]);`);
 replace("import { cacheColorsToRgba, normalizeCacheAlpha }","import { cacheColorsToRgba, normalizeCacheAlpha, cacheAlphaToOpacity }");
 replace("          const uv = uvs ? new THREE.Float32BufferAttribute(uvs, 2) : null;\n","");
 replace("            geometry.computeVertexNormals();\n","            // MeshBasicMaterial consumes baked colours, not normals.\n");
 replace("function drawsOf(frame: AnimationFrameMesh)","function activeSlotCount(active: Set<number>) {\n  let count=0;\n  active.forEach(slot=>{count=Math.max(count,slot+1);});\n  return count;\n}\nfunction drawsOf(frame: AnimationFrameMesh)");
 replace("        previous.active.delete(this.slot);","        previous.active.delete(this.slot);\n        const count=activeSlotCount(previous.active);\n        for(const mesh of drawsOf(previous))mesh.count=count;");
 replace("      mesh.count = pool.next;","      mesh.count = activeSlotCount(bucket.active);");
 return next;
}
/** A preloaded pool must be claimable before the first WebGL submission.
 * Cache by the current bundle promise, never by an old configured URL. */
export function patchOcellusWarmPools(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned SDK warm pool anchor changed: "+a);next=next.replace(a,b);};
 replace("const pools = new Map<string, Pool>();",
 `type OcellusBundle=Awaited<ReturnType<typeof CacheRender.bundle>>;
const resolvedBundles=new WeakMap<Promise<OcellusBundle>,OcellusBundle>();
const poolsByBundle=new WeakMap<OcellusBundle,Map<string,Pool>>();
const readyPools=new WeakSet<Pool>();
function bundlePools(bundle:OcellusBundle){
 let pools=poolsByBundle.get(bundle);
 if(!pools){pools=new Map<string,Pool>();poolsByBundle.set(bundle,pools);}
 return pools;
}
function referencePoolKey(bundle:OcellusBundle,reference:CacheRenderReference){
 const ids=reference.kind==="spotAnim"?bundle.spotAnimIds(reference):[...bundle.assetIds(reference),...bundle.sharedAssetIds(reference)];
 return {ids,key:poolKey(reference,ids,bundle.manifest.bundleVersion)};
}`);
 replace(`    const bundle = await CacheRender.bundle();
    const ids =
      this.reference.kind === "spotAnim"
        ? bundle.spotAnimIds(this.reference)
        : [...bundle.assetIds(this.reference), ...bundle.sharedAssetIds(this.reference)];
    const key = poolKey(this.reference, ids, bundle.manifest.bundleVersion);
    let pool = pools.get(key);`,`    const request=CacheRender.bundle();
    const bundle=await request;
    resolvedBundles.set(request,bundle);
    const {ids,key}=referencePoolKey(bundle,this.reference);
    const pools=bundlePools(bundle);
    let pool=pools.get(key);`);
 replace(`    await pool.ready;
    if (this.destroyed) return pool;
    this.pool = pool;
    if (this.slot < 0) {`,`    try{await pool.ready;}
    catch(error){if(pools.get(key)===pool)pools.delete(key);throw error;}
    readyPools.add(pool);
    this.claimOcellusPool(pool);
    return pool;
  }

  private claimOcellusPool(pool:Pool){
    if(this.destroyed)return;
    if(this.slot<0){`);
 replace(`      pool.active.add(this.slot);
    }
    return pool;
  }`,`      pool.active.add(this.slot);
    }
    this.pool=pool;
  }

  private ocellusWarmClaim=false;
  private getOcellusWarmPool():Pool|null{
    if(this.destroyed||!CacheRender.isConfigured())return null;
    const bundle=resolvedBundles.get(CacheRender.bundle());
    if(!bundle)return null;
    const {key}=referencePoolKey(bundle,this.reference);
    const pool=bundlePools(bundle).get(key);
    if(!pool||!readyPools.has(pool))return null;
    this.claimOcellusPool(pool);
    this.ocellusWarmClaim=true;
    return pool;
  }`);
 replace("    const request=++this.ocellusDrawRequest;","    if(this.destroyed)return;\n    const request=++this.ocellusDrawRequest;");
 replace("    if (this.pool) present(this.pool);","    const warm=this.pool??this.getOcellusWarmPool();\n    if(warm)present(warm);");
 return next;
}
/** One cold allocation per actor, with a latest-frame mailbox. Warm
 * pools continue to render synchronously; failed requests have a cooldown. */
export function patchOcellusColdPoolDraw(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned SDK cold pool anchor changed: "+a);next=next.replace(a,b);};
 replace("  private ocellusDrawRequest=0;",`  private ocellusDrawRequest=0;
  private ocellusPendingPresent:((pool:Pool)=>void)|null=null;
  private ocellusPoolLoading=false;
  private ocellusPoolRetryAfter=0;`);
 replace(`    const warm=this.pool??this.getOcellusWarmPool();
    if(warm)present(warm);
    else void this.ensurePool().then(present)
      .catch((error) => console.error("[osrs-sdk] Cache render instance preload failed", error));`,`    // A warm pool can temporarily exhaust its slots. Apply the same
    // bounded retry as a failed cold allocation, rather than throw out
    // of the render loop. Already-owned pools never need this guard.
    let warm=this.pool;
    if(!warm&&performance.now()>=this.ocellusPoolRetryAfter){
      try{warm=this.getOcellusWarmPool();}
      catch(error){
        this.ocellusPendingPresent=null;
        this.ocellusPoolRetryAfter=performance.now()+1000;
        console.error("[osrs-sdk] Cache render instance warm claim failed",error);
        return;
      }
    }
    if(warm){
      this.ocellusPendingPresent=null;
      present(warm);
      return;
    }
    this.ocellusPendingPresent=present;
    if(this.ocellusPoolLoading||performance.now()<this.ocellusPoolRetryAfter)return;
    this.ocellusPoolLoading=true;
    void this.ensurePool().then(pool=>{
      this.ocellusPoolLoading=false;
      const latest=this.ocellusPendingPresent;
      this.ocellusPendingPresent=null;
      if(!this.destroyed)latest?.(pool);
    }).catch(error=>{
      this.ocellusPoolLoading=false;
      this.ocellusPendingPresent=null;
      if(!this.destroyed){
        this.ocellusPoolRetryAfter=performance.now()+1000;
        console.error("[osrs-sdk] Cache render instance preload failed",error);
      }
    });`);
 replace("    this.destroyed = true;","    this.destroyed = true;\n    this.ocellusPendingPresent=null;");
 return next;
}

/** A triangle stays opaque only if every original posed frame proves
 * zero cache alpha and the assigned texture is also completely opaque. */
export function partitionNativeFrameIndices(indices,frames,textureOpaque){
 const opaque=[],alpha=[];
 for(let i=0;i<indices.length;i+=3){
  const tri=indices.slice(i,i+3);
  const solid=textureOpaque&&tri.length===3&&frames.length>0&&tri.every(v=>Number.isInteger(v)&&v>=0&&frames.every(frame=>v<frame.alphas.length&&frame.alphas[v]===0));
  (solid?opaque:alpha).push(...tri);
 }
 return {opaque,alpha};
}
export function patchOcellusInstancedAlphaPasses(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned SDK instance alpha pass anchor changed: "+a);next=next.replace(a,b);};
 replace("        pool!.frames = frameData.map((frame) => {",`        // Only Ocellus floor graphics and original scenery; leave shared
        // SDK player projectile rendering alone.
        const nativeAlphaPass=this.reference.kind==="spotAnim"
          ? [4309,4310,4311,4312,4339].includes(this.reference.spotAnims[0]?.id)
          : this.reference.kind==="model"&&[62440,62357,62739,62508].includes(this.reference.modelId);
        const partition=(${partitionNativeFrameIndices.toString().replace("function partitionNativeFrameIndices(indices,frames,textureOpaque)","function partitionNativeFrameIndices(indices:readonly number[],frames:typeof frameData,textureOpaque:boolean)").replace("const opaque=[],alpha=[];","const opaque:number[]=[],alpha:number[]=[];")});
        const passes:Array<{indices:readonly number[];withUv:boolean;material:THREE.Material}>=[];
        const addPasses=(faceIndices:readonly number[],base:THREE.MeshBasicMaterial,id?:number)=>{
          if(!nativeAlphaPass){passes.push({indices:faceIndices,withUv:id!==undefined,material:base});return;}
          const pixels=id===undefined?undefined:payload.textures?.[String(id)]?.pixels;
          const textureOpaque=id===undefined||!!pixels?.length&&pixels.every(p=>Number.isInteger(p)&&(p>>>24)===255);
          const parts=partition(faceIndices,frameData,textureOpaque);
          if(parts.opaque.length){
            const solid=base.clone();solid.transparent=false;solid.depthWrite=true;
            passes.push({indices:parts.opaque,withUv:id!==undefined,material:solid});
          }
          if(parts.alpha.length){
            const translucent=base.clone();translucent.transparent=true;translucent.depthWrite=false;
            passes.push({indices:parts.alpha,withUv:id!==undefined,material:translucent});
          }
        };
        addPasses(split?split.plain:indices,material);
        split?.textured.forEach(group=>{
          const base=textureMaterials.get(group.id);if(base)addPasses(group.indices,base,group.id);
        });
        if(!passes.length)passes.push({indices:[],withUv:false,material});
        pool!.frames = frameData.map((frame) => {`);
 replace(`          const mesh = build(split ? split.plain : indices, false, material);
          const textured: THREE.InstancedMesh[] = [];
          split?.textured.forEach((group) => {
            const meshMaterial = textureMaterials.get(group.id);
            if (!meshMaterial) return;
            textured.push(build(group.indices, true, meshMaterial));
          });`,`          const [mesh,...textured]=passes.map(pass=>build(pass.indices,pass.withUv,pass.material));`);
 return next;
}


/** Compile only one representative per pool material. These detached
 * one-instance proxies share native geometry/material, never the live
 * instance matrices, slots, visibility or scene parents. */
export function patchOcellusPoolShaderRoot(source){
 const anchor="  async preload() {\n    const pool = await this.ensurePool();";
 if(source.split(anchor).length!==2)throw Error("Pinned SDK shader root anchor changed");
 return source.replace(anchor,`  sceneRoot():THREE.Object3D|undefined{
    if(this.destroyed||!this.pool?.frames?.length)return undefined;
    const root=new THREE.Group();
    const seen=new Set<THREE.Material>();
    for(const frame of this.pool.frames){
      for(const mesh of drawsOf(frame)){
        const material=mesh.material;
        if(Array.isArray(material)||seen.has(material)||!mesh.geometry.getIndex()?.count)continue;
        seen.add(material);
        const proxy=new THREE.InstancedMesh(mesh.geometry,material,1);
        root.add(proxy);
      }
    }
    return root;
  }

  async preload() {
    const pool = await this.ensurePool();`);
}


/** Persistent floor-hole model loops have an explicit encounter clock.
 * Occlusion does not pause the native animation or alter combat timing. */
export function patchOcellusSceneryAge(source){
 const option="  ocellusLoop?: boolean;";
 const anchor='        } else if (!oneShot) {\n          let leader = pool.capacity;';
 if(source.split(option).length!==2||source.split(anchor).length!==2)throw Error("Pinned SDK scenery age anchor changed");
 return source.replace(option,option+"\n  ocellusSceneryAge?: (progress:number) => number;")
 .replace(anchor,`        } else if (!oneShot) {
          const explicitAge=this.options.ocellusSceneryAge?.(_tickPercent);
          if(typeof explicitAge==="number"&&Number.isFinite(explicitAge)){
            pool.loopElapsed=Math.max(0,explicitAge);
          } else {
          let leader = pool.capacity;`)
 .replace("          if (this.slot === leader && visible) pool.loopElapsed += Math.max(0, clockDelta);",
 "          if (this.slot === leader && visible) pool.loopElapsed += Math.max(0, clockDelta);\n          }");
}


/** Three r163 sorts InstancedMesh transparency using its cached bounding
 * sphere. Refresh it from occupied slots only; hidden origin matrices
 * must not pull the sort centre toward the world origin. */
export function patchOcellusTransparentBounds(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned native transparent bounds anchor changed: "+a);next=next.replace(a,b);};
 replace("function drawsOf(frame: AnimationFrameMesh)",`const nativeSortMatrix=new THREE.Matrix4();
const nativeSortSphere=new THREE.Sphere();
function refreshNativeTransparentBounds(mesh:THREE.InstancedMesh,active:Set<number>){
  if(!mesh.userData.ocellusNativeTransparentBounds)return;
  const geometry=mesh.geometry;
  if(geometry.boundingSphere===null)geometry.computeBoundingSphere();
  if(!geometry.boundingSphere)return;
  const bounds=mesh.boundingSphere??=new THREE.Sphere();
  bounds.makeEmpty();
  for(const slot of active){
    mesh.getMatrixAt(slot,nativeSortMatrix);
    nativeSortSphere.copy(geometry.boundingSphere).applyMatrix4(nativeSortMatrix);
    bounds.union(nativeSortSphere);
  }
}
function drawsOf(frame: AnimationFrameMesh)`);
 replace("const [mesh,...textured]=passes.map(pass=>build(pass.indices,pass.withUv,pass.material));",`const [mesh,...textured]=passes.map(pass=>{
            const instance=build(pass.indices,pass.withUv,pass.material);
            if(nativeAlphaPass&&pass.material.transparent)instance.userData.ocellusNativeTransparentBounds=true;
            return instance;
          });`);
 replace("for(const mesh of drawsOf(previous))mesh.count=count;",`for(const mesh of drawsOf(previous)){
          mesh.count=count;
          refreshNativeTransparentBounds(mesh,previous.active);
        }`);
 replace("      mesh.setMatrixAt(this.slot, placed);\n      mesh.instanceMatrix.needsUpdate = true;",`      mesh.setMatrixAt(this.slot, placed);
      mesh.instanceMatrix.needsUpdate = true;
      refreshNativeTransparentBounds(mesh,bucket.active);`);
 return next;
}


/** These fixed map objects and floor cue layers have at most three live
 * instances per pool. Allow 16 slots for warmup and replacement overlap.
 * Do not constrain NPC, player, projectile or other shared model pools. */
export function nativePoolCapacity(reference,requested){
 const scoped=reference.kind==="model"&&[62357,62739,62508].includes(reference.modelId)||
   reference.kind==="spotAnim"&&[4309,4310,4311,4312,4339].includes(reference.spotAnims[0]?.id);
 return scoped?Math.min(requested,16):requested;
}
export function patchOcellusNativePoolCapacity(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned native pool capacity anchor changed: "+a);next=next.replace(a,b);};
 replace("const DEFAULT_MAX_INSTANCES = 256;","const DEFAULT_MAX_INSTANCES = 256;\n"+nativePoolCapacity.toString().replace("reference,requested)","reference:CacheRenderReference,requested:number)"));
 replace("        capacity: this.maxInstances,","        capacity: nativePoolCapacity(this.reference,this.maxInstances),");
 replace("new THREE.InstancedMesh(geometry, meshMaterial, this.maxInstances)","new THREE.InstancedMesh(geometry, meshMaterial, pool!.capacity)");
 replace("index < this.maxInstances; index++","index < pool!.capacity; index++");
 return next;
}


/** Compare the float32 values actually stored by Three.js, not double
 * precision transform elements. No allocations in the comparison. */
export function nativeMatrixChanged(values,slot,elements){
 const offset=slot*16;
 for(let i=0;i<16;i++)if(values[offset+i]!==Math.fround(elements[i]))return true;
 return false;
}
export function patchOcellusNativeMatrixUploads(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned native matrix upload anchor changed: "+a);next=next.replace(a,b);};
 replace("const nativeSortMatrix=new THREE.Matrix4();",nativeMatrixChanged.toString().replace("values,slot,elements)","values:ArrayLike<number>,slot:number,elements:ArrayLike<number>)")+"\nconst nativeSortMatrix=new THREE.Matrix4();");
 replace("            if(nativeAlphaPass&&pass.material.transparent)instance.userData.ocellusNativeTransparentBounds=true;",
  "            if(nativeAlphaPass)instance.userData.ocellusNativeStableMatrix=true;\n            if(nativeAlphaPass&&pass.material.transparent)instance.userData.ocellusNativeTransparentBounds=true;");
 replace("    if (this.currentFrame !== frame) {","    const changedFrame=this.currentFrame!==frame;\n    if (changedFrame) {");
 replace(`      mesh.setMatrixAt(this.slot, placed);
      mesh.instanceMatrix.needsUpdate = true;
      refreshNativeTransparentBounds(mesh,bucket.active);`,`      if(changedFrame||!mesh.userData.ocellusNativeStableMatrix||
        nativeMatrixChanged(mesh.instanceMatrix.array,this.slot,placed.elements)){
        mesh.setMatrixAt(this.slot, placed);
        mesh.instanceMatrix.needsUpdate = true;
        refreshNativeTransparentBounds(mesh,bucket.active);
      }`);
 return next;
}


/** Use the same source-vertex membership for every posed flame frame.
 * The upper flame can dip below the bind-pose threshold during playback. */
export function nativeFlameCentre(bind,posed){
 if(bind.length!==posed.length||bind.length%3)return undefined;
 let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
 for(let i=0;i<bind.length;i+=3){
  if(!(bind[i+1]>1.8))continue;
  const x=posed[i],y=posed[i+1],z=posed[i+2];
  if(![x,y,z].every(Number.isFinite))return undefined;
  minX=Math.min(minX,x);minY=Math.min(minY,y);minZ=Math.min(minZ,z);
  maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);maxZ=Math.max(maxZ,z);
 }
 if(!Number.isFinite(minX))return undefined;
 return {x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2};
}
export function patchOcellusCenserPose(source){
 let next=source;
 const replace=(a,b)=>{if(next.split(a).length!==2)throw Error("Pinned censer pose anchor changed: "+a);next=next.replace(a,b);};
 replace("type Pool = {",nativeFlameCentre.toString().replace("bind,posed)","bind:ArrayLike<number>,posed:ArrayLike<number>)")+"\ntype Pool = {\n  ocellusFlameCentres?:Array<ReturnType<typeof nativeFlameCentre>>;");
 replace("        pool!.frames = frameData.map((frame) => {",`        if(this.reference.kind==="model"&&this.reference.modelId===62739)
          pool!.ocellusFlameCentres=frameData.map(frame=>nativeFlameCentre(payload.positions,frame.positions));
        pool!.frames = frameData.map((frame) => {`);
 replace("  sceneRoot():THREE.Object3D|undefined{",`  ocellusCenserAnchorAt(age:number){
    const pool=this.pool;
    if(this.destroyed||!pool?.animation||!pool.ocellusFlameCentres||!Number.isFinite(age)||age<0)return undefined;
    const sample=sampleAnimation(pool.animation,age,true);
    const point=pool.ocellusFlameCentres[sample.frame];
    return point?{x:point.x*pool.scaleX,y:point.y*pool.scaleY,z:point.z*pool.scaleX}:undefined;
  }
  sceneRoot():THREE.Object3D|undefined{`);
 return next;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const file=process.argv[2];if(!file)throw Error("Expected SDK CacheRenderInstancedModel.ts");
 writeFileSync(file,patchOcellusCenserPose(patchOcellusNativeMatrixUploads(patchOcellusNativePoolCapacity(patchOcellusTransparentBounds(patchOcellusSceneryAge(patchOcellusPoolShaderRoot(patchOcellusInstancedAlphaPasses(patchOcellusColdPoolDraw(patchOcellusWarmPools(patchOcellusInstanceGeometry(patchOcellusSpotLoop(patchOcellusPosedAlpha(patchOcellusSpotAge(patchOcellusInstancedFrames(readFileSync(file,"utf8"))))))))))))))));
}
