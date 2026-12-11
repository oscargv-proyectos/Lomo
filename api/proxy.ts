/**
 * Función de Vercel: reenvía peticiones a Open Library y Google Books
 * cuando el navegador no puede hacerlas directamente (CORS).
 * Solo admite esos dominios y no guarda nada.
 */
declare const process: { env: Record<string, string | undefined> }

/**
 * Clave de la API de Google Books (gratuita, 1.000 consultas al día).
 * Se configura en Vercel → Settings → Environment Variables → GOOGLE_BOOKS_API_KEY.
 * Sin ella, Google suele responder 429 porque el cupo anónimo compartido está agotado.
 */
const CLAVE_GOOGLE = process.env.GOOGLE_BOOKS_API_KEY

const PERMITIDOS = [
  'openlibrary.org',
  'covers.openlibrary.org',
  'archive.org',
  'www.googleapis.com',
  'books.google.com',
  'books.googleusercontent.com',
]

const permitido = (host: string) => PERMITIDOS.some((d) => host === d || host.endsWith('.' + d))

/** Acortadores y dominios de Amazon: solo se siguen sus redirecciones, nunca se lee la página. */
const AMAZON = /^(?:www\.)?(?:amzn\.eu|amzn\.to|amzn\.com|a\.co|amazon\.(?:es|com|co\.uk|de|fr|it))$/i

/** Sigue las redirecciones de un enlace corto de Amazon y devuelve la URL final (sin descargar la página). */
async function resolver(enlace: string): Promise<Response> {
  let url: URL
  try {
    url = new URL(enlace)
  } catch {
    return new Response('URL no válida', { status: 400 })
  }
  for (let i = 0; i < 5; i++) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') break
    if (!AMAZON.test(url.hostname)) return new Response('Dominio no permitido', { status: 403 })
    // Ya tiene el código del producto: no hace falta seguir
    if (/\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}/i.test(url.pathname)) break
    const r = await fetch(url, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': 'EntreLomos/1.0' } })
    const siguiente = r.headers.get('location')
    if (!siguiente || r.status < 300 || r.status >= 400) break
    url = new URL(siguiente, url)
  }
  return Response.json({ url: url.toString() }, { headers: { 'Cache-Control': 'public, max-age=86400' } })
}

export async function GET(request: Request): Promise<Response> {
  const parametros = new URL(request.url).searchParams
  const enlace = parametros.get('resolver')
  if (enlace) return resolver(enlace)
  const destino = parametros.get('url') ?? ''
  let url: URL
  try {
    url = new URL(destino)
  } catch {
    return new Response('URL no válida', { status: 400 })
  }
  if (url.protocol !== 'https:' || !permitido(url.hostname)) {
    return new Response('Dominio no permitido', { status: 403 })
  }

  // A Google Books se le añade la clave, que nunca sale del servidor
  if (url.hostname === 'www.googleapis.com' && CLAVE_GOOGLE && !url.searchParams.has('key')) {
    url.searchParams.set('key', CLAVE_GOOGLE)
  }

  const r = await fetch(url, {
    headers: { 'User-Agent': 'EntreLomos/1.0 (catálogo personal de libros)' },
    redirect: 'follow',
  })
  // Tras redirecciones (portadas de Open Library → archive.org) se vuelve a comprobar el dominio
  if (!permitido(new URL(r.url).hostname)) return new Response('Redirección no permitida', { status: 403 })

  return new Response(r.body, {
    status: r.status,
    headers: {
      'Content-Type': r.headers.get('content-type') ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
