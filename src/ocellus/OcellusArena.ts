import * as THREE from "three";
import { cliffLipDistances } from "./OcellusCliffLip";
import { floorLighting } from "./OcellusFloorLighting";
import { bossShadowLift, bossDeathShadow, flameGlowScale, SHADOW_PADDING_TILES, SHADOW_RAY_X, SHADOW_RAY_Z, stoneGrade, cliffFacetExposure, rimReflectionPixels, environmentLightAt, fragmentLight, playerContactPosition, nativeRockHeightAssignment, backdropCutOrigin, holeReflectionStrength, explosionReflection } from "./OcellusArenaLighting";
import { starfieldLevels } from "./OcellusStarfield";
import {
  CacheRenderInstancedModel, CacheRenderReferences,
  CollisionType, Entity, LineOfSightMask, GROUND_OVERLAY_Y,
} from "osrs-sdk";
import type { Location3, Model, Region } from "osrs-sdk";
import { BOARD_WIDTH, BOARD_HEIGHT, FLOOR_TILES, HOLE_TILES, BOSS_ANCHOR, bossVisibleAt, inNearSquare } from "./Phase4Rules";
import type { Tile } from "./Phase4Rules";
import type { OcellusView } from "./OcellusRegion";
import {OCELLUS_DEATH_CYCLES} from "./OcellusPresentation";
import { effectCue, orbDepartureCue, nativeEffectPlaybackAt } from "./OcellusVisualCues";
import type { EffectLayer } from "./OcellusVisualCues";
import { cliffBoundarySegments, insetCliffBoundary, voidSurfaceTriangles, voidRimVertices, nativeVoidUv, stoneSurfaceTriangles, voidRimSegments } from "./OcellusArenaTopology";
import { loadBackdrop, loadArenaJson, loadArenaImage, loadArenaShadowPositions } from "./OcellusArenaAssets";
import {NATIVE_FOUNDATION_TOP_Y,NATIVE_FOUNDATION_MIN_Y,NATIVE_SCENERY_MAX_Y,ARENA_ABYSS_RGB,cliffBackingDepthProfile,cliffVisibility,nativeCliffSampler,nativeCliffSection,nativeBackingPoint,NATIVE_CLIFF_FADE_END,CLIFF_BOTTOM_Y,indexNativeStone,createNativeStoneCache,createNativeBackingCache} from "./OcellusNativeMesh";
import { fixtureHeight, fixtureRotation, OCELLUS_CENSER_FIXTURES, nativeSceneryAge, censerGlowAnchor } from "./OcellusNativeScenery";
import { VOID_RIM_COLOR, VOID_RIM_DEPTH } from "./OcellusStone";
import type { NativeFixture,CenserPoint } from "./OcellusNativeScenery";

/**
 * Visual-only Phase 4 arena. Scenery and effects have no collision, timers or
 * combat rules. Colours and shapes are based on documented arena observations;
 * effects use the native cache spotanims; remaining arena surfaces are
 * reconstructed from the observed region 16472 collision and location flags.
 */
// SDK ground floor is -0.49. Place the stone base slightly underneath
// the original void overlay to eliminate flicker and floating geometry.
const SURFACE = GROUND_OVERLAY_Y + 0.003;
const EDGE = SURFACE + 0.002;
// The recovered rock tops are at -1/128 (floor) and 63/128 (curb).
const NATIVE_FLOOR_Y = GROUND_OVERLAY_Y - 1 / 128;
const RIM = VOID_RIM_COLOR;
const initialFlameAnchor=censerGlowAnchor(OCELLUS_CENSER_FIXTURES[1]);
// Display-space match for the exposed olive stone in the P4 walking clip.
const STONE_EXPOSURE = 1.06;
const CLIFF_EXPOSURE = 1.48;

function gradeStone(colour:THREE.Color,amount:number):THREE.Color {
  return colour.setRGB(...stoneGrade(colour.r,colour.g,colour.b,amount));
}

type Vertex = readonly [number, number, number];
const v = (x: number, y: number, z: number): Vertex => [x, y, z];
function geometry(points: readonly Vertex[], colours?: readonly string[], uv?: readonly [number, number][]): THREE.BufferGeometry {
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(points.flatMap((p) => [...p]), 3));
  if (colours) {
    const arr = colours.flatMap((col) => {
      const c = new THREE.Color(col);
      return [c.r, c.g, c.b];
    });
    result.setAttribute("color", new THREE.Float32BufferAttribute(arr, 3));
  }
  if (uv) result.setAttribute("uv", new THREE.Float32BufferAttribute(uv.flatMap((pair) => [...pair]), 2));
  return result;
}

/** One native-coloured surface, retaining the 84-tile geometry and exact
 * cache floor height. The baked texture comes from original rock faces.
 * UV v=0 is the north row (image data uses flipY=false).
 */
function stoneFloorMesh(texture: THREE.Texture): THREE.Mesh {
  const positions: Vertex[] = [];
  const uv: [number, number][] = [];
  for (const triangle of stoneSurfaceTriangles(FLOOR_TILES)) {
    for (const corner of triangle) {
      positions.push(v(corner.x, NATIVE_FLOOR_Y, corner.z));
      uv.push([corner.x / BOARD_WIDTH, (corner.z + 1) / BOARD_HEIGHT]);
    }
  }
  const mesh = new THREE.Mesh(geometry(positions, undefined, uv), new THREE.MeshBasicMaterial({
    map: texture, color:new THREE.Color().setScalar(STONE_EXPOSURE), side: THREE.DoubleSide,
  }));
  mesh.name = "ocellus-native-stone-floor";
  return mesh;
}

/** Reconstructed standing-quadrant depth. All geometry sits below the floor,
 * so it cannot obscure game-cache NPCs, floor effects or walkable tiles.
 * It does not reproduce the missing 16472 room archive or affect collision.
 */
/** Local CI counters distinguish a cache hit from another identical rebuild. */
function nativePreparationStart():number|null{
 return window.location.hostname==="127.0.0.1"&&window.location.search==="?ocellus-ci=1"?window.performance.now():null;
}
function recordNativePreparation(kind:"stone"|"backing",built:boolean,started:number|null){
 if(started===null)return;
 const elapsed=Math.max(0,window.performance.now()-started);
 type Counts={built:number;reused:number;builtMs:number;reusedMs:number};
 const w=window as Window&{__ocellusNativePreparations?:Record<"stone"|"backing",Counts>};
 const counters=w.__ocellusNativePreparations??={stone:{built:0,reused:0,builtMs:0,reusedMs:0},backing:{built:0,reused:0,builtMs:0,reusedMs:0}};
 counters[kind][built?"built":"reused"]++;
 counters[kind][built?"builtMs":"reusedMs"]+=elapsed;
}
const preparedCliffBacking=createNativeBackingCache();
function cliffMesh(inset: number, backingTiles: readonly Tile[],nativePositions:readonly number[],nativeColours:readonly number[]): THREE.Mesh {
  const started=nativePreparationStart();
  let built=false;
  const backing=preparedCliffBacking(nativePositions,inset,()=>{
  built=true;
  const sample=nativeCliffSampler(nativePositions,nativeColours);
  const points: Vertex[]=[];
  const colours:number[]=[];
  const profile=cliffBackingDepthProfile(inset),abyss=new THREE.Color(ARENA_ABYSS_RGB);
  const boundary=cliffBoundarySegments(FLOOR_TILES,backingTiles);
  const bands=profile.map((level,i)=>{
    const contour=insetCliffBoundary(boundary,level.inset);
    if(i===0||i===profile.length-1)return contour;
    const sections=nativeCliffSection(nativePositions,level.y);
    // Reuse the exact same adjusted coordinates at shared contour joins.
    const adjusted=new Map<string,{x:number;z:number}>();
    const point=(edge:{x:number;z:number},p:{x:number;z:number})=>{
      const key=[edge.x,edge.z,p.x,p.z].join(":");
      const cached=adjusted.get(key);if(cached)return cached;
      const next=nativeBackingPoint(edge,p,sections);adjusted.set(key,next);return next;
    };
    return contour.map((e,j)=>({from:point(boundary[j].from,e.from),to:point(boundary[j].to,e.to)}));
  });
  const append=(point:Vertex,colour:THREE.Color)=>{
    points.push(point);colours.push(colour.r,colour.g,colour.b);
  };
  // Every strip joins the same inset contour on its shared depth plane.
  // The backing narrows under the true rock and never defines its outer lip.
  for(let j=0;j<boundary.length;j++){
    const bandColours=bands.map((band,i)=>{
      const {from,to}=band[j],{y,visibility}=profile[i];
      return [from,to].map(p=>abyss.clone().lerp(gradeStone(new THREE.Color(sample(p.x,p.z,y)),1).multiplyScalar(CLIFF_EXPOSURE*.86),visibility));
    });
    for(let i=0;i<profile.length-1;i++){
      const top=profile[i],bottom=profile[i+1],upper=bands[i][j],lower=bands[i+1][j];
      const a=v(upper.from.x,GROUND_OVERLAY_Y+top.y,upper.from.z),b=v(upper.to.x,GROUND_OVERLAY_Y+top.y,upper.to.z);
      const c=v(lower.to.x,GROUND_OVERLAY_Y+bottom.y,lower.to.z),d=v(lower.from.x,GROUND_OVERLAY_Y+bottom.y,lower.from.z);
      const [ca,cb]=bandColours[i],[cd,cc]=bandColours[i+1];
      append(a,ca);append(b,cb);append(c,cc);append(a,ca);append(c,cc);append(d,cd);
    }
  }
  return {positions:new Float32Array(points.flatMap(p=>[...p])),colours:new Float32Array(colours)};
  });
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.BufferAttribute(backing.positions,3));
  geo.setAttribute("color",new THREE.BufferAttribute(backing.colours,3));
  recordNativePreparation("backing",built,started);
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  mesh.name="ocellus-recessed-cliff-backing";
  return mesh;
}

/** Native rock facets recovered from plane 1 and clipped at build time.
 * No geometry above the floor or outside the surviving quadrant is allowed.
 * Native HSL face colours are shaded into the existing dark abyss; the
 * inset reconstructed cliff is retained behind them for coverage.
 */
// One two-channel, board-aligned distance field serves every stone receiver.
// It is derived from the exact visible rim, including diagonal halves.
const REFLECTION_PADDING=2;
// The two phase masks and board coordinates are invariant between attempts.
let rimReflectionData:ReturnType<typeof rimReflectionPixels>|undefined;
function makeRimReflectionTexture():THREE.DataTexture{
 const data=rimReflectionData??=rimReflectionPixels(BOARD_WIDTH,BOARD_HEIGHT,REFLECTION_PADDING,12,
   voidRimSegments(floorMask(true)),voidRimSegments(floorMask(false)),HOLE_TILES.map(tile=>({x:tile.x+.5,z:tile.y-.5})));
 // Each attempt owns its GPU texture and a separate upload buffer.
 const texture=new THREE.DataTexture(data.pixels.slice(),data.width,data.height,THREE.RGBAFormat);
 texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;
 texture.needsUpdate=true;return texture;
}
type ArenaLightUniforms={
 rimField:{value:THREE.DataTexture};
 environment:{value:THREE.Vector3};
 flamePosition:{value:THREE.Vector3};
 holeReflection:{value:number};
 innerFragment:{value:THREE.Vector4};
 outerFragment:{value:THREE.Vector4};
 explosion:{value:THREE.Vector4};
 playerContact:{value:THREE.Vector3};
};
// MeshBasic r163 applies map and vertex colours before alphamap. Insert
// additive light after both, and append subsequent passes in call order.
function appendArenaLighting(fragmentShader:string,code:string):string{
 const anchor="#include <alphamap_fragment>";
 if(fragmentShader.split(anchor).length!==2)throw Error("Arena lighting shader anchor changed");
 return fragmentShader.replace(anchor,code+"\n"+anchor);
}
function addFragmentLighting(shader:{uniforms:Record<string,THREE.IUniform>;vertexShader:string;fragmentShader:string},lights:ArenaLightUniforms,strength:number){
 shader.uniforms.ocellusInnerFragment=lights.innerFragment;
 shader.uniforms.ocellusOuterFragment=lights.outerFragment;
 shader.uniforms.ocellusExplosion=lights.explosion;
 shader.uniforms.ocellusPlayerContact=lights.playerContact;
 shader.vertexShader="varying vec3 fragmentReceiver;\n"+shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>\nfragmentReceiver=position-vec3(0.,${GROUND_OVERLAY_Y.toFixed(6)},0.);`);
 shader.fragmentShader=`varying vec3 fragmentReceiver;\n uniform vec4 ocellusInnerFragment;\n uniform vec4 ocellusOuterFragment;
 uniform vec4 ocellusExplosion;
 uniform vec3 ocellusPlayerContact;\n float fragmentReflection(vec4 light){\n   if(light.z<=0.)return 0.;\n   float d=length(vec3(fragmentReceiver.xz-light.xy,fragmentReceiver.y*1.5));\n   float falloff=1.-smoothstep(0.,max(light.w,.01),d);\n   return light.z*falloff*falloff;\n }\n `+appendArenaLighting(shader.fragmentShader,`if(ocellusPlayerContact.z>0.&&abs(fragmentReceiver.y)<.12){
   vec2 playerOffset=(fragmentReceiver.xz-ocellusPlayerContact.xy)/vec2(.42,.32);
   float contact=1.-smoothstep(.1,1.,length(playerOffset));
   float contactHeight=1.-smoothstep(.02,.12,abs(fragmentReceiver.y));
   diffuseColor.rgb*=1.-.18*contact*contactHeight*ocellusPlayerContact.z;
 }
 diffuseColor.rgb+=vec3(.014,.070,.064)*(fragmentReflection(ocellusInnerFragment)+fragmentReflection(ocellusOuterFragment))*${strength.toFixed(2)};
 diffuseColor.rgb+=vec3(.037,.008,.063)*fragmentReflection(ocellusExplosion)*${strength.toFixed(2)};`);
}
function addEnvironmentLighting(shader:{uniforms:Record<string,THREE.IUniform>;vertexShader:string;fragmentShader:string},lights:ArenaLightUniforms){
 shader.uniforms.ocellusRimField=lights.rimField;
 shader.uniforms.ocellusEnvironment=lights.environment;
 shader.uniforms.ocellusHoleReflection=lights.holeReflection;
 // addFragmentLighting supplies the identical receiver varying once.
 shader.fragmentShader=`uniform sampler2D ocellusRimField;
 uniform vec3 ocellusEnvironment;
 uniform float ocellusHoleReflection;
 `+appendArenaLighting(shader.fragmentShader,`// Below the native relief fade, the contribution is identically zero.
 if(abs(fragmentReceiver.y)<.8){
   vec2 rimUV=(fragmentReceiver.xz+vec2(${REFLECTION_PADDING.toFixed(1)},${(REFLECTION_PADDING+1).toFixed(1)}))
     /vec2(${(BOARD_WIDTH+2*REFLECTION_PADDING).toFixed(1)},${(BOARD_HEIGHT+2*REFLECTION_PADDING).toFixed(1)});
   vec2 rimMargin=min(rimUV,1.-rimUV);
   float rimInside=smoothstep(0.,.02,min(rimMargin.x,rimMargin.y));
   vec3 rimField=texture2D(ocellusRimField,clamp(rimUV,0.,1.)).rgb;
   float floodReflection=clamp(dot(rimField.rg,ocellusEnvironment.xy),0.,1.);
   float holeLight=rimField.b*ocellusHoleReflection;
   float reflected=(floodReflection+(1.-floodReflection)*holeLight)*rimInside;
   float reliefFade=1.-smoothstep(.02,.8,abs(fragmentReceiver.y));
   diffuseColor.rgb+=vec3(.037,.008,.063)*reflected*reliefFade;
 }
 `);
 addFragmentLighting(shader,lights,1);
}

/** Evaluate native depth at each fragment so large triangles do not create
 * broad linear colour wedges. The reconstructed backing keeps its own fade. */
function nativeRockDepth(shader:{vertexShader:string;fragmentShader:string}){
 shader.vertexShader="varying float nativeRockY;\n"+shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>\n ${nativeRockHeightAssignment(GROUND_OVERLAY_Y)}`);
 shader.fragmentShader="varying float nativeRockY;\n"+appendArenaLighting(shader.fragmentShader,`float rockT=clamp((nativeRockY-(${CLIFF_BOTTOM_Y.toFixed(6)}))/(${(NATIVE_FOUNDATION_TOP_Y-CLIFF_BOTTOM_Y).toFixed(6)}),0.,1.);
 float upperRock=.28+.72*(1.-pow(1.-rockT,2.5));
 float lowerRock=.28*smoothstep(${NATIVE_CLIFF_FADE_END.toFixed(6)},${CLIFF_BOTTOM_Y.toFixed(6)},nativeRockY);
 float rockVisibility=nativeRockY>=${CLIFF_BOTTOM_Y.toFixed(6)}?upperRock:lowerRock;
 if(rockVisibility<=.0001)discard;
 diffuseColor.rgb*=rockVisibility;`);
}

async function loadNativeFoundation(lights:ArenaLightUniforms): Promise<{ mesh: THREE.Mesh; backingTiles: readonly Tile[]; nativeColours:readonly number[]; nativePositions:readonly number[] }> {
  const data = await loadArenaJson("ocellus-native-foundation.json");
  // The shared asset loader has already checked source IDs and all vertices.
  if(!data.backingTiles)throw new Error("Missing native cliff backing footprint");
  const geo=indexedStoneGeometry(data.positions,()=>{
  const points = new Float32Array(data.positions.length);
  const colours = new Float32Array(data.positions.length);
  const colour = new THREE.Color();
  let facetExposure=1;
  for (let i = 0; i < data.positions.length; i += 3) {
    if(i%9===0)facetExposure=cliffFacetExposure(data.positions,i);
    const x = data.positions[i], y = data.positions[i + 1], z = data.positions[i + 2];
    if (![x,y,z].every(Number.isFinite) || y > NATIVE_FOUNDATION_TOP_Y || y < NATIVE_FOUNDATION_MIN_Y) throw new Error("Native rock exceeds visual depth");
    points[i] = x; points[i + 1] = GROUND_OVERLAY_Y + y; points[i + 2] = z;
    const rgb = data.vertexColors[i / 3];
    if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) throw new Error("Invalid lit native vertex colour");
    colour.setHex(rgb);
    gradeStone(colour,1).multiplyScalar(CLIFF_EXPOSURE*facetExposure);
    colours.set([colour.r, colour.g, colour.b], i);
  }
  return indexNativeStone(points,colours,cliffLipDistances(data.positions));
  });
  // The recovered cache model preserves its original triangle winding.
  // Cull backfaces as on the original model; never expose internal rock faces.
  const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.FrontSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
  material.onBeforeCompile=shader=>{
    shader.uniforms.lipColour={value:new THREE.Color(0x805281)};
    shader.vertexShader="attribute vec3 lipDistance;\nvarying vec3 vLipDistance;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nvLipDistance=lipDistance;");
    shader.fragmentShader="varying vec3 vLipDistance;\nuniform vec3 lipColour;\n"+shader.fragmentShader.replace(
      "#include <color_fragment>",`#include <color_fragment>
      float distanceToLip=min(vLipDistance.x,min(vLipDistance.y,vLipDistance.z));
      float softness=clamp(fwidth(distanceToLip)*0.5,0.005,0.025);
      float lip=1.0-smoothstep(0.035-softness,0.035+softness,distanceToLip);
      diffuseColor.rgb=mix(diffuseColor.rgb,lipColour,0.53*lip);`);
    addEnvironmentLighting(shader,lights);
    nativeRockDepth(shader);
  };
  material.customProgramCacheKey=()=>"ocellus-native-foundation-depth-v9";
  const mesh = new THREE.Mesh(geo,material);
  mesh.name = "ocellus-native-rock-foundation";
  return { mesh, backingTiles: data.backingTiles, nativeColours:data.vertexColors,nativePositions:data.positions };
}

/** Original clipped curb faces. Heights are in the same cache coordinate
 * system as the native playable floor, so their shared edge remains aligned.
 */
async function loadNativeCurb(lighting: THREE.Texture,lights:ArenaLightUniforms): Promise<THREE.Mesh> {
  const data = await loadArenaJson("ocellus-native-curb.json");
  // Validated before caching; each arena owns its own GPU buffers.
  const geo=indexedStoneGeometry(data.positions,()=>{
  const points = new Float32Array(data.positions.length);
  const colours = new Float32Array(data.positions.length);
  const colour = new THREE.Color();
  for (let i = 0; i < data.positions.length; i += 3) {
    const x=data.positions[i], y=data.positions[i+1], z=data.positions[i+2];
    if (![x,y,z].every(Number.isFinite) || y < -1/128-1e-6 || y > NATIVE_SCENERY_MAX_Y+1e-6) throw new Error("Native curb outside recovered height band");
    points[i]=x; points[i+1]=GROUND_OVERLAY_Y+y; points[i+2]=z;
    const rgb = data.vertexColors[i / 3];
    if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) throw new Error("Invalid lit native vertex colour");
    colour.setHex(rgb);
    // The stone-to-trunk transition crosses the extractor's .75-tile split.
    // Fade through it so neighbouring vertices share the same exposure.
    const stoneWeight=1-THREE.MathUtils.smoothstep(y,.45,1.65);
    gradeStone(colour,stoneWeight).multiplyScalar(1+(STONE_EXPOSURE-1)*stoneWeight);
    colours.set([colour.r,colour.g,colour.b],i);
  }
  return indexNativeStone(points,colours);
  });
  const mesh = new THREE.Mesh(geo, stoneLightingMaterial(lighting,lights));
  mesh.name="ocellus-native-curb";
  return mesh;
}

/** Preserve every shader attribute, including the foundation's per-face
 * shelf distances. Keep separate per-attempt GPU buffer ownership. */
const preparedNativeStone=createNativeStoneCache();
function indexedStoneGeometry(source:readonly number[],prepare:()=>ReturnType<typeof indexNativeStone>):THREE.BufferGeometry{
 const started=nativePreparationStart();
 let built=false;
 const indexed=preparedNativeStone(source,()=>{built=true;return prepare();}),geo=new THREE.BufferGeometry();
 geo.setAttribute("position",new THREE.BufferAttribute(indexed.positions,3));
 geo.setAttribute("color",new THREE.BufferAttribute(indexed.colours,3));
 if(indexed.lipDistances)geo.setAttribute("lipDistance",new THREE.BufferAttribute(indexed.lipDistances,3));
 geo.setIndex(new THREE.BufferAttribute(indexed.indices,1));
 recordNativePreparation("stone",built,started);
 return geo;
}

/** Apply the same world-space lighting to the native floor and its raised
 * fragments. Project low receivers back along the shadow ray, then fade the
 * ground mask away on vertical scenery. The flame falloff runs per pixel so
 * its shape is independent of the size of the original cache triangles. */
function stoneLightingMaterial(lighting: THREE.Texture,lights:ArenaLightUniforms): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({vertexColors:true, side:THREE.FrontSide});
  material.onBeforeCompile = shader => {
    shader.uniforms.stoneShadow = {value:lighting};
    shader.uniforms.flamePosition = lights.flamePosition;
    // addEnvironmentLighting declares the shared receiver varying. Its
    // world-relative coordinate is identical to the previous stonePosition.
    shader.fragmentShader = `uniform sampler2D stoneShadow;
      uniform vec3 flamePosition;
      ` + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float h = max(fragmentReceiver.y, 0.);
      vec2 shadowUv = (fragmentReceiver.xz + vec2(${SHADOW_PADDING_TILES.toFixed(1)}, ${(1+SHADOW_PADDING_TILES).toFixed(1)}) - h * vec2(${SHADOW_RAY_X}, ${SHADOW_RAY_Z}))
        / vec2(${(BOARD_WIDTH+2*SHADOW_PADDING_TILES).toFixed(1)}, ${(BOARD_HEIGHT+2*SHADOW_PADDING_TILES).toFixed(1)});
      // The directional ray and vertical contact projection are independent.
      // Compose the two original canvas tints in sRGB, then decode to linear.
      vec2 contactUv = (fragmentReceiver.xz + vec2(${SHADOW_PADDING_TILES.toFixed(1)}, ${(1+SHADOW_PADDING_TILES).toFixed(1)}))
        / vec2(${(BOARD_WIDTH+2*SHADOW_PADDING_TILES).toFixed(1)}, ${(BOARD_HEIGHT+2*SHADOW_PADDING_TILES).toFixed(1)});
      vec2 margin = min(shadowUv, 1. - shadowUv);
      vec2 contactMargin = min(contactUv, 1. - contactUv);
      float inside = smoothstep(0., .015, min(margin.x, margin.y));
      float contactInside = smoothstep(0., .015, min(contactMargin.x, contactMargin.y));
      vec3 directionalShade = mix(vec3(1.),texture2D(stoneShadow, clamp(shadowUv, 0., 1.)).rgb,inside);
      float contactCoverage = texture2D(stoneShadow, clamp(contactUv, 0., 1.)).a * contactInside;
      vec3 shadeSrgb = mix(directionalShade,vec3(48.,45.,41.)/255.,contactCoverage);
      vec3 shade = mix(pow((shadeSrgb + .055)/1.055,vec3(2.4)),shadeSrgb/12.92,vec3(lessThanEqual(shadeSrgb,vec3(.04045))));
      float receive = 1. - smoothstep(.05, .75, h);
      diffuseColor.rgb *= mix(vec3(1.), shade, receive);
      // Ground bounce remains broad and low; raised receivers follow
      // the native animated flame. Transition smoothly across the curb.
      float flameHeight = mix(.65, flamePosition.y, smoothstep(.45, 1.4, h));
      vec3 toFlame = vec3(fragmentReceiver.xz - flamePosition.xz, (h - flameHeight) * .8);
      float warmth = 1. - smoothstep(.25, 2.15, length(toFlame));
      diffuseColor.rgb += vec3(.051, .020, .003) * warmth * warmth;`);
    addEnvironmentLighting(shader,lights);
    shader.fragmentShader=shader.fragmentShader.replace("warmth * warmth;","warmth * warmth * ocellusEnvironment.z;");
  };
  material.customProgramCacheKey=()=>"ocellus-stone-lighting-v8";
  return material;
}

/** Draw original face boundaries and Gouraud colours at all zoom levels.
 * Every playable tile is independently validated for exact unit area.
 * The decoded baked floor remains a hidden fallback, not a coplanar draw. */
async function loadNativeFlatFloor(lighting: THREE.Texture,lights:ArenaLightUniforms):Promise<THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>>{
 const data=await loadArenaJson("ocellus-native-flat-floor.json");
 const geo=indexedStoneGeometry(data.positions,()=>{
 const points=new Float32Array(data.positions),colours=new Float32Array(data.positions.length);
 const colour=new THREE.Color();
 for(let i=0;i<points.length;i+=3){
  points[i+1]+=GROUND_OVERLAY_Y;
  gradeStone(colour.setHex(data.vertexColors[i/3]),1).multiplyScalar(STONE_EXPOSURE);colours.set([colour.r,colour.g,colour.b],i);
 }
 return indexNativeStone(points,colours);
 });
 const material=stoneLightingMaterial(lighting,lights);
 const mesh=new THREE.Mesh(geo,material);mesh.name="ocellus-native-flat-floor";return mesh;
}

function floorMask(inner: boolean): readonly Tile[] {
  return FLOOR_TILES.filter((at) => inNearSquare(at) === inner);
}

function voidGeometry(tiles: readonly Tile[]): THREE.BufferGeometry {
  const positions: Vertex[] = [];
  const uv: [number, number][] = [];
  // The original map square 16472 keeps northwest floor halves on type-9
  // diagonal walls; a plain tile mask otherwise leaves visible triangular gaps.
  for (const triangle of voidSurfaceTriangles(tiles)) {
    for (const point of triangle) {
      positions.push(v(point.x, SURFACE, point.z));
      uv.push(nativeVoidUv(point));
    }
  }
  return geometry(positions, undefined, uv);
}

function rimGeometry(tiles: readonly Tile[]): THREE.BufferGeometry {
  const {positions,alphas}=voidRimVertices(tiles,EDGE,VOID_RIM_DEPTH,.085);
  const colour=new THREE.Color(RIM),rgba=new Float32Array(alphas.length*4);
  for(let i=0;i<alphas.length;i++)rgba.set([colour.r,colour.g,colour.b,alphas[i]],i*4);
  const result=new THREE.BufferGeometry();
  result.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  result.setAttribute("color",new THREE.BufferAttribute(rgba,4));
  return result;
}

function makeVoidLayer(tiles: readonly Tile[], stars: THREE.Texture,lights:ArenaLightUniforms): THREE.Group {
  const group = new THREE.Group();
  const surface=new THREE.Mesh(voidGeometry(tiles), new THREE.MeshBasicMaterial({
    map: stars, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  surface.material.onBeforeCompile=shader=>addFragmentLighting(shader,lights,.65);
  surface.material.customProgramCacheKey=()=>"ocellus-flood-fragment-light-v6";
  surface.name="ocellus-void-surface";
  const rim=new THREE.Mesh(rimGeometry(tiles), new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true,
    blending: THREE.NormalBlending, depthWrite: false, forceSinglePass:true,
  }));
  rim.name="ocellus-void-rim";
  group.add(surface,rim);
  return group;
}

// A shared falloff keeps contact shading and reflected spell light soft
// without adding a dynamic light or changing the cache model materials.
function contactTexture(): THREE.CanvasTexture {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext("2d")!;
  const ramp=ctx.createRadialGradient(32,32,0,32,32,32);
  ramp.addColorStop(0,"white");
  ramp.addColorStop(.48,"rgba(255,255,255,.75)");
  ramp.addColorStop(1,"rgba(255,255,255,0)");
  ctx.fillStyle=ramp;
  ctx.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(canvas);
}

class ArenaModel implements Model {
  private readonly root = new THREE.Group();
  private readonly backdropCut={value:new THREE.Vector2(6.5,5.5)};
  private readonly inner: THREE.Group;
  private readonly outer: THREE.Group;
  private readonly texture: THREE.Texture;
  private readonly textureReady: Promise<void>;
  private readonly backdropReady: Promise<void>;
  private readonly foundationReady: Promise<void>;
  private readonly curbReady: Promise<void>;
  private readonly floorTexture: THREE.Texture;
  private readonly floorReady: Promise<void>;
  private readonly flatFloorReady:Promise<void>;
  private lighting?: THREE.Texture;
  private readonly lights:ArenaLightUniforms={rimField:{value:makeRimReflectionTexture()},environment:{value:new THREE.Vector3(0,0,1)},
    flamePosition:{value:new THREE.Vector3(initialFlameAnchor.x,initialFlameAnchor.y,initialFlameAnchor.z)},
    holeReflection:{value:holeReflectionStrength("lead-in")},
    innerFragment:{value:new THREE.Vector4(0,0,0,1)},outerFragment:{value:new THREE.Vector4(0,0,0,1)},
    explosion:{value:new THREE.Vector4(0,0,0,1)},playerContact:{value:new THREE.Vector3(0,0,0)}};
  private readonly contactMap=contactTexture();
  private readonly flameGlow=new THREE.Sprite(new THREE.SpriteMaterial({
    map:this.contactMap,color:0xffa535,transparent:true,opacity:.18,
    blending:THREE.AdditiveBlending,depthWrite:false,
  }));
  private readonly bossShadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({ map:this.contactMap, color:0x160f20, transparent:true, opacity:.46, depthWrite:false }));
  private destroyed = false;

  constructor(private readonly read: () => OcellusView,private readonly playerPosition:()=>Tile|undefined,private readonly readTick:()=>number,private readonly readSceneryTick:()=>number,private readonly readFlameAnchor:(progress:number)=>CenserPoint) {
    // The ground uses the native texture 215 star positions with the
    // measured flood palette; model textures 215 remain unmodified.
    // A loader promise prevents silently displaying a placeholder.
    this.texture = new THREE.Texture();
    this.texture.flipY = false;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.wrapT = THREE.RepeatWrapping;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    // r163 requires LinearFilter magnification for anisotropic sampling.
    // This slightly softens close-up texels but reduces grazing-angle shimmer.
    // Sharp native star clusters rather than softened grey dots.
    // Nearest magnification intentionally disables r163 anisotropy on this
    // map; mipmap-linear minification still limits distant shimmering.
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestMipmapLinearFilter;
    this.texture.anisotropy = 1;
    this.floorTexture = new THREE.Texture();
    this.floorTexture.flipY = false;
    this.floorTexture.colorSpace = THREE.SRGBColorSpace;
    this.floorTexture.magFilter = THREE.LinearFilter;
    // r163 only applies anisotropy with linear magnification. Preserve
    // nearest texels within each mip level for the original stone facets.
    this.floorTexture.minFilter = THREE.NearestMipmapLinearFilter;
    this.floorTexture.anisotropy = 4;
    this.floorTexture.generateMipmaps = true;
    // Each attempt owns its GPU textures; the decoded CPU-side images
    // are shared. A late load cannot resurrect a destroyed GPU texture.
    this.textureReady = loadArenaImage("ocellus-flood.png").then(image=>{
      if (!this.destroyed) { this.texture.image=image; this.texture.mipmaps=[...starfieldLevels(image)]; this.texture.generateMipmaps=false; this.texture.needsUpdate=true; }
    });
    this.floorReady = loadArenaImage("ocellus-native-floor-sampling.png").then(image=>{
      if (!this.destroyed) { this.floorTexture.image=image; this.floorTexture.needsUpdate=true; }
    });
    this.inner = makeVoidLayer(floorMask(true), this.texture,this.lights);
    this.outer = makeVoidLayer(floorMask(false), this.texture,this.lights);
    this.bossShadow.name="ocellus-boss-contact-shadow";
    this.bossShadow.rotation.x=-Math.PI/2;
    this.bossShadow.scale.set(1.18,.83,1);
    this.bossShadow.position.set(BOSS_ANCHOR.x+1.5,NATIVE_FLOOR_Y+.002,BOSS_ANCHOR.y-1.5);
    const glowAnchor=initialFlameAnchor;
    this.flameGlow.name="ocellus-native-censer-glow";
    this.flameGlow.position.set(glowAnchor.x,GROUND_OVERLAY_Y+glowAnchor.y,glowAnchor.z);
    this.root.add(this.bossShadow,this.flameGlow);
    this.root.name="ocellus-arena";
    // The shader-only maps are not exposed as material.map. Publish their
    // attempt-owned references to the SDK preloader, never global storage.
    this.root.userData.ocellusWarmTextures=[this.lights.rimField.value];
    // Local browser diagnostics can isolate stone illumination without
    // changing animation, the sprite, or the actual gameplay state.
    if(window.location.hostname==="127.0.0.1"&&window.location.search==="?ocellus-ci=1"){
      this.root.userData.ocellusFlameIntensity=this.lights.environment.value;
      this.root.userData.ocellusBackdropCut=this.backdropCut.value;
    }
    this.inner.name="ocellus-inner-void";
    this.outer.name="ocellus-outer-void";
    this.inner.visible=false;
    this.outer.visible=false;
    // The viewport supplies one uniform scene background, not a finite plane.
    const bakedFloor=stoneFloorMesh(this.floorTexture);
    this.root.add(bakedFloor, this.inner, this.outer);
    const lightingReady=loadArenaShadowPositions(new URL("osrs-assets/ocellus-native-censer-shadow.json",document.baseURI).href).then(positions=>{
      if(!this.destroyed){
        this.lighting=floorLighting(positions);
        this.root.userData.ocellusWarmTextures.push(this.lighting);
      }
      return this.lighting;
    });
    this.flatFloorReady=lightingReady.then(async lighting=>{
      if(!lighting)return;
      const mesh=await loadNativeFlatFloor(lighting,this.lights);
      if(this.destroyed){mesh.geometry.dispose();mesh.material.dispose();return;}
      this.root.add(mesh);
      bakedFloor.visible=false;
    });
    this.curbReady=lightingReady.then(async lighting=>{
      if(!lighting)return;
      const mesh=await loadNativeCurb(lighting,this.lights);
      if(this.destroyed){mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();return;}
      this.root.add(mesh);
    });
    this.backdropReady=loadBackdrop(new URL("osrs-assets/ocellus-native-backdrop.json",document.baseURI).href).then(data=>{
      if(this.destroyed)return;
      const geometry=indexedStoneGeometry(data.positions,()=>{
      const colours=new Float32Array(data.positions.length),colour=new THREE.Color();
      let facadeExposure=1;
      data.vertexColors.forEach((rgb,i)=>{
        const index=i*3;
        if(i%3===0)facadeExposure=cliffFacetExposure(data.positions,index);
        gradeStone(colour.setHex(rgb),.65).multiplyScalar(facadeExposure).toArray(colours,index);
      });
      return indexNativeStone(new Float32Array(data.positions),colours);
      });
      const material=new THREE.MeshBasicMaterial({vertexColors:true});
      // Cut away the near wall on a reversed orbit. A wall behind the
      // player keeps its normal depth buffer and occludes its own back faces.
      material.onBeforeCompile=shader=>{
        shader.uniforms.ocellusBackdropCut=this.backdropCut;
        shader.vertexShader="varying vec2 backdropPosition;\nvarying float wallHeight;\n"+shader.vertexShader.replace(
          "#include <begin_vertex>","#include <begin_vertex>\nbackdropPosition=position.xz;\nwallHeight=position.y;");
        shader.fragmentShader="uniform vec2 ocellusBackdropCut;\nvarying vec2 backdropPosition;\nvarying float wallHeight;\n"+shader.fragmentShader.replace(
          "#include <color_fragment>",`#include <color_fragment>
          vec2 cameraBack=vec2(viewMatrix[0][2],viewMatrix[2][2]);
          // Fade the last few world tiles on the far side of the cut.
          // Normalising the bearing keeps the width stable as pitch changes.
          float depth=dot(backdropPosition-ocellusBackdropCut,cameraBack)/max(length(cameraBack),0.001);
          if(depth>=0.) discard;
          float radialFade=.91-.59*smoothstep(17.,33.,length(backdropPosition-vec2(6.5,5.5)));
          float lowerFade=.24+.76*smoothstep(-13.,-3.,wallHeight);
          diffuseColor.rgb *= radialFade*lowerFade*smoothstep(0.,4.5,-depth);`);
      };
      material.customProgramCacheKey=()=>"ocellus-native-backdrop-player-cut-v1";
      const mesh=new THREE.Mesh(geometry,material);
      mesh.position.y=GROUND_OVERLAY_Y;
      mesh.name="ocellus-native-backdrop";
      this.root.add(mesh);
    });
    // Keep the recovered exterior objects in the cache audit assets only.
    // Matched production captures showed an unverified staircase/rock
    // projection intruding beside the surviving Phase 4 quadrant.
    this.foundationReady = loadNativeFoundation(this.lights).then(({ mesh, backingTiles, nativeColours,nativePositions }) => {
      if (this.destroyed) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); return; }
      this.root.add(cliffMesh(0.20, backingTiles,nativePositions,nativeColours), mesh);
    });
  }

  draw(scene: THREE.Scene, _delta: number, progress: number, _location: Location3,
    _angle: number, _pitch: number, visible: boolean): void {
    if(this.destroyed)return;
    if (this.root.parent !== scene) scene.add(this.root);
    const state = this.read();
    this.root.visible = visible;
    const visualTick=this.readTick();
    const deathAge=visualTick-state.frame.tick+Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0));
    const shadowStrength=state.bossHp>0?1:state.result?0:bossDeathShadow(deathAge,OCELLUS_DEATH_CYCLES);
    this.bossShadow.visible = shadowStrength>0 && bossVisibleAt(state.frame);
    const lift=bossShadowLift(state.frame.stage,state.frame.offset,state.bossHp>0?progress:0);
    this.bossShadow.position.y=state.frame.stage==="inner-void"?EDGE+.0005:NATIVE_FLOOR_Y+.002;
    this.bossShadow.material.opacity=(.46-.29*lift)*shadowStrength;
    this.bossShadow.scale.set(1.18+.28*lift,.83+.22*lift,1);
    const light=environmentLightAt(state.frame.stage,visualTick,progress);
    const sceneryTick=this.readSceneryTick();
    const flame=environmentLightAt("lead-in",sceneryTick,progress).flame;
    this.lights.environment.value.set(light.inner,light.outer,flame);
    this.lights.holeReflection.value=holeReflectionStrength(state.frame.stage);
    const player=this.playerPosition();
    this.backdropCut.value.set(...backdropCutOrigin(player));
    this.lights.playerContact.value.set(...playerContactPosition(player,state.playerHp));
    const updateFragment=(layer:EffectLayer,target:THREE.Vector4)=>{
      const cue=effectCue(state,layer)??orbDepartureCue(state,layer);
      const playback=cue?nativeEffectPlaybackAt(cue,visualTick,progress):null;
      if(!cue||!playback||playback.finished){target.set(0,0,0,1);return;}
      const [intensity,radius]=fragmentLight(cue.spotAnim,playback.elapsed,cue.durationCycles);
      target.set(cue.tile.x+.5,cue.tile.y-.5,intensity,radius);
    };
    updateFragment("inner-orb",this.lights.innerFragment.value);
    updateFragment("outer-orb",this.lights.outerFragment.value);
    const explosion=effectCue(state,"explosion");
    const impact=explosion?nativeEffectPlaybackAt(explosion,visualTick,progress):null;
    const [impactStrength,impactRadius]=impact&&!impact.finished?explosionReflection(impact.elapsed):[0,1];
    const reflection=this.lights.explosion.value;
    if(explosion&&impactStrength>0)reflection.set(explosion.tile.x+.5,explosion.tile.y-.5,impactStrength,impactRadius);
    else reflection.set(0,0,0,1);
    if(explosion&&impact&&window.location.hostname==="127.0.0.1"&&window.location.search==="?ocellus-ci=1"){
      const w=window as Window&{__ocellusExplosionLightSamples?:Array<{tick:number;startedAt:number;age:number;tile:Tile;light:number[]}>};
      const samples=w.__ocellusExplosionLightSamples??=[];
      if(samples.length<4000)samples.push({tick:visualTick,startedAt:explosion.startedAt,age:impact.elapsed,tile:explosion.tile,light:reflection.toArray()});
    }
    const flameAnchor=this.readFlameAnchor(progress);
    this.lights.flamePosition.value.set(flameAnchor.x,flameAnchor.y,flameAnchor.z);
    this.flameGlow.position.set(flameAnchor.x,GROUND_OVERLAY_Y+flameAnchor.y,flameAnchor.z);
    this.flameGlow.scale.setScalar(flameGlowScale(sceneryTick,progress));
    this.flameGlow.material.opacity=.18*flame;
    const innerRim=this.inner.children[1] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
    const outerRim=this.outer.children[1] as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
    innerRim.material.opacity=light.inner;outerRim.material.opacity=light.outer;
    // Native 4339 contains its own late purple glow and impact.
    // Do not add a full-bright artificial floor cue at the mark onset.
    this.inner.visible = state.frame.stage === "inner-void";
    this.outer.visible = state.frame.stage === "outer-void";

  }

  /** The SDK compiles the whole detached root, including hidden flood layers. */
  sceneRoot(): THREE.Object3D { return this.root; }
  getWorldPosition(): THREE.Vector3 { return this.root.getWorldPosition(new THREE.Vector3()); }
  async preload(): Promise<void> {
    await Promise.all([this.textureReady, this.foundationReady, this.backdropReady, this.floorReady, this.curbReady,this.flatFloorReady]);
  }
  destroy(scene: THREE.Scene): void {
    if(this.destroyed)return;
    this.destroyed = true;
    if (this.root.parent === scene) scene.remove(this.root);
    this.root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      const material = node.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material.dispose();
    });
    this.root.clear();
    delete this.root.userData.ocellusWarmTextures;
    this.texture.dispose();
    this.floorTexture.dispose();
    this.lighting?.dispose();
    this.lights.rimField.value.dispose();
    this.flameGlow.material.dispose();
    this.contactMap.dispose();
  }
}

export class OcellusArena extends Entity {
  constructor(region: Region, private readonly read: () => OcellusView,private readonly playerPosition:()=>Tile|undefined=()=>undefined,
    private readonly readTick:()=>number=()=>read().frame.tick,
    private readonly readSceneryTick:()=>number=readTick,
    private readonly readFlameAnchor:(progress:number)=>CenserPoint=()=>censerGlowAnchor(OCELLUS_CENSER_FIXTURES[1])) {
    super(region, { x: 0, y: 0 });
  }
  override get collisionType(): CollisionType { return CollisionType.NONE; }
  override get lineOfSight(): LineOfSightMask { return LineOfSightMask.NONE; }
  override get drawOutline(): boolean { return false; }
  override draw(): void { /* Three.js scenery only: prevent a blue 2D entity tile. */ }
  override create3dModel(): Model { return new ArenaModel(this.read,this.playerPosition,this.readTick,this.readSceneryTick,this.readFlameAnchor); }
}

/** Original static-map scenery at the censer tile. No mechanics/collision. */
export class OcellusNativeFixture extends Entity {
  private nativeModel?:CacheRenderInstancedModel & {ocellusCenserAnchorAt?:(age:number)=>CenserPoint|undefined};
  glowAnchor(progress:number):CenserPoint {
    const centre=this.nativeModel?.ocellusCenserAnchorAt?.(nativeSceneryAge(this.readSceneryTick(),progress));
    return censerGlowAnchor(this.fixture,centre);
  }
  constructor(region: Region, private readonly fixture: NativeFixture,private readonly readSceneryTick:()=>number=()=>0) {
    super(region, { ...fixture.tile });
  }
  override get collisionType(): CollisionType { return CollisionType.NONE; }
  override get lineOfSight(): LineOfSightMask { return LineOfSightMask.NONE; }
  override get drawOutline(): boolean { return false; }
  override get animationIndex(): number { return this.fixture.animation; }
  override draw(): void { /* Native 3D scenery only. */ }
  override getPerceivedLocation(): Location3 {
    return { ...this.location, z: fixtureHeight(this.fixture) };
  }
  override getPerceivedRotation(): number { return fixtureRotation(this.fixture); }
  override create3dModel(): Model {
    const reference=CacheRenderReferences.model(this.fixture.modelId);
    if(this.fixture.animation<0)return CacheRenderInstancedModel.forRenderable(this,reference);
    const options={onSpotAnimComplete:()=>{},ocellusSceneryAge:(progress:number)=>nativeSceneryAge(this.readSceneryTick(),progress)};
    return this.nativeModel=CacheRenderInstancedModel.forRenderable(this,reference,options);
  }
}

export class OcellusFloorHole extends Entity {
  constructor(region: Region, at: Tile, private readonly stage: () => string,private readonly readTick:()=>number=()=>0) {
    super(region, at);
  }
  override get collisionType(): CollisionType { return CollisionType.NONE; }
  override get lineOfSight(): LineOfSightMask { return LineOfSightMask.NONE; }
  override get drawOutline(): boolean { return false; }
  override get animationIndex(): number { return 14891; }
  override visible(): boolean { return this.stage() !== "outer-void"; }
  override draw(): void { /* FloorTile paints the 2D hole below. */ }
  override create3dModel(): Model {
    // The existing native model/sequence remain unchanged. Supply a logical
    // age even when the outer flood hides this actor for several ticks.
    const options={onSpotAnimComplete:()=>{},ocellusSceneryAge:(progress:number)=>nativeSceneryAge(this.readTick(),progress)};
    return CacheRenderInstancedModel.forRenderable(this, CacheRenderReferences.model(62508),options);
  }
}
