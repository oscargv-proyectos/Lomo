/**
 * Copias de seguridad: exportar e importar toda la colección en un archivo.
 * Los datos solo viven en este navegador, así que la copia es la única forma
 * de no perderlos al borrar Chrome o cambiar de móvil.
 */
import { db, guardarAjuste, leerAjuste } from '../db/db'
import { normalizarTexto } from '../db/normalizar'
import type { Ejemplar, Prestamo, Serie } from '../db/tipos'
import { blobADataUrl } from './portadas'

export const VERSION_COPIA = 1

interface PortadaCopia {
  ejemplarId: string
  origen: string
  dataUrl: string
}

export interface Copia {
  app: string
  version: number
  fecha: string
  ejemplares: Ejemplar[]
  series: Serie[]
  prestamos: Prestamo[]
  portadas: PortadaCopia[]
}

// ---------- Contador de cambios (para el aviso de copia) ----------

const CLAVE_CAMBIOS = 'cambiosDesdeCopia'
let silenciar = false

function contarCambio() {
  if (silenciar) return
  try {
    localStorage.setItem(CLAVE_CAMBIOS, String(cambiosDesdeCopia() + 1))
  } catch {
    // Sin localStorage no hay aviso; no es grave
  }
}

export function cambiosDesdeCopia(): number {
  try {
    return Number(localStorage.getItem(CLAVE_CAMBIOS) ?? 0) || 0
  } catch {
    return 0
  }
}

function reiniciarCambios() {
  try {
    localStorage.setItem(CLAVE_CAMBIOS, '0')
  } catch {
    // nada
  }
}

// Cualquier alta, edición o borrado de ejemplares, series o préstamos cuenta como cambio
for (const tabla of [db.ejemplares, db.series, db.prestamos]) {
  tabla.hook('creating', contarCambio)
  tabla.hook('updating', contarCambio)
  tabla.hook('deleting', contarCambio)
}

// ---------- Exportar ----------

async function construirCopia(incluirPortadas: boolean): Promise<Copia> {
  const [ejemplares, series, prestamos] = await Promise.all([db.ejemplares.toArray(), db.series.toArray(), db.prestamos.toArray()])
  const portadas: PortadaCopia[] = []
  if (incluirPortadas) {
    for (const p of await db.portadas.toArray()) {
      portadas.push({ ejemplarId: p.ejemplarId, origen: p.origen, dataUrl: await blobADataUrl(p.blob) })
    }
  }
  // 'lomo' es el identificador interno del formato (nombre anterior): no cambia para no romper copias
  return { app: 'lomo', version: VERSION_COPIA, fecha: new Date().toISOString(), ejemplares, series, prestamos, portadas }
}

async function marcarCopiaHecha(fecha: string) {
  await guardarAjuste('ultimaCopia', fecha)
  reiniciarCambios()
}

export type ResultadoExportar = 'compartido' | 'descargado' | 'cancelado'

/**
 * Exporta la colección. Con `compartir`, abre el menú Compartir del móvil
 * (Drive, correo, WhatsApp…); si no se puede, la descarga.
 *
 * Chrome solo deja compartir ciertos tipos de archivo y .json no está entre ellos,
 * así que al compartir se envía como .txt (el contenido es el mismo y se importa igual).
 */
export async function exportar(incluirPortadas: boolean, compartir: boolean): Promise<ResultadoExportar> {
  const copia = await construirCopia(incluirPortadas)
  const texto = JSON.stringify(copia)
  const base = `entrelomos-${copia.fecha.slice(0, 10)}${incluirPortadas ? '' : '-sin-portadas'}`

  if (compartir) {
    const archivo = new File([texto], `${base}.txt`, { type: 'text/plain' })
    if (navigator.canShare?.({ files: [archivo] })) {
      try {
        await navigator.share({ files: [archivo], title: 'Copia de EntreLomos' })
        await marcarCopiaHecha(copia.fecha)
        return 'compartido'
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
        // Otro fallo al compartir: se descarga
      }
    }
  }

  descargar(new Blob([texto], { type: 'application/json' }), `${base}.json`)
  await marcarCopiaHecha(copia.fecha)
  return 'descargado'
}

export const puedeCompartirArchivos = () => {
  try {
    return !!navigator.canShare?.({ files: [new File(['x'], 'x.txt', { type: 'text/plain' })] })
  } catch {
    return false
  }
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
  await navigator.clipboard.writeText(JSON.stringify(copia))
  await marcarCopiaHecha(copia.fecha)
}

// ---------- Importar ----------

export interface ResumenCopia {
  fecha: string
  ejemplares: number
  series: number
  prestamos: number
  portadas: number
  /** Cuántos ejemplares de la copia no están ya en la colección */
  nuevos: number
}

/** Lee y valida un archivo de copia. Lanza un error con un mensaje claro si no vale. */
export async function leerCopia(archivo: File): Promise<{ copia: Copia; resumen: ResumenCopia }> {
  let datos: Partial<Copia>
  try {
    datos = JSON.parse(await archivo.text())
  } catch {
    throw new Error('El archivo no es una copia de EntreLomos (no se puede leer).')
  }
  if (!datos || (datos.app !== 'lomo' && datos.app !== 'mi-biblioteca') || !Array.isArray(datos.ejemplares)) {
    throw new Error('El archivo no es una copia de EntreLomos.')
  }
  if ((datos.version ?? 1) > VERSION_COPIA) {
    throw new Error('Esta copia es de una versión más nueva de EntreLomos. Actualiza la app y vuelve a intentarlo.')
  }
  const copia: Copia = {
    app: 'lomo',
    version: datos.version ?? 1,
    fecha: datos.fecha ?? '',
    ejemplares: datos.ejemplares,
    series: datos.series ?? [],
    prestamos: datos.prestamos ?? [],
    portadas: datos.portadas ?? [],
  }
  const existentes = new Set(await db.ejemplares.toCollection().primaryKeys())
  return {
    copia,
    resumen: {
      fecha: copia.fecha,
      ejemplares: copia.ejemplares.length,
      series: copia.series.length,
      prestamos: copia.prestamos.length,
      portadas: copia.portadas.length,
      nuevos: copia.ejemplares.filter((e) => !existentes.has(e.id)).length,
    },
  }
}

/** Completa campos que no existían en copias antiguas. */
function normalizarEjemplar(e: Ejemplar, conPortada: Set<string>): Ejemplar {
  return {
    ...e,
    sinopsis: e.sinopsis ?? '',
    portadaUrl: e.portadaUrl ?? '',
    autores: e.autores ?? [],
    // Una copia ligera no trae portadas: no se marca como que la tiene
    tienePortada: conPortada.has(e.id) ? 1 : 0,
  }
}

async function dataUrlABlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob()
}

export type ModoImportar = 'anadir' | 'reemplazar'

export interface ResultadoImportar {
  ejemplares: number
  series: number
  prestamos: number
  portadas: number
}

/**
 * - anadir: solo entra lo que no tienes (por identificador). Las series con el mismo
 *   nombre que una tuya se juntan con la tuya.
 * - reemplazar: borra la colección actual y la deja como en la copia.
 */
export async function importar(copia: Copia, modo: ModoImportar): Promise<ResultadoImportar> {
  // Las portadas se convierten antes de abrir la transacción (IndexedDB no admite esperas externas dentro)
  const blobs = new Map<string, { blob: Blob; origen: string }>()
  for (const p of copia.portadas) {
    try {
      blobs.set(p.ejemplarId, { blob: await dataUrlABlob(p.dataUrl), origen: p.origen })
    } catch {
      // Portada dañada: se ignora
    }
  }
  const conPortada = new Set(blobs.keys())

  silenciar = true
  try {
    return await db.transaction('rw', [db.ejemplares, db.series, db.prestamos, db.portadas], async () => {
      if (modo === 'reemplazar') {
        await Promise.all([db.ejemplares.clear(), db.series.clear(), db.prestamos.clear(), db.portadas.clear()])
        await db.series.bulkPut(copia.series)
        await db.ejemplares.bulkPut(copia.ejemplares.map((e) => normalizarEjemplar(e, conPortada)))
        await db.prestamos.bulkPut(copia.prestamos)
        const portadas = [...blobs.entries()].map(([ejemplarId, p]) => ({ ejemplarId, blob: p.blob, origen: p.origen as 'foto' | 'url' | 'importada' }))
        await db.portadas.bulkPut(portadas)
        return { ejemplares: copia.ejemplares.length, series: copia.series.length, prestamos: copia.prestamos.length, portadas: portadas.length }
      }

      // Añadir lo que falta
      const idsEjemplares = new Set(await db.ejemplares.toCollection().primaryKeys())
      const seriesActuales = await db.series.toArray()
      const porId = new Set(seriesActuales.map((s) => s.id))
      const porNombre = new Map(seriesActuales.map((s) => [s.nombreNorm, s.id]))
      const remapa = new Map<string, string>()
      const seriesNuevas: Serie[] = []
      for (const s of copia.series) {
        if (porId.has(s.id)) continue
        const nombreNorm = s.nombreNorm || normalizarTexto(s.nombre)
        const mismaSerie = porNombre.get(nombreNorm)
        if (mismaSerie) remapa.set(s.id, mismaSerie)
        else {
          seriesNuevas.push({ ...s, nombreNorm })
          porNombre.set(nombreNorm, s.id)
        }
      }

      const nuevos = copia.ejemplares
        .filter((e) => !idsEjemplares.has(e.id))
        .map((e) => normalizarEjemplar({ ...e, serieId: e.serieId ? (remapa.get(e.serieId) ?? e.serieId) : null }, conPortada))
      const idsNuevos = new Set(nuevos.map((e) => e.id))
      const idsPrestamos = new Set(await db.prestamos.toCollection().primaryKeys())
      const prestamos = copia.prestamos.filter((p) => !idsPrestamos.has(p.id) && idsNuevos.has(p.ejemplarId))
      const portadas = [...blobs.entries()]
        .filter(([id]) => idsNuevos.has(id))
        .map(([ejemplarId, p]) => ({ ejemplarId, blob: p.blob, origen: p.origen as 'foto' | 'url' | 'importada' }))

      await db.series.bulkAdd(seriesNuevas)
      await db.ejemplares.bulkAdd(nuevos)
      await db.prestamos.bulkAdd(prestamos)
      await db.portadas.bulkPut(portadas)
      return { ejemplares: nuevos.length, series: seriesNuevas.length, prestamos: prestamos.length, portadas: portadas.length }
    })
  } finally {
    silenciar = false
    // Tras reemplazar, la colección es idéntica a una copia: no hay cambios pendientes
    if (modo === 'reemplazar') reiniciarCambios()
  }
}

// ---------- Aviso de copia ----------

const CLAVE_POSPUESTO = 'avisoCopiaPospuesto'
const DIAS_AVISO = 30
const CAMBIOS_AVISO = 50
const CAMBIOS_PRIMERA_COPIA = 20

export interface EstadoAviso {
  mostrar: boolean
  motivo: string
}

/** ¿Toca recordar la copia? Solo si hay cambios sin copiar y ha pasado tiempo o son muchos. */
export async function estadoAvisoCopia(): Promise<EstadoAviso> {
  const cambios = cambiosDesdeCopia()
  const no = { mostrar: false, motivo: '' }
  if (cambios === 0) return no
  try {
    const hasta = Number(localStorage.getItem(CLAVE_POSPUESTO) ?? 0)
    if (Date.now() < hasta) return no
  } catch {
    // nada
  }
  const ultima = await leerAjuste<string>('ultimaCopia')
  if (!ultima) {
    return cambios >= CAMBIOS_PRIMERA_COPIA ? { mostrar: true, motivo: 'Aún no has hecho ninguna copia de tu colección.' } : no
  }
  const dias = Math.floor((Date.now() - new Date(ultima).getTime()) / 86_400_000)
  if (cambios >= CAMBIOS_AVISO) return { mostrar: true, motivo: `Llevas ${cambios} cambios desde la última copia.` }
  if (dias > DIAS_AVISO) return { mostrar: true, motivo: `Tu última copia es de hace ${dias} días y has hecho cambios desde entonces.` }
  return no
}

export function posponerAviso(dias = 7) {
  try {
    localStorage.setItem(CLAVE_POSPUESTO, String(Date.now() + dias * 86_400_000))
  } catch {
    // nada
  }
}
