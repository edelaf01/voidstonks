import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const copiados = [];
const toasts = [];

globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
globalThis.location = { href: "https://voidstonks.com/", hash: "" };
globalThis.document = {
  getElementById: () => null,
  querySelector: () => null,
  addEventListener() {},
  documentElement: { dataset: {} },
};
Object.defineProperty(globalThis, "navigator", {
  value: { clipboard: { writeText: async (text) => { copiados.push(text); } } },
  configurable: true,
});

const { state } = await import("../deploy/js/state.js");
const { TEXTS } = await import("../deploy/js/config.js");
const { parseRivenHash } = await import("../deploy/js/utils/riven_link.js");
const { RivenScannerHUD } = await import("../deploy/js/ui.components/rivens/ui_riven_scanner_hud.js");

globalThis.showToast = (msg, opts) => { toasts.push({ msg, opts }); };

const lectura = (extra = {}) => ({
  weaponName: "Torid",
  rolls: 12,
  mr: 14,
  stats: [
    { name: "Crit Chance", value: 120.5, isPositive: true },
    { name: "Multishot", value: 90, isPositive: true },
    { name: "Zoom", value: 40, isPositive: false },
  ],
  validation: { valid: true, confidence: 1 },
  ...extra,
});

beforeEach(() => {
  state.currentLang = "es";
  copiados.length = 0;
  toasts.length = 0;
  RivenScannerHUD.lastL = null;
  RivenScannerHUD.lastR = null;
});

test("lectura buena genera el enlace esperado en una tirada y comparación, y confianza baja avisa", async () => {
  const t = TEXTS.es.rivenHud;
  const rollA = lectura();
  const rollB = lectura({
    rolls: 13,
    stats: [
      { name: "Crit Damage", value: 110, isPositive: true },
      { name: "Damage", value: 165, isPositive: true },
    ],
    validation: { valid: true, confidence: 0.7 },
  });

  RivenScannerHUD.lastL = rollA;
  RivenScannerHUD.lastR = rollB;

  const btnA = RivenScannerHUD._copyLinkBtnHtml(rollA, 0, t, true);
  assert.ok(!btnA.includes(" disabled"));
  assert.ok(btnA.includes(TEXTS.es.deeplinks.copyRoll));
  assert.ok(btnA.includes("rango 8"));

  assert.equal(await RivenScannerHUD.copyLink(0), true);
  assert.equal(
    copiados[0],
    "https://voidstonks.com/#riven/Torid~1~8~None~12~14~critical_chance~120.5~multishot~90~-zoom~40",
  );
  assert.equal(toasts[0].msg, TEXTS.es.deeplinks.copied);
  assert.equal(toasts[0].opts.type, "success");

  const btnB = RivenScannerHUD._copyLinkBtnHtml(rollB, 1, t);
  assert.ok(!btnB.includes(" disabled"));
  assert.ok(btnB.includes(t.copyLinkLowConfTitle));

  assert.equal(await RivenScannerHUD.copyLink(1), true);
  assert.equal(
    copiados[1],
    "https://voidstonks.com/#riven/Torid~1~8~None~13~14~critical_damage~110~base_damage_%2F_melee_damage~165",
  );
  assert.equal(toasts[1].msg, t.copyLinkLowConfCopied);
  assert.equal(toasts[1].opts.type, "warning");
});

test("lectura inválida, sin arma o sin stats sale deshabilitada y no copia", async () => {
  const t = TEXTS.es.rivenHud;
  const invalidas = [
    lectura({ validation: { valid: false, confidence: 0.6 } }),
    lectura({ weaponName: "" }),
    lectura({ stats: [] }),
  ];

  for (const riven of invalidas) {
    RivenScannerHUD.lastL = riven;
    const html = RivenScannerHUD._copyLinkBtnHtml(riven, 0, t);
    assert.ok(html.includes(" disabled"));
    assert.ok(html.includes(t.copyLinkDisabledTitle));
    assert.equal(await RivenScannerHUD.copyLink(0), false);
  }

  assert.equal(copiados.length, 0);
  assert.equal(toasts.length, 0);
});

test("tiradas, maestría y polaridad desconocidas no viajan como 0, 16 ni V y rango va a 8", async () => {
  const t = TEXTS.es.rivenHud;
  const sinMeta = lectura({ rolls: null, mr: null });
  delete sinMeta.polarity;
  delete sinMeta.rank;

  RivenScannerHUD.lastL = sinMeta;
  const html = RivenScannerHUD._copyLinkBtnHtml(sinMeta, 0, t);
  assert.ok(html.includes("rango 8"));

  assert.equal(await RivenScannerHUD.copyLink(0), true);
  const hash = new URL(copiados[0]).hash;
  assert.equal(hash, "#riven/Torid~1~8~None~-~-~critical_chance~120.5~multishot~90~-zoom~40");

  const parsed = parseRivenHash(hash);
  assert.equal(parsed.roll.rank, 8);
  assert.equal(parsed.roll.polarity, "None");
  assert.equal(parsed.roll.rolls, null);
  assert.equal(parsed.roll.mr, null);

  RivenScannerHUD.lastL = lectura({ rolls: 0, mr: null });
  assert.equal(await RivenScannerHUD.copyLink(0), true);
  assert.equal(parseRivenHash(new URL(copiados[1]).hash).roll.rolls, 0);
});
