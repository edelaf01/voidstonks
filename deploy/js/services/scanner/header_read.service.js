import { VisionService } from "./vision.service.js";
import { OCRRepository } from "../../repositories/ocr.repository.js";
import { regionLuma, fraccionCambiada } from "../../utils/vision/frame_hash.js";
import { tituloHaCambiado, FRANJA_CATEGORIA_VIDEO, FRANJA_BUSQUEDA_VIDEO, FRANJA_ORDEN_VIDEO } from "../../utils/vision/context_latch.js";
import { pistasDelLog } from "../../utils/ganchos.js";
import { analizaFranjaBusqueda } from "../../utils/inventory/busqueda_rejilla.js";
import { exposeGlobals } from "../../utils/global_registry.js";
import { localizaBandaRecompensas } from "../../utils/vision/reward_band.js";

let ultimaCabeceraIlegible = null;
exposeGlobals({ ultimaCabeceraIlegible: () => ultimaCabeceraIlegible }, "services/scanner/header_read.service.js");

export async function leeCategoriaInventario(escaner, video, worker1) {
    const hash = regionLuma(video, FRANJA_CATEGORIA_VIDEO);
    if (escaner._categoriaHash && !tituloHaCambiado(hash, escaner._categoriaHash)) {
        return escaner._categoriaTexto;
    }
    const lienzo = VisionService.lienzo("categoria");
    const factor = 2160 / video.videoHeight;
    lienzo.width = Math.round(video.videoWidth * FRANJA_CATEGORIA_VIDEO.w * factor);
    lienzo.height = Math.round(video.videoHeight * FRANJA_CATEGORIA_VIDEO.h * factor);
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(
        video,
        video.videoWidth * FRANJA_CATEGORIA_VIDEO.x,
        video.videoHeight * FRANJA_CATEGORIA_VIDEO.y,
        video.videoWidth * FRANJA_CATEGORIA_VIDEO.w,
        video.videoHeight * FRANJA_CATEGORIA_VIDEO.h,
        0, 0, lienzo.width, lienzo.height
    );
    const imgData = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
    const pix = imgData.data;
    for (let i = 0; i < pix.length; i += 4) {
        const luma = 0.299 * pix[i] + 0.587 * pix[i + 1] + 0.114 * pix[i + 2];
        const v = luma > 140 ? 0 : 255;
        pix[i] = pix[i + 1] = pix[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    const { data } = await OCRRepository.recognize(worker1, lienzo, {}, { text: true });
    escaner._categoriaHash = hash;
    escaner._categoriaTexto = (data.text || "").toUpperCase();
    return escaner._categoriaTexto;
}

export async function leeBusquedaInventario(escaner, fuente, worker1) {
    const ancho = fuente?.videoWidth || fuente?.width, alto = fuente?.videoHeight || fuente?.height;
    if (!ancho || !alto) return "";
    const hash = regionLuma(fuente, FRANJA_BUSQUEDA_VIDEO);
    if (escaner._busquedaHash && fraccionCambiada(hash, escaner._busquedaHash) === 0) {
        return escaner._busquedaTexto;
    }
    const lienzo = VisionService.lienzo("busqueda");
    const factor = 2160 / alto;
    lienzo.width = Math.round(ancho * FRANJA_BUSQUEDA_VIDEO.w * factor);
    lienzo.height = Math.round(alto * FRANJA_BUSQUEDA_VIDEO.h * factor);
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(
        fuente,
        ancho * FRANJA_BUSQUEDA_VIDEO.x,
        alto * FRANJA_BUSQUEDA_VIDEO.y,
        ancho * FRANJA_BUSQUEDA_VIDEO.w,
        alto * FRANJA_BUSQUEDA_VIDEO.h,
        0, 0, lienzo.width, lienzo.height
    );
    const imgData = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
    const { tinta, alBorde } = analizaFranjaBusqueda(imgData.data, lienzo.width, lienzo.height);
    let texto = "";
    if (tinta && !alBorde) {
        ctx.putImageData(imgData, 0, 0);
        const { data } = await OCRRepository.recognizeWithPSM(worker1, lienzo, 7, { text: true });
        texto = data?.text || "";
    }
    escaner._busquedaHash = hash;
    escaner._busquedaTexto = texto;
    return texto;
}

export async function leeOrdenInventario(escaner, fuente, worker1) {
    const ancho = fuente?.videoWidth || fuente?.width, alto = fuente?.videoHeight || fuente?.height;
    if (!ancho || !alto) return "";
    const hash = regionLuma(fuente, FRANJA_ORDEN_VIDEO);
    if (escaner._ordenHash && fraccionCambiada(hash, escaner._ordenHash) === 0) {
        return escaner._ordenTexto;
    }
    const lienzo = VisionService.lienzo("orden");
    const factor = 2160 / alto;
    lienzo.width = Math.round(ancho * FRANJA_ORDEN_VIDEO.w * factor);
    lienzo.height = Math.round(alto * FRANJA_ORDEN_VIDEO.h * factor);
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(
        fuente,
        ancho * FRANJA_ORDEN_VIDEO.x,
        alto * FRANJA_ORDEN_VIDEO.y,
        ancho * FRANJA_ORDEN_VIDEO.w,
        alto * FRANJA_ORDEN_VIDEO.h,
        0, 0, lienzo.width, lienzo.height
    );
    const imgData = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
    const { tinta, alBorde } = analizaFranjaBusqueda(imgData.data, lienzo.width, lienzo.height);
    let texto = "";
    if (tinta && !alBorde) {
        ctx.putImageData(imgData, 0, 0);
        const { data } = await OCRRepository.recognizeWithPSM(worker1, lienzo, 7, { text: true });
        texto = data?.text || "";
    }
    escaner._ordenHash = hash;
    escaner._ordenTexto = texto;
    return texto;
}

export const RESCATE_CABECERA_MS = 3000;

export async function leeCabeceraOCR(escaner, video, virtualCanvas, worker1, franjaQuieta) {
    VisionService.prepareVirtualCanvas(video, virtualCanvas);
    const headerTheme = VisionService.finalizeVirtualCanvas(virtualCanvas);
    const { data: headerData } = await OCRRepository.recognize(worker1, virtualCanvas, {}, { text: true });
    let headerText = headerData.text || "";
    let pasadas = 1;
    const textos = [headerText.trim().slice(0, 40)];

    const sinContexto = () => VisionService.determineContext(headerText) === "UNKNOWN";
    const enFinDeMision = escaner.latchedContext === "MISSION_COMPLETE";
    const enMision = pistasDelLog.enMision();
    const logAbiertas = pistasDelLog.recompensasAbiertas();
    const rescate = sinContexto() && (franjaQuieta || enFinDeMision || Date.now() - (escaner._ultimoRescate || 0) >= RESCATE_CABECERA_MS);
    if (rescate) escaner._ultimoRescate = Date.now();

    if (rescate && headerTheme && !enFinDeMision && (enMision === null || logAbiertas)) {
        pasadas++;
        const alt = VisionService.lienzo("cabeceraTema");
        VisionService.prepareVirtualCanvas(video, alt);
        const altCtx = alt.getContext("2d", { willReadFrequently: true });
        VisionService.applyThemeDistanceThreshold(altCtx, alt.width, alt.height, headerTheme);
        const { data: altData } = await OCRRepository.recognize(worker1, alt, {}, { text: true });
        const altText = altData.text || "";
        textos.push(altText.trim().slice(0, 40));
        if (VisionService.determineContext(altText) !== "UNKNOWN") {
            console.log(`[SCAN] Header rescatado por binarización de tema: "${altText.trim().slice(0, 60)}"`);
            headerText = altText;
        }
    }

    // third try uses centered title: MISSION COMPLETE is not in the left crop
    if (rescate && (enMision !== true || logAbiertas) && sinContexto()) {
        pasadas++;
        const centro = VisionService.lienzo("cabeceraCentrada");
        VisionService.prepareCenterHeaderCanvas(video, centro);
        const cCtx = centro.getContext("2d", { willReadFrequently: true });
        const cTheme = VisionService.detectThemeFromSnapshot(centro, 0, 0, centro.width, centro.height, { sinRecuerdo: true });
        VisionService.applyThemeDistanceThreshold(cCtx, centro.width, centro.height, cTheme);
        const { data: cData } = await OCRRepository.recognize(worker1, centro, {}, { text: true });
        const cText = cData.text || "";
        textos.push(cText.trim().slice(0, 40));
        if (VisionService.determineContext(cText) !== "UNKNOWN") {
            console.log(`[SCAN] Contexto por título centrado: "${cText.trim().slice(0, 60)}"`);
            headerText = cText;
        }
    }
    if (sinContexto() || logAbiertas) {
        console.log(`[SCAN] Cabecera: video=${video.videoWidth}x${video.videoHeight} canvas=${virtualCanvas.width}x${virtualCanvas.height} pasadas=${pasadas} enMision=${enMision} logAbiertas=${logAbiertas} textos=${JSON.stringify(textos)}`);
    }
    if (logAbiertas && sinContexto() && Date.now() - (escaner._ultimoVolcadoCabecera || 0) >= 30000) {
        escaner._ultimoVolcadoCabecera = Date.now();
        ultimaCabeceraIlegible = virtualCanvas.toDataURL("image/png");
        console.log("[SCAN] Cabecera ilegible guardada en globalThis.ultimaCabeceraIlegible");
    }
    if (logAbiertas && sinContexto()) {
        const porCabecera = headerText.trim().length >= 6;
        const ancho = video?.videoWidth || video?.width, alto = video?.videoHeight || video?.height;
        const banda = !porCabecera && ancho > 0 && alto > 0
            ? localizaBandaRecompensas(video, ancho, alto, escaner._rewardDetectCvs)
            : null;
        if (banda?.cvs) escaner._rewardDetectCvs = banda.cvs;
        if (porCabecera || banda?.cardCount >= 1) {
            console.log(`[SCAN] Recompensas por el log y la cabecera: "${headerText.trim().slice(0, 60)}"`);
            return { headerText: "VOID FISSURE/REWARDS", pasadas, forzada: true };
        }
    }
    return { headerText, pasadas };
}
