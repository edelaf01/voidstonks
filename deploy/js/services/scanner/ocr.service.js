import { state } from "../../state.js";
import { OCRRepository } from "../../repositories/ocr.repository.js";
import { readBadgeDigits } from "../../utils/vision/badge_digit_ocr.js";
import { splitFusedWord, catalogVocab, pareceDelVocab } from "../../utils/vision/word_split.js";
import { rawWords, filaPropiaDelEscuadron, sinAcentos } from "../../utils/vision/ocr_words.js";
import { radioDeDedup, pasoEntreTarjetas, zonasDeRotulo } from "../../utils/vision/reward_cards.js";
import { votaIdioma, nuevoEstadoIdioma } from "../../utils/vision/idioma_juego.js";
import { recuperaComponente, recuperaPorSufijo } from "../../utils/inventory/component_recover.js";
import { normalizeOCRWords, tokensSinInformacion, tieneEvidenciaPropia, confirmaPrime, palabrasDeSuTarjeta, palabrasDePieza, contradicePieza } from "../../utils/inventory/ocr_words.js";

const OPCIONALES_ES = new Set(["PLANO", "DE", "DEL", "LA", "PRIME"]);

export const OCRService = {
    cachedDbItems: [],
    knownParts: new Set(),
    tokensGenericos: new Set(),
    palabrasPieza: new Set(),
    dynamicRegex: null,
    _matcherLang: "eng",
    _nombresOCR: {},
    _cargasOCR: {},
    _idiomaJuego: nuevoEstadoIdioma(),

    idiomaMatcher() {
        const g = state.visionSettings?.gameLang;
        if (g === "en") return "eng";
        if (g === "es") return "spa";
        if (this._idiomaJuego.detectado === "es") return "spa";
        if (this._idiomaJuego.detectado === "en") return "eng";
        if (state.visionSettings?.ocrLang === "spa") return "spa";
        return "eng";
    },

    anotaIdioma(texto) {
        const g = state.visionSettings?.gameLang || "auto";
        if (g === "auto" && texto) {
            votaIdioma(this._idiomaJuego, texto);
            if (this._idiomaJuego.detectado && state.visionSettings) {
                state.visionSettings.ocrLang = this._idiomaJuego.detectado === "es" ? "spa" : "eng";
            }
        }
        return texto;
    },

    estadoIdioma() {
        return {
            elegido: state.visionSettings?.gameLang || "auto",
            detectado: this._idiomaJuego.detectado,
        };
    },

    cargaNombresOCR(lang) {
        if (this._nombresOCR[lang]) return Promise.resolve(this._nombresOCR[lang]);
        this._cargasOCR[lang] ||= fetch(`assets/json/ocr_names_${lang}.json`)
            .then((r) => {
                if (!r.ok) throw new Error(`ocr_names_${lang}.json load failed`);
                return r.json();
            })
            .then((d) => (this._nombresOCR[lang] = d))
            .catch((e) => {
                this._cargasOCR[lang] = null;
                throw e;
            });
        return this._cargasOCR[lang];
    },

    initMatcherData() {
        const lang = this.idiomaMatcher();
        if (lang !== this._matcherLang) {
            this.cachedDbItems = [];
            this.knownParts = new Set();
            this.tokensGenericos = new Set();
            this.palabrasPieza = new Set();
            this._vocabCache = null; this._pareceConocida = null;
            this._matcherLang = lang;
        }
        if (lang === "spa") return this.initMatcherEs();
        if (!state.itemsDatabase || Object.keys(state.itemsDatabase).length === 0) return;
        if (this.cachedDbItems.length > 0) return;

        const tempParts = new Set(["BLUEPRINT", "PRIME", "CHASSIS", "SYSTEMS", "NEUROPTICS", "HARNESS", "WINGS", "DUAL", "TWIN", "DEX", "MK1", "PRISMA", "VANDAL", "WRAITH", "FORMA", "CARAPACE", "CEREBRUM", "HANDLE", "BARREL", "RECEIVER", "STOCK", "LINK", "POUCH", "STARS", "BLADE", "HILT", "HEAD", "MOTOR", "GRIP", "STRING", "LIMB"]);

        Object.keys(state.itemsDatabase).forEach((itemName) => {
            const upperName = itemName.toUpperCase();
            const normalizedName = upperName.replaceAll(/[^A-Z0-9 ]/g, " ");
            const words = normalizedName.split(/\s+/).filter((w) => w !== "PRIME" && w.length > 0);

            upperName.split(" ").forEach(w => { if (w.length > 2 || w === "BO") tempParts.add(w); });

            this.cachedDbItems.push({
                originalName: itemName,
                searchWords: words,
                firstWord: words[0],
                isPrime: upperName.includes("PRIME"),
                ducats: state.itemsDatabase[itemName][0]?.ducats || state.ducatsDatabase?.[itemName]?.ducats || 0
            });
        });

        this.knownParts = tempParts;
        this.tokensGenericos = tokensSinInformacion(this.cachedDbItems);
        this.palabrasPieza = palabrasDePieza(this.cachedDbItems);
        this._vocabCache = null; this._pareceConocida = null;
    },

    initMatcherEs() {
        if (this.cachedDbItems.length > 0) return;
        const mapa = this._nombresOCR.es;
        if (!mapa) {
            this.cargaNombresOCR("es").catch(() => {});
            return;
        }
        const anclas = new Set();
        for (const [nombre, [en, ancla]] of Object.entries(mapa)) {
            const palabras = sinAcentos(nombre).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
            const anclaIdx = Math.max(0, palabras.indexOf(ancla));
            anclas.add(palabras[anclaIdx]);
            this.cachedDbItems.push({
                originalName: en,
                searchWords: palabras,
                firstWord: palabras[anclaIdx],
                ancla: palabras[anclaIdx],
                anclaIdx,
                isPrime: palabras.includes("PRIME"),
                ducats: state.itemsDatabase?.[en]?.[0]?.ducats || state.ducatsDatabase?.[en]?.ducats || 0
            });
        }
        const todas = this.cachedDbItems.flatMap((item) => item.searchWords);
        this.knownParts = new Set(todas.filter((w) => w.length > 2));
        this.tokensGenericos = tokensSinInformacion(this.cachedDbItems);
        this.palabrasPieza = new Set(todas.filter((w) => w.length >= 4 && !OPCIONALES_ES.has(w) && !anclas.has(w)));
        this._vocabCache = new Set(todas);
        this._pareceConocida = null;
    },

    matchEs(combinedText) {
        if (!this.cachedDbItems.length) return null;
        const sim = (a, b) => this.similarityOCR(a, b);
        const crudas = (Array.isArray(combinedText) ? combinedText : combinedText.split(/\s+/))
            .flatMap((w) => sinAcentos(w).split(/[^A-Za-z0-9]+/).filter(Boolean)).map((w) => w.toUpperCase());
        this._pareceConocida ||= pareceDelVocab(this._vocabCache, sim);
        const palabras = crudas.flatMap((w) => (w.length >= 8 && !this._vocabCache.has(w)
            && splitFusedWord(w, this._vocabCache, { pareceConocida: this._pareceConocida })) || [w]);
        if (!palabras.length) return null;

        const COMP_THR = 0.6, OPC_THR = 0.8, SOLA_THR = 0.85, PRIME_THR = 0.6;
        const limpia = (w) => (w ?? "").replaceAll(/[^A-Z0-9]/g, "");
        const esAncla = (ocr, ancla) => {
            if (ocr === ancla) return true;
            if (this.knownParts.has(ocr)) return false;
            if (ocr.length < 3 || ancla.length < 3) return false;
            return sim(ocr, ancla) >= (ancla.length <= 4 ? 0.72 : 0.62);
        };
        const busca = (desde, paso, objetivos, usados) => {
            let pos = desde;
            for (const obj of objetivos) {
                const opcional = OPCIONALES_ES.has(obj);
                let hallado = false;
                for (let d = 1; d <= (opcional ? 1 : 4) && !hallado; d++) {
                    const k = pos + paso * d;
                    if (k < 0 || k >= palabras.length || usados.has(k)) continue;
                    const par = paso > 0 ? [k, k + 1] : [k - 1, k];
                    if (sim(limpia(palabras[k]), obj) >= (opcional ? OPC_THR : COMP_THR)) {
                        usados.add(k); pos = k; hallado = true;
                    } else if (!opcional && par[0] >= 0 && par[1] < palabras.length && !usados.has(par[0]) && !usados.has(par[1])
                        && sim(limpia(palabras[par[0]]) + limpia(palabras[par[1]]), obj) >= COMP_THR) {
                        usados.add(par[0]); usados.add(par[1]); pos = paso > 0 ? par[1] : par[0]; hallado = true;
                    }
                }
                if (!hallado && !opcional) return false;
            }
            return true;
        };

        let mejor = null, mejorUsadas = 0, mejorPalabras = 0, mejorScore = -1;
        for (const item of this.cachedDbItems) {
            for (let i = 0; i < palabras.length; i++) {
                const sola = limpia(palabras[i]);
                const junta = sola + limpia(palabras[i + 1]);
                let usados;
                let ocrAncla;
                if (esAncla(sola, item.ancla)) {
                    usados = new Set([i]); ocrAncla = sola;
                } else if (i + 1 < palabras.length && esAncla(junta, item.ancla)) {
                    usados = new Set([i, i + 1]); ocrAncla = junta;
                } else continue;
                const fin = Math.max(...usados);
                if (!busca(i, -1, item.searchWords.slice(0, item.anclaIdx).reverse(), usados)) continue;
                if (!busca(fin, 1, item.searchWords.slice(item.anclaIdx + 1), usados)) continue;
                if (contradicePieza(palabras, usados, item.searchWords, this.palabrasPieza, sim, COMP_THR)) continue;
                if (item.isPrime && !confirmaPrime(palabras, this, PRIME_THR)) continue;
                const score = sim(ocrAncla, item.ancla);
                if (usados.size === 1 && score < SOLA_THR) continue;
                const n = item.searchWords.length;
                if (usados.size > mejorUsadas
                    || (usados.size === mejorUsadas && n > mejorPalabras)
                    || (usados.size === mejorUsadas && n === mejorPalabras && score > mejorScore)) {
                    mejor = item; mejorUsadas = usados.size; mejorPalabras = n; mejorScore = score;
                }
            }
        }
        return mejor;
    },

    editDistance(s1, s2) {
        s1 = s1.toLowerCase(); s2 = s2.toLowerCase();
        const costs = [];
        for (let i = 0; i <= s1.length; i++) {
            let lastValue = i;
            for (let j = 0; j <= s2.length; j++) {
                if (i === 0) costs[j] = j;
                else if (j > 0) {
                    let newValue = costs[j - 1];
                    if (s1.charAt(i - 1) !== s2.charAt(j - 1))
                        newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
                    costs[j - 1] = lastValue;
                    lastValue = newValue;
                }
            }
            if (i > 0) costs[s2.length] = lastValue;
        }
        return costs[s2.length];
    },

    getSimilarity(s1, s2) {
        let longer = s1, shorter = s2;
        if (s1.length < s2.length) { longer = s2; shorter = s1; }
        if (longer.length === 0) return 1;
        return (longer.length - this.editDistance(longer, shorter)) / longer.length;
    },

    _ocrConfMap: (() => {
        // no "O6" group: it gave false positives ("AXI SO" became S6 instead of S9)
        const groups = ["O0QDCG", "IL1T|J", "S5", "B8", "G6", "Z2", "UV", "NMH", "PF", "EF", "RT", "VY", "A4", "KR", "W", "Q9"];
        const map = new Map();
        for (const g of groups) for (const ch of g) map.set(ch, (map.get(ch) || "") + g);
        return map;
    })(),

    similarityOCR(a, b) {
        a = a.toUpperCase(); b = b.toUpperCase();
        const m = a.length, n = b.length;
        if (!m || !n) return m === n ? 1 : 0;
        let prev = new Float32Array(n + 1), cur = new Float32Array(n + 1);
        for (let j = 0; j <= n; j++) prev[j] = j;
        for (let i = 1; i <= m; i++) {
            cur[0] = i;
            const ca = a[i - 1];
            const conf = this._ocrConfMap.get(ca);
            for (let j = 1; j <= n; j++) {
                const cb = b[j - 1];
                const sub = ca === cb ? 0 : (conf && conf.includes(cb) ? 0.4 : 1);
                cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub);
            }
            [prev, cur] = [cur, prev];
        }
        const longer = Math.max(m, n);
        return (longer - prev[n]) / longer;
    },

    RELIC_TIERS: ["LITH", "MESO", "NEO", "AXI", "REQUIEM", "VANGUARD"],
    RELIC_NOISE_TOKENS: new Set([
        "RELIC", "RADIANT", "INTACT", "EXCEPTIONAL", "FLAWLESS",
        "RELIQUIA", "DE", "RADIANTE", "INTACTA", "EXCEPCIONAL", "IMPECABLE"
    ]),

    _romanizeRequiem(code) {
        return code
            .replaceAll("1", "I").replaceAll("0", "O").replaceAll("2", "II")
            .replaceAll("3", "III").replaceAll("4", "IV");
    },

    parseRelicSelection(ocrText, palabras = []) {
        if (!/R[E3][L1I][I1L]C|REWARD|RECOMPENS/i.test(ocrText)) return null;
        const propia = filaPropiaDelEscuadron(palabras);
        const canonical = propia === "" ? "" : this.getRelicMatch(propia || ocrText);
        return canonical ? canonical.toUpperCase().replace(/\s+RELIC$/, "") : canonical;
    },

    _relicIndexCache: null,
    _relicIndex() {
        const names = state.allRelicNames || [];
        if (this._relicIndexCache && this._relicIndexCache._n === names.length) return this._relicIndexCache;
        const idx = new Map();
        for (const canonical of names) {
            const parts = canonical.toUpperCase().replace(/\s+RELIC$/, "").split(/\s+/);
            if (parts.length !== 2) continue;
            const [tier, code] = parts;
            if (!idx.has(tier)) idx.set(tier, []);
            idx.get(tier).push({ code, canonical });
        }
        idx._n = names.length;
        this._relicIndexCache = idx;
        return idx;
    },

  _relicTierScore(word, tier) {
        let s = this.similarityOCR(word, tier);
        const stripped = word.replace(/[0-9]+$/, "");
        if (stripped !== word && stripped.length >= 2) {
            s = Math.max(s, this.similarityOCR(stripped, tier.slice(0, Math.max(stripped.length, 2))) - 0.08);
        }
            if (word.length >= 2 && word.length < tier.length && tier.length - word.length <= 1) {
            s = Math.max(s, this.similarityOCR(word, tier.slice(0, word.length)) - 0.08);
        }
        return s;
    },

    getRelicMatch(combinedText) {
        if (!combinedText || !state.allRelicNames?.length) return null;
        const rawWords = Array.isArray(combinedText) ? combinedText : combinedText.split(/\s+/);
        const words = rawWords
            .map(w => sinAcentos((w || "").toString()).toUpperCase()
                .replaceAll(/[|!¡\][]/g, "I")
                .replaceAll(/\?/g, "7").replaceAll("$", "S")
                .replaceAll(/[^A-Z0-9]/g, "").replace(/^([A-Z]\d{1,2})(RELIC|RELIQUIA)S?$/, "$1"))
            .flatMap(w => {
                const m = /^(?:(LITH|MESO|NEO|AXI|REQUIEM|VANGUARD)([A-Z]\d{1,2})|(REQUIEM)(ETERNA))(?:(?:RELIC|RELIQUIA)S?)?$/.exec(w);
                return m ? [m[1] || m[3], m[2] || m[4]] : [w];
            })
            .filter(w => w.length > 0 && !this.RELIC_NOISE_TOKENS.has(w));
        const index = this._relicIndex();
        const saysRelic = rawWords.some(w => /(RELIC|RELIQUIA)S?$/.test(
            (w || "").toString().toUpperCase().replaceAll(/[^A-Z]/g, "")));

        for (let i = 0; i < words.length; i++) {
            const word = words[i];

            let tier = null, tierS = 0;
            for (const t of this.RELIC_TIERS) {
                const s = this._relicTierScore(word, t);
                if (s > tierS) { tierS = s; tier = t; }
            }
            const weakTier = tier !== null && word.length === 2 && word.length < tier.length;
            let glueRemainder = "";
            if (tierS < 0.78) {
                tier = this.RELIC_TIERS.find(t => word.length > t.length && word.startsWith(t)) || null;
                if (!tier) continue;
                glueRemainder = word.slice(tier.length);
            }
            const codes = index.get(tier);
            if (!codes?.length) continue;

            const cands = new Map();
            const addCand = (c, pen = 0) => {
                if (!c || c.length > 6) return;
                const prev = cands.get(c);
                if (prev === undefined || pen < prev) cands.set(c, pen);
            };
            if (glueRemainder.length >= 1) addCand(glueRemainder);
            for (let j = i + 1; j < Math.min(i + 3, words.length); j++) {
                const w = words[j];
                if (w.length >= 1) addCand(w);
                if (words[j + 1]) addCand(w + words[j + 1]);
            }
            const isRequiem = tier === "REQUIEM";
            if (isRequiem) {
                for (const c of [...cands.keys()]) {
                    if (c.length <= 4) addCand(this._romanizeRequiem(c));
                }
            } else {
                const DIGIT_AS_LETTER = { "0": "O", "1": "I", "2": "Z", "4": "A", "5": "S", "6": "G", "8": "B" };
                for (const [c, pen] of [...cands]) {
                    const letter = DIGIT_AS_LETTER[c[0]];
                    if (letter) addCand(letter + c.slice(1), pen);
                    if (c.length <= 2) continue;
                    for (let k = 1; k < c.length; k++) {
                        if (/[A-Z]/.test(c[k])) addCand(c.slice(0, k) + c.slice(k + 1), pen + 0.17);
                    }
                }
                for (const [c, pen] of [...cands]) {
                    const m = /^([A-Z])0+([1-9][0-9]?)$/.exec(c);
                    if (m) addCand(m[1] + m[2], pen + 0.17);
                }
            }
            if (cands.size === 0) continue;

            let best = null, bestS = 0, second = 0;
            for (const { code, canonical } of codes) {
                let s = 0;
                for (const [cand, pen] of cands) {
                    let cs = this.similarityOCR(cand, code);
                    const wellFormed = /^[A-Z][0-9]{1,2}$/.test(cand);
                    if (!isRequiem && !wellFormed) {
                        for (let k = 1; k <= 2 && cand.length - k >= 2; k++) {
                            cs = Math.max(cs, this.similarityOCR(cand.slice(0, cand.length - k), code) - 0.17 * k);
                        }
                    }
                    cs -= pen;
                    if (cs > s) s = cs;
                }
                if (s > bestS) { second = bestS; bestS = s; best = canonical; }
                else if (s > second) second = s;
            }
            if (weakTier && !saysRelic && bestS < 0.85) continue;
            if (bestS >= 0.70 && (bestS - second) >= 0.10) return best;
            if (bestS >= 0.80 && (bestS - second) >= 0.03) return best;
        }
        return null;
    },

    _normalizeOCRWords(ocrData) {
        return normalizeOCRWords(ocrData, this);
    },
    parseRewards(ocrData) {
        if (!ocrData?.words) return [];
        this.initMatcherData();
        const imgW = ocrData.imageW || 1920;
        const isStrip = ocrData.isStrip === true;
        const validWords = this._normalizeOCRWords(ocrData);

        const itemMatches = [];

        const MARGIN_LEFT = isStrip ? (imgW * 0.3) : (imgW * 0.05);
        const MARGIN_RIGHT = isStrip ? imgW : (imgW * 0.26);

        const crudas = (ocrData.words || []).filter(w => w?.bbox)
            .map(w => ({ text: w.text, x: (w.bbox.x0 + w.bbox.x1) / 2, y: (w.bbox.y0 + w.bbox.y1) / 2 }));

        const allFirstTokens = new Set(this.cachedDbItems.map(item => item.searchWords[0]));
        const globalAnchors = validWords.filter(w => allFirstTokens.has(w.text)).sort((a, b) => a.x - b.x);
        const grupos = globalAnchors.filter((a, i) => i === 0 || a.x - globalAnchors[i - 1].x > imgW * 0.05).length;
        const columnas = ocrData.columnas?.length && grupos > ocrData.columnas.length ? undefined : ocrData.columnas;

        for (const dbItem of this.cachedDbItems) {
            const searchTokens = dbItem.searchWords;
            const anchors = validWords.filter(w => w.text === searchTokens[0]);

            for (const anchor of anchors) {
                const nextAnchor = isStrip ? null : globalAnchors.find(a => a.x > anchor.x + (imgW * 0.05));
                const maxRightX = nextAnchor ? Math.min(anchor.x + MARGIN_RIGHT, nextAnchor.x - 1) : anchor.x + MARGIN_RIGHT;

                const sameLineTol = imgW * 0.008;
                const fx = anchor.x / imgW;
                const suya = columnas?.find((c) => fx >= c.x0 && fx <= c.x1);
                const nextLeft = nextAnchor ? Math.min(MARGIN_LEFT, (nextAnchor.x - anchor.x) * 0.25) : 0;
                const enVentana = (w) => w.x >= (anchor.x - MARGIN_LEFT) && w.x <= maxRightX &&
                    (isStrip || (!(w.x < anchor.x && Math.abs(w.y - anchor.y) < sameLineTol)
                        && !(nextAnchor && w.y > nextAnchor.y + sameLineTol && nextAnchor.x - w.x <= nextLeft)));
                const prelim = validWords.filter(enVentana);
                const bp = isStrip ? null : prelim
                    .filter(w => w.text === "BLUEPRINT" && (w.y > anchor.y + sameLineTol
                        ? w.x >= anchor.x - imgW * 0.01
                        : Math.abs(w.y - anchor.y) <= sameLineTol && w.x > anchor.x + imgW * 0.02))
                    .sort((a, b) => a.x - b.x)[0];
                const trasBp = (w) => bp && w.x > bp.x && w.y >= bp.y - sameLineTol * 0.5;
                const localWords = bp ? prelim.filter(w => !trasBp(w)) : prelim;
                const dentroDeSuya = (w) => enVentana(w) && !trasBp(w)
                    && (!suya || (w.x / imgW >= suya.x0 && w.x / imgW <= suya.x1));
                const enColumna = suya ? localWords.filter(dentroDeSuya) : localWords;
                const crudasColumna = crudas.filter(dentroDeSuya);

                const localSoupText = localWords.map(w => w.text).join(" ");
                const penaltyWords = isStrip ? localWords : enColumna.filter(w => Math.abs(w.x - anchor.x) <= imgW * 0.13);
                const ajenas = suya ? searchTokens.filter((tok) => localWords.some((w) => w.text === tok) && !enColumna.some((w) => w.text === tok)).length : 0;
                const ratio = this._calculateMatchRatio(dbItem, localSoupText, localWords, penaltyWords) - 0.15 * ajenas;

                const minWords = searchTokens.length === 1 ? 1 : (isStrip ? 1 : 2);
                const minRatio = isStrip ? 0.55 : 0.65;

                if (ratio > minRatio && this._countValidTokens(searchTokens, localWords) >= minWords
                    && tieneEvidenciaPropia(searchTokens, localWords, this.tokensGenericos)) {
                    const matchedWords = searchTokens
                        .map(tok => localWords
                            .filter(w => w.text === tok)
                            .sort((a, b) => Math.abs(a.x - anchor.x) - Math.abs(b.x - anchor.x))[0])
                        .filter(Boolean);
                    const avgX = matchedWords.length > 0
                        ? matchedWords.reduce((s, w) => s + w.x, 0) / matchedWords.length
                        : anchor.x;
                    const nameWords = matchedWords.length > 0 ? matchedWords : [anchor];
                    const heights = nameWords.map(w => w.y1 - w.y0).filter(h => h > 0).sort((a, b) => a - b);
                    const nameRef = heights.length ? {
                        y0: Math.min(...nameWords.map(w => w.y0 ?? w.y)),
                        lineH: heights[heights.length >> 1],
                        x0: suya ? suya.x0 * imgW : Math.min(...nameWords.map(w => w.x)) - MARGIN_LEFT,
                        x1: suya ? suya.x1 * imgW : Math.max(...nameWords.map(w => w.x)) + MARGIN_LEFT,
                    } : null;
                    const cardWords = suya
                        ? validWords.filter(w => w.x / imgW >= suya.x0 && w.x / imgW <= suya.x1)
                        : palabrasDeSuTarjeta(localWords, anchor, globalAnchors);
                    const metadata = this.extractInventoryMetadata(cardWords, nameRef);

                    itemMatches.push({
                        name: recuperaComponente(dbItem.originalName,
                            [...enColumna.map((w) => w.text), ...crudasColumna.map((w) => w.text)],
                            (n) => n in (state.itemsDatabase || {}), (a, b) => this.similarityOCR(a, b)),
                        ratio: ratio,
                        tokens: searchTokens.length,
                        x: avgX,
                        owned: metadata.owned,
                        crafted: metadata.crafted,
                        ownedRead: metadata.ownedRead === true,
                        sinCifra: metadata.sinCifra === true,
                        cajaOwned: metadata.cajaOwned
                    });
                }
            }
        }
        const pasoCol = columnas?.length
            ? [...columnas].map((c) => (c.x1 - c.x0) * imgW).sort((a, b) => a - b)[columnas.length >> 1]
            : pasoEntreTarjetas(itemMatches, imgW);
        const hayFila = columnas?.some((c) => itemMatches.some((m) => m.x >= c.x0 * imgW && m.x <= c.x1 * imgW));
        for (const z of zonasDeRotulo(columnas, validWords, imgW, pasoCol)) {
            if (itemMatches.some((m) => m.x >= z.x0 && m.x <= z.x1)) continue;
            const dentro = crudas.filter((w) => w.x >= z.x0 && w.x <= z.x1);
            if (!dentro.length) continue;
            const meta = this.extractInventoryMetadata(dentro);
            if (!hayFila && !meta.crafted && meta.owned == null) continue;
            if (!/PRIME/.test(sinAcentos(dentro.map((w) => w.text).join(" ")).toUpperCase())) continue;
            const nombre = recuperaPorSufijo(dentro.map((w) => w.text), Object.keys(state.itemsDatabase || {}),
                (a, b) => this.similarityOCR(a, b));
            if (nombre) {
                itemMatches.push({ name: nombre, ratio: 0.7, tokens: 3, owned: meta.owned, crafted: meta.crafted, ownedRead: meta.ownedRead === true,
                    sinCifra: meta.sinCifra === true, cajaOwned: meta.cajaOwned,
                    x: dentro.reduce((a, w) => a + w.x, 0) / dentro.length });
            }
        }
        return this._consolidateMatches(itemMatches, imgW, columnas);
    },

    _calculateMatchRatio(dbItem, localSoupText, localWords, penaltyWords = localWords) {
        const wfParts = ["CHASSIS", "SYSTEMS", "NEUROPTICS", "HARNESS", "WINGS", "CARAPACE", "CEREBRUM"];
        const wpnParts = ["BARREL", "RECEIVER", "STOCK", "BLADE", "HILT", "HEAD", "MOTOR", "GRIP", "STRING", "LIMB", "LINK", "POUCH", "GUARD", "DISC", "STARS", "BAND", "BOOT"];
        const searchTokens = dbItem.searchWords;

        let matchScore = 1.0;
        for (let i = 1; i < searchTokens.length; i++) {
            const token = searchTokens[i];
            if (localWords.some(w => w.text === token)) matchScore += 1;
            else if (localWords.some(w => this.getSimilarity(w.text, token) > 0.7)) matchScore += 0.7;
            else if (token === "BLUEPRINT" && wfParts.some(p => dbItem.originalName.toUpperCase().includes(p))) matchScore += 0.8;
        }

        let ratio = matchScore / searchTokens.length;
        const name = dbItem.originalName.toUpperCase();
        const isMainBlueprint = name.endsWith("BLUEPRINT") && !wfParts.some(p => name.includes(p));
        const soupHasToken = (tok) => penaltyWords.some(w => w.text === tok);
        const soupHasWfPart = wfParts.some(p => soupHasToken(p) || penaltyWords.some(w => this.getSimilarity(w.text, p) > 0.7));

        if (wpnParts.some(soupHasToken)) {
            if (isMainBlueprint) ratio -= 0.8;
        } else if (soupHasWfPart) {
            if (isMainBlueprint) ratio -= 0.6;
        } else if (soupHasToken("BLUEPRINT")) {
            const nameTokens = name.split(/[^A-Z0-9]+/);
            if (wpnParts.some(p => nameTokens.includes(p))) ratio -= 0.6;
        }
        return ratio;
    },

    _countValidTokens(searchTokens, localWords) {
        let count = 0;
        const localTexts = localWords.map(lw => lw.text);

        searchTokens.forEach(token => {
            const hasMatch = localTexts.some(lt => lt === token || this.getSimilarity(lt, token) > 0.8);
            if (hasMatch) count++;
        });
        return count;
    },

    _consolidateMatches(itemMatches, imgW, columnas) {
        itemMatches.sort((a, b) => b.ratio - a.ratio || (b.tokens || 0) - (a.tokens || 0));
        const radio = radioDeDedup(itemMatches, imgW, columnas);
        const finalItems = [];
        for (const match of itemMatches) {
            if (!finalItems.some(f => Math.abs(match.x - f.x) < radio)) {
                finalItems.push(match);
            }
        }
        return finalItems.toSorted((a, b) => a.x - b.x).map(item => ({
            name: item.name,
            xPos: item.x,
            imgW: imgW,
            owned: item.owned,
            crafted: item.crafted,
            ownedRead: item.ownedRead === true,
            sinCifra: item.sinCifra === true,
            cajaOwned: item.cajaOwned,
            ratio: item.ratio,
            confidence: 0.95
        }));
    },

    extractInventoryMetadata(wordsArray, nameRef = null) {
        const sinLeer = { owned: null, crafted: 0, ownedRead: false };
        if (!wordsArray || wordsArray.length === 0) return sinLeer;
        const text = sinAcentos(wordsArray.map(w => w.text).join(" ")).toUpperCase();

        if (/CRAFT|FORJA|FABRICADO|FORJADO|CONSTRUIDO/.test(text)) {
            return { owned: null, crafted: 1, ownedRead: false };
        }

        const strongMatch = text.match(/(\d+)\s*(?:OWNED|0WNED|QWNED|UWNED|OWNE|OWED|OWN|0WN|PROPIO|PROP)/);
        if (strongMatch && strongMatch[1]) {
            return { owned: parseInt(strongMatch[1], 10), crafted: 0, ownedRead: true };
        }

        if (nameRef && nameRef.lineH > 0) {
            const candidatos = [];
            for (const w of wordsArray) {
                if (!Number.isFinite(w.y)) continue;
                const dy = nameRef.y0 - w.y;
                if (dy <= 0 || dy > nameRef.lineH * 2) continue;
                if (nameRef.x0 !== undefined && (w.x < nameRef.x0 || w.x > nameRef.x1)) continue;
                if (w.raw && /\d[:/.]\d/.test(w.raw)) continue;
                const limpio = sinAcentos(w.text ?? "").toUpperCase().replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, "");
                const m = /^([1-9]\d{0,2})(?:[A-Z]{2,})?$/.exec(limpio);
                if (m) candidatos.push({ value: parseInt(m[1], 10), y: w.y, x: w.x ?? 0 });
            }
            if (candidatos.length) {
                candidatos.sort((a, b) => b.y - a.y || a.x - b.x);
                return { owned: candidatos[0].value, crafted: 0, ownedRead: true };
            }
        }

        if (/OWNED|0WNED|OWNE|OWED|OWN|PROPIO|PROP/i.test(text)) {
            const palabra = wordsArray.find((w) => /^(?:OWNED|0WNED|OWNE|OWED|OWN|PROPIO|PROP)$/.test(w.text) && Number.isFinite(w.x0));
            const cajaOwned = palabra ? { x0: palabra.x0, x1: palabra.x1, y0: palabra.y0, y1: palabra.y1 } : undefined;
            return { owned: 1, crafted: 0, ownedRead: false, sinCifra: true, cajaOwned };
        }

        return sinLeer;
    },

    async extractCellText(worker, textCanvas) {
        const words = rawWords((await OCRRepository.recognize(worker, textCanvas, {}, { text: true, blocks: true })).data);
        return words.length ? words.map((w) => w.text.toUpperCase()) : null;
    },

    _repairBadgeWords(words) {
        words.forEach(w => {
            w.text = w.text.toUpperCase()
                .replaceAll(/[Il|]/g, "1")
                .replaceAll(/[t]/g, "1")
                .replaceAll(/[T]/g, "7")
                .replaceAll(/[Yy]/g, "7")
                .replaceAll(/[A]/g, "4")
                .replaceAll(/[S]/g, "5")
                .replaceAll(/[B]/g, "8")
                .replaceAll(/[G]/g, "6")
                .replaceAll(/[Z]/g, "2")
                .replaceAll(/[O]/g, "0")
                .replaceAll(/[q]/g, "9");
        });
        const badgeNums = words.filter((w) => /\d/.test(w.text));
        badgeNums.sort((a, b) => a.bbox.x0 - b.bbox.x0);
        return { badgeNums, rawTexts: words.map(w => w.text).join(" ") };
    },

    _badgeToQty({ badgeNums, rawTexts }) {
        if (badgeNums.length === 0) return { qty: 1, raw: rawTexts };
        const pureDigit = badgeNums.map(w => w.text.replace(/\D/g, "")).join("");
        if (pureDigit) {
            const val = Number.parseInt(pureDigit);
            return { qty: (val > 1 && val < 1000) ? val : 1, raw: rawTexts };
        }
        return { qty: 1, raw: rawTexts };
    },

    async extractCellQuantity(worker, badgeCanvas) {
        if (!badgeCanvas) return { qty: 1, raw: "" };
        const ctx = badgeCanvas.getContext("2d");
        const imgData = ctx.getImageData(0, 0, badgeCanvas.width, badgeCanvas.height);
        const raw = readBadgeDigits(imgData);
        if (!raw) return { qty: 1, raw: "" };
        const val = Number.parseInt(raw);
        return { qty: (val > 1 && val < 1000) ? val : 1, raw };
    },

    getValidItemMatch(combinedText) {
        if (!this.cachedDbItems.length || this._matcherLang !== this.idiomaMatcher()) this.initMatcherData();
        if (this._matcherLang === "spa") return this.matchEs(combinedText);

        // split OCR words on separators: Tesseract glues "CARRIER.PRIME"
        const rawWords = Array.isArray(combinedText) ? combinedText : combinedText.split(/\s+/);
        const crudas = rawWords.flatMap(w => sinAcentos(w).split(/[^A-Za-z0-9]+/).filter(Boolean)).map(w => w.toUpperCase());
        this._vocabCache ||= catalogVocab(this.cachedDbItems);
        this._pareceConocida ||= pareceDelVocab(this._vocabCache, (a, b) => this.similarityOCR(a, b));
        const textWords = crudas.flatMap((w) => (w.length >= 8 && !this._vocabCache.has(w)
            && splitFusedWord(w, this._vocabCache, { pareceConocida: this._pareceConocida })) || [w]);

        if (textWords.length === 0) return null;

        const isOptionalWord = (targetComp, prevWordDB) => {
            if (targetComp === "PRIME" || targetComp === "P" || targetComp === "PR") return true;
            if (targetComp !== "BLUEPRINT") return false;
            return ["NEUROPTICS", "SYSTEMS", "CHASSIS", "HARNESS", "WINGS", "CARAPACE", "CEREBRUM", "FORMA"].includes(prevWordDB);
        };

        const isFirstWordMatch = (ocrStr, dbFirstWord) => {
            const cleanOCR = ocrStr.toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
            const cleanDB = dbFirstWord.toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
            if (cleanOCR === cleanDB) return true;
            if (this.knownParts.has(cleanOCR)) return false;
            if (cleanOCR.length < 3 || cleanDB.length < 3) return cleanOCR === cleanDB;
            const thr = cleanDB.length <= 4 ? 0.72 : 0.62;
            return this.similarityOCR(cleanOCR, cleanDB) >= thr;
        };

        const UNCORROBORATED_THR = 0.85;

        const COMP_THR = 0.6;
        const PRIME_THR = 0.6, esPrime = (n) => /\bPRIME\b/i.test(n);

        const attemptItemMatch = (startIndex, item, lookAheadLimit, ocrWords) => {
            const matchedIndices = [startIndex];
            let currentPos = startIndex;
            for (let j = 1; j < item.searchWords.length; j++) {
                const targetComp = item.searchWords[j];
                let found = false;
                for (let dist = 1; dist <= lookAheadLimit; dist++) {
                    const nextIdx = currentPos + dist;
                    if (nextIdx >= ocrWords.length) continue;

                    const cleanWord = ocrWords[nextIdx].replaceAll(/[^A-Z]/g, "");

                    let combinedWord = cleanWord;
                    if (nextIdx + 1 < ocrWords.length) {
                        combinedWord += ocrWords[nextIdx + 1].replaceAll(/[^A-Z]/g, "");
                    }

                    if (this.similarityOCR(cleanWord, targetComp) >= COMP_THR) {
                        matchedIndices.push(nextIdx);
                        currentPos = nextIdx;
                        found = true;
                        break;
                    } else if (this.similarityOCR(combinedWord, targetComp) >= COMP_THR) {
                        matchedIndices.push(nextIdx);
                        matchedIndices.push(nextIdx + 1);
                        currentPos = nextIdx + 1;
                        found = true;
                        break;
                    }
                }
                if (!found && !isOptionalWord(targetComp, item.searchWords[j - 1])) return null;
            }
            const siguiente = ocrWords[currentPos + 1]?.replaceAll(/[^A-Z]/g, "");
            if (siguiente && isOptionalWord("BLUEPRINT", item.searchWords.at(-1))
                && this.similarityOCR(siguiente, "BLUEPRINT") >= COMP_THR) {
                matchedIndices.push(currentPos + 1);
            }
            return matchedIndices;
        };

        let bestItem = null;
        let longestMatch = 0;
        let bestWords = 0;
        let bestScore = -1;

        for (const item of this.cachedDbItems) {
            for (let i = 0; i < textWords.length; i++) {
                let matchedIndexOffset = 0;
                let isMatch = false;

                if (isFirstWordMatch(textWords[i], item.firstWord)) {
                    isMatch = true;
                    matchedIndexOffset = 0;
                } else if (i + 1 < textWords.length && isFirstWordMatch(textWords[i] + textWords[i + 1], item.firstWord)) {
                    isMatch = true;
                    matchedIndexOffset = 1;
                }

                if (isMatch) {
                    const matched = attemptItemMatch(i + matchedIndexOffset, item, 4, textWords);
                    if (!matched) continue;
                    if (contradicePieza(textWords, new Set([i, i + matchedIndexOffset]), item.searchWords, this.palabrasPieza, (a, b) => this.similarityOCR(a, b), COMP_THR)) continue;
                    if (esPrime(item.originalName) && !confirmaPrime(textWords, this, PRIME_THR)) continue;
                    const ocrFirst = (matchedIndexOffset
                        ? textWords[i] + textWords[i + 1]
                        : textWords[i]).toUpperCase().replaceAll(/[^A-Z0-9]/g, "");
                    const score = this.similarityOCR(ocrFirst, item.firstWord.toUpperCase());
                    if (matched.length === 1 && score < UNCORROBORATED_THR) continue;
                    const words = item.searchWords.length;
                    if (matched.length > longestMatch
                        || (matched.length === longestMatch && words > bestWords)
                        || (matched.length === longestMatch && words === bestWords && score > bestScore)) {
                        longestMatch = matched.length;
                        bestWords = words;
                        bestScore = score;
                        bestItem = item;
                    }
                }
            }
        }

        return bestItem;
    }
};