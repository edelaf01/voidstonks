// detects when a dropped middle component word leaves an existing catalog blueprint

const COMPONENTES = ["NEUROPTICS", "SYSTEMS", "CHASSIS", "HARNESS", "WINGS", "CARAPACE", "CEREBRUM"];

const esComponente = (item) => item.searchWords.some((w) => COMPONENTES.includes(w));

const palabrasEn = (item) => item.originalName.toUpperCase().split(/\s+/);
const esComponenteEn = (item) => palabrasEn(item).some((w) => COMPONENTES.includes(w));

export function hasComponentSiblings(items, originalName) {
    const item = items.find((i) => i.originalName === originalName);
    if (item?.ancla) {
        if (palabrasEn(item).at(-1) !== "BLUEPRINT" || esComponenteEn(item)) return false;
        return items.some((otro) => otro.ancla === item.ancla && esComponenteEn(otro));
    }
    if (!item || item.searchWords.at(-1) !== "BLUEPRINT") return false;
    if (esComponente(item)) return false;
    return items.some((otro) => otro.firstWord === item.firstWord && esComponente(otro));
}
