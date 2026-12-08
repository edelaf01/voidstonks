// explanations for the numbers on a weapon card, read by the metastats card and the index

import { WFM_RIVENS_HASTA } from "../../config.js";

export const RIVEN_TOOLTIPS = {
  trend: {
    es: "Popularidad del arma en el mercado, de 0 a 100. Alto = mucha gente la trata; bajo = arma olvidada, puede costar colocarla.",
    en: "Popularity of this weapon in the market, 0 to 100. High = widely traded; low = forgotten weapon, may be hard to sell."
  },
  unrolled: {
    es: "Lo que se paga por un riven de esta arma SIN CICLAR (0 ciclos), según ventas reales registradas por Digital Extremes. Es el precio de entrada: lo que costaría comprarlo para rerollearlo tú.",
    en: "What an UNROLLED riven for this weapon sells for (0 rerolls), from real sales recorded by Digital Extremes. This is the entry price: what it would cost you to buy one and reroll it yourself."
  },
  rerolled: {
    es: "Precio mediano de ventas REALES de rivens ya rerolleados de esta arma. Ojo: la mediana mezcla basura y godrolls, así que un roll bueno vale bastante más que este número y uno malo bastante menos.",
    en: "Median price of REAL completed sales for rerolled rivens of this weapon. Note: the median mixes trash and godrolls, so a good roll is worth well above this number and a bad one well below."
  },
  max: {
    es: "Datos reales de Digital Extremes: el precio más alto que se ha pagado de verdad por un riven de esta arma. Es el techo de un godroll perfecto, no un precio al que puedas aspirar con un roll normal.",
    en: "Real Digital Extremes data: the highest price actually paid for a riven of this weapon. It is the ceiling for a perfect godroll, not a price you can expect for an average roll."
  },
  wfm: {
    es: "Media de lo que los vendedores PIDEN en Warframe.Market. No es lo que se paga: los precios pedidos están un orden de magnitud por encima de las ventas reales que publica Digital Extremes. Úsalo para ver la competencia, nunca para fijar tu precio.",
    en: "Average of what sellers ASK on Warframe.Market. It is not what gets paid: asking prices run an order of magnitude above the real sales Digital Extremes publishes. Use it to size up the competition, never to set your price."
  },
  potentialReal: {
    es: "Puntuación para comparar armas, no un precio. La escala parte de 1 y combina el margen que se paga de más por un riven ya rerolleado, lo que varían las ventas, el techo pagado por un godroll y la popularidad del arma. Solo usa ventas reales de Digital Extremes.",
    en: "A score to compare weapons, not a price. The scale starts at 1 and combines the extra paid for a rerolled riven, how much sales vary, the top price paid for a godroll and the weapon's popularity. Uses real Digital Extremes sales only."
  },
  potentialWeb: {
    es: "La misma puntuación con lo que PIDEN en Warframe.Market: parte de cuántas veces el precio sin ciclar piden de media y pesa más cuantas más ofertas y popularidad tenga. Sale muy por encima de la real porque nadie paga el escaparate: dice hasta dónde aspira la gente, no lo que vas a cobrar.",
    en: "The same score from what sellers ASK on Warframe.Market: it starts from how many times the unrolled price they ask on average and weighs more with more listings and popularity. It runs far above the real one because nobody pays shop-window prices: it shows what people aim for, not what you will get."
  },
  potentialNA: {
    es: "No se puede calcular el potencial: Digital Extremes no publica ventas de esta variante, así que no hay precio base con el que comparar.",
    en: "Potential cannot be calculated: Digital Extremes publishes no sales for this variant, so there is no base price to compare against."
  },
  liquidity: {
    es: "De 0 a 100: estimación de lo fácil que es colocarla (orientativa).",
    en: "From 0 to 100: rough estimate of how easy it is to sell (indicative)."
  },
  reroll: {
    es: "Cuánto más se paga por un riven ya rerolleado que por uno sin ciclar. Si es alto, merece la pena rerollear antes de vender; si es bajo, véndelo tal cual.",
    en: "How much more a rerolled riven fetches versus an unrolled one. If it is high, rerolling before selling pays off; if it is low, sell it as is."
  },
  variation: {
    es: "Cuánto ha subido o bajado el precio oficial en los últimos 7 días.",
    en: "How much the official price has moved up or down over the last 7 days."
  }
};

const DATOS_WFM = new Set(["wfm", "potentialWeb"]);

export function fechaWfmRivens(isEs, fecha) {
  const raw = fecha && typeof fecha === "object" ? fecha.wfm_fecha : fecha;
  const iso = (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) ? raw : WFM_RIVENS_HASTA;
  if (!iso) return "";
  return new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString(isEs ? "es-ES" : "en-US", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function ultimaFechaWfm(...fuentes) {
  let max = "";
  for (const armas of fuentes) {
    if (!armas || typeof armas !== "object") continue;
    for (const w of Object.values(armas)) {
      const f = w?.wfm_fecha;
      if (typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f) && f > max) max = f;
    }
  }
  return max || WFM_RIVENS_HASTA;
}

export function rotuloBanda(fuente, isEs) {
  if (fuente === "modelo" || fuente === "mezcla") return isEs ? { corto: "IA + DE", largo: "Según la IA, escalada a lo vendido en DE" } : { corto: "AI + DE", largo: "Per the AI, scaled to DE sales" };
  if (fuente === "de10") {
    return isEs
      ? { corto: "DE 10 sem", largo: "Nivel de DE en 10 semanas, ajustado a lo que se pide en WFM" }
      : { corto: "DE 10 wk", largo: "DE 10-week level, adjusted to WFM asking prices" };
  }
  return isEs
    ? { corto: "Estimación", largo: "Estimación aproximada por la curva de DE del arma" }
    : { corto: "Estimate", largo: "Rough estimate from the weapon's DE curve" };
}

const NIVEL_CONFIANZA = {
  alta: ["Confianza alta", "High confidence"],
  media: ["Confianza media", "Medium confidence"],
  baja: ["Confianza baja", "Low confidence"],
};

export function rotuloConfianza(confianza, n, fecha, isEs) {
  const base = (NIVEL_CONFIANZA[confianza] || NIVEL_CONFIANZA.baja)[isEs ? 0 : 1];
  const sim = n > 0 ? (isEs ? ` · ${n} anuncios parecidos` : ` · ${n} similar listings`) : "";
  const dat = fecha ? (isEs ? ` · datos ${fecha}` : ` · data ${fecha}`) : "";
  return base + sim + dat;
}

export function notaWfmRivens(isEs, fecha) {
  const f = fechaWfmRivens(isEs, fecha);
  if (!f) return "";
  return isEs
    ? ` Datos de anuncios de Warframe.Market del ${f}.`
    : ` Warframe.Market listings data from ${f}.`;
}

export function getRivenTooltip(key, isEs, fecha) {
  const t = RIVEN_TOOLTIPS[key];
  if (!t) return "";
  return (isEs ? t.es : t.en) + (DATOS_WFM.has(key) ? notaWfmRivens(isEs, fecha) : "");
}

const RIVEN_METRIC_NAMES = {
  trend: ["Popularidad", "Popularity"],
  liquidity: ["Rapidez de venta", "Sale speed"],
  reroll: ["Extra por rerollear", "Reroll markup"],
  risk: ["Riesgo", "Risk"],
  potentialReal: ["Potencial real", "Real potential"],
  potentialWeb: ["Potencial en WFM", "WFM potential"],
};

export function getRivenMetricName(key, isEs) {
  return RIVEN_METRIC_NAMES[key]?.[isEs ? 0 : 1] ?? "";
}
