#!/usr/bin/env python3
"""adds Warframe update data without regenerating: weapons, frames, icons and arcanes"""
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

AQUI = Path(__file__).resolve().parent
REPO = AQUI.parent
JSON_DIR = REPO / "deploy/assets/json"
ICONOS = REPO / "deploy/assets/relic_contents"
RIVENS_SERVICE = REPO / "deploy/js/services/rivens/rivens.service.js"
MARCOS_ARCANOS = AQUI / "marcos_arcanos"
ESTADO = AQUI / "contenido_pendiente.json"
VENDEDORES = AQUI / "vendedores.json"
NOVEDADES_VENDEDORES = AQUI / "novedades_vendedores.json"
WFCD_DIR = Path(os.environ.get("WFCD_DIR") or Path.home() / "Escritorio/scripts-wfcd/warframe-items")
WFCD_MASTER = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/"
CDN_IMG = "https://cdn.warframestat.us/img/"
PARCHES_URL = "https://www.warframe.com/en/patch-notes/pc"
UA_NAVEGADOR = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

CATS_ARMAS = ["Arch-Gun", "Melee", "Primary", "Secondary", "SentinelWeapons", "Arch-Melee"]
CATS_ENTIDADES = ["Warframes", "Archwing", "Sentinels"]
CATS_COMBATE = ["Primary", "Secondary", "Melee", "Arch-Gun", "SentinelWeapons"]
OMITIR = {"Sirocco"}
RELIQUIA = re.compile(r"(Lith|Meso|Neo|Axi|Requiem|Omnia)\s+([A-Z0-9]+)", re.I)
RE_VERSION_PARCHE = re.compile(r"/en/patch-notes/pc/(\d+(?:-\d+)+)")
RE_SINDICATO = re.compile(r"\bSyndicate\b")
RE_VENDEDOR = re.compile(r"\b(vendor|vendors|store|trade|trading|in exchange for|Standing)\b", re.I)
RE_CTX_RELIQUIA = re.compile(r"\b(vendor|vendors|purchase|purchasing|trade|trading|unvault\w*|standing|exchange|store)\b", re.I)
RE_RELIQUIAS_LISTA = re.compile(r"\b(Lith|Meso|Neo|Axi)\s+([A-Z]\d+(?:\s*,\s*(?:and\s+)?[A-Z]\d+)*)")
RE_NOMBRE_SINDICATO = re.compile(r"\b([A-Z][A-Za-z0-9'-]+(?:\s+[A-Z][A-Za-z0-9'-]+){0,3})\s+Syndicate\b")
RE_NOMBRE_VENDEDOR = re.compile(r"(?:\b(?:at|from|with|visit)\s+([A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+){0,2})|\b([A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+){0,2})(?:['\u2019]s)\s+(?:store|offerings|wares|shop))")
PALABRAS_COMUNES = {
    "The", "New", "This", "That", "Your", "Their", "All", "Any", "Each", "More", "Some", "Other",
    "Warframe", "Origin", "System", "Tau", "Market", "Standing", "Syndicate", "Relics", "Relic",
    "Prime", "Rank", "Offerings", "Store", "Vendor", "Vendors", "Blueprint", "Blueprints", "Aya",
    "Forma", "Kuva", "Platinum", "Credits", "Steel", "Path", "Void", "Fissure", "Fissures",
    "Mission", "Missions", "Bounty", "Bounties", "Quest", "Update", "Hotfix", "Players", "Tenno",
    "Clan", "Foundry", "Codex", "Arsenal", "Orbiter", "Relay", "Relays", "Hub", "Hubs",
    "In", "On", "At", "From", "With", "For", "And", "Or",
}
DE_ADVERSARIO = re.compile(r"(Dual )?(Kuva|Tenet|Coda) ")
FORMATOS = [{"indent": 1, "ensure_ascii": False}, {"separators": (",", ":"), "ensure_ascii": False}]

SIMULAR = "--simular" in sys.argv
LOCAL = "--build" in sys.argv or "--local" in sys.argv
TODO = "--todo" in sys.argv
DATA_DIR = WFCD_DIR / "data/json"


def log(msg=""):
    print(msg, flush=True)


def descarga(url):
    req = urllib.request.Request(url, headers={"User-Agent": "voidstonks-actualizar"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def descarga_web(url):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": UA_NAVEGADOR, "Accept": "text/html,application/xhtml+xml"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", errors="replace")


def escribe_json_bonito(p, datos):
    if not SIMULAR:
        p.write_text(json.dumps(datos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def lee_vendedores():
    if VENDEDORES.exists():
        return json.loads(VENDEDORES.read_text(encoding="utf-8"))
    return {"parches_vistos": [], "sindicatos": {}, "vendedores": {}, "reliquias_en_venta": {}}


def lee_json(p):
    texto = p.read_text(encoding="utf-8")
    datos = json.loads(texto)
    formato = next((f for f in FORMATOS if json.dumps(datos, **f) == texto), None)
    if formato is None:
        log(f"  aviso: formato de {p.name} no reconocido, se escribe con sangría 1")
    return datos, formato or FORMATOS[0]


def escribe_json(p, datos, formato):
    if not SIMULAR:
        p.write_text(json.dumps(datos, **formato), encoding="utf-8")


def slug(nombre):
    return re.sub(r"[^a-z0-9_]", "", re.sub(r"[\s\-.]+", "_", nombre.lower())).strip("_")


def dos_decimales(v):
    x = float(f"{float(v if v is not None else 1.0):.2f}")
    return int(x) if x.is_integer() else x


def reliquias(drops):
    return sorted({f"{m.group(1).title()} {m.group(2).upper()}"
                   for d in drops or [] for m in [RELIQUIA.search(d.get("location", ""))] if m})


_COMPONENTES = None


def catalogo_componentes():
    global _COMPONENTES
    if _COMPONENTES is None:
        _COMPONENTES = {}
        for f in ("Resources", "Misc", "Components"):
            ruta = DATA_DIR / f"{f}.json"
            if ruta.exists():
                _COMPONENTES.update({x["uniqueName"]: x for x in json.loads(ruta.read_text(encoding="utf-8")) if x.get("uniqueName")})
    return _COMPONENTES


def expande(cs):
    out = []
    for c in cs or []:
        if not c.get("name"):
            ref = catalogo_componentes().get(c.get("uniqueName"))
            if not ref:
                continue
            c = {**ref, **c}
        out.append(c)
    return out


def lee_categoria(cat):
    datos = json.loads((DATA_DIR / f"{cat}.json").read_text(encoding="utf-8"))
    datos = [{**x, "components": expande(x.get("components"))} if x.get("components") else x for x in datos]
    if cat == "Arch-Melee":
        # corufell prime is under /Archwing/Melee/ in WFCD but is a standard melee weapon
        datos = [{**x, "type": "Melee", "category": "Melee"} for x in datos if x.get("productCategory") == "Melee"]
    return [x for x in datos if x.get("name") and x.get("productCategory") != "SpaceSuits"
            and "Sumdali" not in x["name"] and x["name"] not in OMITIR]


def por_nombre(items):
    m = {}
    for x in items:
        m.setdefault(x["name"].lower(), x)
    return m


def icono(nombre):
    return f"weapons/{slug(nombre)}.webp" if (ICONOS / f"{slug(nombre)}.webp").exists() else None


def enmarca_arcano(simbolo, rareza):
    from PIL import Image
    ruta = MARCOS_ARCANOS / f"{str(rareza).lower()}.webp"
    if not ruta.exists():
        return simbolo
    marco = Image.open(ruta).convert("RGBA")
    lienzo = Image.new("RGBA", (128, 128))
    lienzo.alpha_composite(marco, (0, (128 - marco.height) // 2))
    lienzo.alpha_composite(simbolo.resize((96, 96), Image.LANCZOS), (16, 16))
    _, arriba, _, abajo = lienzo.getchannel("A").getbbox()
    return lienzo.crop((0, arriba, 128, abajo))


def crea_icono(item, fichero=None, arcano=False):
    destino = ICONOS / f"{fichero or slug(item['name'])}.webp"
    if destino.exists():
        return
    nombre = item.get("imageName")
    if not nombre:
        log(f"  aviso: WFCD no trae imagen de {item['name']}")
        return
    local = WFCD_DIR / "data/img" / nombre
    try:
        crudo = local.read_bytes() if local.exists() else descarga(CDN_IMG + nombre)
    except Exception as e:
        log(f"  aviso: sin imagen para {item['name']} ({e})")
        return
    log(f"  icono {destino.name}")
    if SIMULAR:
        return
    from PIL import Image
    im = Image.open(io.BytesIO(crudo)).convert("RGBA")
    if arcano:
        im = enmarca_arcano(im, item.get("rarity"))
    im.thumbnail((128, 128), Image.LANCZOS)
    im.save(destino, "WEBP", quality=90, method=6)


def componentes(cs, arma):
    out = []
    for c in cs or []:
        e = {"name": c["name"], "itemCount": c.get("itemCount") or 1, "drops": reliquias(c.get("drops")), "ducats": c.get("ducats") or 0}
        if arma:
            e["localImage"] = icono(c["name"])
        out.append(e)
    return out


def inserta(lista, e):
    clave = e["name"].casefold()
    i = next((k for k, x in enumerate(lista) if x.get("category") == e["category"] and x["name"].casefold() > clave), None)
    if i is None:
        misma = [k for k, x in enumerate(lista) if x.get("category") == e["category"]]
        i = misma[-1] + 1 if misma else len(lista)
    lista.insert(i, e)


def sincroniza(fichero, cats, arma, reliquias_venta=None):
    reliquias_venta = reliquias_venta or {}
    actual, formato = lee_json(fichero)
    origen = por_nombre([x for c in cats for x in lee_categoria(c)])
    mio = por_nombre(actual)
    hay_drops = any(c.get("drops") for x in origen.values() if x.get("isPrime") for c in x.get("components") or [])
    if not hay_drops:
        log("  aviso: el build no trae drops de reliquias (¿falló drops.warframestat.us?): no se tocan")
    dispos, vault, drops = [], [], set()
    vistas, desbovedadas, forzadas = set(), set(), set()
    items_desbovedados, items_por_reliquia = [], {}

    for e in actual:
        w = origen.get(e["name"].lower())
        if w:
            if TODO:
                crea_icono(w)
            if arma and w.get("omegaAttenuation") is not None:
                nueva = dos_decimales(w["omegaAttenuation"])
                cur = e.get("omegaAttenuation")
                if cur is not None and nueva < cur:
                    log(f"  disposicion ignorada (baja): {e['name']} {cur} -> {nueva}")
                elif cur != nueva:
                    dispos.append(f"{e['name']}: {cur} -> {nueva}")
                    e["omegaAttenuation"] = nueva
            if e.get("isPrime"):
                nuevas = {c["name"]: reliquias(c.get("drops")) for c in w.get("components") or []}
                if hay_drops and any(nuevas.values()):
                    for c in e.get("components") or []:
                        if c["name"] in nuevas and c.get("drops") != nuevas[c["name"]]:
                            c["drops"] = nuevas[c["name"]]
                            drops.add(e["name"])
        if not e.get("isPrime"):
            continue
        en_venta = {r for c in e.get("components") or [] for r in c.get("drops") or [] if r in reliquias_venta}
        if en_venta:
            vistas |= en_venta
            if w and w.get("vaulted"):
                forzadas |= en_venta
            if e.get("vaulted") is not False:
                e["vaulted"] = False
                desbovedadas |= en_venta
                items_desbovedados.append(e["name"])
                for r in en_venta:
                    items_por_reliquia.setdefault(r, set()).add(e["name"])
        elif w and w.get("vaulted") is not None and w["vaulted"] != e.get("vaulted"):
            vault.append(f"{e['name']}: {e.get('vaulted')} -> {w['vaulted']}")
            e["vaulted"] = w["vaulted"]

    nuevos = [w for k, w in origen.items() if k not in mio]
    for w in nuevos:
        crea_icono(w)
        tipo = "Melee" if w.get("category") == "Melee" and w.get("type") != "Zaw Component" else w.get("type")
        comps = [] if arma and DE_ADVERSARIO.match(w["name"]) else componentes(w.get("components"), arma)
        en_venta = {r for c in comps for r in c.get("drops") or [] if r in reliquias_venta} if w.get("isPrime") else set()
        vistas |= en_venta
        if en_venta:
            vaulted = False
            desbovedadas |= en_venta
            items_desbovedados.append(w["name"])
            for r in en_venta:
                items_por_reliquia.setdefault(r, set()).add(w["name"])
            if w.get("vaulted"):
                forzadas |= en_venta
        else:
            # newly released primes are never vaulted; WFCD leaves null until wiki updates
            vaulted = w["vaulted"] if w.get("vaulted") is not None else (False if w.get("isPrime") else None)
        e = {"name": w["name"], "type": tipo, "category": w.get("category"), "isPrime": w.get("isPrime", False),
             "vaulted": vaulted,
             "masteryReq": w.get("masteryReq", 0), "components": comps}
        if arma:
            e["localImage"] = icono(w["name"])
            e["omegaAttenuation"] = dos_decimales(w.get("omegaAttenuation"))
        else:
            e["lastPatch"] = (w.get("patchlogs") or [{}])[0].get("date")
        inserta(actual, e)

    log(f"  nuevos ({len(nuevos)}): {', '.join(w['name'] for w in nuevos) or '-'}")
    if arma:
        log(f"  disposiciones ({len(dispos)}): {'; '.join(dispos) or '-'}")
    log(f"  vaulted ({len(vault)}): {'; '.join(vault) or '-'}")
    if items_desbovedados:
        log(f"  desbovedados por vendedor ({len(items_desbovedados)}): {', '.join(items_desbovedados)}")
    log(f"  reliquias actualizadas ({len(drops)}): {', '.join(sorted(drops)) or '-'}")
    if nuevos or dispos or vault or drops or items_desbovedados:
        escribe_json(fichero, actual, formato)
    return {
        "nuevos": [w["name"] for w in nuevos],
        "dispos": dispos,
        "vistas": vistas,
        "desbovedadas": desbovedadas,
        "forzadas": forzadas,
        "items_desbovedados": items_desbovedados,
        "items_por_reliquia": items_por_reliquia,
    }


def reporta_reliquias_vendedores(reliquias_venta, resultados):
    vistas = set().union(*(r["vistas"] for r in resultados))
    desbovedadas = set().union(*(r["desbovedadas"] for r in resultados))
    forzadas = set().union(*(r["forzadas"] for r in resultados))
    items = sorted(set().union(*(r["items_desbovedados"] for r in resultados)))
    por_rel = {}
    for res in resultados:
        for rel, nombres in res["items_por_reliquia"].items():
            por_rel.setdefault(rel, set()).update(nombres)
    por_vendedor = {}
    for rel, info in sorted(reliquias_venta.items()):
        por_vendedor.setdefault(info.get("vendedor") or "desconocido", []).append(rel)
    for vend, rels in por_vendedor.items():
        nuevas_desb = [r for r in rels if r in desbovedadas]
        activas_override = [r for r in rels if r in forzadas]
        presentes = [r for r in rels if r in vistas]
        if nuevas_desb:
            items_vend = set().union(*(por_rel.get(r, set()) for r in nuevas_desb))
            log(f"  {vend}: {len(nuevas_desb)} reliquias desbovedadas ({len(items_vend)} ítems): {', '.join(nuevas_desb)}")
        elif activas_override:
            log(f"  {vend}: {len(activas_override)} reliquias activas por vendedor (override WFCD): {', '.join(activas_override)}")
        elif presentes:
            log(f"  {vend}: {len(presentes)} reliquias ya activas: {', '.join(presentes)}")
    pendientes = sorted(r for r in reliquias_venta if r not in vistas)
    if pendientes:
        log(f"  reliquias pendientes (aún no en los datos) ({len(pendientes)}): {', '.join(pendientes)}")
    return {
        "desbovedadas": sorted(desbovedadas),
        "forzadas": sorted(forzadas),
        "pendientes": pendientes,
        "items": items,
    }


class _ExtractorParche(HTMLParser):
    def __init__(self, solo_contenido=True):
        super().__init__()
        self.solo_contenido = solo_contenido
        self.en_contenido = not solo_contenido
        self.prof = 0
        self.omite = 0
        self.lineas = []
        self.buf = []

    def handle_starttag(self, tag, attrs):
        if self.solo_contenido and not self.en_contenido:
            if tag == "div" and "content" in dict(attrs).get("class", "").split():
                self.en_contenido = True
                self.prof = 1
            return
        if self.solo_contenido and tag == "div":
            self.prof += 1
        if tag in ("script", "style") or (not self.solo_contenido and tag in ("nav", "header", "footer")):
            self.omite += 1
        if tag in ("p", "li", "h1", "h2", "h3", "h4", "br", "tr", "div"):
            self._vuelca()

    def handle_endtag(self, tag):
        if not self.en_contenido:
            return
        if (tag in ("script", "style") or (not self.solo_contenido and tag in ("nav", "header", "footer"))) and self.omite:
            self.omite -= 1
        if tag in ("p", "li", "h1", "h2", "h3", "h4", "tr", "div"):
            self._vuelca()
        if self.solo_contenido and tag == "div":
            self.prof -= 1
            if self.prof == 0:
                self.en_contenido = False

    def handle_data(self, data):
        if self.en_contenido and not self.omite:
            self.buf.append(data)

    def _vuelca(self):
        t = re.sub(r"\s+", " ", "".join(self.buf)).strip()
        if t:
            self.lineas.append(t)
        self.buf = []


def extrae_lineas_parche(html_crudo):
    p = _ExtractorParche(True)
    p.feed(html_crudo)
    if p.lineas:
        return p.lineas
    p = _ExtractorParche(False)
    p.feed(html_crudo)
    return p.lineas


def clave_version(v):
    return tuple(int(x) for x in v.split("."))


def nombres_conocidos(datos_vendedores):
    base = set()
    for k in list(datos_vendedores.get("sindicatos") or {}) + list(datos_vendedores.get("vendedores") or {}):
        base.add(k.lower())
        for parte in re.findall(r"\(([^)]+)\)", k):
            base.add(parte.strip().lower())
    return base


def analiza_parche(lineas, reliquias_conocidas, nombres_ya):
    snippets, vistas_snip = [], set()
    reliquias_cand, nombres_cand = set(), set()
    for i, ln in enumerate(lineas):
        ctx = " ".join(lineas[max(0, i - 6):min(len(lineas), i + 2)])
        hit_rel = False
        if RE_CTX_RELIQUIA.search(ctx):
            for m in RE_RELIQUIAS_LISTA.finditer(ln):
                era = m.group(1).title()
                for cod in re.findall(r"[A-Z]\d+", m.group(2)):
                    rel = f"{era} {cod}"
                    if rel.lower() not in reliquias_conocidas:
                        reliquias_cand.add(rel)
                        hit_rel = True
        hit_s = bool(RE_SINDICATO.search(ln))
        hit_v = bool(RE_VENDEDOR.search(ln))
        if hit_s or hit_v or hit_rel:
            recorte = ln[:260]
            if recorte not in vistas_snip and len(snippets) < 40:
                vistas_snip.add(recorte)
                snippets.append(recorte)
            for m in RE_NOMBRE_SINDICATO.finditer(ln):
                cand = m.group(1).strip()
                if cand and cand.split()[0] not in PALABRAS_COMUNES and cand.lower() not in nombres_ya:
                    nombres_cand.add(cand)
            if hit_s or hit_v:
                for m in RE_NOMBRE_VENDEDOR.finditer(ln):
                    cand = re.sub(r"\s+Syndicate$", "", (m.group(1) or m.group(2) or "").strip())
                    if cand and cand.split()[0] not in PALABRAS_COMUNES and cand.lower() not in nombres_ya:
                        nombres_cand.add(cand)
    return snippets, sorted(reliquias_cand), sorted(nombres_cand)


def detecta_novedades_parches(datos_vendedores):
    try:
        indice = descarga_web(PARCHES_URL)
    except Exception as e:
        log(f"  aviso: no se pudo consultar el índice de parches ({e})")
        return []
    en_indice = {m.replace("-", ".") for m in RE_VERSION_PARCHE.findall(indice)}
    vistos = set(datos_vendedores.get("parches_vistos") or [])
    if vistos:
        piso = min(clave_version(v) for v in vistos)
        nuevas = sorted((v for v in en_indice if v not in vistos and clave_version(v) > piso), key=clave_version)
    else:
        nuevas = [max(en_indice, key=clave_version)] if en_indice else []
    if not nuevas:
        log("  sin parches nuevos")
        return []

    reliquias_conocidas = {r.lower() for r in datos_vendedores.get("reliquias_en_venta") or {}}
    nombres_ya = nombres_conocidos(datos_vendedores)
    novedades_nuevas, procesadas = [], []

    for ver in nuevas:
        url = f"{PARCHES_URL}/{ver.replace('.', '-')}"
        try:
            html_parche = descarga_web(url)
        except Exception as e:
            log(f"  aviso: no se pudo descargar el parche {ver} ({e})")
            continue
        snippets, rels, nombres = analiza_parche(extrae_lineas_parche(html_parche), reliquias_conocidas, nombres_ya)
        procesadas.append(ver)
        if snippets or rels or nombres:
            novedades_nuevas.append({
                "version": ver,
                "url": url,
                "reliquias_candidatas": rels,
                "nombres_candidatos": nombres,
                "snippets": snippets,
            })
            log(f"  parche {ver}: {len(snippets)} fragmentos, {len(rels)} reliquias candidatas, {len(nombres)} nombres candidatos")
            if rels:
                log(f"    reliquias candidatas: {', '.join(rels)}")
            if nombres:
                log(f"    nombres candidatos: {', '.join(nombres)}")
        else:
            log(f"  parche {ver}: sin novedades de vendedores/sindicatos")

    if novedades_nuevas:
        prev = json.loads(NOVEDADES_VENDEDORES.read_text(encoding="utf-8")) if NOVEDADES_VENDEDORES.exists() else []
        por_ver = {x["version"]: x for x in prev if isinstance(x, dict) and x.get("version")}
        for n in novedades_nuevas:
            por_ver[n["version"]] = n
        salida = sorted(por_ver.values(), key=lambda x: clave_version(x["version"]))
        escribe_json_bonito(NOVEDADES_VENDEDORES, salida)

    if procesadas:
        datos_vendedores["parches_vistos"] = sorted(vistos | set(procesadas), key=clave_version)
        escribe_json_bonito(VENDEDORES, datos_vendedores)

    return novedades_nuevas


def sincroniza_arcanos():
    sys.path.insert(0, str(AQUI))
    import generar_arcanos_vosfor as gen
    fichero = JSON_DIR / "arcanes_vosfor.json"
    actual, formato = lee_json(fichero)
    with tempfile.TemporaryDirectory() as tmp:
        gen.OUT = Path(tmp) / "arcanos.json"
        gen.main()
        nuevo = json.loads(gen.OUT.read_text(encoding="utf-8"))
    viejos = actual.get("arcanes", {})
    slugs = {nombres[0]: s for s, nombres in nuevo["tradables"].items()}
    for a in json.loads(descarga(gen.WFCD_ARCANES)):
        if a["name"] in slugs:
            crea_icono(a, slugs.pop(a["name"]), arcano=True)
    for nombre, s in slugs.items():
        if not (ICONOS / f"{s}.webp").exists():
            log(f"  aviso: sin imagen para {nombre}")
    nuevo["arcanes"] = {k: {**v, **{c: x for c, x in viejos.get(k, {}).items() if c not in v}} for k, v in nuevo["arcanes"].items()}
    if set(nuevo["others"]) == set(actual.get("others", [])):
        nuevo["others"] = actual["others"]
    claves = ["packs", "others", "arcanes", "tradables", "sindicatos"]
    if all(actual.get(k) == nuevo.get(k) for k in claves):
        log("  arcanos: sin cambios")
        return []
    nuevos = sorted(set(nuevo["arcanes"]) - set(viejos))
    cambiados = sorted(k for k in set(nuevo["arcanes"]) & set(viejos) if nuevo["arcanes"][k] != viejos[k])
    log(f"  arcanos nuevos ({len(nuevos)}): {', '.join(nuevos) or '-'}")
    log(f"  arcanos con datos cambiados ({len(cambiados)}): {', '.join(cambiados) or '-'}")
    log(f"  colecciones: {len(actual.get('packs', []))} -> {len(nuevo['packs'])}")
    escribe_json(fichero, {**actual, **{k: nuevo[k] for k in claves}, "updated": nuevo["updated"]}, formato)
    return nuevos


def sube_cache(clave):
    texto = RIVENS_SERVICE.read_text(encoding="utf-8")
    m = re.search(rf'"{clave}_v(\d+)"', texto)
    if not m:
        log(f"  aviso: no encuentro {clave} en rivens.service.js")
        return
    log(f"  {clave}: v{m.group(1)} -> v{int(m.group(1)) + 1}")
    if not SIMULAR:
        RIVENS_SERVICE.write_text(texto.replace(m.group(0), f'"{clave}_v{int(m.group(1)) + 1}"'), encoding="utf-8")


def caches(armas_nuevas, dispos, antes):
    if armas_nuevas or dispos:
        sube_cache("voidstonkscache_weapons")
    del_build = {x["name"] for c in CATS_COMBATE for x in lee_categoria(c)}
    en_master = del_build if not LOCAL else {x["name"] for c in CATS_COMBATE for x in json.loads(descarga(WFCD_MASTER + c + ".json"))}
    seguidas = set(antes) | set(armas_nuevas)
    pendientes = sorted((del_build | seguidas) - en_master)
    llegadas = seguidas & en_master
    if llegadas:
        log(f"  ya en WFCD master: {', '.join(sorted(llegadas))}")
        sube_cache("voidstonkscache_combat_stats")
    if pendientes:
        log(f"  stats de combate pendientes (WFCD master aún no las tiene): {', '.join(pendientes)}")
    return pendientes


def main():
    global DATA_DIR
    if LOCAL:
        if not (WFCD_DIR / "package.json").exists():
            sys.exit(f"No encuentro el clon de WFCD en {WFCD_DIR} (cámbialo con WFCD_DIR=...)")
        if "--build" in sys.argv:
            log(f"== Compilando WFCD desde el Public Export de DE ({WFCD_DIR}), unos minutos...")
            r = subprocess.run(["nice", "-n", "19", "npm", "run", "build"], cwd=WFCD_DIR, capture_output=True, text=True)
            if r.returncode != 0:
                sys.exit(f"Falló el build de WFCD (si DE cambió el formato, prueba `git -C {WFCD_DIR} pull`):\n{(r.stdout + r.stderr)[-3000:]}")
    else:
        DATA_DIR = Path(tempfile.mkdtemp(prefix="wfcd-"))
        log("== Descargando WFCD master")
        for cat in sorted(set(CATS_ARMAS + CATS_ENTIDADES + ["Components", "Resources", "Misc"])):
            (DATA_DIR / f"{cat}.json").write_bytes(descarga(WFCD_MASTER + cat + ".json"))
    if SIMULAR:
        log("== SIMULACIÓN: no se escribe nada")
    estado = json.loads(ESTADO.read_text(encoding="utf-8")) if ESTADO.exists() else {}
    datos_vendedores = lee_vendedores()
    reliquias_venta = datos_vendedores.get("reliquias_en_venta") or {}
    log("== Armas (cleaned_weapons.json)")
    res_armas = sincroniza(JSON_DIR / "cleaned_weapons.json", CATS_ARMAS, True, reliquias_venta)
    log("== Warframes, archwings y sentinels (cleaned_entities.json)")
    res_entidades = sincroniza(JSON_DIR / "cleaned_entities.json", CATS_ENTIDADES, False, reliquias_venta)
    log("== Reliquias en venta (vendedores.json)")
    res_reliquias = reporta_reliquias_vendedores(reliquias_venta, [res_armas, res_entidades])
    log("== Arcanos de Vosfor (arcanes_vosfor.json)")
    arcanos_nuevos = sincroniza_arcanos()
    log("== Notas de parche (vendedores y sindicatos)")
    novedades = detecta_novedades_parches(datos_vendedores)
    log("== Cachés de la app")
    combate = caches(res_armas["nuevos"], bool(res_armas["dispos"]), set(estado.get("combate_pendiente", [])))
    escribe_json_bonito(ESTADO, {"combate_pendiente": combate})
    if TODO:
        nuevos_totales = res_armas["nuevos"] + res_entidades["nuevos"] + arcanos_nuevos
        log()
        log("== Resumen (--todo)")
        log(f"  ítems nuevos ({len(nuevos_totales)}): {', '.join(nuevos_totales) or '-'}")
        log(f"  disposiciones cambiadas ({len(res_armas['dispos'])}): {'; '.join(res_armas['dispos']) or '-'}")
        rel_resumen = res_reliquias["desbovedadas"] or res_reliquias["forzadas"]
        etiqueta_rel = "reliquias desbovedadas" if res_reliquias["desbovedadas"] else "reliquias activas por vendedor"
        log(f"  {etiqueta_rel} ({len(rel_resumen)}): {', '.join(rel_resumen) or '-'}")
        if res_reliquias["pendientes"]:
            log(f"  reliquias en venta pendientes ({len(res_reliquias['pendientes'])}): {', '.join(res_reliquias['pendientes'])}")
        log(f"  stats de combate pendientes ({len(combate)}): {', '.join(combate) or '-'}")
        if novedades:
            resumen_nov = "; ".join(
                f"{n['version']} ({len(n['reliquias_candidatas'])} reliquias, {len(n['nombres_candidatos'])} nombres, {len(n['snippets'])} fragmentos)"
                for n in novedades
            )
            log(f"  novedades de notas de parche ({len(novedades)}): {resumen_nov}")
        else:
            log("  novedades de notas de parche (0): -")
    log()
    log("Hecho. A mano: revisa `git diff --stat`, pasa `npm test` y haz push a main (el worker lee")
    log("cleaned_weapons.json desde GitHub). El bot diario hace todo eso solo.")


if __name__ == "__main__":
    main()
