import {drawNativeOverheadIcon,drawRiftChargeBar,drawNativeNpcHealth} from "../OcellusNpcHud";
test("cache overhead uses the original 25 pixel raster without smoothing",()=>{
 const ctx={save:jest.fn(),restore:jest.fn(),drawImage:jest.fn(),imageSmoothingEnabled:true};
 const image={complete:true,naturalWidth:25,naturalHeight:25} as HTMLImageElement;
 drawNativeOverheadIcon(ctx as unknown as OffscreenCanvasRenderingContext2D,image);
 expect(ctx.drawImage).toHaveBeenCalledWith(image,-12,7,25,25);
 expect(ctx.imageSmoothingEnabled).toBe(false);
 expect(ctx.restore).toHaveBeenCalledTimes(1);
 drawNativeOverheadIcon(ctx as unknown as OffscreenCanvasRenderingContext2D,{...image,complete:false} as HTMLImageElement);
 expect(ctx.drawImage).toHaveBeenCalledTimes(1);
});
test("rift charge bar has integer fill, clamps to its bounds, and touches HP bar",()=>{
 const ctx={fillRect:jest.fn(),fillStyle:""};
 const canvas=ctx as unknown as OffscreenCanvasRenderingContext2D;
 drawRiftChargeBar(canvas,30,0,0,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,5,30,5]]);
 ctx.fillRect.mockClear();
 drawRiftChargeBar(canvas,30,0,13,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,5,30,5],[-15,5,13,5]]);
 ctx.fillRect.mockClear();
 drawRiftChargeBar(canvas,30,0,999,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,5,30,5],[-15,5,30,5]]);
});

test("charge raster is aligned even with fractional sizes and does not leak canvas colour",()=>{
 const ctx={fillRect:jest.fn(),fillStyle:"#abcdef"};
 const canvas=ctx as unknown as OffscreenCanvasRenderingContext2D;
 drawRiftChargeBar(canvas,29.6,.4,15,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,5,30,5],[-15,5,15,5]]);
 expect(ctx.fillStyle).toBe("#abcdef");
 ctx.fillRect.mockClear();
 drawRiftChargeBar(canvas,30,NaN,15,30);
 drawRiftChargeBar(canvas,30,0,15,Infinity);
 expect(ctx.fillRect).not.toHaveBeenCalled();
});

test("native health and charge share integer baseline and low health stays visible",()=>{
 const ctx={fillRect:jest.fn(),fillStyle:"#abcdef"};
 const canvas=ctx as unknown as OffscreenCanvasRenderingContext2D;
 drawNativeNpcHealth(canvas,30,.4,1,44,30);
 drawRiftChargeBar(canvas,30,.4,15,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,0,30,5],[-15,0,1,5],[-15,5,30,5],[-15,5,15,5]]);
 expect(ctx.fillStyle).toBe("#abcdef");
 ctx.fillRect.mockClear();
 drawNativeNpcHealth(canvas,90,0,1313,5250,5250);
 expect(ctx.fillRect.mock.calls).toEqual([[-45,0,90,5],[-45,0,23,5]]);
 ctx.fillRect.mockClear();
 drawNativeNpcHealth(canvas,30,0,0,44,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,0,30,5]]);
 ctx.fillRect.mockClear();
 drawNativeNpcHealth(canvas,30,0,99,44,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,0,30,5],[-15,0,30,5]]);
 ctx.fillRect.mockClear();
 drawNativeNpcHealth(canvas,30,0,1,0,30);
 expect(ctx.fillRect).not.toHaveBeenCalled();
});

test("mismatched overhead raster is never substituted for an original curse icon",()=>{
 const ctx={save:jest.fn(),restore:jest.fn(),drawImage:jest.fn(),imageSmoothingEnabled:true};
 const canvas=ctx as unknown as OffscreenCanvasRenderingContext2D;
 drawNativeOverheadIcon(canvas,{complete:true,naturalWidth:24,naturalHeight:25} as HTMLImageElement);
 drawNativeOverheadIcon(canvas,{complete:true,naturalWidth:25,naturalHeight:0} as HTMLImageElement);
 expect(ctx.drawImage).not.toHaveBeenCalled();
 expect(ctx.save).not.toHaveBeenCalled();
});
test("partly charged and slightly damaged bars never incorrectly display a full bar",()=>{
 const ctx={fillRect:jest.fn(),fillStyle:""};
 const canvas=ctx as unknown as OffscreenCanvasRenderingContext2D;
 drawNativeNpcHealth(canvas,90,0,5249,5250,5250);
 drawRiftChargeBar(canvas,30,0,29.99,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-45,0,90,5],[-45,0,89,5],[-15,5,30,5],[-15,5,29,5]]);
 ctx.fillRect.mockClear();
 drawNativeNpcHealth(canvas,30,0,44,44,30);
 drawRiftChargeBar(canvas,30,0,30,30);
 expect(ctx.fillRect.mock.calls).toEqual([[-15,0,30,5],[-15,0,30,5],[-15,5,30,5],[-15,5,30,5]]);
});

import {OcellusRift} from "../OcellusRegion";
test("rift charge reaches full only on detonation, and a killed rift hides its bar",()=>{
 const r=Object.create(OcellusRift.prototype);
 r.spawnedAt=67;r.dying=-1;r.currentStats={hitpoint:44};r.burstAt=null;
 const landed={remainingDelay:0},pending={remainingDelay:2};
 r.incomingProjectiles=[landed,pending];
 expect(r.chargeAgeAt(67)).toBe(0);expect(r.chargeAgeAt(82)).toBe(15);expect(r.chargeAgeAt(96)).toBe(29);
 r.markDetonation(97);r.dying=2;
 expect(r.incomingProjectiles).toEqual([landed]);
 expect(r.chargeAgeAt(97)).toBe(30);expect(r.chargeAgeAt(98)).toBeNull();
 r.burstAt=null;r.currentStats.hitpoint=0;r.dying=1;
 expect(r.chargeAgeAt(71)).toBeNull();
});

test("an untargetable Rift cannot display a live HP bar during its native despawn",()=>{
 const r=Object.create(OcellusRift.prototype);
 let tick=96;
 r.region={getSnapshot:()=>({frame:{tick}})};
 r.spawnedAt=67;r.dying=-1;r.currentStats={hitpoint:44};r.stats={hitpoint:44};r.burstAt=null;
 r.incomingProjectiles=[];
 const colours:string[]=[];
 const ctx={fillRect:()=>colours.push(ctx.fillStyle),fillStyle:""};
 const canvas=ctx as unknown as OffscreenCanvasRenderingContext2D;
 r.drawHPBar(canvas,30,0);
 expect(colours.splice(0)).toEqual(["red","lime","#1e1e0c","#e0c020"]);
 tick=97;r.markDetonation(tick);
 r.drawHPBar(canvas,30,0);
 expect(colours.splice(0)).toEqual(["#1e1e0c","#e0c020"]);
 // The burst flag must suppress the bars even before a death-countdown
 // update has been sampled by the renderer.
 tick=98;r.drawHPBar(canvas,30,0);
 expect(colours).toEqual([]);
 tick=96;r.burstAt=null;r.currentStats.hitpoint=0;
 r.drawHPBar(canvas,30,0);
 expect(colours).toEqual([]);
});
