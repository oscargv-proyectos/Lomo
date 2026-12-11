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

// ---------- Texto corrido (sinopsis de la contraportada o la solapa) ----------

async function prepararTexto(foto: Blob): Promise<Blob> {
  // Para texto pequeño hace falta más resolución que para un título
  const bitmap = await createImageBitmap(foto)
  const escala = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * escala)
  canvas.height = Math.round(bitmap.height * escala)
  const ctx = canvas.getContext('2d')!
  // Escala de grises con algo más de contraste: ayuda con papel amarillento o brillos
  ctx.filter = 'grayscale(1) contrast(1.25)'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('Imagen no válida'))), 'image/jpeg', 0.92))
}

/** Une las líneas de un párrafo y quita los guiones de corte ("pala-\nbra" → "palabra"). */
export function unirLineas(lineas: string[]): string {
  let texto = ''
  for (const bruta of lineas) {
    const l = bruta.replace(/\s+/g, ' ').trim()
    if (!l) continue
    if (!texto) texto = l
    else if (/[a-záéíóúüñ]-$/i.test(texto)) texto = texto.slice(0, -1) + l
    else texto += ' ' + l
  }
  return texto
    .replace(/\s+([,.;:!?»)])/g, '$1')
    .replace(/([«(¿¡])\s+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** ¿Es un párrafo de verdad? Descarta precio, ISBN, códigos, webs y frases sueltas. */
export function esParrafo(texto: string): boolean {
  const palabras = texto.split(/\s+/).filter((w) => /[a-záéíóúüñ]{2,}/i.test(w))
  if (palabras.length < 6) return false
  if (/\bISBN\b|www\.|https?:|@/i.test(texto) && palabras.length < 15) return false
  const letras = (texto.match(/[a-záéíóúüñ]/gi) ?? []).length
  return letras / texto.replace(/\s/g, '').length > 0.75
}

/** Líneas que no son sinopsis: precio, ISBN, webs, códigos y restos del código de barras. */
function esBasura(linea: string): boolean {
  if (/\b(PVP|P\.V\.P|ISBN|EAN|D\.?\s?L\.|dep[oó]sito legal)\b|€|www\.|https?:/i.test(linea)) return true
  const letras = (linea.match(/[a-záéíóúüñ]/gi) ?? []).length
  return letras < 3 || letras / linea.replace(/\s/g, '').length < 0.5
}

/** Lee la sinopsis de una foto: devuelve los párrafos limpios, separados por una línea en blanco. */
export async function leerSinopsis(foto: Blob, alProgresar?: (p: number) => void): Promise<string> {
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker(['spa', 'eng'], 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') alProgresar?.(m.progress)
    },
  })
  try {
    // Segmentación automática: separa la sinopsis de citas, precio y código de barras
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    const { data } = await worker.recognize(await prepararTexto(foto), {}, { blocks: true })
    // Se trabaja línea a línea (los "párrafos" de Tesseract cortan frases) y se separan
    // párrafos donde hay más hueco vertical del normal entre líneas
    const lineas = (data.blocks ?? [])
      .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
      .filter((l) => l.confidence >= 35 && l.text.trim())
      .map((l) => ({ texto: l.text.trim(), y0: l.bbox.y0, y1: l.bbox.y1 }))
      .filter((l) => !esBasura(l.texto))
    if (!lineas.length) return ''
    const alturas = lineas.map((l) => l.y1 - l.y0).sort((a, b) => a - b)
    const altura = alturas[Math.floor(alturas.length / 2)]
    const grupos: string[][] = [[lineas[0].texto]]
    for (let i = 1; i < lineas.length; i++) {
      const hueco = lineas[i].y0 - lineas[i - 1].y1
      if (hueco > altura * 0.6 || hueco < -altura) grupos.push([])
      grupos.at(-1)!.push(lineas[i].texto)
    }
    const parrafos = grupos.map(unirLineas).filter(esParrafo)
    return parrafos.join('\n\n')
  } finally {
    await worker.terminate()
  }
}
