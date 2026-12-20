import React, { act, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import type { OcellusRegion } from "../OcellusRegion";
import { initialTutorial, TutorialState } from "../OcellusTutorial";
import { OcellusTutorialPanel } from "../OcellusTutorialPanel";

describe("Ocellus tutorial focus", () => {
  let host: HTMLDivElement, root: Root;
  let update: (tutorial: TutorialState | null) => void;
  let snapshot: { tutorial: TutorialState | null };
  const dialogProto = Object.getPrototypeOf(document.createElement("dialog"));
  const oldShow = Object.getOwnPropertyDescriptor(dialogProto, "showModal");
  const oldClose = Object.getOwnPropertyDescriptor(dialogProto, "close");
  const oldAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    // JSDOM doesn't implement native dialog methods. Actual Escape/Tab behavior
    // is separately exercised in Chromium; these tests cover our render transitions.
    Object.defineProperty(dialogProto, "showModal", { configurable: true, value() { this.open = true; } });
    Object.defineProperty(dialogProto, "close", { configurable: true, value() { this.open = false; } });
  });
  afterAll(() => {
    if (oldShow) Object.defineProperty(dialogProto, "showModal", oldShow); else delete dialogProto.showModal;
    if (oldClose) Object.defineProperty(dialogProto, "close", oldClose); else delete dialogProto.close;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = oldAct;
  });
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    snapshot = { tutorial: null };
    const listeners = new Set<() => void>();
    update = (tutorial) => { snapshot = { tutorial }; listeners.forEach(listener => listener()); };
    const region = {
      getSnapshot: () => snapshot,
      subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); },
    } as unknown as OcellusRegion;
    function Harness() {
      const [menu, setMenu] = useState(false);
      return <OcellusTutorialPanel region={region} ready={true} menuOpen={menu}
        openMenu={() => setMenu(true)} closeMenu={() => setMenu(false)}
        start={id => { setMenu(false); update(initialTutorial(id)); }}
        exit={() => { setMenu(false); update(null); }} />;
    }
    act(() => root.render(<Harness />));
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  const button = (name: string) => Array.from(host.querySelectorAll("button")).find(b => b.textContent === name)!;
  const click = (name: string) => act(() => { const b = button(name); b.focus(); b.click(); });
  const start = () => { click("Tutorial"); click("Inner void"); };
  const finish = (status: "retry" | "passed") => act(() => update({ ...snapshot.tutorial!, status, guidance: "Result details" }));
  const heading = () => host.querySelector(".ocellus-tutorial-coach h2")!;

  it("returns normal chooser to Tutorial; starts and retries on the named, described coach", () => {
    click("Tutorial"); click("Close lessons");
    expect(document.activeElement).toBe(button("Tutorial"));
    start();
    expect(document.activeElement).toBe(heading());
    expect(heading().textContent).toBe("Inner void");
    expect(heading().getAttribute("tabindex")).toBe("-1");
    expect(host.querySelector("#" + heading().getAttribute("aria-describedby"))?.getAttribute("aria-live")).toBe("polite");
    const exit = button("Exit tutorial");
    exit.focus();
    act(() => update({ ...snapshot.tutorial!, guidance: "New cue" }));
    expect(document.activeElement).toBe(exit);
    finish("retry");
    expect(document.activeElement).toBe(button("Retry drill"));
    click("Retry drill");
    expect(document.activeElement).toBe(heading());
  });

  it("restores the remounted Choose lesson, not the default outcome action", () => {
    start(); finish("retry");
    const old = button("Choose lesson");
    click("Choose lesson"); expect(old.isConnected).toBe(false);
    const dialog = host.querySelector("dialog")!;
    act(() => { dialog.dispatchEvent(new Event("cancel", { bubbles: false, cancelable: true })); });
    expect(document.activeElement).toBe(button("Choose lesson"));
    expect(document.activeElement).not.toBe(old);
  });

  it("Next focuses the next coach, active chooser cancellation preserves Lessons and exit restores Tutorial", () => {
    start(); finish("passed");
    expect(document.activeElement).toBe(button("Next lesson: Outer void"));
    click("Next lesson: Outer void");
    expect(document.activeElement).toBe(heading());
    expect(heading().textContent).toBe("Outer void");
    click("Lessons");
    expect(host.querySelector("#ocellus-tutorial-guidance")?.getAttribute("aria-live")).toBe("off");
    click("Close lessons"); expect(document.activeElement).toBe(button("Lessons"));
    click("Exit tutorial"); expect(document.activeElement).toBe(button("Tutorial"));
  });
});
