export function rutaIconoArcano(name) {
  const nombre = String(name).toLowerCase().trim();
  if (nombre.startsWith("zid-an ")) return `assets/relic_contents/${nombre.replaceAll(/\s+/g, "-")}.webp`;
  if (!/^arcane |^(primary|secondary) deadhead$/.test(nombre)) return "";
  return `assets/relic_contents/${nombre.replaceAll(/\s+/g, "_").replaceAll(/[^a-z0-9_]/g, "")}.webp`;
}

export function rutaIconoContenido(name) {
  const arcano = rutaIconoArcano(name);
  if (arcano) return arcano;
  const slug = String(name).toLowerCase().trim().replaceAll(/\s+/g, "_").replaceAll(/[^a-z0-9_]/g, "");
  return `assets/relic_contents/${slug}.webp`;
}

export const ICONOS_ITEMS = {
  "/Lotus/Types/Items/MiscItems/KahlCreds": "assets/items/kahl_stock.webp",
  "/Lotus/Types/Items/MiscItems/SteelEssence": "assets/items/steel_essence.webp",
  "/Lotus/Types/Recipes/Components/UmbraFormaBlueprint": "assets/relic_contents/umbra_forma.webp",
  "/Lotus/Types/Items/MiscItems/FormaUmbra": "assets/relic_contents/umbra_forma.webp",
  "/Lotus/Types/Items/MiscItems/Kuva": "assets/relic_contents/kuva.webp",
  "/Lotus/Types/Items/MiscItems/Forma": "assets/relic_contents/forma.webp",
  "/Lotus/Types/Recipes/Components/FormaBlueprint": "assets/relic_contents/forma.webp",
  "/Lotus/Upgrades/Mods/FusionBundles/EvergreenLoginRewardFusionBundle": "assets/items/endo.webp",
  "/Lotus/Upgrades/Mods/FusionBundles/CircuitSilverSteelPathFusionBundle": "assets/items/endo.webp",
  "/Lotus/Types/BoosterPacks/RandomSyndicateProjectionPack": "assets/items/relic_pack.webp",
  "/Lotus/Types/Items/MiscItems/RivenIdentifier": "assets/items/riven_cipher.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAmar": "assets/items/archon_shard_crimson.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalAmarMythic": "assets/items/archon_shard_crimson.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalNira": "assets/items/archon_shard_amber.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalBoreal": "assets/items/archon_shard_azure.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalBorealMythic": "assets/items/archon_shard_azure_tau.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalNiraMythic": "assets/items/archon_shard_amber_tau.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalViolet": "assets/items/archon_shard_violet.webp",
  "/Lotus/Types/Gameplay/NarmerSorties/ArchonCrystalOrange": "assets/items/archon_shard_topaz.webp",
  EntratiLabSyndicate: "assets/items/cavia_standing.webp",
  "/Lotus/Types/Gameplay/Zariman/Resources/VoidAngelItem": "assets/relic_contents/voidplume_pinion.webp",
  "/Lotus/Types/Items/MiscItems/RivenFragment": "assets/relic_contents/riven_sliver.webp",
  "/Lotus/Types/CreditBundles/150000Credits": "assets/relic_contents/credits.webp",
  "/Lotus/Types/Game/Projections/T5VoidProjectionImmortalABronze": "assets/relic_tiers/requiem.webp",
  "/Lotus/Types/Game/Projections/T5VoidProjectionImmortalBBronze": "assets/relic_tiers/requiem.webp",
  "/Lotus/Types/Game/Projections/T5VoidProjectionImmortalCBronze": "assets/relic_tiers/requiem.webp",
  "/Lotus/Types/Game/Projections/T5VoidProjectionImmortalDBronze": "assets/relic_tiers/requiem.webp",
  "/Lotus/Types/Restoratives/Consumable/NemesisBait": "assets/items/requiem_ultimatum.webp",
  "/Lotus/Types/Gameplay/Eidolon/Resources/SentientSecretItem": "assets/items/riven_transmuter.webp",
  "/Lotus/Types/Gameplay/Duviri/Resource/DuviriDragonDropItem": "assets/relic_contents/pathos_clamp.webp",
  "/Lotus/Types/Items/MiscItems/WeaponPrimaryArcaneUnlocker": "assets/items/primary_arcane_adapter.webp",
  "/Lotus/Types/Items/MiscItems/WeaponSecondaryArcaneUnlocker": "assets/items/secondary_arcane_adapter.webp",
  "/Lotus/Types/Items/MiscItems/UtilityUnlocker": "assets/relic_contents/exilus_warframe_adapter.webp",
  "/Lotus/Types/Items/MiscItems/WeaponUtilityUnlocker": "assets/relic_contents/exilus_weapon_adapter.webp",
  "/Lotus/Types/Items/MiscItems/OrokinCatalyst": "assets/items/orokin_catalyst.webp",
  "/Lotus/Types/Items/MiscItems/OrokinReactor": "assets/items/orokin_reactor.webp",
  "/Lotus/Types/Items/MiscItems/WeaponArchGunArcaneUnlocker": "assets/items/archgun_arcane_adapter.svg",
  "/Lotus/Types/Recipes/Components/OrokinCatalystBlueprint": "assets/items/orokin_catalyst.webp",
  "/Lotus/Types/Recipes/Components/OrokinReactorBlueprint": "assets/items/orokin_reactor.webp",
  "/Lotus/Types/Items/MiscItems/DistillPoints": "assets/relic_contents/vosfor.webp",
  "/Lotus/Types/Boosters/AffinityBooster3DayStoreItem": "assets/items/affinity_booster_3d.webp",
  "/Lotus/Types/Boosters/CreditBooster3DayStoreItem": "assets/items/affinity_booster_3d.webp",
  "/Lotus/Types/Boosters/ModDropChanceBooster": "assets/items/mod_drop_booster_3d.webp",
  "/Lotus/Types/Items/MiscItems/FormaAura": "assets/relic_contents/aura_forma.webp",
  "/Lotus/Types/Items/MiscItems/RivenSplicer": "assets/items/riven_splicer.webp",
  "/Lotus/Types/Items/MiscItems/SchismKey": "assets/aya.webp",
  "/Lotus/Types/Gameplay/TauPerita/Resources/TauPeritaResourceUncommon": "assets/items/distilled_lashali.webp",
  "/Lotus/Types/Gameplay/Duviri/Resource/DuviriEndlessItem": "assets/relic_contents/gallium.webp",
  "/Lotus/Types/Items/MiscItems/HekNavCode": "assets/relic_contents/nav_coordinate.webp",
};

const ICONOS_POR_NOMBRE = {
  "Archgun Arcane Adapter": "assets/items/archgun_arcane_adapter.svg",
  "Kavasa Prime": "assets/relic_contents/kavasa_prime_kubrow_collar.webp",
};

export function iconoObjeto(nombre) {
  return ICONOS_POR_NOMBRE[nombre] || rutaIconoContenido(nombre);
}

export function iconoItem(item) {
  if (!item || typeof item !== "object") return "";
  if (typeof item.img === "string" && item.img) return item.img;
  if (typeof item.uniqueName === "string" && ICONOS_ITEMS[item.uniqueName]) {
    return ICONOS_ITEMS[item.uniqueName];
  }
  if (item.riven) return "assets/mods/veiled_riven.webp";
  if (typeof item.nombre === "string") return ICONOS_POR_NOMBRE[item.nombre] || "";
  if (item.nombre && typeof item.nombre === "object") {
    return ICONOS_POR_NOMBRE[item.nombre.en] || "";
  }
  return "";
}

export function iconoMoneda(moneda) {
  if (!moneda || typeof moneda !== "object") return "";
  if (typeof moneda.img === "string" && moneda.img) return moneda.img;
  if (typeof moneda.uniqueName === "string" && ICONOS_ITEMS[moneda.uniqueName]) {
    return ICONOS_ITEMS[moneda.uniqueName];
  }
  return "";
}
