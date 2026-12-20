// Copied into the separate, pinned Ocellus SDK by the build script.
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module";
import { GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const OPTIONAL_PROJECTILES = new Set(["models/dragon_arrow.glb", "models/dragon_dart.glb"]);
const MODEL_DEADLINE_MS = 4500;

type State = { model?: GLTF; settled: Promise<void> };
const optionalModels = new Map<string, State>();

export function isOptionalProjectileAsset(path: string) {
  return OPTIONAL_PROJECTILES.has(path);
}

export function getOptionalProjectileModel(url: string) {
  return optionalModels.get(url)?.model;
}

export function isOptionalProjectileModelUnavailable(url: string) {
  return optionalModels.has(url) && !getOptionalProjectileModel(url);
}

function assertGlb(bytes: ArrayBuffer) {
  if (bytes.byteLength < 20) throw new Error("short GLB");
  const view = new DataView(bytes);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 ||
      view.getUint32(8, true) !== bytes.byteLength ||
      view.getUint32(16, true) !== 0x4e4f534a || view.getUint32(12, true) > bytes.byteLength - 20) {
    throw new Error("invalid GLB v2 header");
  }
}

export function preloadOptionalProjectileModel(url: string) {
  const existing = optionalModels.get(url);
  if (existing) return existing.settled;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("model deadline exceeded"));
      controller.abort();
    }, MODEL_DEADLINE_MS);
  });
  const load = async () => {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const bytes = await response.arrayBuffer();
    assertGlb(bytes);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const model = await loader.parseAsync(bytes, new URL(".", new URL(url, globalThis.location?.href)).href);
    // Otherwise a structurally valid but empty asset would suppress the fallback.
    if (!model.scene.getObjectByProperty("isMesh", true)) throw new Error("GLB has no mesh");
    return model;
  };
  const state: State = {
    // Do not let a late fetch/decoder replace the fallback after the deadline.
    settled: Promise.race([deadline, load()]).then(model => {
      state.model = model;
      console.debug("[Ocellus] Optional projectile model ready.", url);
    }, (error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn("[Ocellus] Optional projectile model unavailable; using a simple projectile.", url, reason);
    }).finally(() => clearTimeout(timer)),
  };
  optionalModels.set(url, state);
  return state.settled;
}
