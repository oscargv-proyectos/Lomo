/**
 * Lee el texto de la foto de una portada con Tesseract (en el propio navegador).
 * La primera vez descarga el motor y los idiomas (unos MB); hace falta conexión.
 */
import { reducirImagen } from './portadas'

export interface LecturaPortada {
  /** Las líneas de texto más grandes: normalmente el título */
  sugerencia: string
  /** Otras líneas legibles (autor, editorial…), de mayor a menor tamaño */
  lineas: string[]
}

async function prepararImagen(foto: Blob): Promise<Blob> {
  // Más pequeña = más rápido; 1200 px de ancho bastan para el texto de una portada
  const bitmap = await createImageBitmap(foto)
  const escala = Math.min(1, 1200 / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * escala)
  canvas.height = Math.round(bitmap.height * escala)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('Imagen no válida'))), 'image/jpeg', 0.9))
}

const limpiarLinea = (t: string) =>
  t
    .replace(/[|_~^`´¨"“”«»*•·]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Una línea vale si tiene suficientes letras y no parece ruido. */
const esLegible = (t: string) => {
  const letras = (t.match(/[a-záéíóúüñç]/gi) ?? []).length
  return letras >= 3 && letras / t.replace(/\s/g, '').length > 0.6
}

export async function leerPortada(foto: Blob, alProgresar?: (p: number) => void): Promise<LecturaPortada> {
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker(['spa', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') alProgresar?.(m.progress)
    },
  })
  try {
    // Texto disperso: en una portada el título, el autor y la editorial están separados
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    const { data } = await worker.recognize(await prepararImagen(foto), {}, { blocks: true })
    const lineas = (data.blocks ?? [])
      .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
      // Umbral bajo: las líneas pequeñas (autor, editorial) suelen salir con menos confianza
      .filter((l) => l.confidence >= 35)
      .map((l) => ({ texto: limpiarLinea(l.text), alto: l.bbox.y1 - l.bbox.y0, confianza: l.confidence }))
      .filter((l) => esLegible(l.texto))
      .sort((a, b) => b.alto - a.alto)

    if (!lineas.length) return { sugerencia: '', lineas: [] }
    // El título suele ser el texto más grande; se juntan las líneas de tamaño parecido
    const mayor = lineas[0].alto
    const titulares = lineas.filter((l) => l.alto >= mayor * 0.7 && l.confianza >= 50).slice(0, 3)
    return {
      sugerencia: titulares.map((l) => l.texto).join(' '),
      lineas: lineas.filter((l) => !titulares.includes(l)).map((l) => l.texto).slice(0, 8),
    }
  } finally {
    await worker.terminate()
  }
}

/**
 * ¿Aparece esta editorial en la línea? Se compara palabra a palabra para tolerar
 * errores de lectura en los signos ("Plaza 6: Janés" → Plaza & Janés).
 */
export function lineaContieneEditorial(linea: string, editorial: string): boolean {
  const palabras = (t: string) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z0-9ñ]+/)
      .filter(Boolean)
  const enLinea = new Set(palabras(linea))
  const buscadas = palabras(editorial).filter((w) => w.length >= 2)
  return buscadas.length > 0 && buscadas.every((w) => enLinea.has(w))
}

/** La misma foto, reducida, sirve como portada del ejemplar. */
export const fotoComoPortada = (foto: Blob) => reducirImagen(foto)
