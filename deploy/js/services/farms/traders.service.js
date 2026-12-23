import { getTraders } from "../../repositories/api.repository.js";
import { cargaJson } from "../../repositories/json.repository.js";

export function fetchTradersData(force = false) {
  return getTraders(force).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

export function loadTraderNames() {
  return cargaJson("assets/json/eventos_prime.json").then((e) => e?._nombres || {}).catch(() => ({}));
}
