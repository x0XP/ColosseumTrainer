import React, { useLayoutEffect, useRef, useState } from "react";
import { PORTAL_ARM_INDEXES, PORTAL_PRACTICE_PATTERNS, portalLaneFeedback } from "./OcellusPortalLanes";
import type { PortalArmPair } from "./OcellusPortalLanes";

export const OCELLUS_PORTAL_HEADING = "ocellus-portal-practice-heading";
const slots = PORTAL_ARM_INDEXES.length;
const movements: Partial<Record<string, PortalArmPair>> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};
const messages = {
  both: "Correct index pair. The marked column and row meet here on the chart.",
  ew: "The E/W arm index matches. Choose its column where it meets the marked N/S row.",
  ns: "The N/S arm index matches. Choose its row where it meets the marked E/W column.",
  neither: "Neither arm index matches. Use the marked E/W column and N/S row.",
};
const bound = (index: number) => Math.max(0, Math.min(slots - 1, index));

type Props = { back: () => void; close: () => void };

/** Owns only the diagram's ephemeral UI state. The tutorial dialog owns pausing. */
export function OcellusPortalPractice({ back, close }: Props) {
  const [round, setRound] = useState(0);
  const [pick, setPick] = useState<PortalArmPair | null>(null);
  const [focused, setFocused] = useState(0);
  const needsFocus = useRef<"heading" | "first" | null>("heading");
  const heading = useRef<HTMLHeadingElement>(null);
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const marked = PORTAL_PRACTICE_PATTERNS[round];
  const complete = marked === undefined;
  const result = marked && pick ? portalLaneFeedback(marked, pick) : null;
  const correct = result === "both";
  const focusCell = (index: number) => {
    const button = cells.current[index];
    button?.focus({ preventScroll: true });
    button?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  useLayoutEffect(() => {
    if (needsFocus.current === "heading") heading.current?.focus();
    else if (needsFocus.current === "first") focusCell(0);
    needsFocus.current = null;
  });

  const setPattern = (index: number) => {
    if (round === index && pick === null && focused === 0) {
      focusCell(0);
      return;
    }
    needsFocus.current = index === PORTAL_PRACTICE_PATTERNS.length ? "heading" : "first";
    setRound(index);
    setPick(null);
    setFocused(0);
  };

  return <section className="ocellus-portal-practice" aria-labelledby={OCELLUS_PORTAL_HEADING}>
    <span className="trainer-eyebrow">OPTIONAL PHASE 2 SCHEMATIC</span>
    <h2 id={OCELLUS_PORTAL_HEADING} ref={heading} tabIndex={-1}>
      {complete ? "Five patterns complete" : "Read the portal lanes"}
    </h2>
    <p>Practise matching two arm indices on this untimed chart. It does not show where to stand,
      which tiles are safe, or which way projectiles move. Phase 2 is not playable here.</p>

    {marked && <>
      <h3>Pattern {round + 1} of {PORTAL_PRACTICE_PATTERNS.length}</h3>
      <p id="ocellus-portal-cue"><strong>Marked indices:</strong> E/W arm {marked[0]} (column);
        N/S arm {marked[1]} (row).</p>
      <p id="ocellus-portal-keys">Pick their crossing on the chart. Click or tap a square,
        or use the arrow keys and press Enter or Space.</p>
      <p className="ocellus-portal-axes">Columns: E/W index · Rows: N/S index</p>
      <div className="ocellus-portal-board" role="group" aria-label="Schematic portal arm index chart"
        aria-describedby="ocellus-portal-cue ocellus-portal-keys">
        <span className="ocellus-portal-slot" aria-hidden="true" />
        {PORTAL_ARM_INDEXES.map(x => <span key={"column-" + x} className="ocellus-portal-slot"
          aria-hidden="true" data-marked={x === marked[0]}>{x === marked[0] ? "▾ " : ""}{x}</span>)}
        {PORTAL_ARM_INDEXES.map(y => <React.Fragment key={y}>
          <span className="ocellus-portal-slot" aria-hidden="true" data-marked={y === marked[1]}>
            {y === marked[1] ? "▸ " : ""}{y}
          </span>
          {PORTAL_ARM_INDEXES.map(x => {
            const index = y * slots + x;
            const picked = pick?.[0] === x && pick[1] === y;
            return <button key={x} type="button" className="ocellus-portal-cell" aria-label={`E/W arm index ${x}, N/S arm index ${y}`}
              tabIndex={index === focused ? 0 : -1}
              ref={node => { cells.current[index] = node; }}
              onFocus={() => setFocused(index)}
              data-column={x === marked[0]} data-row={y === marked[1]}
              data-feedback={picked ? (correct ? "correct" : "wrong") : undefined}
              onClick={() => { if (!correct) setPick([x, y]); }}
              onKeyDown={event => {
                const move = movements[event.key];
                if (!move) return;
                event.preventDefault();
                event.stopPropagation();
                const nextIndex = bound(y + move[1]) * slots + bound(x + move[0]);
                focusCell(nextIndex);
              }}>
              <span aria-hidden="true">{picked ? (correct ? "✓" : "×") : ""}</span>
            </button>;
          })}
        </React.Fragment>)}
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className="ocellus-portal-feedback"
        data-kind={result ? correct ? "correct" : "wrong" : undefined}>{result && messages[result]}</p>
    </>}
    {complete && <p>You matched both marked arm indices in all five patterns.</p>}

    <div className="ocellus-portal-actions">
      {complete ? <button type="button" className="ocellus-tutorial-button" onClick={() => setPattern(0)}>Practise again</button> : <>
        <button type="button" className="ocellus-tutorial-button" disabled={!correct} onClick={() => setPattern(round + 1)}>
          {round + 1 < PORTAL_PRACTICE_PATTERNS.length ? "Next pattern" : "Finish practice"}
        </button>
        <button type="button" className="ocellus-tutorial-button" onClick={() => setPattern(round)}>Retry this pattern</button>
      </>}
      <button type="button" className="ocellus-tutorial-button" onClick={back}>Back to lessons</button>
      <button type="button" className="ocellus-tutorial-button" onClick={close}>Close lessons</button>
    </div>

    <details className="ocellus-portal-source">
      <summary>What these patterns represent</summary>
      <p>Two recorded Normal solo attempts by the same player in the <a href="https://blert.io/sessions/f75621de-c340-47c3-9226-9f4cd87e6bcc"
        target="_blank" rel="noopener noreferrer">17th December 2026 Blert session (opens a new tab)</a> had the same first five pairs.
        The numbers 0–5 are tracker arm indices, not in-game tile coordinates or compass positions.</p>
      <p>Colors and shapes here do not reproduce in-game cues. The chart has no timer, damage, movement,
        switches, or rules for other portal patterns.</p>
    </details>
  </section>;
}
