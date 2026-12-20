#!/usr/bin/env node
// Replay difficult tutorial inputs on the ordinary release page. No fixture
// URL, synthetic DOM clicks, SDK actions, render mutations, or timing overrides.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [target, selected = "all"] = process.argv.slice(2);
if (!target || !["all", "desktop", "portrait"].includes(selected)) {
  throw new Error("Usage: node scripts/verify-ocellus-player-inputs.mjs <ordinary loopback Ocellus URL> [desktop|portrait]");
}
const url = new URL(target);
assert.equal(url.protocol, "http:");
assert.equal(url.hostname, "127.0.0.1", "serve the built trainer on loopback");
assert.equal(url.search + url.hash, "", "use the ordinary page, without fixture parameters");

const chromePath = process.env.CHROMIUM_PATH ?? ["google-chrome", "google-chrome-stable", "chromium"]
  .map(name => spawnSync("which", [name], { encoding: "utf8" }).stdout?.trim())
  .find(Boolean);
assert(chromePath, "set CHROMIUM_PATH or put Chrome/Chromium on PATH");

// Coordinates refer to the stock loadout, default opening camera and browser
// CSS pixels, not physical/device pixels. Fresh browser profiles avoid carrying
// over player camera, layout, loadout or keybindings.
const modelHashes = {
  "dragon_arrow.glb": "335d7394950d86778767161f6527010d397562912b3af0858fc959fdcf5a10ab",
  "dragon_dart.glb": "25825a9c6ddc0c0216cecc642a69f8601f7130bba40b65a0f6a63b1fbb98ec01",
};
const cdnModels = "https://assets-soltrainer.netlify.app/models/";
const mirrorDir = process.env.OCELLUS_INPUT_MODEL_MIRROR;
const mirroredModels = new Map();
if (mirrorDir) {
  // Isolate known CDN timeouts without modifying the simulator or one byte of
  // these launch-pose assets. No other request is intercepted.
  for (const [file, hash] of Object.entries(modelHashes)) {
    const data = readFileSync(join(mirrorDir, file));
    assert.equal(createHash("sha256").update(data).digest("hex"), hash, file + " does not match the CDN bytes");
    mirroredModels.set(cdnModels + file, data.toString("base64"));
  }
}
const record = (profile, stage) =>
  console.log("OCELLUS_CHECK " + JSON.stringify({ profile, stage }));
const profiles = {
  desktop: {
    width: 1280, height: 800, touch: false,
    outer: [[433, 389], [569, 293]],
    deflect: [[550, 275], [922, 747], [888, 514], [550, 275]],
  },
  portrait: {
    width: 390, height: 720, touch: true,
    outer: [[149, 440], [221, 389]],
    deflect: [[211, 388], [274, 667], [226, 428], [211, 388]],
  },
};

async function verify(name, { width, height, touch, outer, deflect }) {
  const profileDir = mkdtempSync(join(tmpdir(), "ocellus-player-input-"));
  const chrome = spawn(chromePath, [
    "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--remote-debugging-port=0", "--user-data-dir=" + profileDir, "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let socket;
  const exited = chrome.exitCode === null && chrome.signalCode === null ? once(chrome, "exit").catch(() => {}) : Promise.resolve();
  const faults = [];
  try {
    const ws = await new Promise((resolve, reject) => {
      let stderr = "";
      const timer = setTimeout(() => reject(new Error("Chromium startup timed out: " + stderr)), 12000);
      const finish = address => { clearTimeout(timer); resolve(address); };
      chrome.stderr.on("data", chunk => {
        stderr = (stderr + chunk).slice(-4000);
        const address = /DevTools listening on (ws:[^\s]+)/.exec(stderr)?.[1];
        if (address) finish(address);
      });
      chrome.once("error", error => { clearTimeout(timer); reject(error); });
      chrome.once("exit", code => { clearTimeout(timer); reject(new Error("Chromium exited: " + code + "\n" + stderr)); });
    });
    const origin = new URL(ws).origin.replace(/^ws:/, "http:");
    const targets = await fetch(origin + "/json/list").then(r => r.json());
    socket = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    let id = 0;
    const pending = new Map();
    const modelRequests = new Map();
    socket.addEventListener("message", ({ data }) => {
      const event = JSON.parse(data);
      if (event.method === "Network.requestWillBeSent") {
        const { requestId, request } = event.params;
        for (const file of Object.keys(modelHashes)) {
          if (request.url === cdnModels + file) modelRequests.set(requestId, file);
        }
      }
      if (event.method === "Network.loadingFailed" && modelRequests.has(event.params.requestId)) {
        console.error("OCELLUS_MODEL_FAILURE " + JSON.stringify({
          profile: name, file: modelRequests.get(event.params.requestId), error: event.params.errorText,
        }));
      }
      if (event.method === "Runtime.exceptionThrown") {
        faults.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
      }
      if (event.method === "Fetch.requestPaused") {
        const { requestId, request } = event.params;
        const body = mirroredModels.get(request.url);
        const resume = body
          ? call("Fetch.fulfillRequest", {
              requestId, responseCode: 200, body,
              responseHeaders: [
                { name: "Content-Type", value: "model/gltf-binary" },
                { name: "Access-Control-Allow-Origin", value: "*" },
              ],
            })
          : call("Fetch.continueRequest", { requestId });
        void resume.catch(error => faults.push(error.message));
      }
      const entry = pending.get(event.id);
      if (!entry) return;
      pending.delete(event.id);
      clearTimeout(entry.timer);
      if (event.error) entry.reject(new Error(JSON.stringify(event.error)));
      else entry.resolve(event.result);
    });
    const call = (method, params = {}) => new Promise((resolve, reject) => {
      const n = ++id;
      const timer = setTimeout(() => { pending.delete(n); reject(new Error(method + " timed out")); }, 12000);
      pending.set(n, { resolve, reject, timer });
      socket.send(JSON.stringify({ id: n, method, params }));
    });
    const evaluate = async expression => {
      const reply = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      assert(!reply.exceptionDetails, reply.exceptionDetails?.exception?.description ?? reply.exceptionDetails?.text);
      return reply.result.value;
    };
    const waitUntil = async (expression, reason, timeout = 12000) => {
      let value;
      for (const cutoff = Date.now() + timeout; Date.now() < cutoff;) {
        value = await evaluate(expression);
        if (value) return value;
        assert.deepEqual(faults, [], reason + ": uncaught browser error");
        await sleep(65);
      }
      const html = await evaluate('{ const p = document.querySelector(".ocellus-tutorial-coach p, .ocellus-tutorial-result p"); ({ coach: p?.textContent, page: document.body?.innerText.slice(0, 220) }); }');
      throw new Error(reason + " timed out: " + JSON.stringify(html));
    };
    const point = async (x, y, canvas = false) => {
      if (canvas) assert(await evaluate(`document.elementFromPoint(${x}, ${y})?.id === "world"`), "screen point does not hit the game canvas: " + x + "," + y);
      if (touch) {
        await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
        await call("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
      }
    };
    const button = async label => {
      const { x, y, visible } = await waitUntil(`(() => {
        const root = document.querySelector("dialog[open]") ?? document;
        const b = [...root.querySelectorAll("button")].find(n => n.textContent.trim() === ${JSON.stringify(label)} && n.getClientRects().length);
        if (!b) return null;
        if (root !== document) b.scrollIntoView({ block: "center" });
        const r = b.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        return { x, y, visible: b.contains(document.elementFromPoint(x, y)) };
      })()`, "button " + label);
      assert(visible, label + " is not directly accessible");
      await point(x, y);
    };
    const coach = 'document.querySelector(".ocellus-tutorial-coach p, .ocellus-tutorial-result p")?.textContent ?? ""';
    const lesson = async label => {
      await button("Tutorial");
      await button(label);
    };
    const passed = async (message, clicks) => {
      const text = await waitUntil('document.querySelector(".ocellus-tutorial-result strong")?.textContent', "tutorial result");
      assert.equal(text, "Drill complete", await evaluate(coach));
      assert.match(await evaluate(coach), message);
      const events = await evaluate("window.playerInputEvents.splice(0)");
      const expected = touch ? "touchstart" : "mousedown";
      assert.deepEqual(events.filter(e => e.type === expected).map(e => e.trusted), Array(clicks).fill(true));
      await button("Back to normal fight");
    };

    await call("Page.enable");
    await call("Runtime.enable");
    await call("Network.enable");
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: touch });
    if (touch) await call("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    if (mirroredModels.size) {
      await call("Fetch.enable", { patterns: [...mirroredModels.keys()].map(urlPattern => ({ urlPattern })) });
    }
    await call("Page.navigate", { url: url.href });
    await waitUntil('document.querySelector(".ocellus-tutorial-controls button")?.textContent === "Tutorial"', "trainer loads", 40000);
    assert(await evaluate(`location.search === "" && !window.__ocellusSmokeRegion && !window.__ocellusViewportMetrics`), "fixture state unexpectedly present");
    record(name, "trainer-ready");
    await evaluate(`(() => {
      window.playerInputEvents = [];
      for (const type of ["mousedown", "touchstart"]) document.addEventListener(type, event => {
        if (event.target.id === "world") window.playerInputEvents.push({ type, trusted: event.isTrusted });
      }, true);
    })()`);

    // Tick 43: the repeatable outer-void fragment appears across the ring.
    // Take the near corner first, then let movement and the camera settle.
    await lesson("Recover outer lifeforce");
    await waitUntil(`(${coach}).includes("forming fragment")`, "outer fragment forms");
    await point(...outer[0], true);
    await sleep(1350);
    await point(...outer[1], true);
    await passed(/Lifeforce returned/, 2);
    record(name, "outer-lifeforce");
    console.log(name + ": outer lifeforce recovered with trusted input");

    // Left-click/tap the visible actor under Deflect Range, then open
    // Inventory, equip the scythe in slot 1 and reacquire the same actor.
    await lesson("Read the boss overhead");
    await waitUntil(`(${coach}).includes("attack and wait for the block")`, "Deflect Range coach");
    await point(...deflect[0], true);
    await waitUntil(`(${coach}).includes("Ranged was blocked")`, "visible actor accepts ranged attack", 5500);
    await point(...deflect[1], true);
    await point(...deflect[2], true);
    // Equipment is applied on a world tick, not on the browser click.
    await sleep(700);
    await point(...deflect[3], true);
    await passed(/overhead blocked ranged.*another style was allowed/, 4);
    record(name, "deflect-range");
    console.log(name + ": Deflect Range blocked the ranged launch and allowed the scythe attack");
    assert.deepEqual(faults, [], "no uncaught browser errors");
  } finally {
    socket?.close();
    chrome.kill();
    await exited;
    rmSync(profileDir, { recursive: true, force: true });
  }
}

for (const [name, profile] of Object.entries(profiles)) {
  if (selected === "all" || selected === name) await verify(name, profile);
}
