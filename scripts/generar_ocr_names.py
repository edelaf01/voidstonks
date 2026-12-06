#!/usr/bin/env python3
import json
import lzma
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from actualizar_contenido import JSON_DIR, descarga

INDICE_URL = "https://origin.warframe.com/PublicExport/index_{lang}.txt.lzma"
MANIFIESTO_URL = "http://content.warframe.com/PublicExport/Manifest/{name}"
MANIFIESTOS = (
    "ExportResources",
    "ExportRelicArcane",
    "ExportWarframes",
    "ExportWeapons",
    "ExportSentinels",
    "ExportUpgrades",
    "ExportCustoms",
)
NO_RECURSO = {"ExportWarframes", "ExportWeapons", "ExportSentinels", "ExportCustoms"}
PLANTILLAS_PLANO = {
    "en": "{item} Blueprint",
    "es": "Plano de {item}",
    "fr": "{item} (Schéma)",
    "de": "{item} BLAUPAUSE",
    "it": "{item} (Schema)",
    "pt": "{item} (Diagrama)",
    "pl": "{item} — SCHEMAT",
    "ru": "ЧЕРТЁЖ: {item}",
    "uk": "{item} (кресленик)",
    "tr": "{item} Kalıp",
    "ja": "{item}の設計図",
    "ko": "{item} 설계도",
    "zh": "{item} 蓝图",
    "tc": "{item} 藍圖",
    "th": "พิมพ์เขียว {item}",
}
TIPOS_PIEZA = {
    "Blueprint", "Barrel", "Receiver", "Stock", "Blade", "Hilt",
    "Chassis", "Neuroptics", "Systems", "Carapace", "Cerebrum",
    "Harness", "Wings", "Link", "Pouch", "Stars", "Head", "Motor",
    "Grip", "String", "Limb", "Upper Limb", "Lower Limb", "Guard",
    "Disc", "Boot", "Gauntlet", "Chain", "Handle", "Ornament",
    "Buckle", "Band",
}
CON_BLUEPRINT = {"Chassis", "Neuroptics", "Systems", "Harness", "Wings"}
CATS_BP = {"Warframes", "Archwing"}
NO_ANCLA = {
    "es": {"PLANO", "DE", "DEL", "LA", "PRIME"},
}


def limpia_json(crudo):
    texto = crudo.decode("utf-8-sig", errors="replace")
    texto = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", texto)
    texto = re.sub(r"[\r\n\t]+", " ", texto)
    return json.loads(texto)


def limpia_nombre(texto):
    return " ".join(re.sub(r"<[^>]+>", "", texto or "").split())


def carga_indice(lang):
    crudo = lzma.decompress(descarga(INDICE_URL.format(lang=lang))).decode("utf-8")
    return {linea.split("_", 1)[0]: linea for linea in crudo.splitlines() if "_" in linea}


def carga_idioma(indice):
    nombres = {}
    no_recurso = set()
    relic_arcane = []
    for m in MANIFIESTOS:
        datos = limpia_json(descarga(MANIFIESTO_URL.format(name=indice[m])))
        if m == "ExportRelicArcane":
            relic_arcane = datos.get("ExportRelicArcane", [])
        for lista in datos.values():
            if not isinstance(lista, list):
                continue
            for item in lista:
                if isinstance(item, dict) and "uniqueName" in item and "name" in item:
                    u = item["uniqueName"]
                    nombres[u] = limpia_nombre(item["name"])
                    if m in NO_RECURSO:
                        no_recurso.add(u)
    return nombres, relic_arcane, no_recurso


def vocabulario_local():
    entidades = json.loads((JSON_DIR / "cleaned_entities.json").read_text(encoding="utf-8"))
    armas = json.loads((JSON_DIR / "cleaned_weapons.json").read_text(encoding="utf-8"))
    vosfor = json.loads((JSON_DIR / "arcanes_vosfor.json").read_text(encoding="utf-8"))
    eventos = json.loads((JSON_DIR / "eventos_prime.json").read_text(encoding="utf-8"))

    arcanos = {v["en"] for v in vosfor.get("arcanes", {}).values()} | {
        v[0] for v in vosfor.get("tradables", {}).values()
    }
    sets = {k for k in eventos if not k.startswith("_")}
    piezas = set()
    for it in entidades + armas:
        if not (it.get("isPrime") or it.get("name", "").endswith(" Prime")):
            continue
        sets.add(it["name"])
        for c in it.get("components") or []:
            if c.get("ducats", 0) <= 0 and c["name"] not in TIPOS_PIEZA:
                continue
            base = c["name"] if "Prime" in c["name"] else f"{it['name']} {c['name']}"
            plano = (c["name"] in CON_BLUEPRINT) if it.get("category") in CATS_BP else (not it.get("isPrime") and c["name"] != "Blueprint")
            piezas.add(f"{base} Blueprint" if plano else base)
    return piezas, sets, arcanos


def genera_diccionario(lang, en_u, ra_en, no_recurso, recetas, loc_u, piezas, sets, arcanos):
    plantilla_en = PLANTILLAS_PLANO["en"]
    plantilla_loc = PLANTILLAS_PLANO[lang]
    salida = {}

    def agrega(en_n, loc_n):
        if en_n and loc_n and loc_n != en_n:
            salida[loc_n] = en_n

    for x in ra_en:
        u = x["uniqueName"]
        if "relicRewards" in x:
            for rw in x["relicRewards"]:
                ru = rw["rewardName"].replace("/StoreItems", "", 1)
                cnt = rw.get("itemCount", 1)
                if ru in en_u:
                    en_n, loc_n = en_u[ru], loc_u.get(ru, "")
                elif ru in recetas:
                    res_u = recetas[ru]
                    if res_u not in en_u or res_u not in loc_u:
                        continue
                    en_n = plantilla_en.format(item=en_u[res_u])
                    loc_n = plantilla_loc.format(item=loc_u[res_u])
                    if res_u in no_recurso and "Prime" in en_u[res_u]:
                        agrega(en_u[res_u], loc_u[res_u])
                else:
                    continue
                if cnt > 1:
                    agrega(f"{cnt}X {en_n}", f"{cnt}X {loc_n}")
                else:
                    agrega(en_n, loc_n)
        elif en_u.get(u) in arcanos:
            agrega(en_u[u], loc_u.get(u, ""))

    for u, en_n in en_u.items():
        if en_n in piezas or en_n in sets:
            agrega(en_n, loc_u.get(u, ""))

    for res_u in recetas.values():
        if res_u in en_u and res_u in loc_u:
            bp_en = plantilla_en.format(item=en_u[res_u])
            if bp_en in piezas:
                agrega(bp_en, plantilla_loc.format(item=loc_u[res_u]))

    return dict(sorted(salida.items()))


def palabras_ocr(nombre):
    plano = unicodedata.normalize("NFD", nombre).encode("ascii", "ignore").decode("ascii")
    return [w for w in re.split(r"[^A-Z0-9]+", plano.upper()) if w]


def con_anclas(lang, datos):
    vacias = NO_ANCLA.get(lang, {"PRIME"})
    frecuencia = Counter(w for nombre in datos for w in set(palabras_ocr(nombre)))

    def ancla(nombre):
        palabras = palabras_ocr(nombre)
        candidatas = [w for w in palabras if w not in vacias and len(w) >= 3 and not any(c.isdigit() for c in w)]
        if not candidatas:
            return max(palabras, key=len) if palabras else ""
        return min(candidatas, key=lambda w: (frecuencia[w], -len(w)))

    return {nombre: [en, ancla(nombre)] for nombre, en in datos.items()}


def main():
    idiomas = [a.strip().lower() for a in sys.argv[1:] if a.strip()]
    if not idiomas:
        sys.exit("Uso: python scripts/generar_ocr_names.py <lang> [lang2 ...]")
    invalidos = [l for l in idiomas if l == "en" or l not in PLANTILLAS_PLANO]
    if invalidos:
        sys.exit(f"Idioma no soportado: {', '.join(invalidos)}")

    piezas, sets, arcanos = vocabulario_local()
    idx_en = carga_indice("en")
    en_u, ra_en, no_recurso = carga_idioma(idx_en)
    recetas_raw = limpia_json(descarga(MANIFIESTO_URL.format(name=idx_en["ExportRecipes"])))
    recetas = {r["uniqueName"]: r["resultType"] for r in recetas_raw.get("ExportRecipes", [])}

    for lang in idiomas:
        idx_loc = carga_indice(lang)
        loc_u, _, _ = carga_idioma(idx_loc)
        datos = genera_diccionario(lang, en_u, ra_en, no_recurso, recetas, loc_u, piezas, sets, arcanos)
        datos = con_anclas(lang, datos)
        destino = JSON_DIR / f"ocr_names_{lang}.json"
        destino.write_text(json.dumps(datos, ensure_ascii=False, sort_keys=True, separators=(",", ":")), encoding="utf-8")
        print(f"OK -> {destino} ({len(datos)} entradas)")


if __name__ == "__main__":
    main()
