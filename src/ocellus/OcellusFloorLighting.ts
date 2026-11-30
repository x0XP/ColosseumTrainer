import * as THREE from "three";
import { BOARD_HEIGHT, BOARD_WIDTH } from "./Phase4Rules";
import { shadowProjection, SHADOW_PADDING_TILES, contactPolygon } from "./OcellusArenaLighting";

/** Keep directional sRGB shade in RGB and independent unshifted contact
 * coverage in alpha. A raw texture avoids canvas alpha premultiplication
 * destroying the directional channels where contact coverage is zero. */
export function packFloorShadow(directional:Uint8ClampedArray,contact:Uint8ClampedArray):Uint8Array{
 if(directional.length!==contact.length||directional.length%4!==0)throw Error("Invalid floor shadow channels");
 const packed=new Uint8Array(directional);
 for(let i=3;i<packed.length;i+=4)packed[i]=contact[i];
 return packed;
}
type ShadowRaster={width:number;height:number;pixels:Uint8Array};
const shadowRasters=new WeakMap<readonly number[],ShadowRaster>();
export function floorLighting(positions: readonly number[]): THREE.DataTexture {
  let raster=shadowRasters.get(positions);
  if(!raster){
    raster=bakeFloorLighting(positions);
    shadowRasters.set(positions,raster);
  }
  const texture=new THREE.DataTexture(raster.pixels.slice(),raster.width,raster.height,THREE.RGBAFormat);
  texture.flipY=false;
  // Shader composes the original canvas colours in sRGB before converting.
  texture.colorSpace=THREE.NoColorSpace;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}
/** Project the original curb, roots and branches once per decoded asset.
 * The floor mesh itself clips this texture to surviving stone. */
function bakeFloorLighting(positions: readonly number[]): ShadowRaster {
  const pixels = 48;
  const canvas = document.createElement("canvas");
  canvas.width = (BOARD_WIDTH+2*SHADOW_PADDING_TILES) * pixels;
  canvas.height = (BOARD_HEIGHT+2*SHADOW_PADDING_TILES) * pixels;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Paint a union mask first. Overlapping clipped cache triangles should
  // cast one shadow regardless of the density of the source geometry.
  const mask = document.createElement("canvas");
  mask.width = canvas.width;
  mask.height = canvas.height;
  const brush = mask.getContext("2d")!;
  brush.fillStyle = "#30302c";
  const project=(i:number)=>{
    const [x,z]=shadowProjection(positions[i],positions[i+1],positions[i+2]);
    return {x:x*pixels,y:z*pixels};
  };
  brush.beginPath();
  for (let i = 0; i < positions.length; i += 9) {
    if (Math.max(positions[i+1], positions[i+4], positions[i+7]) < .12) continue;
    const a=project(i),b=project(i+3),c=project(i+6);
    const clockwise=(b.x-a.x)*(c.y-a.y)>(b.y-a.y)*(c.x-a.x);
    const second=clockwise?b:c,third=clockwise?c:b;
    brush.moveTo(a.x,a.y);
    brush.lineTo(second.x,second.y);
    brush.lineTo(third.x,third.y);
    brush.closePath();
  }
  // One nonzero fill rasterises the silhouette, including shared edges, once.
  brush.fill();
  // Keep the hard centre of the silhouette and soften its boundary over a
  // fraction of a tile. Both passes are baked once, outside the render loop.
  ctx.globalAlpha = .12;
  ctx.filter = "blur(6px)";
  ctx.drawImage(mask, 0, 0);
  ctx.filter = "none";
  ctx.globalAlpha = .09;
  ctx.drawImage(mask, 0, 0);
  const directional=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  ctx.globalAlpha=1;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // Reuse the mask canvas for low rooted geometry. Keep its coverage in
  // alpha rather than compositing at the shifted directional coordinates.
  brush.clearRect(0,0,mask.width,mask.height);
  brush.fillStyle="#302d29";
  brush.beginPath();
  for(let i=0;i<positions.length;i+=9){
    const polygon=contactPolygon(positions,i);
    if(!polygon.length)continue;
    brush.moveTo(polygon[0][0]*pixels,polygon[0][1]*pixels);
    for(const [x,z] of polygon.slice(1))brush.lineTo(x*pixels,z*pixels);
    brush.closePath();
  }
  brush.fill();
  ctx.globalAlpha=.15;
  ctx.filter="blur(5px)";
  ctx.drawImage(mask,0,0);
  ctx.filter="none";
  ctx.globalAlpha=1;
  const contact=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  return {width:canvas.width,height:canvas.height,pixels:packFloorShadow(directional,contact)};
}
