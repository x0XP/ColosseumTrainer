#!/usr/bin/env node
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import {fileURLToPath} from "node:url";

/** Original cache model 62357, object 62894. Keep the exact indexed
 * triangle stream, including source winding; do not approximate a disk. */
export function nativeCenserShadowAsset(payload){
 if(!Array.isArray(payload?.positions)||payload.positions.length%3!==0||
   !Array.isArray(payload.indices)||payload.indices.length%3!==0||
   !payload.positions.every(Number.isFinite)||!payload.indices.every(i=>Number.isInteger(i)&&i>=0&&i<payload.positions.length/3))
   throw Error("Invalid native censer stand payload");
 const positions=payload.indices.flatMap(i=>payload.positions.slice(i*3,i*3+3));
 if(positions.length!==568*9||positions.some((v,i)=>i%3===1&&(v<0||v>1.203125)))
   throw Error("Native censer stand geometry changed");
 return {cache:2746,square:16472,object:62894,model:62357,positions};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const root=process.argv[2];if(!root)throw Error("Expected native asset directory");
 const manifest=JSON.parse(readFileSync(join(root,"manifest.json"),"utf8"));
 const bytes=readFileSync(join(root,manifest.assets["model-62357"].file));
 if(bytes.subarray(0,4).toString()!=="OSRB")throw Error("Unknown native censer model envelope");
 const asset=nativeCenserShadowAsset(JSON.parse(gunzipSync(bytes.subarray(8)).toString("utf8")));
 writeFileSync(join(root,"ocellus-native-censer-shadow.json"),JSON.stringify(asset)+"\n");
}
