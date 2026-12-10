import { db, guardarAjuste } from '../db/db'
import { blobADataUrl } from './portadas'

export const VERSION_COPIA = 1

/**
 * Exporta toda la colección a JSON y la descarga.
 * La importación llega en la fase 4; el formato ya es el definitivo.
 */
async function construirCopia(incluirPortadas: boolean) {
  const [ejemplares, series, prestamos] = await Promise.all([
    db.ejemplares.toArray(),
    db.series.toArray(),
    db.prestamos.toArray(),
  ])

  const portadas: { ejemplarId: string; origen: string; dataUrl: string }[] = []
  if (incluirPortadas) {
    for (const p of await db.portadas.toArray()) {
      portadas.push({ ejemplarId: p.ejemplarId, origen: p.origen, dataUrl: await blobADataUrl(p.blob) })
    }
  }

  const copia = {
    app: 'lomo',
    version: VERSION_COPIA,
    fecha: new Date().toISOString(),
    ejemplares,
    series,
    prestamos,
    portadas,
  }

  return copia
}

export async function exportarJson(incluirPortadas: boolean): Promise<void> {
  const copia = await construirCopia(incluirPortadas)
  const blob = new Blob([JSON.stringify(copia)], { type: 'application/json' })
  const fecha = copia.fecha.slice(0, 10)
  descargar(blob, `lomo-${fecha}${incluirPortadas ? '' : '-sin-portadas'}.json`)
  await guardarAjuste('ultimaCopia', copia.fecha)
}

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Alternativa cuando no se pueden descargar archivos (vista de prueba en Claude). */
export async function copiarJson(): Promise<void> {
  const copia = await construirCopia(false)
  await navigator.clipboard.writeText(JSON.stringify(copia, null, 1))
  await guardarAjuste('ultimaCopia', copia.fecha)
}
