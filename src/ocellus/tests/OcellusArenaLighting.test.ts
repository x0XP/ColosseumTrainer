import {bossShadowLift,flameGlowScale,shadowProjection,SHADOW_PADDING_TILES} from "../OcellusArenaLighting";

test("shadow follows the two-tick rise and one-tick native landing",()=>{
 expect(bossShadowLift("inner-void",0,0)).toBe(0);
 expect(bossShadowLift("inner-void",1,0)).toBe(.5);
 expect(bossShadowLift("inner-void",2,0)).toBe(1);
 expect(bossShadowLift("inner-void",21,0)).toBe(1);
 expect(bossShadowLift("inner-void",21,.5)).toBe(.5);
 expect(bossShadowLift("inner-void",21,1)).toBe(0);
 expect(bossShadowLift("after-inner",22,0)).toBe(0);
 expect(bossShadowLift("outer-void",35,.5)).toBe(0);
});

test("projection preserves exterior curb pixels within the padded map",()=>{
 expect(shadowProjection(0,0,-1)).toEqual([SHADOW_PADDING_TILES,SHADOW_PADDING_TILES]);
 const [x,z]=shadowProjection(-.48,.75,-1.48);
 expect(x).toBeGreaterThan(0);expect(z).toBeGreaterThan(0);
 const [a,b]=shadowProjection(14.48,0,12.48);
 expect(a).toBeLessThan(14+2*SHADOW_PADDING_TILES);
 expect(b).toBeLessThan(13+2*SHADOW_PADDING_TILES);
});

test("flame is continuous at integer ticks",()=>{
 expect(flameGlowScale(69,1)).toBe(flameGlowScale(70,0));
});

import {stoneGrade,cliffFacetExposure,backdropExposure,starMipWeight} from "../OcellusArenaLighting";
test("stone grade preserves luminance and neutral colours while reducing green saturation",()=>{
 for(const v of stoneGrade(.2,.2,.2,1))expect(v).toBeCloseTo(.2,12);
 expect(stoneGrade(0,0,0,1)).toEqual([0,0,0]);
 const [r,g,b]=stoneGrade(.1,.3,.09,1);
 expect(g-r).toBeLessThan(.2);expect(g).toBeGreaterThan(r);
 expect(.2126*r+.7152*g+.0722*b).toBeCloseTo(.2126*.1+.7152*.3+.0722*.09,12);
 stoneGrade(.1,.3,.09,0).forEach((v,i)=>expect(v).toBeCloseTo([.1,.3,.09][i],12));
});
test("native cliff modulation is bounded, directional and degeneracy safe",()=>{
 const a=cliffFacetExposure([0,0,0,1,0,0,0,0,1],0);
 const b=cliffFacetExposure([0,0,0,0,0,1,1,0,0],0);
 expect(a).toBeLessThan(b);expect(a).toBeGreaterThanOrEqual(.8);expect(b).toBeLessThanOrEqual(1.12);
 expect(cliffFacetExposure([0,0,0,0,0,0,0,0,0],0)).toBe(1);
});
test("near relief retains detail and far/deep scenery fades; mip peaks decline with scale",()=>{
 expect(backdropExposure(10,0)).toBeCloseTo(.91);
 expect(backdropExposure(34,0)).toBeCloseTo(.32);
 expect(backdropExposure(34,-15)).toBeCloseTo(.0768);
 expect(starMipWeight(64)).toBeGreaterThan(starMipWeight(16));
 expect(starMipWeight(8)).toBe(0);
});

import {distanceToLightEdge,rimReflection,rimReflectionPixels,environmentLightAt} from "../OcellusArenaLighting";
test("reflections follow finite diagonal edges and never fill an entire hazard square",()=>{
 const edge={from:{x:0,z:0},to:{x:1,z:1}};
 expect(distanceToLightEdge(.5,.5,edge)).toBe(0);
 expect(distanceToLightEdge(2,2,edge)).toBeCloseTo(Math.SQRT2);
 expect(rimReflection(.5,.5,[edge])).toBe(1);
 expect(rimReflection(2,2,[edge])).toBe(0);
 expect(rimReflection(0,0,[])).toBe(0);
 const data=rimReflectionPixels(2,2,1,4,[edge],[]);
 expect(data.width).toBe(16);expect(data.height).toBe(16);
 expect(data.pixels.some((v,i)=>i%4===0&&v>0)).toBe(true);
 expect(data.pixels.every((v,i)=>i%4===1?v===0:i%4===3?v===255:true)).toBe(true);
});
test("environment lighting uses only the active phase and a continuous tick clock",()=>{
 const a=environmentLightAt("inner-void",10,1),b=environmentLightAt("inner-void",11,0);
 expect(a).toEqual(b);expect(a.inner).toBeGreaterThan(.8);expect(a.outer).toBe(0);
 const c=environmentLightAt("outer-void",39,.5);expect(c.inner).toBe(0);expect(c.outer).toBeGreaterThan(.8);
 const clear=environmentLightAt("after-outer",60,0);expect(clear.inner+clear.outer).toBe(0);
});

import {contactPolygon,fragmentLight} from "../OcellusArenaLighting";
test("contact shading excludes floor and overhead canopy and clips a tall rooted triangle",()=>{
 expect(contactPolygon([0,0,0,1,0,0,0,0,1],0)).toEqual([]);
 expect(contactPolygon([0,2,0,1,2,0,0,2,1],0)).toEqual([]);
 const poly=contactPolygon([0,.1,0,1,.1,0,0,4,4],0);
 expect(poly.length).toBe(4);
 expect(Math.max(...poly.map(p=>p[1]))).toBeLessThan(3.5);
 expect(Math.min(...poly.map(p=>p[0]))).toBe(2);
 expect(contactPolygon([0,.2,0,1,.2,0,2,.2,0],0)).toEqual([]);
});
test("fragment reflection follows forming, mature and departure cache sequence ages",()=>{
 expect(fragmentLight(4311,0,364)[0]).toBeCloseTo(.18);
 expect(fragmentLight(4311,364/50,364)[0]).toBeCloseTo(.68);
 expect(fragmentLight(4310,0,32)).toEqual([.68,.82]);
 expect(fragmentLight(4310,32/50,32)[0]).toBeCloseTo(.68);
 expect(fragmentLight(4312,0,30)).toEqual([.68,.82]);
 expect(fragmentLight(4312,.6,30)[0]).toBe(0);
 expect(fragmentLight(4339,0,55)[0]).toBe(0);
});

import {playerContactPosition} from "../OcellusArenaLighting";
test("player shadow follows fractional native model coordinates and disappears on death",()=>{
 expect(playerContactPosition({x:5.25,y:1},99)).toEqual([5.75,.5,1]);
 expect(playerContactPosition({x:6,y:2.5},1)).toEqual([6.5,2,1]);
 expect(playerContactPosition({x:6,y:2},0)).toEqual([0,0,0]);
 expect(playerContactPosition({x:NaN,y:2},99)).toEqual([0,0,0]);
 expect(playerContactPosition(undefined,99)).toEqual([0,0,0]);
});

import {nativeRockHeightAssignment} from "../OcellusArenaLighting";
test("negative native ground height never generates the GLSL decrement operator",()=>{
 expect(nativeRockHeightAssignment(-.49)).toBe("nativeRockY=position.y-(-0.490000);");
 expect(nativeRockHeightAssignment(.49)).toBe("nativeRockY=position.y-(0.490000);");
 expect(nativeRockHeightAssignment(0)).toBe("nativeRockY=position.y-(0.000000);");
 expect(nativeRockHeightAssignment(-.49)).not.toContain("--");
 expect(()=>nativeRockHeightAssignment(NaN)).toThrow("Invalid native rock ground height");
});

import {bossDeathShadow} from "../OcellusArenaLighting";
import {displayedBossOverhead,OCELLUS_DEATH_CYCLES} from "../OcellusPresentation";
import {stageAt} from "../Phase4Rules";
test("boss contact shadow survives the death pose then fades before native removal",()=>{
 expect(bossDeathShadow(0,OCELLUS_DEATH_CYCLES)).toBe(1);
 expect(bossDeathShadow(10,OCELLUS_DEATH_CYCLES)).toBe(1);
 expect(bossDeathShadow(12,OCELLUS_DEATH_CYCLES)).toBeGreaterThan(0);
 expect(bossDeathShadow(12,OCELLUS_DEATH_CYCLES)).toBeLessThan(1);
 expect(bossDeathShadow(15,OCELLUS_DEATH_CYCLES)).toBe(0);
 expect(bossDeathShadow(NaN,OCELLUS_DEATH_CYCLES)).toBe(0);
 expect(bossDeathShadow(5,0)).toBe(0);
});
test("sidebar prayer is cleared immediately when the boss reaches zero HP",()=>{
 const frame=stageAt(47);
 expect(displayedBossOverhead(frame,1)).toBe("Deflect Range");
 expect(displayedBossOverhead(frame,0)).toBe("None");
 expect(frame.tick).toBe(47);
});

import {backdropCutOrigin} from "../OcellusArenaLighting";
test("native wall cutaway uses the interpolated SDK model centre with safe fallback",()=>{
 expect(backdropCutOrigin({x:1,y:9})).toEqual([1.5,8.5]);
 expect(backdropCutOrigin({x:7.25,y:3.75})).toEqual([7.75,3.25]);
 expect(backdropCutOrigin(undefined)).toEqual([6.5,5.5]);
 expect(backdropCutOrigin({x:NaN,y:1})).toEqual([6.5,5.5]);
 expect(backdropCutOrigin({x:1,y:Infinity})).toEqual([6.5,5.5]);
});

import {holeReflection,holeReflectionStrength} from "../OcellusArenaLighting";
test("native permanent hole reflection follows the cache rim and never fills its dark centre",()=>{
 const hole={x:1.5,z:4.5},r=57/128;
 expect(holeReflection(hole.x,hole.z,[hole])).toBe(0);
 expect(holeReflection(hole.x+r,hole.z,[hole])).toBeCloseTo(1);
 expect(holeReflection(hole.x+r+.175,hole.z,[hole])).toBeCloseTo(.5);
 expect(holeReflection(hole.x+r+.35,hole.z,[hole])).toBeCloseTo(0);
 expect(holeReflection(hole.x+r,hole.z,[])).toBe(0);
 expect(holeReflection(hole.x+r,hole.z,[hole,hole])).toBeCloseTo(1);
 const raster=rimReflectionPixels(3,6,1,12,[],[],[hole]);
 expect(raster.pixels.some((v,i)=>i%4===2&&v>0)).toBe(true);
 expect(raster.pixels.every((v,i)=>i%4===0||i%4===1?v===0:i%4===3?v===255:true)).toBe(true);
 for(const stage of ["lead-in","inner-void","after-inner","after-outer"])expect(holeReflectionStrength(stage)).toBe(.36);
 expect(holeReflectionStrength("outer-void")).toBe(0);
});

import {explosionReflection} from "../OcellusArenaLighting";
test("impact reflection begins at native cycle 30 and ends by cycle 55",()=>{
 expect(explosionReflection(0)).toEqual([0,1]);
 expect(explosionReflection(29.999/50)).toEqual([0,1]);
 expect(explosionReflection(30/50)).toEqual([.48,.95]);
 expect(explosionReflection(42.5/50)[0]).toBeCloseTo(.12);
 expect(explosionReflection(42.5/50)[1]).toBeCloseTo(1.1);
 expect(explosionReflection(55/50)).toEqual([0,1]);
 expect(explosionReflection(2)).toEqual([0,1]);
 expect(explosionReflection(NaN)).toEqual([0,1]);
 expect(explosionReflection(-1)).toEqual([0,1]);
});
