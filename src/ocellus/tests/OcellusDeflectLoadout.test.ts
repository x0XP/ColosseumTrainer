import { Player, SDK_ITEM_CATALOG, Settings } from "osrs-sdk";
import type { Item, Region, UnitEquipment } from "osrs-sdk";
import { equipDeflectPracticeGear, supportsDeflectDrill } from "../OcellusLoadout";

const item = (id: number) => SDK_ITEM_CATALOG.get(id)!.build();
const twBow = 20997;
const arrows = 11212;
const scythe = 22325;
const blowpipe = 12926;

function playerWith(weapon: number, carried: number[], ammo?: number) {
  const equipment: UnitEquipment = { weapon: item(weapon) as UnitEquipment["weapon"],
    ...(ammo ? { ammo: item(ammo) as UnitEquipment["ammo"] } : {}) };
  const inventory = Array.from({ length: 28 }, (_, index) =>
    carried[index] ? item(carried[index]) : null) as Item[];
  return new Player({} as Region, { x: 5, y: 3 }, { equipment, inventory });
}

test("melee-only gear gets a bow, correct ammunition and a usable switch only on the live player", () => {
  const player = playerWith(scythe, [scythe, 12695, 2444]);
  const previous = Settings.customLoadout;
  const selected = Settings.loadout;
  expect(supportsDeflectDrill(player)).toBe(false);
  expect(equipDeflectPracticeGear(player)).toBe(true);
  expect(player.equipment.weapon?.cacheItemId).toBe(twBow);
  expect(player.equipment.ammo?.cacheItemId).toBe(arrows);
  expect(player.inventory[0].cacheItemId).toBe(scythe);
  expect(supportsDeflectDrill(player)).toBe(true);
  expect(Settings.customLoadout).toBe(previous);
  expect(Settings.loadout).toBe(selected);
});

test("a genuine custom weapon switch and unchanged inventory are preserved", () => {
  for (const player of [playerWith(scythe, [blowpipe, 2444]), playerWith(twBow, [scythe, 2444], arrows)]) {
    const before = { inventory: player.inventory, equipment: player.equipment };
    expect(supportsDeflectDrill(player)).toBe(true);
    expect(equipDeflectPracticeGear(player)).toBe(false);
    expect(player.equipment).toBe(before.equipment);
    expect(player.inventory).toBe(before.inventory);
  }
});

test("a bow needs usable ammunition, but the manual spellbook supplies a fallback style", () => {
  expect(supportsDeflectDrill(playerWith(twBow, [scythe]))).toBe(false);
  expect(equipDeflectPracticeGear(playerWith(twBow, [2444], arrows))).toBe(false);
  expect(supportsDeflectDrill(playerWith(twBow, [arrows, scythe]))).toBe(true);
});
