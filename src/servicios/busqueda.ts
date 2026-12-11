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
  /** Serie y número si la fuente los da (ficha de edición de Open Library, o Google) */
  serie?: string
  numero?: number | null
  formato?: string
  /** Identificador de serie de Google, para pedir su nombre aparte */
  serieGoogle?: string
}

const TIEMPO_MAXIMO = 9000

async function pedir(url: string, como: 'json' | 'blob') {
  const intentar = async (u: string) => {
    const r = await fetch(u, { signal: AbortSignal.timeout(TIEMPO_MAXIMO) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    // Sin función de Vercel (npm run dev, vista previa) /api/proxy devuelve la propia app
    if (u.startsWith('/api/') && r.headers.get('content-type')?.includes('text/html')) throw new Error('SIN_PROXY')
    return como === 'json' ? r.json() : r.blob()
  }
  const porProxy = `/api/proxy?url=${encodeURIComponent(url)}`

  // La API de Google Books sin clave agota su cupo compartido casi a diario (error 429).
  // Por eso va por el proxy, que añade tu clave (GOOGLE_BOOKS_API_KEY en Vercel).
  // Si no hay proxy (npm run dev), se intenta directo.
  if (url.startsWith('https://www.googleapis.com/')) {
    try {
      return await intentar(porProxy)
    } catch (e) {
      const sinProxy = e instanceof TypeError || (e instanceof Error && /HTTP (404|405)|SIN_PROXY/.test(e.message))
      if (!sinProxy) throw e
      return intentar(url)
    }
  }

  try {
    return await intentar(url)
  } catch (e) {
    // Un 404 real no se reintenta; un fallo de red/CORS sí
    if (e instanceof Error && e.message.startsWith('HTTP 404')) throw e
    return intentar(porProxy)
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
  const edicion = await olEdicion(isbn)
  return [
    {
      ...edicion,
      fuente: 'Open Library',
      titulo: l.subtitle ? `${l.title}: ${l.subtitle}` : l.title,
      autores: l.authors?.map((a) => a.name) ?? [],
      editorial: l.publishers?.[0]?.name ?? '',
      anio: anioDe(l.publish_date),
      idioma: '',
      isbn,
      sinopsis: edicion.sinopsis ?? '',
      portadaUrl: l.cover?.large ?? l.cover?.medium ?? null,
    },
  ]
}

interface OLEdicion {
  series?: string[]
  physical_format?: string
  description?: string | { value: string }
}

/** Colecciones de editorial que Open Library guarda como "serie" y no lo son. */
const COLECCIONES = /^(best ?seller|bestseller|nova|booket|austral|contempor[aá]nea|debolsillo|bolsillo|narrativa|ficci[oó]n|biblioteca|colecci[oó]n|serie|novela|literatura|gran angular|barco de vapor|punto de lectura|zeta|byblos|minotauro|timun mas|alfaguara|destino|tusquets|andanzas|compactos|panorama de narrativas)\b/i

/** "El archivo de las tormentas ; 1" / "Mistborn, 2" / "Saga #3" → serie y número. */
export function leerSerieOL(texto: string): { serie: string; numero: number | null } | null {
  const m = texto.match(/^(.+?)\s*(?:[;,#]|\bn[º°o]\.?|\bvol\.?|\btomo)\s*(\d{1,3}(?:[.,]\d)?)\s*\.?$/i)
  const serie = (m ? m[1] : texto).replace(/[\s;,.]+$/, '').trim()
  const numero = m ? Number(m[2].replace(',', '.')) : null
  if (!serie || COLECCIONES.test(serie)) return null
  // Números muy altos suelen ser el número de colección de la editorial, no de la saga
  if (numero !== null && numero > 200) return null
  return { serie, numero }
}

export function formatoDe(texto = ''): string {
  if (/mass market|bolsillo|pocket/i.test(texto)) return 'bolsillo'
  if (/hard|tapa dura|carton|encuadernaci[oó]n en tapa dura/i.test(texto)) return 'tapa dura'
  if (/paper|soft|tapa blanda|r[uú]stica/i.test(texto)) return 'rústica'
  return ''
}

/** Ficha de la edición en Open Library: trae serie y formato que la otra consulta no da. */
async function olEdicion(isbn: string): Promise<Partial<Resultado>> {
  try {
    const e: OLEdicion = await pedir(`https://openlibrary.org/isbn/${isbn}.json`, 'json')
    const serie = e.series?.map(leerSerieOL).find((x) => x !== null)
    const descripcion = typeof e.description === 'string' ? e.description : (e.description?.value ?? '')
    return { ...(serie ? { serie: serie.serie, numero: serie.numero } : {}), formato: formatoDe(e.physical_format), sinopsis: descripcion }
  } catch {
    return {}
  }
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
    seriesInfo?: { bookDisplayNumber?: string; volumeSeries?: { seriesId?: string; orderNumber?: number }[] }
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
    ...serieDeGoogle(i.seriesInfo),
  }
}

function serieDeGoogle(info?: GVolumen['volumeInfo']['seriesInfo']): Partial<Resultado> {
  const serie = info?.volumeSeries?.[0]
  if (!serie?.seriesId) return {}
  const numero = Number(info?.bookDisplayNumber ?? serie.orderNumber)
  return { serieGoogle: serie.seriesId, numero: Number.isFinite(numero) && numero > 0 ? numero : null }
}

/** Google solo da el identificador de la serie: el nombre se pide aparte. */
async function nombreSerieGoogle(id: string): Promise<string> {
  try {
    const d: { series?: { title?: string }[] } = await pedir(`https://www.googleapis.com/books/v1/series/get?series_id=${encodeURIComponent(id)}`, 'json')
    return d.series?.[0]?.title ?? ''
  } catch {
    return ''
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

async function googlePorIsbn(isbn: string): Promise<Resultado[]> {
  const conPrefijo = await googleBuscar(`isbn:${isbn}`)
  if (conPrefijo.length) return conPrefijo
  // Segundo intento como texto libre: algunas ediciones solo aparecen así
  const libres = await googleBuscar(isbn)
  // Solo vale si el ISBN coincide, o si Google devuelve un único libro para ese número
  const fiables = libres.filter((r) => r.isbn === isbn)
  return fiables.length ? fiables.slice(0, 1) : libres.length === 1 ? libres : []
}

export async function buscarPorIsbn(isbn: string): Promise<Busqueda> {
  const busqueda = await juntar([
    ['Google Books', googlePorIsbn(isbn)],
    ['Open Library', olPorIsbn(isbn)],
  ])
  return busqueda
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
    if (!r.serie && o.serie) {
      r.serie = o.serie
      r.numero = o.numero ?? r.numero
    }
    r.formato ||= o.formato
    r.serieGoogle ||= o.serieGoogle
    if ((r.numero === undefined || r.numero === null) && o.numero) r.numero = o.numero
  }
  return r
}

/**
 * Al elegir un resultado de una búsqueda por título: si le faltan serie, formato o sinopsis
 * y tiene ISBN, se completan con la ficha de la edición de Open Library.
 */
export async function enriquecer(r: Resultado): Promise<Resultado> {
  let completo = r
  if (r.isbn && (!r.serie || !r.formato || !r.sinopsis)) {
    const e = await olEdicion(r.isbn)
    completo = {
      ...r,
      serie: r.serie || e.serie,
      numero: r.serie ? r.numero : (e.numero ?? r.numero),
      formato: r.formato || e.formato,
      sinopsis: r.sinopsis || e.sinopsis || '',
    }
  }
  return completarSerie(completo)
}

/** Si solo tenemos el identificador de serie de Google, se pide su nombre. */
export async function completarSerie(r: Resultado): Promise<Resultado> {
  if (r.serie || !r.serieGoogle) return r
  const nombre = await nombreSerieGoogle(r.serieGoogle)
  return nombre ? { ...r, serie: nombre } : r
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
  const delTitulo = separarSerie(r.titulo)
  const serie = r.serie || delTitulo.serie
  const numero = r.serie ? (r.numero ?? null) : delTitulo.numero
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
    formato: r.formato || base.formato,
  }
}

/** Descarga una portada remota y la reduce para guardarla en local. */
export async function descargarPortada(url: string): Promise<Blob> {
  const blob = (await pedir(url, 'blob')) as Blob
  // Open Library devuelve una imagen de 1×1 px cuando no hay portada
  if (blob.size < 1000) throw new Error('Portada vacía')
  return reducirImagen(blob)
}

// ---------- Búsqueda detallada ----------

export interface Criterios {
  titulo: string
  autor: string
  editorial: string
  soloEspanol: boolean
}

export interface BusquedaDetallada extends Busqueda {
  /** Filtros que hubo que quitar para encontrar algo */
  filtrosQuitados: string[]
}

async function googleDetallado(c: Criterios): Promise<Resultado[]> {
  // intitle:/inauthor: devuelven 0 resultados desde octubre de 2026 (fallo de Google sin resolver):
  // se busca como texto normal y luego se ordena por coincidencia
  const partes = [c.titulo, c.autor, c.editorial].filter(Boolean)
  const idioma = c.soloEspanol ? '&langRestrict=es' : ''
  const datos: { items?: GVolumen[] } = await pedir(
    `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(partes.join(' '))}&maxResults=20&printType=books${idioma}`,
    'json',
  )
  return (datos.items ?? []).map(deGoogle).filter((r): r is Resultado => r !== null)
}

async function olDetallado(c: Criterios): Promise<Resultado[]> {
  const p = new URLSearchParams({ title: c.titulo, fields: 'title,author_name,first_publish_year,isbn,cover_i,publisher,language', limit: '15' })
  if (c.autor) p.set('author', c.autor)
  if (c.editorial) p.set('publisher', c.editorial)
  if (c.soloEspanol) p.set('language', 'spa')
  const datos: { docs: OLDoc[] } = await pedir(`https://openlibrary.org/search.json?${p}`, 'json')
  return datos.docs.map((d) => {
    // En Open Library una obra agrupa ediciones: se elige la editorial que coincide si la hay
    const ed = c.editorial ? d.publisher?.find((x) => normal(x).includes(normal(c.editorial))) : undefined
    return {
      fuente: 'Open Library' as const,
      titulo: d.title,
      autores: d.author_name ?? [],
      editorial: ed ?? d.publisher?.[0] ?? '',
      anio: d.first_publish_year ?? null,
      idioma: IDIOMAS[d.language?.includes('spa') ? 'spa' : (d.language?.[0] ?? '')] ?? '',
      isbn: d.isbn?.find((i) => i.length === 13 && i.startsWith('97884')) ?? d.isbn?.find((i) => i.length === 13) ?? '',
      sinopsis: '',
      portadaUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : null,
    }
  })
}

const normal = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Puntúa un resultado según lo bien que encaja con lo que se pidió. */
function puntuar(r: Resultado, c: Criterios): number {
  let p = 0
  if (normal(r.titulo).includes(normal(c.titulo))) p += 3
  if (c.editorial && normal(r.editorial).includes(normal(c.editorial))) p += 4
  if (c.autor && r.autores.some((a) => normal(a).includes(normal(c.autor)))) p += 2
  if (r.idioma === 'español') p += 2
  if (r.portadaUrl) p += 1
  if (r.isbn) p += 1
  return p
}

/** Quita resultados repetidos (mismo ISBN, o mismo título y editorial sin ISBN). */
function sinRepetidos(lista: Resultado[]): Resultado[] {
  const vistos = new Map<string, Resultado>()
  for (const r of lista) {
    const clave = r.isbn || `${normal(r.titulo)}|${normal(r.editorial)}`
    const previo = vistos.get(clave)
    vistos.set(clave, previo ? combinar([previo, r]) : r)
  }
  return [...vistos.values()]
}

/**
 * Busca con título, autor y editorial. Si no hay nada, va quitando filtros
 * (editorial, luego autor, luego idioma) y dice cuáles quitó.
 */
export async function buscarDetallado(criterios: Criterios): Promise<BusquedaDetallada> {
  const intentos: [Criterios, string[]][] = [[criterios, []]]
  let c = criterios
  const quitados: string[] = []
  if (c.editorial) {
    c = { ...c, editorial: '' }
    quitados.push('editorial')
    intentos.push([c, [...quitados]])
  }
  if (c.autor) {
    c = { ...c, autor: '' }
    quitados.push('autor')
    intentos.push([c, [...quitados]])
  }
  if (c.soloEspanol) {
    c = { ...c, soloEspanol: false }
    quitados.push('solo en español')
    intentos.push([c, [...quitados]])
  }

  let ultima: Busqueda = { resultados: [], errores: [] }
  for (const [crit, filtrosQuitados] of intentos) {
    ultima = await juntar([
      ['Google Books', googleDetallado(crit)],
      ['Open Library', olDetallado(crit)],
    ])
    if (ultima.errores.length === 2) return { ...ultima, filtrosQuitados: [] }
    if (ultima.resultados.length) {
      // Se puntúa siempre contra lo que se pidió, aunque se haya relajado la búsqueda
      const ordenados = sinRepetidos(ultima.resultados).sort((a, b) => puntuar(b, criterios) - puntuar(a, criterios))
      return { resultados: ordenados.slice(0, 20), errores: ultima.errores, filtrosQuitados }
    }
  }
  return { ...ultima, filtrosQuitados: [] }
}
