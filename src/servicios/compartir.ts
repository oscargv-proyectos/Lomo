/**
 * Interpreta lo que llega al compartir desde otra app (sobre todo Amazon).
 * En Android la URL suele venir dentro del texto, no en el campo url.
 */
import { clasificarCodigo } from '../db/normalizar'

export interface Compartido {
  isbn: string
  titulo: string
  /** Título sin subtítulo, mejor para buscar ("Los vengadores de Goliath: Bilbao…" → "Los vengadores de Goliath") */
  tituloBusqueda: string
  autor: string
  /** Enlace corto (amzn.eu/d/…) que hay que resolver para sacar el ASIN */
  enlaceCorto: string
}

const RE_URL = /https?:\/\/[^\s"'<>]+/gi
const RE_ASIN = /\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})(?=[/?#]|$)/i
const ACORTADORES = /^(?:www\.)?(amzn\.eu|amzn\.to|amzn\.com|a\.co)$/i

/** ASIN de un enlace de Amazon, si lo tiene. */
export function asinDeUrl(url: string): string {
  return url.match(RE_ASIN)?.[1]?.toUpperCase() ?? ''
}

/** En libros de papel el ASIN es el ISBN-10: se devuelve como ISBN-13. */
export function isbnDeAsin(asin: string): string {
  return /^\d{9}[\dX]$/.test(asin) ? clasificarCodigo(asin).isbn : ''
}

/** Quita coletillas comerciales: (Best Seller), (Spanish Edition), (Tapa blanda)… */
export function limpiarTitulo(t: string): string {
  return t
    .replace(/\((?:best ?seller|spanish edition|edici[oó]n en espa[nñ]ol|tapa (?:blanda|dura)|bolsillo|libro de bolsillo|ficci[oó]n|kindle edition|edici[oó]n kindle)\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** "Sanderson, Brandon, de los Reyes, Manuel" → "Brandon Sanderson" (el primer autor). */
function primerAutor(t: string): string {
  const partes = t.split(',').map((s) => s.trim()).filter(Boolean)
  if (partes.length >= 2 && !partes[0].includes(' ')) return `${partes[1]} ${partes[0]}`
  return partes[0] ?? ''
}

export function interpretarCompartido({ title = '', text = '', url = '' }: { title?: string; text?: string; url?: string }): Compartido {
  const todo = [title, text, url].join(' ')
  const urls = todo.match(RE_URL) ?? []
  const asin = urls.map(asinDeUrl).find(Boolean) ?? ''
  const enlaceCorto = asin ? '' : (urls.find((u) => ACORTADORES.test(new URL(u).hostname)) ?? '')

  // Texto sin URLs ni frases de cortesía ("Mira esto en Amazon: …")
  let texto = (text || title)
    .replace(RE_URL, ' ')
    .replace(/^\s*(?:mira|echa un vistazo a|check out|compartido|te recomiendo|he encontrado)[^:]{0,60}:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!texto && title) texto = title.replace(RE_URL, ' ').trim()

  // "Echa un vistazo a "Título" en Amazon": el título va entre comillas
  const entreComillas = texto.match(/["«“]([^"»”]{2,})["»”]/)
  if (entreComillas && /amazon/i.test(texto)) texto = entreComillas[1]

  // Formato habitual de Amazon: "Título : Apellido, Nombre: Amazon.es: Libros"
  texto = texto.replace(/:\s*Amazon\.[a-z.]+(?::.*)?$/i, '').replace(/\s*[|-]\s*Amazon\.[a-z.]+.*$/i, '').trim()
  let titulo = texto
  let autor = ''
  const corte = texto.indexOf(' : ')
  if (corte > 0) {
    titulo = texto.slice(0, corte)
    autor = primerAutor(texto.slice(corte + 3))
  }
  // Comillas que algunas apps ponen alrededor del título
  titulo = limpiarTitulo(titulo.replace(/^["«“']+|["»”']+$/g, ''))

  const tituloBusqueda = titulo.split(/\s*:\s+/)[0].replace(/\s*\([^)]*\)\s*/g, ' ').trim() || titulo
  return { isbn: isbnDeAsin(asin), titulo, tituloBusqueda, autor, enlaceCorto }
}

/** Resuelve un enlace corto de Amazon a la URL completa, a través de la función de Vercel. */
export async function resolverEnlace(enlace: string): Promise<string> {
  const r = await fetch(`/api/proxy?resolver=${encodeURIComponent(enlace)}`, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return ((await r.json()) as { url: string }).url
}
