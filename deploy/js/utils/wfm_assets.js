import { getItemIcon } from "./ui_utils.js";

const GENERICO = "assets/mod.svg";
const CLAVE_SIN_ASSET = "vs_iconos_sin_asset";
const CADUCA_MS = 24 * 60 * 60 * 1000;

const localExists = new Map();
let sinAsset = null;

function faltan() {
    if (!sinAsset) {
        let guardado = null;
        try { guardado = JSON.parse(localStorage.getItem(CLAVE_SIN_ASSET)); } catch (e) { console.warn("vs_iconos_sin_asset", e); }
        const vigentes = Array.isArray(guardado) ? [] : Object.entries(guardado || {}).filter(([, visto]) => Date.now() - visto < CADUCA_MS);
        sinAsset = new Map(vigentes);
    }
    return sinAsset;
}

function checkLocal(path) {
    let hit = localExists.get(path);
    if (hit) return hit;
    if (faltan().has(path)) hit = Promise.resolve(false);
    else hit = new Promise((resolve) => {
        const probe = new Image();
        probe.onload = () => resolve(true);
        probe.onerror = () => {
            faltan().set(path, Date.now());
            try { localStorage.setItem(CLAVE_SIN_ASSET, JSON.stringify(Object.fromEntries(sinAsset))); } catch {}
            resolve(false);
        };
        probe.src = path;
    });
    localExists.set(path, hit);
    return hit;
}

export function applyIcon(img, itemName) {
    if (!itemName) return;
    if (/\brelic$/i.test(itemName)) {
        img.src = "assets/relic.webp";
        return;
    }
    const local = getItemIcon(itemName);
    // no isConnected guard because cards are built before being inserted into the DOM
    checkLocal(local).then((ok) => {
        img.src = ok ? local : GENERICO;
    });
}
