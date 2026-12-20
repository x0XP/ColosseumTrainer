import { Ammo, RangedWeapon, SDK_ITEM_CATALOG, dressPlayer, parseLoadout } from "osrs-sdk";
import type { Loadout, Player, Weapon } from "osrs-sdk";

export const OCELLUS_LOADOUT: Loadout = {
  name: "Ocellus / Ranged",
  equipment: {
    weapon: 20997, offhand: null,
    helmet: 27235, necklace: 33639, cape: 28951,
    ammo: 11212, chest: 27238, legs: 27241,
    feet: 31097, gloves: 26235, ring: 28310,
  },
  inventory: [
    22325, 12926, 12695, 2444,
    6685, 6685, 6685, 6685,
    6685, 6685, 3024, 3024,
    6685, 6685, 3024, 3024,
    6685, 6685, 3024, 3024,
    6685, 6685, 6685, 3024,
    6685, 6685, 3024, 3024,
  ],
};

// Check the SDK-resolved items from normal reset, not saved IDs or the editor state.
export function supportsDeflectDrill(player: Pick<Player, "equipment" | "inventory" | "ammunitionFor">): boolean {
  const worn = player.equipment.weapon;
  const available = [worn, ...player.inventory];
  const canEquip = (item: Weapon): boolean => item === worn || !item.isTwoHander ||
    !worn || !player.equipment.offhand || player.inventory.some(slot => !slot);
  // The built-in Ancients spellbook supplies a magic follow-up even without
  // a carried melee or powered magic weapon.
  return available.some(item => {
    if (!(item instanceof RangedWeapon) || !canEquip(item)) return false;
    const compatible = item.compatibleAmmo();
    return !compatible.length || !!player.ammunitionFor(item) ||
      player.inventory.some(ammo => ammo instanceof Ammo && compatible.includes(ammo.itemName));
  });
}

/** This changes only an attempt's Player, not settings or the user's saved Loadout. */
export function equipDeflectPracticeGear(player: Player): boolean {
  if (supportsDeflectDrill(player)) return false;
  const practice = parseLoadout(SDK_ITEM_CATALOG, OCELLUS_LOADOUT);
  if (practice.kind !== "parsed") throw new Error("Invalid Ocellus Deflect Range practice loadout");
  dressPlayer(player, practice.loadout);
  return true;
}
