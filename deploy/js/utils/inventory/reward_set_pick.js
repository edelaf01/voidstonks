import { inventarioFiable } from "./reward_labels.js";

// picks the reward that gets closest to closing an uncompleted set

export function setHelpOf(part, deps) {
  const { setsDatabase = {}, primeInventory = {}, getSetName, getRequiredCount = () => 1 } = deps;
  if (!inventarioFiable(primeInventory)) return null;
  const setName = getSetName?.(part);
  if (!setName || setName === "Otros") return null;
  const parts = setsDatabase[setName];
  if (!Array.isArray(parts) || parts.length === 0) return null;
  if (!parts.includes(part)) return null;

  const falta = (p, extra = 0) =>
    ((primeInventory[p] || 0) + extra) < (getRequiredCount(setName, p) || 1);

  if (falta(part)) {
    const left = parts.filter((p) => falta(p, p === part ? 1 : 0)).length;
    return { set: setName, left, total: parts.length };
  }

  const req = (p) => getRequiredCount(setName, p) || 1;
  const meta = Math.min(...parts.map((p) => Math.floor((primeInventory[p] || 0) / req(p)))) + 1;
  const cierra = parts.every((p) => (primeInventory[p] || 0) + (p === part ? 1 : 0) >= req(p) * meta);
  return cierra ? { set: setName, left: 0, total: parts.length } : null;
}

// fewest left wins, ties go to the smallest set because it closes first
export function pickBestForSets(items, deps) {
  let mejor = null;
  for (const item of items || []) {
    const ayuda = setHelpOf(item?.name, deps);
    if (!ayuda) continue;
    const cand = { name: item.name, ...ayuda };
    if (!mejor
        || cand.left < mejor.left
        || (cand.left === mejor.left && cand.total < mejor.total)) {
      mejor = cand;
    }
  }
  return mejor;
}
