#!/usr/bin/env python3
"""generates arcanes_vosfor.json for the Vosfor Calculator from official public export"""

import json
import re
import unicodedata
import urllib.request
from datetime import date
from pathlib import Path

BASE = "https://raw.githubusercontent.com/calamity-inc/warframe-public-export-plus/senpai"
WFCD_ARCANES = "https://cdn.jsdelivr.net/gh/WFCD/warframe-items@master/data/json/Arcanes.json"
OUT = Path(__file__).resolve().parent.parent / "deploy/assets/json/arcanes_vosfor.json"
PREVIO = OUT

LOID_PACK = "EntratiLabsArcanePack"
VOSFOR_ITEM = "/Lotus/Types/Items/MiscItems/DistillPoints"

# manual extras for arcanes where WFM slug uses hyphens instead of underscores
MANUAL_EXTRAS = [
    {"slug": "zid-an-asheir",  "en": "Zid-an Asheir",  "es": "Zid-an Asheir",  "rarity": "COMMON", "vosfor": 24, "maxRank": 5},
    {"slug": "zid-an-haras",   "en": "Zid-an Haras",   "es": "Zid-an Haras",   "rarity": "COMMON", "vosfor": 24, "maxRank": 5},
    {"slug": "zid-an-sek-eel", "en": "Zid-an Sek-eel", "es": "Zid-an Sek-eel", "rarity": "COMMON", "vosfor": 24, "maxRank": 5},
    {"slug": "zid-an-uskos",   "en": "Zid-an Uskos",   "es": "Zid-an Uskos",   "rarity": "COMMON", "vosfor": 24, "maxRank": 5},
    {"slug": "zid-an-osbok",   "en": "Zid-an Osbok",   "es": "Zid-an Osbok",   "rarity": "COMMON", "vosfor": 24, "maxRank": 5},
]
MANUAL_NAMES = {m["en"] for m in MANUAL_EXTRAS}

MANUAL_PACKS = [
    {
        "id": "jade_shadows",
        "en": "Jade Shadows Arcane Collection",
        "es": "Colección de Arcanos Sombras de Jade",
        "cost": {"vosfor": 200, "credits": 50000},
        "rolls": [{"COMMON": 0, "UNCOMMON": 0, "RARE": 1, "LEGENDARY": 0}] * 3,
        "items": [
            "arcane_battery", "arcane_ice_storm", "arcane_sculptor", "melee_afflictions", "melee_assimilation",
            "primary_compression", "secondary_cryogenic", "secondary_fortifier", "secondary_surge",
        ],
    },
]

MANUAL_SINDICATOS = [
    {
        "id": "CleavingGlaive",
        "en": "Cleaving Glaive (Catulast)",
        "es": "Cleaving Glaive (Catulast)",
        "ofertas": [
            {"en": "Arcane Excision", "standing": 7500, "rango": 5},
            {"en": "Arcane Glacier", "standing": 7500, "rango": 5},
            {"en": "Arcane Rapport", "standing": 7500, "rango": 5},
            {"en": "Primary Darkshot", "standing": 5500, "rango": 4},
        ],
    },
    {
        "id": "FornaxAlliance",
        "en": "Fornax Alliance (Helamek)",
        "es": "Fornax Alliance (Helamek)",
        "ofertas": [
            {"en": "Arcane Transposition", "standing": 5000},
            {"en": "Melee Scourge", "standing": 5000},
            {"en": "Secondary Dauntless", "standing": 5000},
            {"en": "Shotgun Chipflip", "standing": 5000},
        ],
    },
]


def fetch(name, base=BASE):
    url = name if name.startswith("http") else f"{base}/{name}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def slugify(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_")
    return s


def pack_id(store_item):
    raw = store_item.rsplit("/", 1)[-1].rsplit(LOID_PACK, 1)[-1]
    return re.sub(r"(?<!^)(?=[A-Z])", "_", raw).lower()


def sin_tienda(store_item):
    return (store_item or "").replace("/StoreItems", "")


def aviso(texto):
    print(f"[!] {texto}")


def nombres_oficiales_es():
    try:
        from generar_ocr_names import MANIFIESTO_URL, carga_indice, descarga, limpia_json, limpia_nombre
        crudo = limpia_json(descarga(MANIFIESTO_URL.format(name=carga_indice("es")["ExportRelicArcane"])))
        return {x["uniqueName"]: limpia_nombre(x["name"]) for x in crudo["ExportRelicArcane"]}
    except Exception as e:
        aviso(f"sin nombres oficiales en español, se usan los guardados o el inglés ({e})")
        return {}


def costes_vosfor(vendors, packs_export):
    costes = {}
    for manifiesto, v in vendors.items():
        for it in v.get("items", []):
            vosfor = next((p["ItemCount"] for p in it.get("itemPrices") or [] if p["ItemType"] == VOSFOR_ITEM), None)
            if not vosfor:
                continue
            key = sin_tienda(it.get("storeItem"))
            if key in packs_export:
                costes[key] = {"vosfor": vosfor, "credits": it.get("credits", 0)}
            else:
                aviso(f"{key} se paga con Vosfor en {manifiesto.rsplit('/', 1)[-1]} y no es un paquete conocido, omitido")
    return costes


def ofertas_exportadas(vendors, syndicates, arcanes_export):
    por_sindicato = {}
    for key, syn in syndicates.items():
        for fav in syn.get("favours", []):
            item = sin_tienda(fav.get("storeItem"))
            if item in arcanes_export and fav.get("standingCost"):
                por_sindicato.setdefault(key, {})[item] = {"standing": fav["standingCost"], "rango": fav.get("requiredLevel", 0)}
    otra_moneda = set()
    for manifiesto, v in vendors.items():
        corto = manifiesto.rsplit("/", 1)[-1]
        for it in v.get("items", []):
            item = sin_tienda(it.get("storeItem"))
            if item not in arcanes_export:
                continue
            syn = it.get("syndicate") or {}
            if syn.get("standingCost"):
                oferta = {"standing": syn["standingCost"], "rango": syn.get("minRank", 0)}
                por_sindicato.setdefault(syn.get("tag", corto), {}).setdefault(item, oferta)
            elif it.get("itemPrices") or v.get("randomItemPricesPerBin"):
                otra_moneda.add(corto)
            else:
                aviso(f"{corto} vende {item} sin un precio que se sepa leer, omitido")
    if otra_moneda:
        print(f"    vendedores de arcanos que no cobran reputación, fuera del bloque: {', '.join(sorted(otra_moneda))}")
    return por_sindicato


def main():
    vendors = fetch("ExportVendors.json")
    packs_export = fetch("ExportBoosterPacks.json")
    arcanes_export = fetch("ExportArcanes.json")
    dict_en = fetch("dict.en.json")
    dict_es = fetch("dict.es.json")
    syndicates = fetch("ExportSyndicates.json")
    previo = json.loads(PREVIO.read_text(encoding="utf-8")) if PREVIO.exists() else {}
    costes_previos = {p["id"]: p["cost"] for p in previo.get("packs", [])}

    def nombre_en(a):
        return dict_en.get(a["name"], a["name"])

    def ficha(a, rareza="RARE"):
        return {
            "en": nombre_en(a),
            "es": dict_es.get(a["name"], nombre_en(a)),
            "rarity": a.get("rarity", rareza),
            "vosfor": a.get("distillPointValue") or None,
            "maxRank": a.get("fusionLimit", 5),
        }

    export_por_slug = {slugify(nombre_en(a)): a for a in arcanes_export.values()}
    ids_manuales = {m["en"]: m["id"] for m in MANUAL_PACKS}
    costes = costes_vosfor(vendors, packs_export)

    packs = []
    arcanes = {}
    for key, p in sorted(packs_export.items()):
        if key not in costes and LOID_PACK not in key:
            continue
        items = []
        for comp in p.get("components", []):
            a = arcanes_export.get(comp["Item"])
            if not a:
                aviso(f"{comp['Item']} no existe en ExportArcanes, omitido")
                continue
            slug = slugify(nombre_en(a))
            items.append(slug)
            arcanes.setdefault(slug, ficha(a, comp.get("Rarity", "RARE")))
        if not items:
            aviso(f"{key} se paga con Vosfor y no trae arcanos, omitido")
            continue

        name_en = dict_en.get(p["name"], key)
        ident = ids_manuales.get(name_en, pack_id(key))
        cost = costes.get(key)
        if not cost:
            cost = costes_previos.get(ident)
            aviso(f"{ident}: ningún vendedor le pone precio en Vosfor, " + ("se conserva el anterior" if cost else "omitido"))
            if not cost:
                continue
        packs.append({
            "id": ident,
            "en": name_en,
            "es": dict_es.get(p["name"], key),
            "cost": cost,
            "rolls": p.get("rarityWeightsPerRoll", []),
            "items": sorted(items),
        })

    exportados = {p["id"] for p in packs}
    for m in MANUAL_PACKS:
        if m["id"] in exportados:
            print(f"    {m['id']} ya viene en la exportación: se puede quitar de MANUAL_PACKS")
            continue
        faltan = [s for s in m["items"] if s not in export_por_slug]
        if faltan:
            aviso(f"{m['id']}: sin datos de {', '.join(faltan)}, colección omitida")
            continue
        for slug in m["items"]:
            arcanes.setdefault(slug, ficha(export_por_slug[slug]))
        packs.append(dict(m))
    packs.sort(key=lambda p: p["id"])

    wfcd = fetch(WFCD_ARCANES)
    tradable_names = {a["name"] for a in wfcd if a.get("tradable")}
    introduced_names = {a["name"] for a in wfcd if a.get("introduced")}
    others = []
    descartes = {}
    for a in arcanes_export.values():
        name_en = nombre_en(a)
        slug = slugify(name_en)
        if slug in arcanes or name_en in MANUAL_NAMES:
            continue
        motivo = None
        if name_en not in tradable_names:
            motivo = "no figuran como comerciables"
        elif a.get("distillPointValue", 0) <= 0:
            motivo = "no traen valor al disolver" if name_en in introduced_names else "no se han publicado"
        if motivo:
            descartes.setdefault(motivo, []).append(name_en)
            continue
        others.append(slug)
        arcanes[slug] = ficha(a)
    for m in MANUAL_EXTRAS:
        arcanes.setdefault(m["slug"], {
            "en": m["en"], "es": m["es"], "rarity": m["rarity"],
            "vosfor": m["vosfor"], "maxRank": m["maxRank"],
        })
        if m["slug"] not in others:
            others.append(m["slug"])
    tradables = {slugify(nombre_en(a)): [nombre_en(a), dict_es.get(a["name"], a["name"]), a.get("fusionLimit", 5)]
                 for a in arcanes_export.values()
                 if nombre_en(a) in tradable_names and (nombre_en(a) in introduced_names or a.get("distillPointValue", 0) > 0)}
    for m in MANUAL_EXTRAS:
        tradables.setdefault(m["slug"], [m["en"], m["es"], m["maxRank"]])

    conocidos = set(export_por_slug) | {slugify(n) for n in MANUAL_NAMES}
    faltan = [a for a in wfcd if a.get("tradable") and slugify(a["name"]) not in conocidos]
    descartes.setdefault("no se han publicado", []).extend(a["name"] for a in faltan if not a.get("introduced"))
    faltan = [a for a in faltan if a.get("introduced")]
    oficiales = nombres_oficiales_es() if faltan else {}
    for a in faltan:
        slug = slugify(a["name"])
        es = oficiales.get(a["uniqueName"]) or previo.get("arcanes", {}).get(slug, {}).get("es", a["name"])
        rango = len(a["levelStats"]) - 1 if a.get("levelStats") else 5
        arcanes[slug] = {"en": a["name"], "es": es, "rarity": a.get("rarity", "Rare").upper(), "vosfor": None, "maxRank": rango}
        tradables[slug] = [a["name"], es, rango]
        others.append(slug)

    slug_manual = {m["en"]: m["slug"] for m in MANUAL_EXTRAS}
    sindicatos = []
    for key, por_item in sorted(ofertas_exportadas(vendors, syndicates, arcanes_export).items()):
        ofertas = []
        for item, oferta in por_item.items():
            name_en = nombre_en(arcanes_export[item])
            slug = slug_manual.get(name_en, slugify(name_en))
            if slug in tradables:
                ofertas.append({"slug": slug, **oferta})
        if ofertas:
            nombre = syndicates.get(key, {}).get("name", "")
            en = dict_en.get(nombre, key)
            sindicatos.append({
                "id": key.rsplit("/", 1)[-1],
                "en": en,
                "es": dict_es.get(nombre, en),
                "ofertas": sorted(ofertas, key=lambda o: o["slug"]),
            })

    ya_ofrecidos = {o["slug"] for s in sindicatos for o in s["ofertas"]}
    for m in MANUAL_SINDICATOS:
        ofertas = []
        for o in m["ofertas"]:
            slug = slugify(o["en"])
            if slug in ya_ofrecidos:
                print(f"    {slug} ya viene en la exportación: se puede quitar de MANUAL_SINDICATOS")
                continue
            if slug not in tradables:
                aviso(f"{m['id']}: {o['en']} no figura como comerciable en ninguna fuente, oferta omitida")
                continue
            ofertas.append({"slug": slug, "standing": o["standing"], "rango": o.get("rango", 0)})
        if ofertas:
            sindicatos.append({"id": m["id"], "en": m["en"], "es": m["es"], "ofertas": ofertas})

    others.sort()

    for motivo, nombres in descartes.items():
        if nombres:
            aviso(f"arcanos fuera porque {motivo}: {', '.join(sorted(nombres))}")
    sin_valor = sorted(a["en"] for a in arcanes.values() if a["vosfor"] is None)
    if sin_valor:
        aviso(f"arcanos sin Vosfor conocido, salen sin dato: {', '.join(sin_valor)}")

    for slug, viejo in previo.get("arcanes", {}).items():
        if slug in arcanes:
            arcanes[slug].update({c: x for c, x in viejo.items() if c not in arcanes[slug]})

    out = {
        **previo,
        "updated": date.today().isoformat(),
        "source": "warframe-public-export-plus (GitHub)",
        "packs": packs,
        "others": others,
        "arcanes": arcanes,
        "tradables": dict(sorted(tradables.items())),
        "sindicatos": sindicatos,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"OK -> {OUT}")
    print(f"    {len(packs)} colecciones, {len(arcanes)} arcanos ({len(others)} fuera de packs)")
    for pk in packs:
        print(f"    - {pk['id']}: {len(pk['items'])} arcanos, {pk['cost']['vosfor']} vosfor")
    for sy in sindicatos:
        print(f"    - {sy['en']}: {len(sy['ofertas'])} arcanos por reputación")


if __name__ == "__main__":
    main()
