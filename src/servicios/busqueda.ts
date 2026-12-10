/**
 * Búsqueda de datos bibliográficos en Open Library y Google Books.
 *
 * Se intenta primero la petición directa desde el navegador. Si falla (por CORS o red),
 * se reintenta a través de /api/proxy, una función mínima de Vercel que solo reenvía
 * peticiones a estas dos fuentes y no guarda nada.
 */
import type { DatosEjemplar } from '../db/tipos'
import { reducirImagen } from './portadas'

export interface Resultado {
  fuente: 'Open Library' | 'Google Books'
  titulo: string
  autores: string[]
  editorial: string
  anio: number | null
  idioma: string
  isbn: string
  sinopsis: string
  portadaUrl: string | null
}

const TIEMPO_MAXIMO = 9000

async function pedir(url: string, como: 'json' | 'blob') {
  const intentar = async (u: string) => {
    const r = await fetch(u, { signal: AbortSignal.timeout(TIEMPO_MAXIMO) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return como === 'json' ? r.json() : r.blob()
  }
  try {
    return await intentar(url)
  } catch (e) {
    // Un 404 real no se reintenta; un fallo de red/CORS sí
    if (e instanceof Error && e.message.startsWith('HTTP 404')) throw e
    return intentar(`/api/proxy?url=${encodeURIComponent(url)}`)
  }
}

const IDIOMAS: Record<string, string> = {
  es: 'español', spa: 'español',
  en: 'inglés', eng: 'inglés',
  ca: 'catalán', cat: 'catalán',
  fr: 'francés', fre: 'francés', fra: 'francés',
  it: 'italiano', ita: 'italiano',
  de: 'alemán', ger: 'alemán', deu: 'alemán',
  ja: 'japonés', jpn: 'japonés',
  pt: 'portugués', por: 'portugués',
  eu: 'euskera', baq: 'euskera', eus: 'euskera',
  gl: 'gallego', glg: 'gallego',
}

const anioDe = (fecha?: string) => {
  const m = fecha?.match(/\d{4}/)
  return m ? Number(m[0]) : null
}

const limpiarHtml = (texto = '') =>
  texto
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

// ---------- Open Library ----------

interface OLLibro {
  title?: string
  subtitle?: string
  authors?: { name: string }[]
  publishers?: { name: string }[]
  publish_date?: string
  cover?: { large?: string; medium?: string }
  identifiers?: { isbn_13?: string[] }
}

async function olPorIsbn(isbn: string): Promise<Resultado[]> {
  const datos: Record<string, OLLibro> = await pedir(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
    'json',
  )
  const l = datos[`ISBN:${isbn}`]
  if (!l?.title) return []
  return [
    {
      fuente: 'Open Library',
      titulo: l.subtitle ? `${l.title}: ${l.subtitle}` : l.title,
      autores: l.authors?.map((a) => a.name) ?? [],
      editorial: l.publishers?.[0]?.name ?? '',
      anio: anioDe(l.publish_date),
      idioma: '',
      isbn,
      sinopsis: '',
      portadaUrl: l.cover?.large ?? l.cover?.medium ?? null,
    },
  ]
}

interface OLDoc {
  title: string
  author_name?: string[]
  first_publish_year?: number
  isbn?: string[]
  cover_i?: number
  publisher?: string[]
  language?: string[]
}

async function olPorTitulo(q: string): Promise<Resultado[]> {
  const campos = 'title,author_name,first_publish_year,isbn,cover_i,publisher,language'
  const datos: { docs: OLDoc[] } = await pedir(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${campos}&limit=8`,
    'json',
  )
  return datos.docs.map((d) => ({
    fuente: 'Open Library' as const,
    titulo: d.title,
    autores: d.author_name ?? [],
    editorial: d.publisher?.[0] ?? '',
    anio: d.first_publish_year ?? null,
    idioma: IDIOMAS[d.language?.includes('spa') ? 'spa' : (d.language?.[0] ?? '')] ?? '',
    isbn: d.isbn?.find((i) => i.length === 13) ?? '',
    sinopsis: '',
    portadaUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
  }))
}

// ---------- Google Books ----------

interface GVolumen {
  volumeInfo: {
    title?: string
    subtitle?: string
    authors?: string[]
    publisher?: string
    publishedDate?: string
    description?: string
    language?: string
    industryIdentifiers?: { type: string; identifier: string }[]
    imageLinks?: { thumbnail?: string; smallThumbnail?: string }
  }
}

function deGoogle(v: GVolumen): Resultado | null {
  const i = v.volumeInfo
  if (!i.title) return null
  const miniatura = i.imageLinks?.thumbnail ?? i.imageLinks?.smallThumbnail
  return {
    fuente: 'Google Books',
    titulo: i.subtitle ? `${i.title}: ${i.subtitle}` : i.title,
    autores: i.authors ?? [],
    editorial: i.publisher ?? '',
    anio: anioDe(i.publishedDate),
    idioma: IDIOMAS[i.language ?? ''] ?? '',
    isbn: i.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ?? '',
    sinopsis: limpiarHtml(i.description),
    // Versión algo más grande y siempre por HTTPS, sin la esquina doblada
    portadaUrl: miniatura ? miniatura.replace('http://', 'https://').replace('&edge=curl', '').replace('zoom=1', 'zoom=2') : null,
  }
}

async function googleBuscar(q: string): Promise<Resultado[]> {
  const datos: { items?: GVolumen[] } = await pedir(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8&printType=books`,
    'json',
  )
  return (datos.items ?? []).map(deGoogle).filter((r): r is Resultado => r !== null)
}

// ---------- API pública ----------

export interface Busqueda {
  resultados: Resultado[]
  errores: string[] // fuentes que no respondieron
}

async function juntar(peticiones: [Resultado['fuente'], Promise<Resultado[]>][]): Promise<Busqueda> {
  const res = await Promise.allSettled(peticiones.map(([, p]) => p))
  const busqueda: Busqueda = { resultados: [], errores: [] }
  res.forEach((r, i) => {
    if (r.status === 'fulfilled') busqueda.resultados.push(...r.value)
    else busqueda.errores.push(peticiones[i][0])
  })
  return busqueda
}

export function buscarPorIsbn(isbn: string): Promise<Busqueda> {
  return juntar([
    ['Google Books', googleBuscar(`isbn:${isbn}`)],
    ['Open Library', olPorIsbn(isbn)],
  ])
}

export function buscarPorTitulo(q: string): Promise<Busqueda> {
  return juntar([
    ['Google Books', googleBuscar(q)],
    ['Open Library', olPorTitulo(q)],
  ])
}

/** Combina varios resultados del mismo libro: el primero manda y los demás rellenan huecos. */
export function combinar(resultados: Resultado[]): Resultado {
  const [base, ...resto] = resultados
  const r = { ...base }
  for (const o of resto) {
    if (!r.autores.length) r.autores = o.autores
    r.editorial ||= o.editorial
    r.anio ??= o.anio
    r.idioma ||= o.idioma
    r.isbn ||= o.isbn
    // Nos quedamos con la sinopsis más completa
    if (o.sinopsis.length > r.sinopsis.length) r.sinopsis = o.sinopsis
  }
  return r
}

/** Todas las portadas distintas de los resultados, para elegir. */
export const portadasDe = (resultados: Resultado[]) => [...new Set(resultados.map((r) => r.portadaUrl).filter((u): u is string => !!u))]

/**
 * "One Piece nº 5", "Saga vol. 3", "Batman #12" → serie y número.
 * Solo con una marca explícita, para no partir títulos como "Fahrenheit 451".
 */
export function separarSerie(titulo: string): { serie: string; numero: number | null } {
  const m = titulo.match(/^(.+?)[\s,.:-]*(?:n[º°o]\.?|núm\.?|num\.?|vol\.?|volumen|tomo|#)\s*(\d{1,4}(?:[.,]\d)?)\b(.*)$/i)
  if (!m) return { serie: '', numero: null }
  return { serie: m[1].trim(), numero: Number(m[2].replace(',', '.')) }
}

/** Convierte un resultado en datos de formulario, conservando lo que ya hubiera. */
export function aDatos(r: Resultado, base: DatosEjemplar): DatosEjemplar {
  const { serie, numero } = separarSerie(r.titulo)
  const tieneRoles = base.tipo !== 'libro'
  return {
    ...base,
    titulo: r.titulo,
    // En cómic no sabemos quién guioniza y quién dibuja: van a guion y se corrige a mano
    autores: r.autores.map((nombre) => ({ nombre, rol: tieneRoles ? ('guion' as const) : ('autor' as const) })),
    editorial: r.editorial || base.editorial,
    anio: r.anio,
    idioma: r.idioma || base.idioma,
    isbn: r.isbn || base.isbn,
    sinopsis: r.sinopsis,
    serieNombre: serie || base.serieNombre,
    numero: numero ?? base.numero,
  }
}

/** Descarga una portada remota y la reduce para guardarla en local. */
export async function descargarPortada(url: string): Promise<Blob> {
  const blob = (await pedir(url, 'blob')) as Blob
  // Open Library devuelve una imagen de 1×1 px cuando no hay portada
  if (blob.size < 1000) throw new Error('Portada vacía')
  return reducirImagen(blob)
}
