import { presentationAt, OCELLUS_DEATH_TICKS, OCELLUS_DEATH_CYCLES, OCELLUS_VICTORY_COUNTDOWN, OCELLUS_DEATH_EFFECTS, RIFT_BURST_EFFECT, RIFT_DESPAWN_CYCLES, RIFT_DETONATE_CYCLES, RIFT_DESPAWN_TICKS, RIFT_DETONATE_COUNTDOWN, riftBurstVisual, areaCueVolume } from "../OcellusPresentation";
import { OCELLUS_ASSETS } from "../Assets";
import { stageAt, specialStyle } from "../Phase4Rules";

describe("Ocellus Phase 4 native animation and server sound cues", () => {
  const p = (tick: number) => presentationAt(stageAt(tick), 42);
  const audio = (tick: number) => p(tick).sounds.map((sound) => sound.id);

  test("lead-in shout and original 2-tick boss rise/4-tick landing", () => {
    expect(audio(5)).toContain(12490);
    expect(p(7).bossAnimation).toBeNull();
    expect(p(8).bossAnimation).toBe(14863);
    expect(p(29).bossAnimation).toBe(14865);
    expect(p(30).bossAnimation).toBeNull();
    expect(audio(39)).toContain(12497);
    expect(p(68).bossAnimation).toBe(14863);
    expect(p(89).bossAnimation).toBe(14865);
  });

  test("the inner lifeforce hit alone gives Ocellus its hovering cache animation", () => {
    expect(p(11).bossAnimation).toBeNull();
    expect(p(42).bossAnimation).toBe(14855);
    expect(p(58).bossAnimation).toBe(14856);
    expect(p(57).bossAnimation).toBeNull();
    expect(p(118).bossAnimation).toBe(14856);
    expect(p(11).playerSpotAnims).toContain(4313);
    expect(p(12).bossSpotAnims).toContain(4316);
    expect(p(42).playerSpotAnims).toContain(4313);
    expect(p(43).bossSpotAnims).not.toContain(4316);
  });

  test("original explosion warnings and repeated marking sounds", () => {
    expect(p(14).playerSpotAnims).toContain(4340);
    expect(audio(14)).toContain(12638);
    expect(audio(17)).toContain(12537);
    expect(audio(19)).toContain(12537);
    expect(p(45).playerSpotAnims).toContain(4340);
    expect(audio(45)).toContain(12638);
    expect(audio(48)).toContain(12537);
  });

  test("transition visual poses and verified fractional sound offsets", () => {
    for (const start of [24, 52] as const) {
      const absolute = 8 + start;
      expect(p(absolute).bossAnimation).toBe(14844);
      const style = specialStyle(42, 1, start === 24 ? 0 : 1);
      const a = (delta: number) => p(absolute + delta).sounds;
      if (style === "melee") {
        expect(a(0)).toContainEqual({ id: 12572, delayMs: 60 });
        expect(a(5)).toContainEqual({ id: 12567, delayMs: 60 });
      } else if (style === "range") {
        expect(a(4)).toContainEqual({ id: 12555, delayMs: 240 });
        expect(a(5)).toContainEqual({ id: 12556, delayMs: 60 });
      } else {
        expect(a(2)).toContainEqual({ id: 12554, delayMs: 120 });
      }
    }
  });

  test("the original 3D NPC cache animation identities are preserved", () => {
    const boss = OCELLUS_ASSETS.npcs.ocellus;
    expect(boss.id).toBe(16677);
    expect(boss.animations.idle).toBe(14840);
    expect(boss.animations.walk).toBe(14849);
    expect(boss.animations.deflect).toBe(14863);
    expect(boss.animations.deflectLoop).toBe(14864);
    expect(boss.animations.deflectLand).toBe(14865);
    expect(boss.animations.lifeforceCast).toBe(14855);
    expect(boss.animations.lifeforceEnd).toBe(14856);
    expect(boss.animations.transitionCast).toBe(14844);
    expect(boss.animations.death).toBe(14872);

    const rift = OCELLUS_ASSETS.npcs.voidRift;
    expect(rift.id).toBe(16678);
    expect(rift.animations.idle).toBe(14895);
    expect(rift.animations.spawn).toBe(14896);
    expect(rift.animations.death).toBe(14897);
    expect(rift.animations.detonate).toBe(14898);
  });

  test("multiple simultaneous Void Rift detonations create just one native flare", () => {
    expect(riftBurstVisual([{ kind: "rift-detonate" }])).toBe(RIFT_BURST_EFFECT);
    expect(riftBurstVisual([
      { kind: "rift-detonate" }, { kind: "rift-detonate" },
      { kind: "damage" }, { kind: "rift-detonate" },
    ])).toBe(RIFT_BURST_EFFECT);
    expect(riftBurstVisual([{ kind: "rift-spawn" }, { kind: "damage" }])).toBeNull();
  });

  test("the death sequence and its three cache effects occupy fifteen ticks", () => {
    expect(OCELLUS_DEATH_TICKS).toBe(15);
    expect(OCELLUS_DEATH_EFFECTS).toEqual([4274, 4275, 4276]);
    expect(RIFT_BURST_EFFECT).toBe(4306);
  });
});

test("the post-release void-bomb warning is boosted independently",()=>{
 expect(areaCueVolume(12638)).toBe(.2);
 for(const id of [12490,12497,12537,12572,12567,12555,12556,12554])expect(areaCueVolume(id)).toBe(.1);
});

test("the victory countdown does not consume the first death-animation tick",()=>{
 expect(OCELLUS_DEATH_CYCLES).toBe(440);
 let remaining=OCELLUS_VICTORY_COUNTDOWN;
 remaining--; // postTick on the killing tick, before any elapsed animation tick
 expect(remaining).toBe(OCELLUS_DEATH_TICKS);
 for(let elapsed=1;elapsed<OCELLUS_DEATH_TICKS;elapsed++){
  remaining--;
  expect(remaining).toBeGreaterThan(0);
 }
 remaining--;
 expect(remaining).toBe(0);
 expect((OCELLUS_VICTORY_COUNTDOWN-1)*30).toBeGreaterThanOrEqual(OCELLUS_DEATH_CYCLES);
 expect((OCELLUS_VICTORY_COUNTDOWN-2)*30).toBeLessThan(OCELLUS_DEATH_CYCLES);
});

test("Rift despawn begins on the kill tick and detonation retains both native ticks",()=>{
 expect(RIFT_DESPAWN_TICKS*30).toBe(RIFT_DESPAWN_CYCLES);
 expect((RIFT_DETONATE_COUNTDOWN-1)*30).toBe(RIFT_DETONATE_CYCLES);
 expect(RIFT_DESPAWN_TICKS).toBe(1);
 expect(RIFT_DETONATE_COUNTDOWN).toBe(3);
});

test("both complete cycles match the recorded boss action offsets and warning sounds",()=>{
 for(const base of [8,68,128]){
 const frames=Array.from({length:60},(_,i)=>presentationAt(stageAt(base+i),42));
 expect(frames.flatMap((p,i)=>p.bossAnimation===null?[]:[[i,p.bossAnimation]])).toEqual([[0,14863],[21,14865],[24,14844],[34,14855],[50,14856],[52,14844]]);
 expect(frames.flatMap((p,i)=>p.sounds.some(s=>s.id===12537)?[i]:[])).toEqual([9,11,13,15,17,19,40,42,44,46,48,50]);
 expect(frames.flatMap((p,i)=>p.playerSpotAnims.includes(4340)?[i]:[])).toEqual([6,37]);
 }
});
