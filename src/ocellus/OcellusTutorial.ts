import type { EventKind, Tile, AttackStyle, PhaseFrame } from "./Phase4Rules";
import { PLAYER_SPAWN, CYCLE_TICKS, LEAD_IN_TICKS, bossOverheadAt, inNearSquare, inPlatform, isHole, specialStyle, stageAt } from "./Phase4Rules";
import { RIFT_CHARGE_TICKS } from "./OcellusPresentation";
import type { Effect, FightStats } from "./Phase4Simulation";

type Drill = "inner" | "outer" | "explosion" | "fragment" | "prayer" | "rift" | "deflect";
export type TutorialId = "inner" | "outer" | "explosion" | "fragment" | "outer-fragment" |
  "prayer-melee" | "prayer-range" | "prayer-magic" | "rift" | "deflect";
export type TutorialLesson = Readonly<{
  id: TutorialId;
  kind: Drill;
  title: string;
  instruction: string;
  start: number;
  end: number;
  tile: Tile;
  seed: number;
  events: readonly EventKind[];
  floorDamage?: boolean;
}>;
export type TutorialState = Readonly<{
  lesson: TutorialId;
  status: "active" | "passed" | "retry";
  guidance: string;
  blocked: number;
  unblocked: number;
  practiceGear?: boolean;
}>;

const RING_START: Tile = { x: 5, y: 3 };
const TRAINING_SEED = 42;
const RIFT_SPAWN_TICK = LEAD_IN_TICKS + CYCLE_TICKS - 1;
const EXPLOSION_GOAL = 3;
const DEFAULTS = { tile: PLAYER_SPAWN, seed: TRAINING_SEED };

const prayerLesson = (style: AttackStyle, label: string): TutorialLesson => {
  // Choose reproducible real seeds rather than changing the game's style roll.
  let seed = 0;
  while (specialStyle(seed, 1, 0) !== style) seed++;
  return {
    ...DEFAULTS, id: `prayer-${style}`, kind: "prayer", title: `Protect from ${label}`,
    instruction: `Open the Prayer tab. When the boss gives the ${label.toLowerCase()} warning, activate Protect from ${label} and keep it active until the hit. Correct prayer still allows a small hit.`,
    start: 29, end: 37, seed, events: ["special-tell", "special-hit"],
  };
};

export const OCELLUS_TUTORIAL_LESSONS: readonly TutorialLesson[] = [
  { ...DEFAULTS, id: "inner", kind: "inner", title: "Inner void", start: 6, end: 10,
    tile: RING_START, events: ["inner-start"], floorDamage: true,
    instruction: "Click a tile outside the five-by-five centre before the inner flood deals damage. The edge of the purple floor is the boundary." },
  { ...DEFAULTS, id: "outer", kind: "outer", title: "Outer void", start: 37, end: 44,
    events: ["outer-start"], floorDamage: true,
    instruction: "Move into the five-by-five square around Ocellus before the outer flood starts hurting. Use the ring; the boss's own footprint blocks movement." },
  { ...DEFAULTS, id: "explosion", kind: "explosion", title: "Dodge explosions", start: 13, end: 28,
    events: ["explosion-mark", "explosion-hit"],
    instruction: "Dodge three explosions, including one one-tile dodge for the speed bonus. Move as the mark is about to appear, not after it appears. The impact checks the tile you started the tick on." },
  { ...DEFAULTS, id: "fragment", kind: "fragment", title: "Recover lifeforce", start: 8, end: 37,
    events: ["inner-start", "lifeforce-tell", "lifeforce-hit", "orb-mature", "orb-expire"],
    floorDamage: true,
    instruction: "Recover the inner-void fragment. Find the forming turquoise fragment and stand on it once it becomes solid. Wait for the green heal; the forming fragment cannot be collected early." },
  { ...DEFAULTS, id: "outer-fragment", kind: "fragment", title: "Recover outer lifeforce",
    start: 38, end: 61, tile: RING_START, floorDamage: true,
    events: ["outer-start", "lifeforce-tell", "lifeforce-hit", "orb-mature", "orb-expire"],
    instruction: "Stay in the inner ring. The outer-void fragment appears far from where you entered the ring. Take the ring around the boss and collect the fragment once it becomes solid." },
  prayerLesson("melee", "Melee"), prayerLesson("range", "Range"), prayerLesson("magic", "Magic"),
  { ...DEFAULTS, id: "rift", kind: "rift", title: "Destroy void rifts", start: 64,
    end: RIFT_SPAWN_TICK + RIFT_CHARGE_TICKS,
    events: ["rift-spawn"],
    instruction: "Attack both Void Rifts before their yellow charge bars fill. Ordinary ranged and melee attacks hit the rifts for max damage. A kill lets you attack again immediately." },
  { ...DEFAULTS, id: "deflect", kind: "deflect", title: "Read the boss overhead", start: 39, end: 60,
    tile: RING_START, events: ["outer-start"],
    instruction: "Use a ranged weapon and wait for Deflect Range to block the hit. Then use a melee weapon from the ring or cast a spell from the Spellbook while the overhead is still active." },
];

export function tutorialLesson(id: TutorialId): TutorialLesson {
  const lesson = OCELLUS_TUTORIAL_LESSONS.find(lesson => lesson.id === id);
  if (!lesson) throw new Error("Unknown Ocellus tutorial lesson");
  return lesson;
}

export function initialTutorial(id: TutorialId): TutorialState {
  return { lesson: id, status: "active", guidance: tutorialLesson(id).instruction, blocked: 0, unblocked: 0 };
}

/** Credit a resolved ranged block and then a permitted SDK attack launch.
 * A melee or magic miss still shows that the attack style was allowed.
 */
export function recordTutorialAttack(
  state: TutorialState, frameAtLaunch: PhaseFrame, style: string, deflected: boolean,
): TutorialState {
  if (state.lesson !== "deflect" || state.status !== "active" || bossOverheadAt(frameAtLaunch) !== "Deflect Range") return state;
  if (deflected) return style === "range" ? { ...state, blocked: state.blocked + 1 } : state;
  const followup = style === "stab" || style === "slash" || style === "crush" || style === "magic";
  if (!state.blocked || !followup) return state;
  return { ...state, unblocked: state.unblocked + 1 };
}

type Observation = Readonly<{
  frame: PhaseFrame;
  startTile: Tile;
  hp: number;
  stats: Readonly<FightStats>;
  effects: readonly Effect[];
  tell: string | null;
  orbs: readonly { maturesAt: number }[];
}>;

export function assessTutorial(state: TutorialState, observation: Observation): TutorialState {
  if (state.status !== "active") return state;
  const lesson = tutorialLesson(state.lesson);
  const { frame, stats, effects, hp, startTile, tell, orbs } = observation;
  const passed = (guidance: string): TutorialState => ({ ...state, status: "passed", guidance });
  const retry = (guidance: string): TutorialState => ({ ...state, status: "retry", guidance });
  const coach = (guidance: string): TutorialState => ({ ...state, guidance });
  if (hp <= 0) return retry("You ran out of Hitpoints. Restart the drill and try the cue again.");
  switch (lesson.kind) {
    case "inner":
    case "outer": {
      const inside = inNearSquare(startTile);
      const inner = lesson.kind === "inner";
      if (frame.tick >= lesson.end) {
        return inPlatform(startTile) && !isHole(startTile) && (inner ? !inside : inside)
          ? passed(inner ? "You were outside the centre when the inner void became dangerous." :
            "You were inside the ring when the outer void became dangerous.")
          : retry(inner ? "The centre was unsafe when damage began. Leave the purple square earlier." :
            "The outer tiles were unsafe when damage began. Enter the five-by-five ring earlier.");
      }
      return inside === inner
        ? coach(inner ? "Move out of the centre now." : "Move into the ring now.")
        : coach("Hold a safe tile until the void becomes dangerous.");
    }
    case "explosion": {
      if (stats.explosionsDodged >= EXPLOSION_GOAL && stats.speedBonusDodges >= 1)
        return passed("Three explosions dodged, including a one-tile dodge for the attack-speed bonus.");
      if (frame.tick >= lesson.end) return retry(stats.explosionsDodged < EXPLOSION_GOAL
        ? "Queue a step on the warning beat, before the tile is marked. Move again for the next warning."
        : "You dodged the blasts, but missed the speed bonus. End one tile from the mark; click an adjacent tile.");
      const progress = `${stats.explosionsDodged}/${EXPLOSION_GOAL} dodges · ${Math.min(stats.speedBonusDodges, 1)}/1 bonus.`;
      const next = stageAt(frame.tick + 1).events.some(event => event.kind === "explosion-mark");
      return coach((next ? "Step now — the mark is next. " :
        frame.events.some(event => event.kind === "explosion-mark") ? "Impact next. " : "Watch for the next warning. ") + progress);
    }
    case "fragment":
      if (stats.fragmentsCollected && stats.returned > 0) return passed("Lifeforce returned. You collected the fragment after it was ready.");
      if (stats.fragmentsExpired || frame.tick >= lesson.end) return retry("The fragment expired. Move onto its tile as it turns solid.");
      return coach(stats.fragmentsCollected ? "Fragment collected — watch for the green heal." :
        orbs.some(orb => frame.tick >= orb.maturesAt) ? "The fragment is ready. Move onto its tile now." :
        orbs.length ? "Move towards the forming fragment. Stay until it turns solid." :
        (lesson.id === "outer-fragment" ? "Stay in the centre ring and watch for the fragment across it." :
          "Wait for the turquoise fragment to form outside the centre."));
    case "prayer":
      if (stats.specialsDefended) return passed("Correct protection prayer at impact. The smaller hit is expected.");
      if (stats.specialsTotal || frame.tick >= lesson.end) return retry("The matching protection prayer was not active at impact. Switch on the warning and leave it on.");
      return coach(tell?.startsWith("Incoming") ? tell : frame.tick < 32
        ? "Open the Prayer tab and watch the boss." : state.guidance);
    case "rift":
      if (stats.riftsSpawned && stats.riftsKilled === stats.riftsSpawned) return passed("Both rifts destroyed before eruption.");
      if (effects.some(effect => effect.kind === "rift-detonate") || frame.tick >= lesson.end)
        return retry("A rift reached full charge. Click each rift and use ordinary ranged or melee attacks.");
      return coach(stats.riftsSpawned
        ? `Destroy the rifts before the yellow bars fill. ${stats.riftsKilled}/${stats.riftsSpawned}`
        : "Get ready to click the rifts that appear around the platform.");
    case "deflect":
      if (state.blocked > 0 && state.unblocked > 0) return passed("The overhead blocked ranged. An attack using another style was allowed while it stayed active.");
      if (frame.tick >= lesson.end) return retry("Use ranged first, then switch to melee or magic while Deflect Range is still active.");
      return coach(state.blocked ? "Ranged was blocked. Switch to melee and attack again, or cast Ice or Blood Barrage from the Spellbook." :
        "Check the boss's overhead. Equip a ranged weapon, attack and wait for the block.");
  }
}
