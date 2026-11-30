import { OCELLUS_CENSER_FIXTURES, fixtureHeight, fixtureRotation } from "../OcellusNativeScenery";
import { PLATFORM_ROWS, inPlatform } from "../Phase4Rules";
import { OCELLUS_ASSETS } from "../Assets";

describe("native region 16472 censer fixtures", () => {
  test("both native objects are placed at the original non-walkable censer tile", () => {
    expect(OCELLUS_CENSER_FIXTURES.map(f=>[f.objectId,f.modelId,f.shape,f.orientation,f.animation])).toEqual([
      [62894,62357,22,3,-1],[62895,62739,10,1,10772],
    ]);
    for (const fixture of OCELLUS_CENSER_FIXTURES) {
      expect(fixture.tile).toEqual({x:8,y:8});
      expect(PLATFORM_ROWS[fixture.tile.y][fixture.tile.x]).toBe("b");
      expect(inPlatform(fixture.tile)).toBe(false);
      expect(fixtureHeight(fixture)).toBe(0.5);
    }
  });
  test("raw model orientation compensates the SDK basis rotation",()=>{
    for (const fixture of OCELLUS_CENSER_FIXTURES) {
      expect(fixtureRotation(fixture)+Math.PI/2).toBeCloseTo(-fixture.orientation*Math.PI/2);
    }
  });
  test("both native model assets and the map-defined animation are included",()=>{
    expect(OCELLUS_ASSETS.models.ocellusCenserFixture.id).toBe(62357);
    expect(OCELLUS_ASSETS.models.ocellusCenserAnimatedFixture).toEqual({id:62739,animations:{idle:10772}});
  });
});

import {nativeSceneryAge} from "../OcellusNativeScenery";
test("native animated fixtures and holes use a continuous clamped scene age",()=>{
 expect(nativeSceneryAge(0,0)).toBe(0);
 expect(nativeSceneryAge(5,1)).toBe(nativeSceneryAge(6,0));
 expect(nativeSceneryAge(6,.5)).toBeCloseTo(3.9);
 expect(nativeSceneryAge(6,2)).toBeCloseTo(4.2);
 expect(nativeSceneryAge(6,-2)).toBeCloseTo(3.6);
 expect(nativeSceneryAge(6,NaN)).toBeCloseTo(3.6);
 expect(nativeSceneryAge(NaN,0)).toBe(0);
 expect(nativeSceneryAge(-3,0)).toBe(0);
});

import {censerGlowAnchor} from "../OcellusNativeScenery";
test("censer glow centres on the recovered upper flame in the map orientation",()=>{
 const a=censerGlowAnchor(OCELLUS_CENSER_FIXTURES[1]);
 expect(a.x).toBeCloseTo(8.5078125);
 expect(a.y).toBeCloseTo(2.703125);
 expect(a.z).toBeCloseTo(7.5);
 const rotated=censerGlowAnchor({...OCELLUS_CENSER_FIXTURES[1],orientation:3});
 expect(rotated.x).toBeCloseTo(8.4921875);
 expect(rotated.y).toBeCloseTo(a.y);
 expect(rotated.z).toBeCloseTo(a.z);
});

test("censer glow uses the posed local centre without changing the original fixture",()=>{
 const fixture=OCELLUS_CENSER_FIXTURES[1];
 const p=censerGlowAnchor(fixture,{x:.125,y:1.75,z:-.0625});
 expect(p.x).toBeCloseTo(8.5625);
 expect(p.y).toBeCloseTo(2.25);
 expect(p.z).toBeCloseTo(7.625);
 expect(fixture.tile).toEqual({x:8,y:8});
});

import {censerStandShadowPositions} from "../OcellusNativeScenery";
test("native stand shadow uses the original fixture position, height and orientation",()=>{
 const p=censerStandShadowPositions([0,0,0,1,.5,0,0,1,1]);
 const expected=[8.5,.5,7.5,8.5,1,6.5,9.5,1.5,7.5];
 p.forEach((v,i)=>expect(v).toBeCloseTo(expected[i]));
 expect(()=>censerStandShadowPositions([1,2,3])).toThrow("Invalid censer shadow triangles");
});
