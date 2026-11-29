import { state } from "../../state.js";
import { getRequiredCount } from "../../utils/ui_utils.js";

export function calculateGroupSubtotal(setName, groupData) {
  if (setName === "Otros") {
    return sumIndividualParts(groupData.parts);
  }

  let allPossibleParts = [];
  if (state.setsDatabase?.[setName]) {
    allPossibleParts = state.setsDatabase[setName];
  } else {
    allPossibleParts = Object.keys(state.itemsDatabase).filter(
      (name) =>
        (name === setName || name.startsWith(setName + " ")) &&
        !name.endsWith(" Set"),
    );
  }

  if (allPossibleParts.length === 0) {
    return sumIndividualParts(groupData.parts);
  }

  const numSets = calculatePossibleSets(setName, groupData, allPossibleParts);

  if (numSets > 0 && groupData.setPriceLoaded) {
    return calculateSetPlusLeftovers(setName, groupData, numSets);
  }

  return sumIndividualParts(groupData.parts);
}

export function sumIndividualParts(parts) {
  let subtotal = 0;
  for (const p in parts) {
    const qty = parts[p].qty || 0;
    const price = parts[p].price || 0;
    subtotal += qty * price;
  }
  return subtotal;
}

export function calculatePossibleSets(setName, groupData, allPossibleParts) {
  let numSets = 999;

  allPossibleParts.forEach((p) => {
    const hasQty = groupData.parts[p]?.qty || 0;
    const required = getRequiredCount(setName, p) || 1;
    const possibleSets = Math.floor(hasQty / required);

    if (possibleSets < numSets) {
      numSets = possibleSets;
    }
  });

  return numSets === 999 ? 0 : numSets;
}

export function calculateSetPlusLeftovers(setName, groupData, numSets) {
  let subtotal = numSets * (groupData.setPrice || 0);

  for (const partName in groupData.parts) {
    const required = getRequiredCount(setName, partName) || 1;
    const remaining = (groupData.parts[partName].qty || 0) - numSets * required;

    if (remaining > 0) {
      subtotal += remaining * (groupData.parts[partName].price || 0);
    }
  }

  return subtotal;
}

export const ARBITRAJE = { PCT_MIN: 0.1, PLAT_MIN: 5, PRECIO_MIN: 15 };

export function arbitrajeSet(setName, groupData, allPossibleParts) {
  if (!groupData?.parts || !allPossibleParts?.length) return null;
  const numSets = calculatePossibleSets(setName, groupData, allPossibleParts);
  if (numSets <= 0 || !groupData.setPriceLoaded || !(groupData.setPrice >= ARBITRAJE.PRECIO_MIN)) return null;
  for (const p of Object.values(groupData.parts)) {
    if (p.qty > 0 && !(Number.isFinite(p.price) && p.price > 0)) return null;
  }
  const conSet = calculateSetPlusLeftovers(setName, groupData, numSets);
  const piezas = sumIndividualParts(groupData.parts);
  const dif = Math.abs(conSet - piezas);
  if (dif < ARBITRAJE.PLAT_MIN || dif < ARBITRAJE.PCT_MIN * Math.min(conSet, piezas)) return null;
  return { mejor: conSet > piezas ? "set" : "piezas", diff: Math.round(dif) };
}
