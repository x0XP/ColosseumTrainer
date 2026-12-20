import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { patchAssets, patchGltfModel, patchProjectile } from "./patch-ocellus-optional-projectile-models.mjs";

const implementation = readFileSync(new URL("./ocellus-optional-projectile-models.ts", import.meta.url), "utf8");
const source = `declare const __OSRS_ASSET_BASE_URL__: string;
export class Assets {
  static loadedAssets = {};
  static loadingAssetUrls = [];
  static assetCount = 0;
  static onProgressFns = [];
  static getAssetUrl(asset: string) {
    const url = "https://assets.example.test/" + asset;
    if (Assets.loadedAssets[url]) {
      return url;
    }
    // Sentinels for the untouched upstream required path.
    throw Error("upstream required asset branch: " + asset);
  }
}`;
const glb = () => {
  const bytes = new ArrayBuffer(24);
  const view = new DataView(bytes);
  for (const [offset, value] of [[0, 0x46546c67], [4, 2], [8, bytes.byteLength], [12, 4], [16, 0x4e4f534a]]) {
    view.setUint32(offset, value, true);
  }
  return bytes;
};
const arrow = "models/dragon_arrow.glb";
const dart = "models/dragon_dart.glb";
const run = (source, globals) => {
  const exports = {};
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  runInNewContext(outputText, { ...globals, exports });
  return exports;
};
const flush = () => new Promise(resolve => setImmediate(resolve));

function setup (fetcher, decode) {
  const requests = [], warnings = [], timers = new Map(), logs = [], observations = [];
  const model = { scene: { getObjectByProperty: (prop, val) => prop === "isMesh" && val } };
  const globals = {
    URL, AbortController,
    fetch(url, init) { requests.push({ url, signal: init.signal }); return fetcher(url, init); },
    setTimeout(fn, ms) { const id = Symbol(); timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
    console: { warn: (...parts) => warnings.push(parts.join(" ")), debug: (...parts) => logs.push(parts.join(" ")) },
  };
  const models = run(implementation, {
    ...globals,
    require(path) {
      if (path.endsWith("meshopt_decoder.module")) return { MeshoptDecoder: {} };
      if (path.endsWith("GLTFLoader.js")) return { GLTFLoader: class {
        setMeshoptDecoder() { return this; }
        parseAsync(bytes, path) { return decode ? decode(bytes, path, model) : Promise.resolve(model); }
      } };
      throw Error("Unexpected import " + path);
    },
  });
  const { Assets } = run(patchAssets(source), {
    ...globals, require(path) {
      assert.equal(path, "./OcellusOptionalProjectileModels");
      return models;
    },
  });
  Assets.onProgressFns.push((...args) => observations.push(args));
  return { Assets, models, model, requests, timers, warnings, logs, observations };
}

test("same pending URL is queued once; original parsed GLBs are reused after resolution", async () => {
  const { Assets, models, model, requests, warnings, logs, observations, timers } = setup(async () => new Response(glb()));
  const first = Assets.getAssetUrl(arrow);
  assert.equal(Assets.getAssetUrl(arrow), first);
  const second = Assets.getAssetUrl(dart);
  assert.equal(Assets.assetCount, 2);
  assert.equal(models.isOptionalProjectileModelUnavailable(first), true);
  await flush();
  assert.equal(Assets.loadingAssetUrls.length, 0);
  assert.equal(Assets.loadedAssets[first], true);
  assert.equal(models.getOptionalProjectileModel(first), model);
  assert.equal(models.getOptionalProjectileModel(second), model);
  assert.equal(models.isOptionalProjectileModelUnavailable(first), false);
  assert.deepEqual(observations, [[1, 2], [2, 2]]);
  assert.equal(requests.length, 2);
  assert.equal(warnings.length, 0);
  assert.equal(logs.length, 2);
  assert.equal(timers.size, 0);
});

for (const [name, fetcher, decode, reason] of [
  ["404", async () => new Response("not found", { status: 404 }), undefined, /HTTP 404/],
  ["network rejection", async () => { throw Error("fetch rejected"); }, undefined, /fetch rejected/],
  ["wrong bytes in HTTP 200", async () => new Response("HTML"), undefined, /short GLB/],
  ["decode failure", async () => new Response(glb()), async () => { throw Error("decoder failed"); }, /decoder failed/],
  ["empty scene", async () => new Response(glb()), async () => ({ scene: { getObjectByProperty() {} } }), /has no mesh/],
]) {
  test(name + " settles once, is not marked loaded, and stays in fallback", async () => {
    const { Assets, models, requests, warnings, timers } = setup(fetcher, decode);
    const url = Assets.getAssetUrl(arrow);
    await flush();
    assert.equal(Assets.loadingAssetUrls.length, 0);
    assert.equal(Assets.loadedAssets[url], false);
    assert.equal(models.isOptionalProjectileModelUnavailable(url), true);
    assert.equal(Assets.getAssetUrl(arrow), url);
    assert.equal(requests.length, 1);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], reason);
    assert.equal(timers.size, 0);
  });
}

test("one deadline covers a hung response body, aborts, and ignores late success", async () => {
  let late;
  const { Assets, models, requests, warnings, timers } = setup(async () => ({
    ok: true, arrayBuffer: () => new Promise(resolve => { late = resolve; }),
  }));
  const url = Assets.getAssetUrl(dart);
  await flush();
  const [{ fn, ms }] = timers.values();
  assert.equal(ms, 4500);
  fn();
  await flush();
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(Assets.loadingAssetUrls.length, 0);
  late(glb());
  await flush();
  assert.equal(models.isOptionalProjectileModelUnavailable(url), true);
  assert.equal(models.getOptionalProjectileModel(url), undefined);
  assert.match(warnings[0], /deadline exceeded/);
  assert.equal(timers.size, 0);
});

test("other paths still use the required asset branch", () => {
  const { Assets, models, requests } = setup(async () => new Response(glb()));
  for (const other of ["models/required.glb", "other/dragon_arrow.glb", "models/dragon_dart.glb?x"]) {
    assert.equal(models.isOptionalProjectileAsset(other), false);
    assert.throws(() => Assets.getAssetUrl(other), /upstream required asset branch/);
  }
  assert.equal(requests.length, 0);
});

test("patch guards pin the model cache and the existing sphere fallback", () => {
  const model = patchGltfModel(`import { Settings } from "../Settings";\n    if (model in globalModelCache) {`);
  assert.match(model, /if \(predecodedProjectile\) \{\s+processGltf\(predecodedProjectile, true\);\s+\} else if \(model in globalModelCache\)/);
  const projectile = patchProjectile(`import { BasicModel } from "../rendering/BasicModel";
    if (options.model) return GLTFModel.forRenderable(this, options.model, { scale: options.modelScale });
    return BasicModel.sphereForRenderable(this);`);
  assert.match(projectile, /options.model && !isOptionalProjectileModelUnavailable\(options.model\)/);
  assert.match(projectile, /return BasicModel\.sphereForRenderable\(this\);/);
  assert.throws(() => patchAssets(patchAssets(source)), /already patched/);
  assert.throws(() => patchAssets(source.replace("    if (Assets.loadedAssets[url]) {", "    if (false) {")), /anchor changed/);
});
