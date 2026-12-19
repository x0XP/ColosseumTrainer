import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { OcellusRegion } from "./OcellusRegion";
import type { TutorialId } from "./OcellusTutorial";
import { OCELLUS_TUTORIAL_LESSONS, tutorialLesson } from "./OcellusTutorial";

type Props = {
  region: OcellusRegion;
  ready: boolean;
  menuOpen: boolean;
  openMenu: (opener: HTMLButtonElement) => void;
  closeMenu: () => void;
  start: (id: TutorialId) => void;
  exit: () => void;
};

export function OcellusTutorialPanel({ region, ready, menuOpen, openMenu, closeMenu, start, exit }: Props) {
  const state = useSyncExternalStore(region.subscribe, region.getSnapshot).tutorial;
  const [passed, setPassed] = useState<readonly TutorialId[]>([]);
  const menu = useRef<HTMLDialogElement>(null);
  const result = useRef<HTMLButtonElement>(null);
  const open = useRef<HTMLButtonElement>(null);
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
    if (!status && !activeBeforeMenu.current) return;
    if (status === "passed" && id) setPassed(passed => passed.includes(id) ? passed : [...passed, id]);
    if (!menuOpen && status && status !== "active") result.current?.focus({ preventScroll: true });
    if (!menuOpen && activeBeforeMenu.current && !status) open.current?.focus({ preventScroll: true });
    activeBeforeMenu.current = !!status;
  }, [menuOpen, status, id]);

  const lesson = id ? tutorialLesson(id) : null;
  const next = lesson ? OCELLUS_TUTORIAL_LESSONS[OCELLUS_TUTORIAL_LESSONS.indexOf(lesson) + 1] : null;
  const completedCount = passed.length + (status === "passed" && id && !passed.includes(id) ? 1 : 0);
  if (!ready) return null;
  return <>
    <div className="ocellus-tutorial-controls">
      <button type="button" ref={open} className="ocellus-tutorial-button"
        aria-haspopup="dialog" onClick={event => openMenu(event.currentTarget)}>{state ? "Lessons" : "Tutorial"}</button>
      {state && <button type="button" className="ocellus-tutorial-button" onClick={exit}>Exit tutorial</button>}
    </div>
    {state?.status === "active" && lesson && <aside className="ocellus-tutorial-coach" aria-label="Active tutorial">
      <strong>{lesson.title}</strong>
      <p>{state.guidance}</p>
    </aside>}
    {state && state.status !== "active" && lesson && !menuOpen &&
      <div className="trainer-reset-backdrop ocellus-tutorial-result">
        <section className="trainer-reset-panel" role="group" aria-label="Tutorial drill result">
          <span className="trainer-eyebrow">{lesson.title}</span>
          <strong>{state.status === "passed" ? (completedCount === OCELLUS_TUTORIAL_LESSONS.length
            ? "Tutorial complete" : "Drill complete") : "Try again"}</strong>
          <p>{state.guidance}</p>
          {state.status === "passed" && next && <button ref={result} type="button" className="ocellus-tutorial-button"
            onClick={() => start(next.id)}>Next lesson: {next.title}</button>}
          <button ref={state.status === "retry" || !next ? result : undefined} type="button" className="ocellus-tutorial-button"
            onClick={() => start(lesson.id)}>Retry drill</button>
          <button type="button" className="ocellus-tutorial-button" onClick={event => openMenu(event.currentTarget)}>Choose lesson</button>
          <button type="button" className="ocellus-tutorial-button" onClick={exit}>Back to normal fight</button>
        </section>
      </div>}
    {menuOpen && <dialog ref={menu} className="ocellus-tutorial-menu"
      aria-labelledby="ocellus-tutorial-heading"
      onCancel={(event) => { event.preventDefault(); closeMenu(); }}>
      <header className="ocellus-tutorial-menu-header">
        <span className="trainer-eyebrow">THE FRACTURED ARCHIVE</span>
        <h2 id="ocellus-tutorial-heading">Phase 4 tutorial</h2>
        <p>{completedCount} of {OCELLUS_TUTORIAL_LESSONS.length} lessons completed</p>
        <p>Practise one mechanic with your normal game controls. Starting or leaving a drill resets the arena. Unrelated attacks are disabled during drills; timings and cues use the current simulator.</p>
        <p>Use the default ranged loadout for the rift and overhead drills. The live encounter timings are still provisional.</p>
      </header>
      <div className="ocellus-tutorial-menu-actions">
        <button type="button" className="ocellus-tutorial-button" onClick={closeMenu}>Close lessons</button>
        {state && <button type="button" className="ocellus-tutorial-button" onClick={exit}>Back to normal fight</button>}
      </div>
      <ol className="ocellus-tutorial-lesson-list">
        {OCELLUS_TUTORIAL_LESSONS.map((lesson) => <li key={lesson.id}>
          <button type="button" className="ocellus-tutorial-button" onClick={() => start(lesson.id)}>
            {lesson.title}{passed.includes(lesson.id) ? " · Completed" : ""}
          </button>
          <p>{lesson.instruction}</p>
        </li>)}
      </ol>

    </dialog>}
  </>;
}
