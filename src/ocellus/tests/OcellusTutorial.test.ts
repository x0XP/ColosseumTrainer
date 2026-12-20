import type { Projectile } from "osrs-sdk";
import { OcellusRegion } from "../OcellusRegion";
import { Phase4Simulation } from "../Phase4Simulation";
import type { FrameResult, GamePrayer } from "../Phase4Simulation";
import { assessTutorial, initialTutorial, OCELLUS_TUTORIAL_LESSONS, recordTutorialAttack, tutorialLesson } from "../OcellusTutorial";
import type { TutorialId, TutorialState } from "../OcellusTutorial";
import { PLAYER_SPAWN, specialStyle, stageAt } from "../Phase4Rules";
import type { Tile } from "../Phase4Rules";

const RING = { x: 5, y: 3 };
function run(
  id: TutorialId,
  inputs: (tick: number, previous?: FrameResult) => { tile?: Tile; before?: Tile; prayer?: GamePrayer } = () => ({}),
  afterStep?: (sim: Phase4Simulation, result: FrameResult) => void,
) {
  const lesson = tutorialLesson(id);
  const sim = new Phase4Simulation(lesson.seed, lesson);
  let state = initialTutorial(id);
  let hp = 99;
  let result: FrameResult | undefined;
  for (let tick = lesson.start; tick <= lesson.end && state.status === "active"; tick++) {
    const { tile = lesson.tile, before = tile, prayer = null } = inputs(tick, result);
    result = sim.step(tile, hp, prayer, before);
    for (const effect of result.effects) {
      if (effect.kind === "damage") hp -= effect.amount;
      if (effect.kind === "heal") hp += effect.amount;
    }
    afterStep?.(sim, result);
    state = assessTutorial(state, { ...result, stats: sim.snapshot().stats, startTile: before, hp });
  }
  return { state, result: result!, sim };
}

test("all lesson IDs are unique and start at verified encounter ticks", () => {
  expect(new Set(OCELLUS_TUTORIAL_LESSONS.map(({ id }) => id)).size).toBe(10);
  for (const lesson of OCELLUS_TUTORIAL_LESSONS) {
    const native = new Phase4Simulation(lesson.seed, lesson);
    expect(native.current().tick).toBe(lesson.start - 1);
    expect(native.upcoming().tick).toBe(lesson.start);
    expect(lesson.start).toBeLessThan(lesson.end);
  }
});

test.each([
  ["inner", PLAYER_SPAWN, RING, 10],
  ["outer", RING, PLAYER_SPAWN, 44],
] as const)("%s checks the actual start tile on the first damage tick", (id, safe, unsafe, tick) => {
  const win = run(id, () => ({ tile: safe }));
  expect(win.state.status).toBe("passed");
  expect(win.result.frame.tick).toBe(tick);
  expect(win.result.stats.voidFloorDamage).toBe(0);
  const late = run(id, t => t === tick ? { before: unsafe, tile: safe } : {});
  expect(late.state.status).toBe("retry");
  expect(late.result.stats.voidFloorDamage).toBeGreaterThan(0);
});

test("explosions require real early steps and at least one adjacent rather than two-tile dodge", () => {
  const a = PLAYER_SPAWN;
  function runDodge(distance: number) {
    let before = a;
    return run("explosion", tick => {
      if (!stageAt(tick).events.some(event => event.kind === "explosion-mark")) return { before };
      const tile = { x: before.x === a.x ? a.x + distance : a.x, y: a.y };
      const previous = before;
      before = tile;
      return { tile, before: previous };
    });
  }
  const winning = runDodge(1);
  expect(winning.state.status).toBe("passed");
  expect(winning.result.stats.explosionsDodged).toBe(3);
  expect(winning.result.stats.speedBonusDodges).toBe(3);
  const fastRun = runDodge(2);
  expect(fastRun.result.stats.explosionsDodged).toBe(6);
  expect(fastRun.result.stats.speedBonusDodges).toBe(0);
  expect(fastRun.state.status).toBe("retry");
  expect(run("explosion").state.status).toBe("retry");
});

test.each(["fragment", "outer-fragment"] as const)("%s does not pass until a legitimate fragment heal", (id) => {
  const stay = run(id);
  expect(stay.state.status).toBe("retry");
  expect(stay.result.stats.fragmentsExpired).toBe(1);
  const take = run(id, (_tick, prev) => prev?.orbs[0] ? { tile: prev.orbs[0].tile } : {});
  expect(take.state.status).toBe("passed");
  expect(take.result.stats.fragmentsCollected).toBe(1);
  expect(take.result.stats.returned).toBeGreaterThan(0);
  expect(take.result.frame.tick).toBe(id === "fragment" ? 24 : 49);
});

test.each(["melee", "range", "magic"] as const)("prayer %s checks at impact and preserves chip damage", (style) => {
  const id = `prayer-${style}` as const;
  const wrong = style === "magic" ? "melee" : "magic";
  expect(specialStyle(tutorialLesson(id).seed, 1, 0)).toBe(style);
  expect(run(id, tick => ({ prayer: tick === 37 ? wrong : style })).state.status).toBe("retry");
  const defend = run(id, tick => ({ prayer: tick === 37 ? style : wrong }));
  expect(defend.state.status).toBe("passed");
  expect(defend.result.stats.protectedSpecialDamage).toBeGreaterThan(0);
  expect(defend.result.stats.specialsDefended).toBe(1);
});

test("rift credit comes from defeating both before the real eruption deadline", () => {
  expect(run("rift").result.frame.tick).toBe(97);
  expect(run("rift").state.status).toBe("retry");
  const one = run("rift", undefined, (sim, frame) => {
    if (frame.frame.tick === 72) sim.removeRift(frame.rifts[0].id);
  });
  expect(one.state.status).toBe("retry");
  expect(one.result.stats.riftsKilled).toBe(1);
  const both = run("rift", undefined, (sim, frame) => {
    if (frame.frame.tick === 72) for (const rift of frame.rifts) sim.removeRift(rift.id);
  });
  expect(both.state.status).toBe("passed");
  expect(both.sim.snapshot().stats.riftsKilled).toBe(2);
});

test("Deflect Range drill requires the right launch order while the curse is active", () => {
  let state = initialTutorial("deflect");
  expect(recordTutorialAttack(state, stageAt(38), "range", true)).toBe(state);
  expect(recordTutorialAttack(state, stageAt(50), "crush", false)).toBe(state);
  expect(recordTutorialAttack(state, stageAt(51), "magic", true)).toBe(state);
  state = recordTutorialAttack(state, stageAt(51), "range", true);
  expect(recordTutorialAttack(state, stageAt(55), "burn", false)).toBe(state);
  expect(recordTutorialAttack(state, stageAt(55), "range", false)).toBe(state);
  expect(recordTutorialAttack(state, stageAt(61), "magic", false)).toBe(state);
  const sim = new Phase4Simulation();
  const frame = sim.step(PLAYER_SPAWN, 99, null);
  expect(assessTutorial(state, { ...frame, hp: 99, startTile: PLAYER_SPAWN }).status).toBe("active");
  state = recordTutorialAttack(state, stageAt(58), "slash", false);
  expect(assessTutorial(state, { ...frame, frame: stageAt(58), hp: 99, startTile: PLAYER_SPAWN }).status).toBe("passed");
});

test("the Deflect drill credits a real projectile block only when it resolves", () => {
  const region = new OcellusRegion([]);
  const state = () => (region as unknown as { tutorial: TutorialState }).tutorial;
  Object.assign(region, { tutorial: initialTutorial("deflect") });
  const beforeHit = jest.fn();
  const blocked = { attackStyle: "range", beforeHit } as unknown as Projectile;
  const melee = { attackStyle: "crush" } as Projectile;

  region.observeTutorialAttack(blocked, stageAt(43), true);
  region.observeTutorialAttack(melee, stageAt(43), false);
  expect(state().blocked).toBe(0);
  expect(state().unblocked).toBe(0);
  blocked.beforeHit();
  expect(beforeHit).toHaveBeenCalledTimes(1);
  expect(state().blocked).toBe(1);

  region.observeTutorialAttack(melee, stageAt(45), false);
  expect(state().unblocked).toBe(1);
});

test("normal and training worlds can coexist without mutation of normal rules", () => {
  const a = new Phase4Simulation(42);
  run("inner");
  run("rift");
  const b = new Phase4Simulation(42);
  expect(a.current().tick).toBe(0);
  for (let tick = 0; tick < 140; tick++) {
    expect(a.step(PLAYER_SPAWN, 99, null)).toEqual(b.step(PLAYER_SPAWN, 99, null));
  }
  const prayer = run("prayer-melee");
  expect(prayer.result.stats.explosionsTotal).toBe(0);
  expect(prayer.result.stats.drained).toBe(0);
});
