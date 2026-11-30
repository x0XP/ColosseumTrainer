import type { Tile } from "./Phase4Rules";

/** Region 16472, plane 1, local (40,32); decoded from cache 2746.
 * Map objects 62894 and 62895 occupy the censer tile. Their cache object
 * transforms are preserved separately from raw model geometry.
 * These are the low stand and animated flame visible behind the boss.
 */
export type NativeFixture = Readonly<{
  objectId: number;
  modelId: number;
  shape: number;
  orientation: number;
  tile: Tile;
  offsetHeight: number;
  animation: number;
}>;

export const OCELLUS_CENSER_FIXTURES = [
  { objectId: 62894, modelId: 62357, shape: 22, orientation: 3, tile: { x: 8, y: 8 }, offsetHeight: -64, animation: -1 },
  { objectId: 62895, modelId: 62739, shape: 10, orientation: 1, tile: { x: 8, y: 8 }, offsetHeight: -64, animation: 10772 },
] as const satisfies readonly NativeFixture[];

/** Cache model vertices have downward Y; SDK world Z is upwards in tiles. */
export function fixtureHeight(fixture: NativeFixture): number {
  return -fixture.offsetHeight / 128;
}

/** Raw SDK models receive an additional +PI/2 basis rotation in the
 * instancer. Cancel it, then apply the cache orientation in reflected
 * X/-Z coordinates (ObjectDefinition.getModel's quarter-turn).
 */
export function fixtureRotation(fixture: NativeFixture): number {
  return -(fixture.orientation + 1) * Math.PI / 2;
}

/** Map model loops and their glow use the same native cycle time, not
 * wall-clock delta. Invalid frame input cannot poison a persistent pool. */
export function nativeSceneryAge(tick:number,progress:number):number{
 const whole=Number.isFinite(tick)?Math.max(0,tick):0;
 const phase=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0;
 return (whole+phase)*.6;
}

/** Cache 2746, model 62739, upper flame bind-pose vertices (Y > 1.8):
 * bounds Y 1.921875..2.484375. Use their bounding-box centre, not the
 * bowl or lower translucent flame base. Transform into the SDK basis.
 * This anchors the presentation glow; the native animated model is intact. */
export const NATIVE_CENSER_FLAME_CENTRE={x:0,y:2.203125,z:-.0078125} as const;
export type CenserPoint=Readonly<{x:number;y:number;z:number}>;
export function censerGlowAnchor(fixture:NativeFixture,centre:CenserPoint=NATIVE_CENSER_FLAME_CENTRE){
 const rotation=fixtureRotation(fixture)+Math.PI/2;
 const {x,y,z}=centre;
 return {x:fixture.tile.x+.5+x*Math.cos(rotation)+z*Math.sin(rotation),
  y:fixtureHeight(fixture)+y,
  z:fixture.tile.y-.5-x*Math.sin(rotation)+z*Math.cos(rotation)};
}

/** Project the original stand's local triangle stream into the same
 * world-relative coordinates as the recovered native curb. */
export function censerStandShadowPositions(positions:readonly number[]):number[]{
 if(positions.length%9!==0||!positions.every(Number.isFinite))throw Error("Invalid censer shadow triangles");
 const fixture=OCELLUS_CENSER_FIXTURES[0],rotation=fixtureRotation(fixture)+Math.PI/2;
 const c=Math.cos(rotation),s=Math.sin(rotation),height=fixtureHeight(fixture),result:number[]=[];
 for(let i=0;i<positions.length;i+=3){
  const x=positions[i],y=positions[i+1],z=positions[i+2];
  result.push(fixture.tile.x+.5+x*c+z*s,height+y,fixture.tile.y-.5-x*s+z*c);
 }
 return result;
}
