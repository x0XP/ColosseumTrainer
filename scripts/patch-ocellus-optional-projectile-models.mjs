#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const replaceOnce = (source, before, after) => {
  if (source.split(before).length !== 2) throw Error("Pinned optional-projectile anchor changed: " + before);
  return source.replace(before, after);
};

export function patchAssets(source) {
  if (source.includes("OcellusOptionalProjectileModels")) throw Error("Source already patched for optional projectiles");
  source = replaceOnce(source, 'declare const __OSRS_ASSET_BASE_URL__: string;',
    'import { getOptionalProjectileModel, isOptionalProjectileAsset, preloadOptionalProjectileModel } from "./OcellusOptionalProjectileModels";\n\ndeclare const __OSRS_ASSET_BASE_URL__: string;');
  source = replaceOnce(source, '  static loadedAssets = {};',
    '  static loadedAssets = {};\n  private static settledOptionalProjectiles = new Set<string>();');
  return replaceOnce(source, '    if (Assets.loadedAssets[url]) {', `    if (isOptionalProjectileAsset(asset)) {
      // Track each optional model once. Settling the optional request is not
      // the same as having its original visual available.
      if (Assets.settledOptionalProjectiles.has(url) || Assets.loadingAssetUrls.includes(url)) return url;
      Assets.loadingAssetUrls.push(url);
      Assets.assetCount++;
      void preloadOptionalProjectileModel(url).finally(() => {
        Assets.loadingAssetUrls = Assets.loadingAssetUrls.filter(u => u !== url);
        Assets.settledOptionalProjectiles.add(url);
        Assets.loadedAssets[url] = Boolean(getOptionalProjectileModel(url));
        Assets.onProgressFns.forEach(onProgress =>
          onProgress(Assets.assetCount - Assets.loadingAssetUrls.length, Assets.assetCount));
      });
      return url;
    }
    if (Assets.loadedAssets[url]) {`);
}

export function patchProjectile(source) {
  if (source.includes("OcellusOptionalProjectileModels")) throw Error("Source already patched for optional projectiles");
  source = replaceOnce(source, 'import { BasicModel } from "../rendering/BasicModel";',
    'import { BasicModel } from "../rendering/BasicModel";\nimport { isOptionalProjectileModelUnavailable } from "../utils/OcellusOptionalProjectileModels";');
  return replaceOnce(source,
    '    if (options.model) return GLTFModel.forRenderable(this, options.model, { scale: options.modelScale });',
    '    if (options.model && !isOptionalProjectileModelUnavailable(options.model)) {\n      return GLTFModel.forRenderable(this, options.model, { scale: options.modelScale });\n    }');
}

export function patchGltfModel(source) {
  if (source.includes("OcellusOptionalProjectileModels")) throw Error("Source already patched for optional projectiles");
  source = replaceOnce(source, 'import { Settings } from "../Settings";',
    'import { Settings } from "../Settings";\nimport { getOptionalProjectileModel } from "../utils/OcellusOptionalProjectileModels";');
  return replaceOnce(source, '    if (model in globalModelCache) {', `    const predecodedProjectile = getOptionalProjectileModel(model);
    if (predecodedProjectile) {
      processGltf(predecodedProjectile, true);
    } else if (model in globalModelCache) {`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2];
  if (!root) throw Error("Expected temporary pinned Ocellus SDK checkout");
  const sources = [
    ["src/sdk/utils/Assets.ts", patchAssets],
    ["src/sdk/weapons/Projectile.ts", patchProjectile],
    ["src/sdk/rendering/GLTFModel.ts", patchGltfModel],
  ].map(([file, patch]) => [join(root, file), patch(readFileSync(join(root, file), "utf8"))]);
  const implementation = readFileSync(new URL("./ocellus-optional-projectile-models.ts", import.meta.url));
  writeFileSync(join(root, "src/sdk/utils/OcellusOptionalProjectileModels.ts"), implementation, { flag: "wx" });
  for (const [file, result] of sources) writeFileSync(file, result);
}
