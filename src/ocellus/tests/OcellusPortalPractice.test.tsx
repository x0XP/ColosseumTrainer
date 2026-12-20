import React, { act, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import type { OcellusRegion } from "../OcellusRegion";
import { initialTutorial } from "../OcellusTutorial";
import type { TutorialState } from "../OcellusTutorial";
import { OcellusTutorialPanel } from "../OcellusTutorialPanel";
import { PORTAL_PRACTICE_PATTERNS, portalLaneFeedback } from "../OcellusPortalLanes";

describe("Ocellus portal schematic", () => {
  let host: HTMLDivElement, root: Root;
  let snapshot: { tutorial: TutorialState | null };
  let start: jest.Mock, exit: jest.Mock, openMenu: jest.Mock, closeMenu: jest.Mock;
  const dialogProto = Object.getPrototypeOf(document.createElement("dialog"));
  const oldShow = Object.getOwnPropertyDescriptor(dialogProto, "showModal");
  const oldClose = Object.getOwnPropertyDescriptor(dialogProto, "close");
  const oldAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;

  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(dialogProto, "showModal", { configurable: true, value() { this.open = true; } });
    Object.defineProperty(dialogProto, "close", { configurable: true, value() { this.open = false; } });
  });
  afterAll(() => {
    if (oldShow) Object.defineProperty(dialogProto, "showModal", oldShow); else delete dialogProto.showModal;
    if (oldClose) Object.defineProperty(dialogProto, "close", oldClose); else delete dialogProto.close;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = oldAct;
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  const render = (tutorial: TutorialState | null = null) => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    snapshot = { tutorial };
    const region = {
      getSnapshot: () => snapshot, subscribe: () => () => undefined,
    } as unknown as OcellusRegion;
    start = jest.fn();
    exit = jest.fn();
    function Harness() {
      const [menu, setMenu] = useState(false);
      openMenu = jest.fn(() => setMenu(true));
      closeMenu = jest.fn(() => setMenu(false));
      return <OcellusTutorialPanel region={region} ready={true} menuOpen={menu}
        openMenu={openMenu} closeMenu={closeMenu} start={start} exit={exit} />;
    }
    act(() => root.render(<Harness />));
  };
  const button = (name: string) =>
    Array.from(host.querySelectorAll("button")).find(b => b.textContent?.trim() === name)!;
  const click = (target: HTMLButtonElement) => act(() => { target.focus(); target.click(); });
  const cell = (x: number, y: number) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="E/W arm index ${x}, N/S arm index ${y}"]`)!;
  const heading = () => host.querySelector("#ocellus-portal-practice-heading")!;
  const feedback = () => host.querySelector(".ocellus-portal-feedback")!.textContent;

  it("teaches the pinned first five pairs with separate wrong-index feedback", () => {
    render();
    expect(PORTAL_PRACTICE_PATTERNS).toEqual([[0, 1], [3, 1], [5, 1], [3, 3], [2, 2]]);
    expect([portalLaneFeedback([0, 1], [0, 1]), portalLaneFeedback([0, 1], [0, 2]),
      portalLaneFeedback([0, 1], [3, 1]), portalLaneFeedback([0, 1], [3, 2])]).toEqual(["both", "ew", "ns", "neither"]);
    click(button("Tutorial"));
    const dialog = host.querySelector("dialog");
    click(button("Read the portal lanes"));
    expect(host.querySelector("dialog")).toBe(dialog);
    expect(document.activeElement).toBe(heading());
    expect(dialog?.getAttribute("aria-labelledby")).toBe(heading().id);
    expect(heading().nextSibling?.textContent).toContain("does not show where to stand");
    expect(button("Next pattern").disabled).toBe(true);
    click(cell(0, 0)); expect(feedback()).toContain("E/W arm index matches");
    click(cell(3, 1)); expect(feedback()).toContain("N/S arm index matches");
    click(cell(3, 3)); expect(feedback()).toContain("Neither arm index matches");
    click(button("Retry this pattern")); expect(feedback()).toBe("");
    expect(document.activeElement).toBe(cell(0, 0));
    const last = PORTAL_PRACTICE_PATTERNS.length - 1;
    PORTAL_PRACTICE_PATTERNS.forEach(([x,y], i) => {
      click(cell(x,y)); expect(feedback()).toContain("Correct index pair");
      click(button(i === last ? "Finish practice" : "Next pattern"));
      expect(document.activeElement).toBe(i === last ? heading() : cell(0, 0));
    });
    expect(heading().textContent).toBe("Five patterns complete");
    click(button("Back to lessons"));
    expect(document.activeElement).toBe(button("Read the portal lanes"));
    expect(host.querySelector("dialog")?.textContent).toContain("0 of 10 lessons completed");
    expect(start).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  it("keeps modal key presses from SDK listeners without cancelling browser defaults or key releases", () => {
    const documentKey = jest.fn();
    const windowKey = jest.fn();
    const release = jest.fn();
    document.addEventListener("keydown", documentKey);
    window.addEventListener("keydown", windowKey);
    window.addEventListener("keyup", release);
    const event = (key: string, type = "keydown") =>
      new KeyboardEvent(type, { key, bubbles: true, cancelable: true });
    try {
      render();
      click(button("Tutorial"));
      const chooserArrow = event("ArrowRight");
      button("Read the portal lanes").dispatchEvent(chooserArrow);
      expect(chooserArrow.defaultPrevented).toBe(false);
      click(button("Read the portal lanes"));
      for (const key of ["ArrowRight", "Escape", "Tab", "Enter", " "]) {
        const press = event(key);
        heading().dispatchEvent(press);
        expect(press.defaultPrevented).toBe(false);
      }
      expect(documentKey).not.toHaveBeenCalled();
      expect(windowKey).not.toHaveBeenCalled();

      // The SDK still receives release for a camera key held before opening.
      heading().dispatchEvent(event("ArrowRight", "keyup"));
      expect(release).toHaveBeenCalledTimes(1);
      click(button("Close lessons"));
      button("Tutorial").dispatchEvent(event("Escape"));
      expect(documentKey).toHaveBeenCalledTimes(1);
      expect(windowKey).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", documentKey);
      window.removeEventListener("keydown", windowKey);
      window.removeEventListener("keyup", release);
    }
  });

  it("closes through the same modal from an existing completed drill, without resetting it", () => {
    const tutorial = { ...initialTutorial("inner"), status: "passed" as const };
    render(tutorial);
    click(button("Choose lesson"));
    expect(host.querySelector("dialog")?.textContent).toContain("1 of 10 lessons completed");
    click(button("Read the portal lanes"));
    click(cell(0,1));
    const dialog = host.querySelector("dialog")!;
    act(() => dialog.dispatchEvent(new Event("cancel", { cancelable: true })));
    expect(host.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(button("Choose lesson"));
    expect(snapshot.tutorial).toBe(tutorial);
    expect(start).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
    click(button("Choose lesson")); click(button("Read the portal lanes"));
    expect(feedback()).toBe("");
    expect(button("Next pattern").disabled).toBe(true);
    click(button("Back to lessons"));
    expect(host.querySelector("dialog")?.textContent).toContain("1 of 10 lessons completed");
  });
});
