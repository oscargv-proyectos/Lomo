/**
 * Función de Vercel: reenvía peticiones a Open Library y Google Books
 * cuando el navegador no puede hacerlas directamente (CORS).
 * Solo admite esos dominios y no guarda nada.
 */
const PERMITIDOS = [
  'openlibrary.org',
  'covers.openlibrary.org',
  'archive.org',
  'www.googleapis.com',
  'books.google.com',
  'books.googleusercontent.com',
]

const permitido = (host: string) => PERMITIDOS.some((d) => host === d || host.endsWith('.' + d))

export async function GET(request: Request): Promise<Response> {
  const destino = new URL(request.url).searchParams.get('url') ?? ''
  let url: URL
  try {
    url = new URL(destino)
  } catch {
    return new Response('URL no válida', { status: 400 })
  }
  if (url.protocol !== 'https:' || !permitido(url.hostname)) {
    return new Response('Dominio no permitido', { status: 403 })
  }

  const r = await fetch(url, {
    headers: { 'User-Agent': 'Lomo/1.0 (catálogo personal de libros)' },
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
