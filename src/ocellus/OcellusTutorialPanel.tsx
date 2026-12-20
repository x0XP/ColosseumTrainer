import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { OcellusRegion } from "./OcellusRegion";
import type { TutorialId } from "./OcellusTutorial";
import { OCELLUS_TUTORIAL_LESSONS, tutorialLesson } from "./OcellusTutorial";
import { OCELLUS_PORTAL_HEADING, OcellusPortalPractice } from "./OcellusPortalPractice";

type Props = {
  region: OcellusRegion;
  ready: boolean;
  menuOpen: boolean;
  openMenu: () => void;
  closeMenu: () => void;
  start: (id: TutorialId) => void;
  exit: () => void;
};

export function OcellusTutorialPanel({ region, ready, menuOpen, openMenu, closeMenu, start, exit }: Props) {
  const state = useSyncExternalStore(region.subscribe, region.getSnapshot).tutorial;
  const [passed, setPassed] = useState<readonly TutorialId[]>([]);
  const [portalOpen, setPortalOpen] = useState(false);
  const portalButton = useRef<HTMLButtonElement>(null);
  const restorePortalButton = useRef(false);
  const menu = useRef<HTMLDialogElement>(null);
  const result = useRef<HTMLButtonElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const coach = useRef<HTMLHeadingElement>(null);
  // Store the action, not its DOM node: result controls unmount while the chooser is open.
  const opener = useRef<"open" | "choose">("open");
  const pendingFocus = useRef<"open" | "choose" | "coach" | null>(null);
  const activeBeforeMenu = useRef(false);
  const status = state?.status;
  const id = state?.lesson;

  useEffect(() => {
    const dialog = menu.current;
    if (!menuOpen || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [menuOpen]);

  useEffect(() => {
    if (status === "passed" && id) setPassed(passed => passed.includes(id) ? passed : [...passed, id]);
    if (!ready || menuOpen) return;
    const intent = pendingFocus.current;
    const target = intent === "open" ? open.current : intent === "choose" ? choose.current :
      intent === "coach" ? coach.current : status && status !== "active" ? result.current :
      activeBeforeMenu.current && !status ? open.current : null;
    if (target) {
      target.focus({ preventScroll: true });
      pendingFocus.current = null;
    }
    activeBeforeMenu.current = !!status;
  }, [ready, menuOpen, status, id]);

  useLayoutEffect(() => {
    if (!menuOpen || portalOpen || !restorePortalButton.current) return;
    restorePortalButton.current = false;
    portalButton.current?.focus({ preventScroll: true });
    portalButton.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [menuOpen, portalOpen]);

  const showLessons = (from: "open" | "choose") => {
    restorePortalButton.current = false;
    setPortalOpen(false);
    opener.current = from;
    openMenu();
  };
  const dismissLessons = () => {
    restorePortalButton.current = false;
    setPortalOpen(false);
    pendingFocus.current = opener.current;
    closeMenu();
  };
  const startDrill = (lessonId: TutorialId) => {
    pendingFocus.current = "coach";
    start(lessonId);
  };
  const exitDrill = () => {
    pendingFocus.current = "open";
    exit();
  };

  const lesson = id ? tutorialLesson(id) : null;
  const next = lesson ? OCELLUS_TUTORIAL_LESSONS[OCELLUS_TUTORIAL_LESSONS.indexOf(lesson) + 1] : null;
  const completedCount = passed.length + (status === "passed" && id && !passed.includes(id) ? 1 : 0);
  if (!ready) return null;
  return <>
    <div className="ocellus-tutorial-controls">
      <button type="button" ref={open} className="ocellus-tutorial-button"
        aria-haspopup="dialog" onClick={() => showLessons("open")}>{state ? "Lessons" : "Tutorial"}</button>
      {state && <button type="button" className="ocellus-tutorial-button" onClick={exitDrill}>Exit tutorial</button>}
    </div>
    {state?.status === "active" && lesson && <aside className="ocellus-tutorial-coach" aria-label="Active tutorial">
      <h2 ref={coach} tabIndex={-1} aria-describedby="ocellus-tutorial-guidance">{lesson.title}</h2>
      <p id="ocellus-tutorial-guidance" aria-live={menuOpen ? "off" : "polite"} aria-atomic="true">{state.guidance}</p>
      {state.practiceGear && <p>Temporary practice gear: bow equipped, scythe in your inventory. Your saved loadout is unchanged.</p>}
    </aside>}
    {state && state.status !== "active" && lesson && !menuOpen &&
      <div className="trainer-reset-backdrop ocellus-tutorial-result">
        <section className="trainer-reset-panel" role="group" aria-label="Tutorial drill result">
          <span className="trainer-eyebrow">{lesson.title}</span>
          <strong id="ocellus-drill-outcome">{state.status === "passed" ? (completedCount === OCELLUS_TUTORIAL_LESSONS.length
            ? "Tutorial complete" : "Drill complete") : "Try again"}</strong>
          <p id="ocellus-drill-explanation">{state.guidance}</p>
          {state.status === "passed" && next && <button aria-describedby="ocellus-drill-outcome ocellus-drill-explanation" ref={result} type="button" className="ocellus-tutorial-button"
            onClick={() => startDrill(next.id)}>Next lesson: {next.title}</button>}
          <button aria-describedby="ocellus-drill-outcome ocellus-drill-explanation" ref={state.status === "retry" || !next ? result : undefined} type="button" className="ocellus-tutorial-button"
            onClick={() => startDrill(lesson.id)}>Retry drill</button>
          <button type="button" className="ocellus-tutorial-button" ref={choose} aria-haspopup="dialog" onClick={() => showLessons("choose")}>Choose lesson</button>
          <button type="button" className="ocellus-tutorial-button" onClick={exitDrill}>Back to normal fight</button>
        </section>
      </div>}
    {menuOpen && <dialog ref={menu} className={portalOpen ? "ocellus-tutorial-menu ocellus-tutorial-menu--portal" : "ocellus-tutorial-menu"}
      aria-labelledby={portalOpen ? OCELLUS_PORTAL_HEADING : "ocellus-tutorial-heading"}
      // Native dialog actions still need their defaults; only stop the SDK's
      // document/window shortcuts reading newly pressed keys in the dialog.
      onKeyDown={event => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); dismissLessons(); }}>
      {portalOpen ? <OcellusPortalPractice close={dismissLessons} back={() => {
        restorePortalButton.current = true;
        setPortalOpen(false);
      }} /> : <>
      <header className="ocellus-tutorial-menu-header">
        <span className="trainer-eyebrow">THE FRACTURED ARCHIVE</span>
        <h2 id="ocellus-tutorial-heading">Phase 4 tutorial</h2>
        <p>{completedCount} of {OCELLUS_TUTORIAL_LESSONS.length} lessons completed</p>
        <p>Practise one mechanic with your normal game controls. Starting or leaving a drill resets the arena. Unrelated attacks are disabled during drills; timings and cues use the current simulator.</p>
        <p>Ranged gear is recommended for the rifts. The boss overhead drill lends gear if your loadout cannot fire a ranged attack. The live encounter timings are still provisional.</p>
      </header>
      <div className="ocellus-tutorial-menu-actions">
        <button type="button" className="ocellus-tutorial-button" onClick={dismissLessons}>Close lessons</button>
        {state && <button type="button" className="ocellus-tutorial-button" onClick={exitDrill}>Back to normal fight</button>}
      </div>
      <div className="ocellus-portal-entry">
        <span className="trainer-eyebrow">OPTIONAL PHASE 2 SCHEMATIC</span>
        <p>Match five recorded portal index pairs. No timer or arena movement; the current fight stays paused.</p>
        <button type="button" className="ocellus-tutorial-button" ref={portalButton}
          onClick={() => setPortalOpen(true)}>Read the portal lanes</button>
      </div>
      <ol className="ocellus-tutorial-lesson-list">
        {OCELLUS_TUTORIAL_LESSONS.map((lesson) => <li key={lesson.id}>
          <button type="button" className="ocellus-tutorial-button" onClick={() => startDrill(lesson.id)}>
            {lesson.title}{passed.includes(lesson.id) ? " · Completed" : ""}
          </button>
          <p>{lesson.instruction}</p>
        </li>)}
      </ol>
      </>}
    </dialog>}
  </>;
}
