import type { AttackStyle, EventKind, PhaseFrame } from "./Phase4Rules";
import { bossOverheadAt, specialStyle } from "./Phase4Rules";

/** Original cache 2746 animation frames and server-triggered sound effects.
 * Delays are fractions of a 600ms RuneScape tick, measured from fight footage.
 * The SDK plays embedded sequence frame sounds separately.
 */
export type GameSound = Readonly<{ id: number; delayMs: number }>;
export type OcellusPresentation = Readonly<{
  bossAnimation: number | null;
  bossSpotAnims: readonly number[];
  playerSpotAnims: readonly number[];
  sounds: readonly GameSound[];
}>;

const cue = (id: number, delayMs = 0): GameSound => ({ id, delayMs });

/** Deterministic visual script, keyed to the simulator's actual fight tick. */
export function presentationAt(frame: PhaseFrame, seed: number, practiceEvents?: readonly EventKind[]): OcellusPresentation {
  const offset = frame.offset;
  const events = frame.events.map(({ kind }) => kind);
  const contains = (kind: string) => events.includes(kind as typeof events[number]);
  const bossSpotAnims: number[] = [];
  const playerSpotAnims: number[] = [];
  const sounds: GameSound[] = [];
  let bossAnimation: number | null = null;

  if (frame.stage === "lead-in" && frame.tick === 5) sounds.push(cue(12490));
  if (contains("inner-start")) bossAnimation = 14863; // 2-tick rise
  if (frame.stage === "inner-void" && offset === 21) bossAnimation = 14865; // land 1 tick before clear
  if (contains("outer-start")) sounds.push(cue(12497));
  if (contains("lifeforce-tell")) {
    // L2/L6: inner tell leaves hover 14864 active; only the outer tell casts.
    if(frame.stage==="outer-void")bossAnimation = 14855;
    playerSpotAnims.push(4313);
  }
  if (contains("lifeforce-hit") && frame.stage === "inner-void") {
    bossSpotAnims.push(4316);
  }
  if ((!practiceEvents || practiceEvents.includes("explosion-mark")) && frame.cycle > 0 && (offset === 6 || offset === 37)) {
    playerSpotAnims.push(4340);
    sounds.push(cue(12638));
  }
  if (contains("explosion-mark")) sounds.push(cue(12537));
  // L2/L6: the outer cast ends at rise+50, the sixth outer mark.
  if(frame.cycle>0&&offset===50)bossAnimation=14856;

  // Sound cues occur at these documented offsets from each special's tell.
  // The melee and ranged impact audio are not played for other styles.
  const specialsEnabled = !practiceEvents || practiceEvents.includes("special-tell");
  const transitionTell = specialsEnabled && (offset === 24 || offset === 52) ? offset : null;
  const transitionStart =
    specialsEnabled && offset >= 24 && offset <= 29 ? 24 :
    specialsEnabled && offset >= 52 && offset <= 57 ? 52 : null;
  const transitionStyle: AttackStyle | null = transitionStart === null
    ? null : specialStyle(seed, frame.cycle, transitionStart === 24 ? 0 : 1);
  if (transitionTell !== null) {
    bossAnimation = 14844;
    if (transitionStyle === "melee") sounds.push(cue(12572, 60));
  }
  if (transitionStart !== null) {
    const sinceTell = offset - transitionStart;
    if (transitionStyle === "melee" && sinceTell === 5) sounds.push(cue(12567, 60));
    if (transitionStyle === "range" && sinceTell === 4) sounds.push(cue(12555, 240));
    if (transitionStyle === "range" && sinceTell === 5) sounds.push(cue(12556, 60));
    if (transitionStyle === "magic" && sinceTell === 2) sounds.push(cue(12554, 120));
  }

  return { bossAnimation, bossSpotAnims, playerSpotAnims, sounds };
}

/** The boss's real death sequence is 440 client cycles, approximately 15 ticks.
 * The SDK detects death before postTick on the killing tick, so the victory
 * countdown must include that postTick in addition to all 15 elapsed ticks.
 * Keep logical NPC removal and victory on the same final tick. */
export const OCELLUS_DEATH_CYCLES = 440;
export const OCELLUS_DEATH_TICKS = Math.ceil(OCELLUS_DEATH_CYCLES / 30);
export const OCELLUS_VICTORY_COUNTDOWN = OCELLUS_DEATH_TICKS + 1;
/** Continue native visual playback through the death sequence while the
 * mechanic frame and attempt statistics stay frozen. The killing tick's
 * postTick consumes the extra countdown slot without advancing the age. */
export function visualTickAt(frameTick:number,victoryTicksLeft:number|null,won:boolean):number {
  if(won)return frameTick+OCELLUS_DEATH_TICKS;
  if(victoryTicksLeft===null)return frameTick;
  return frameTick+Math.max(0,Math.min(OCELLUS_DEATH_TICKS,OCELLUS_DEATH_TICKS-victoryTicksLeft));
}
/** Persistent map objects exist throughout the ready countdown and death.
 * World ticks continue across those periods; the mechanic clock does not. */
export function sceneryTickAt(worldTick:number,attemptStartTick:number):number {
  if(!Number.isFinite(worldTick)||!Number.isFinite(attemptStartTick))return 0;
  return Math.max(0,worldTick-attemptStartTick);
}
export const OCELLUS_DEATH_EFFECTS = [4274, 4275, 4276] as const;
export const RIFT_BURST_EFFECT = 4306;
export const RIFT_CHARGE_TICKS = 30;
/** Cache 2746: despawn 14897 has 30 cycles, detonate 14898 has 60.
 * Kill detection happens in the NPC attack step; detonation is scheduled
 * before it, so only detonation includes the current attack-step decrement. */
export const RIFT_DESPAWN_CYCLES=30;
export const RIFT_DETONATE_CYCLES=60;
export const RIFT_DESPAWN_TICKS=Math.ceil(RIFT_DESPAWN_CYCLES/30);
export const RIFT_DETONATE_COUNTDOWN=Math.ceil(RIFT_DETONATE_CYCLES/30)+1;

/** A simultaneous group of Rift detonations is one player-wide flare,
 * not one restarted spotanim per dying NPC. */
export function riftBurstVisual(effects: readonly Readonly<{ kind: string }>[]): number | null {
  return effects.some(({ kind }) => kind === "rift-detonate") ? RIFT_BURST_EFFECT : null;
}

/** 28 Oct 2026 increased the pre-bomb warning's volume. The actual server
 * gain is not published; use a conservative 2x trainer-only gain relative
 * to other cues, preserving the native waveform and both audio toggles. */
export function areaCueVolume(id:number):number {return id===12638?0.2:0.1;}

/** The mechanic frame is deliberately frozen during victory. Do not
 * report its obsolete combat prayer as an active overhead on a dead boss. */
export function displayedBossOverhead(frame:PhaseFrame,hp:number):ReturnType<typeof bossOverheadAt>{
 return hp>0?bossOverheadAt(frame):"None";
}
