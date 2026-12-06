import { getTraders } from "../../repositories/api.repository.js";

let namesPromise = null;

export function fetchTradersData(force = false) {
  return getTraders(force).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

export function loadTraderNames() {
  namesPromise ??= fetch("assets/json/eventos_prime.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((e) => e?._nombres || {})
    .catch(() => {
      namesPromise = null;
      return {};
    });
  return namesPromise;
}
