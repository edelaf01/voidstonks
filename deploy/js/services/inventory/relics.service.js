import { state } from "../../state.js";
import { TEXTS } from "../../config.js";
import { loadRelicsData } from "../../repositories/api.repository.js";
import { getSlug } from "../../utils/slugs.utils.js";
import { getPriceValue } from "../../repositories/storage.repository.js";
import {
    getPlayerOdds,
    rarityFromChance,
    relicOpenEV,
} from "../../utils/inventory/relic_drop_odds.utils.js";
import { getSetName } from "../../utils/ui_utils.js";
import { piezasSinReliquias, TIPOS_DE_PIEZA } from "../../utils/inventory/catalog_parts.js";


export function updateDucatsDB(itemsArray) {
    if (!state.ducatsDatabase) state.ducatsDatabase = {};
    const BP_NAMES = new Set(["Chassis", "Neuroptics", "Systems", "Harness", "Wings"]);

    itemsArray.forEach((item) => {
        item.components?.forEach((comp) => {
            if (comp.ducats <= 0) return;
            const fullName = TIPOS_DE_PIEZA.has(comp.name)
                ? `${item.name} ${comp.name}`
                : comp.name;
            state.ducatsDatabase[fullName] = { name: fullName, ducats: comp.ducats };
            if (BP_NAMES.has(comp.name)) {
                const bpName = `${fullName} Blueprint`;
                state.ducatsDatabase[bpName] = { name: bpName, ducats: comp.ducats };
            }
        });
    });
}

function processMissionRewards(rawData, activeDropsSet, addSource) {
    if (!rawData.missionRewards) return;
    for (const planet in rawData.missionRewards) {
        for (const node in rawData.missionRewards[planet]) {
            const d = rawData.missionRewards[planet][node];
            if (!d.rewards) continue;
            for (const rot in d.rewards) {
                const rewardsList = d.rewards[rot];
                if (!Array.isArray(rewardsList)) continue;
                rewardsList.forEach((i) => {
                    if (i.itemName?.includes("Relic")) {
                        activeDropsSet.add(i.itemName);
                        addSource(i.itemName, {
                            type: "mission",
                            location: `${node} (${planet})`,
                            mission: d.gameMode,
                            rotation: rot,
                            chance: i.chance,
                        });
                    }
                });
            }
        }
    }
}

function processBountySources(rawData, activeDropsSet, addSource) {
    const sources = [
        { data: rawData.cetusBountyRewards, name: "Cetus" },
        { data: rawData.solarisBountyRewards, name: "Fortuna" },
        { data: rawData.zarimanRewards, name: "Zariman" },
        { data: rawData.deimosRewards, name: "Deimos" },
    ];
    sources.forEach((src) => {
        if (!Array.isArray(src.data)) return;
        src.data.forEach((b) => {
            if (!b.rewards) return;
            for (const stage in b.rewards) {
                const rewardsList = b.rewards[stage];
                if (!Array.isArray(rewardsList)) continue;
                rewardsList.forEach((i) => {
                    if (i.itemName?.includes("Relic")) {
                        activeDropsSet.add(i.itemName);
                        addSource(i.itemName, {
                            type: "bounty",
                            location: `${src.name} Bounty`,
                            mission: b.bountyLevel || "Contrato",
                            rotation: stage,
                            chance: i.chance,
                        });
                    }
                });
            }
        });
    });
}

function processRelicDatabase(rawData, activeDropsSet) {
    state.allRelicNames = [];
    state.relicsDatabase = {};
    state.itemsDatabase = {};
    state.relicStatusDB = {};

    const ducatMap = {};
    if (state.ducatsDatabase) {
        Object.values(state.ducatsDatabase).forEach((item) => {
            ducatMap[item.name.toLowerCase().trim()] = item.ducats;
        });
    }

    if (!rawData.relics) return;

    rawData.relics.forEach((r) => {
        if (r.state !== "Intact") return;
        let rName = r.relicName || r.name || "";
        if (!rName || !r.tier) return;

        if (rName.toUpperCase().startsWith(r.tier.toUpperCase())) {
            rName = rName.substring(r.tier.length).trim();
        }

        const tierName = `${r.tier} ${rName}`.trim();
        if (!state.allRelicNames.includes(tierName)) {
            state.allRelicNames.push(tierName);
        }

        const rewards = r.rewards.map((rw) => ({
            name: rw.itemName,
            chance: rw.chance,
            rarity: rw.rarity,
            ducats: ducatMap[rw.itemName.toLowerCase().trim()] || 0,
        }));

        state.relicsDatabase[tierName] = rewards;
        const withRelic = tierName.endsWith(" Relic") ? tierName : `${tierName} Relic`;
        const withoutRelic = tierName.replace(/\s+Relic$/, "");
        state.relicsDatabase[withRelic] = rewards;
        state.relicsDatabase[withoutRelic] = rewards;

        r.rewards.forEach((rw) => {
            if (!state.itemsDatabase[rw.itemName]) state.itemsDatabase[rw.itemName] = [];
            state.itemsDatabase[rw.itemName].push({
                relic: tierName,
                tier: r.tier,
                chance: rw.chance,
                rarity: rw.rarity,
                ducats: ducatMap[rw.itemName.toLowerCase().trim()] || 0,
            });
        });

        const isAya = state.activeResurgenceList.has(tierName.toUpperCase());
        const dropsInGame = activeDropsSet.has(`${tierName} Relic`);
        const isRequiem = r.tier === "Requiem";
        const isRequiemEterna = isRequiem && /^eterna(?:\s+relic)?$/i.test(rName.trim());
        const isRequiemLegacy = isRequiem && /^(?:I{1,3}|IV)(?:\s+relic)?$/i.test(rName.trim());
        if (isAya) state.relicStatusDB[tierName] = "aya";
        else if (isRequiemEterna || dropsInGame) state.relicStatusDB[tierName] = "active";
        else if (isRequiemLegacy) state.relicStatusDB[tierName] = "palladino";
        else state.relicStatusDB[tierName] = "vaulted";
    });

    // new primes are in the catalog before they are in the drop tables
    const catalogo = [...(state.primeManifest || []), ...(state.primeWeaponsManifest || [])];
    for (const nombre of piezasSinReliquias(catalogo, Object.keys(state.itemsDatabase))) state.itemsDatabase[nombre] = [];

    state.allRelicNames.sort((a, b) => a.localeCompare(b));

    state.setsDatabase = {};
    Object.keys(state.itemsDatabase).forEach((itemName) => {
        const setName = getSetName(itemName);
        if (setName !== "Otros" && !itemName.endsWith(" Set")) {
            if (!state.setsDatabase[setName]) state.setsDatabase[setName] = [];
            state.setsDatabase[setName].push(itemName);
        }
    });
}


export async function downloadRelics(antesDeProcesar) {
    const loadEl = document.getElementById("loading");
    if (loadEl) loadEl.style.display = "flex";

    const CACHE_KEY = "voidstonks_weapons_v6_full_data";
    const CACHE_TIME = 48 * 60 * 60 * 1000;

    try {
        const rawData = await loadRelicsData(CACHE_KEY, CACHE_TIME);
        if (!rawData) throw new Error("Failed to load relics data");
        await antesDeProcesar;

        const { fetchActiveResurgence } = await import("../../repositories/api.repository.js");
        fetchActiveResurgence?.().catch(console.warn);

        const activeDropsSet = new Set();
        state.relicSourcesDatabase = {};

        const cleanRelicName = (name) => name.replaceAll(" Relic", "").trim();
        const addSource = (relicFull, sourceData) => {
            const name = cleanRelicName(relicFull);
            if (!state.relicSourcesDatabase[name]) state.relicSourcesDatabase[name] = [];
            state.relicSourcesDatabase[name].push(sourceData);
        };

        processMissionRewards(rawData, activeDropsSet, addSource);
        processBountySources(rawData, activeDropsSet, addSource);
        processRelicDatabase(rawData, activeDropsSet);

        globalThis.finishLoading?.();
    } catch (e) {
        console.error("Error crítico descarga:", e);
        globalThis.showToast?.(TEXTS[state.currentLang]?.errDataReload || "Data error. Reload the page.");
        if (loadEl) loadEl.style.display = "none";
    }
}

const DUCATS_BY_RARITY = { rare: 100, uncommon: 45, common: 15 };

export async function calculateRelicValue(relicName) {
  const drops = state.relicsDatabase[relicName];
  if (!drops) return { intact: 0, rad: 0, plat: 0, ducats: 0 };

  const valued = await Promise.all(drops.map(async (d) => ({
    ...d,
    plat: await getPriceValue(d.name, getSlug(d.name)),
    duc: /forma/i.test(d.name || "") ? 0 : (d.ducats || (/\bprime\b/i.test(d.name || "") ? DUCATS_BY_RARITY[rarityFromChance(d.chance)] || 15 : 0)),
  })));

  const { refinement, squadSize } = getPlayerOdds();
  const ev = (ref, valueOf) => relicOpenEV(valued, { refinement: ref, squadSize, valueOf });

  return {
    intact: Number.parseFloat(ev("intact", (d) => d.plat).toFixed(1)),
    rad: Number.parseFloat(ev("radiant", (d) => d.plat).toFixed(1)),
    plat: Number.parseFloat(ev(refinement, (d) => d.plat).toFixed(1)),
    ducats: Math.round(ev(refinement, (d) => d.duc)),
  };
}
