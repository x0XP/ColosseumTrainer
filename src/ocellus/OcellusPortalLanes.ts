/**
 * First five non-null Blert tracker index pairs from two Normal solo attempts
 * by the same player on 2026-12-17. Observation snapshot: evidence 124edc90.
 * Session: https://blert.io/sessions/f75621de-c340-47c3-9226-9f4cd87e6bcc
 * Blert interpreter 854115c73e526921db19e58edddf01d18cd74332:
 * blertlib/src/timeline/interpret/ocellus.rs (zero-based arm indices).
 * These are not tile coordinates, accepted server positions, or launch cues.
 */
export type PortalArmPair = readonly [ew: number, ns: number];
export const PORTAL_ARM_INDEXES = [0, 1, 2, 3, 4, 5] as const;
export const PORTAL_PRACTICE_PATTERNS: readonly PortalArmPair[] = [
  [0, 1], [3, 1], [5, 1], [3, 3], [2, 2],
] as const;

// Feedback compares two opaque tracker indices on a diagram, not combat.
export function portalLaneFeedback(marked: PortalArmPair, selected: PortalArmPair) {
  if (marked[0] === selected[0]) return marked[1] === selected[1] ? "both" : "ew";
  return marked[1] === selected[1] ? "ns" : "neither";
}
