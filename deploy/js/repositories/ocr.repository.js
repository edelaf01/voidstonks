// tesseract.js worker pool and raw recognition
const TESSERACT_VERSION = "7.0.0";

// a 0 px canvas makes Tesseract throw inside the worker, outside our catch
function imagenVacia(image) {
    if (!image || !(image.width === 0 || image.height === 0)) return false;
    console.warn("[OCR Repo] recorte de 0 px, no se lee:", new Error().stack?.split("\n").slice(2, 5).join(" | "));
    return true;
}

async function comoPng(image) {
    if (image?.tagName === "CANVAS" && typeof image.toDataURL === "function") {
        const binario = atob(image.toDataURL("image/png").split(",")[1] || "");
        const bytes = new Uint8Array(binario.length);
        for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
        return new Blob([bytes], { type: "image/png" });
    }
    if (typeof image?.convertToBlob === "function") return (await image.convertToBlob({ type: "image/png" })) || image;
    return image;
}

export const OCRRepository = {
    DEFAULT_PSM: "6",
    DEFAULT_CHARS: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789, ",
    RIVEN_CHARS: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789:()+- '/%,.",

    workers: [],
    initPromise: null,
    _arranque: 0,

    loadTesseractScript() {
        if (globalThis.Tesseract) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const url = "js/tesseract.min.js";
            if (document.querySelector(`script[src="${url}"]`)) {
                const poll = setInterval(() => {
                    if (globalThis.Tesseract) { clearInterval(poll); resolve(); }
                }, 50);
                setTimeout(() => { clearInterval(poll); resolve(); }, 10000);
                return;
            }
            const script = document.createElement("script");
            script.src = url;
            script.onload = () => resolve();
            script.onerror = () => { script.remove(); reject(new Error("Tesseract Script Load Fail")); };
            document.head.appendChild(script);
        });
    },

    esperaArranque(promesa, timeout) {
        let reloj;
        const limite = new Promise((r) => { reloj = setTimeout(() => r(false), timeout); });
        return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
    },

    async warmUp(timeout = 60000) {
        if (this.initPromise) return this.esperaArranque(this.initPromise, timeout);

        const arranque = this._arranque;
        this.initPromise = (async () => {
            try {
                await this.loadTesseractScript();
                const tess = globalThis.Tesseract;
                if (!tess) throw new Error("Tesseract not found");

                const LOCAL_LANG = { langPath: "js/", gzip: false };

                const BASE = `js/tesseract/${TESSERACT_VERSION}`;
                const RUTAS = { workerPath: `${BASE}/worker.min.js`, corePath: `${BASE}/` };

                const createStandardWorker = async () => {
                    const w = await tess.createWorker("eng", 1, { ...LOCAL_LANG, ...RUTAS });
                    await w.setParameters({
                        tessedit_char_whitelist: this.DEFAULT_CHARS,
                        tessedit_pageseg_mode: this.DEFAULT_PSM,
                        user_defined_dictionary_priority: "1",
                    });
                    return w;
                };

                console.log(`[OCR Repo] Tesseract ${TESSERACT_VERSION}, worker y core servidos en local.`);
                if (arranque !== this._arranque) return false;
                this._createStandardWorker = createStandardWorker;
                const primero = await createStandardWorker();
                if (arranque !== this._arranque) { primero.terminate(); return false; }
                this.workers = [primero];

                return true;
            } catch (e) {
                console.error("[OCR Repo] Warmup Fail:", e);
                if (arranque === this._arranque) this.initPromise = null;
                return false;
            }
        })();

        return this.esperaArranque(this.initPromise, timeout);
    },

    MAX_WORKERS: 2,
    SUELTA_SOBRANTES_MS: 10 * 60 * 1000,
    _usoExtra: 0,
    _ocupados: 0,
    _sueltos: new WeakSet(),

    async ensureWorkers(n = 2) {
        if (!this._createStandardWorker) return;
        if (!this.workers.length && this.initPromise) return;
        this._usoExtra = Date.now();
        const nucleos = globalThis.navigator?.hardwareConcurrency || 4;
        const tope = Math.max(1, Math.min(this.MAX_WORKERS, nucleos - 1));
        const objetivo = Math.min(n, tope);
        const pendientes = [];
        const arranque = this._arranque;
        for (let i = this.workers.length; i < objetivo; i++) pendientes.push(i);
        for (const i of pendientes) {
            this._workerPromises ||= [];
            this._workerPromises[i] ||= this._createStandardWorker()
                .then((w) => {
                    if (arranque === this._arranque) this.workers[i] = w;
                    else w.terminate();
                })
                .catch((e) => {
                    if (arranque !== this._arranque) return;
                    console.warn(`[OCR Repo] worker ${i} no arrancó:`, e);
                    this.workers[i] = null;
                });
        }
        await Promise.all(pendientes.map((i) => this._workerPromises[i]));
        if (arranque !== this._arranque) return;
        this.workers = this.workers.filter(Boolean);
    },

    async workerDeFondo() {
        await this.ensureWorkers(2);
        return this.workers[1] || this.workers[0];
    },

    async ensureSecondWorker() { return this.ensureWorkers(2); },

    sueltaSobrantes(ahora = Date.now()) {
        if (this.workers.length < 2 || this._ocupados > 0 || !this._usoExtra || ahora - this._usoExtra < this.SUELTA_SOBRANTES_MS) return;
        for (const w of this.workers.splice(1)) {
            this._sueltos.add(w);
            w.terminate();
        }
        this._workerPromises?.splice(1);
    },

    _vigente(worker) {
        return this._sueltos.has(worker) ? this.workers[0] : worker;
    },

    terminateAll() {
        this._arranque++;
        this.workers.forEach(w => {
            if (w) {
                w.terminate();
            }
        });
        this.workers = [];
        this.initPromise = null;
        this._workerPromises = null;
        this._createStandardWorker = null;
    },

    // relic grid needs both: psm 6 catches names and psm 11 catches loose counters
    async recognizeWithPSM(worker, image, psm, output = undefined) {
        worker = this._vigente(worker);
        if (!worker || imagenVacia(image)) return { data: { text: "", confidence: 0 } };
        return this.conLimite(worker, async () => {
            try {
                await worker.setParameters({ tessedit_pageseg_mode: String(psm) });
                return await worker.recognize(await comoPng(image), {}, output);
            } catch (e) {
                console.error("[OCR Repo] Recognize PSM Err:", e);
                return { data: { text: "", confidence: 0 } };
            } finally {
                await worker.setParameters({ tessedit_pageseg_mode: this.DEFAULT_PSM })
                    .catch((e) => console.error("[OCR Repo] no se pudo restaurar el psm:", e));
            }
        });
    },

    async recognizeWithChars(worker, image, chars, output = undefined) {
        worker = this._vigente(worker);
        if (!worker || imagenVacia(image)) return { data: { text: "", confidence: 0 } };
        return this.conLimite(worker, async () => {
            try {
                await worker.setParameters({ tessedit_char_whitelist: chars });
                return await worker.recognize(await comoPng(image), {}, output);
            } catch (e) {
                console.error("[OCR Repo] Recognize chars Err:", e);
                return { data: { text: "", confidence: 0 } };
            } finally {
                await worker.setParameters({ tessedit_char_whitelist: this.DEFAULT_CHARS })
                    .catch((e) => console.error("[OCR Repo] no se pudo restaurar la lista de caracteres:", e));
            }
        });
    },

    async recognize(worker, image, options = {}, output = undefined) {
        worker = this._vigente(worker);
        if (!worker || imagenVacia(image)) return { data: { text: "", confidence: 0 } };
        return this.conLimite(worker, async () => {
            try {
                return await worker.recognize(await comoPng(image), options, output);
            } catch (e) {
                console.error("[OCR Repo] Recognize Err:", e);
                return { data: { text: "", confidence: 0 } };
            }
        });
    },

    LIMITE_OCR_MS: 15000,

    _colas: new WeakMap(),
    _muertos: new WeakSet(),

    async conLimite(worker, trabajo) {
        if (this._muertos.has(worker)) return { data: { text: "", confidence: 0 } };
        const extra = worker !== this.workers[0];
        if (extra) this._ocupados++;
        else this.sueltaSobrantes();
        const previo = this._colas.get(worker) || Promise.resolve();
        let suelta;
        this._colas.set(worker, new Promise((r) => { suelta = r; }));
        await previo;

        let reloj, r;
        try {
            if (this._muertos.has(worker)) return { data: { text: "", confidence: 0 } };
            const limite = new Promise((resolve) => { reloj = setTimeout(() => resolve(null), this.LIMITE_OCR_MS); });
            r = await Promise.race([trabajo(), limite]);
            if (!r) this._muertos.add(worker);
        } finally {
            clearTimeout(reloj);
            suelta();
            if (extra) {
                this._ocupados--;
                this._usoExtra = Date.now();
            }
        }
        if (r) return r;
        console.error(`[OCR Repo] el worker no respondió en ${this.LIMITE_OCR_MS} ms: se sustituye`);
        this.sustituye(worker);
        return { data: { text: "", confidence: 0 } };
    },

    async sustituye(worker) {
        const i = this.workers.indexOf(worker);
        if (i < 0 || !this._createStandardWorker) return;
        this.workers.splice(i, 1);
        const arranque = this._arranque;
        Promise.resolve().then(() => worker.terminate()).catch(() => { });
        try {
            const nuevo = await this._createStandardWorker();
            if (!this.initPromise || arranque !== this._arranque) { nuevo.terminate(); return; }
            this.workers.splice(Math.min(i, this.workers.length), 0, nuevo);
        } catch (e) {
            console.error("[OCR Repo] no se pudo recrear el worker:", e);
            if (arranque === this._arranque && this.workers.length === 0) this.initPromise = null;
        }
    },
};
