import Dexie, { type EntityTable } from 'dexie'
import type { Ajuste, DatosEjemplar, Ejemplar, Portada, Prestamo, Serie } from './tipos'
import { normalizarTexto } from './normalizar'

class BibliotecaDB extends Dexie {
  ejemplares!: EntityTable<Ejemplar, 'id'>
  series!: EntityTable<Serie, 'id'>
  prestamos!: EntityTable<Prestamo, 'id'>
  portadas!: EntityTable<Portada, 'ejemplarId'>
  ajustes!: EntityTable<Ajuste, 'clave'>

  constructor() {
    super('mi-biblioteca')
    this.version(1).stores({
      ejemplares: 'id, tipo, isbn, codigoBarras, serieId, [serieId+numero], estado, ubicacion, fechaAlta',
      series: 'id, &nombreNorm',
      prestamos: 'id, ejemplarId, activo',
      portadas: 'ejemplarId',
      ajustes: 'clave',
    })
    // v2: sinopsis y portada remota de respaldo
    this.version(2).stores({}).upgrade((tx) =>
      tx
        .table('ejemplares')
        .toCollection()
        .modify((e: Partial<Ejemplar>) => {
          e.sinopsis ??= ''
          e.portadaUrl ??= ''
        }),
    )
  }
}

export const db = new BibliotecaDB()

/** Pide al navegador que no borre los datos. Devuelve si lo concede. */
export async function pedirPersistencia(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function leerAjuste<T>(clave: string): Promise<T | undefined> {
  return (await db.ajustes.get(clave))?.valor as T | undefined
}

export async function guardarAjuste(clave: string, valor: unknown): Promise<void> {
  await db.ajustes.put({ clave, valor })
}

/** Busca la serie por nombre normalizado y la crea si no existe. */
async function obtenerOCrearSerie(nombre: string, datos: DatosEjemplar): Promise<string | null> {
  const limpio = nombre.trim()
  if (!limpio) return null
  const nombreNorm = normalizarTexto(limpio)
  const existente = await db.series.where('nombreNorm').equals(nombreNorm).first()
  if (existente) return existente.id
  const id = crypto.randomUUID()
  await db.series.add({ id, nombre: limpio, nombreNorm, tipo: datos.tipo, totalNumeros: null, cerrada: 0 })
  return id
}

/** Ejemplares que parecen el mismo: mismo ISBN/código, o mismo título y número. */
export async function buscarDuplicados(datos: DatosEjemplar, excluirId?: string): Promise<Ejemplar[]> {
  const encontrados = new Map<string, Ejemplar>()
  if (datos.isbn) (await db.ejemplares.where('isbn').equals(datos.isbn).toArray()).forEach((e) => encontrados.set(e.id, e))
  if (datos.codigoBarras)
    (await db.ejemplares.where('codigoBarras').equals(datos.codigoBarras).toArray()).forEach((e) => encontrados.set(e.id, e))

  const tituloNorm = normalizarTexto(datos.titulo)
  const serieNorm = normalizarTexto(datos.serieNombre)
  const serie = serieNorm ? await db.series.where('nombreNorm').equals(serieNorm).first() : undefined
  await db.ejemplares
    .filter((e) => {
      if (normalizarTexto(e.titulo) === tituloNorm && e.numero === datos.numero) return true
      // Mismo número dentro de la misma serie, aunque el título difiera
      return !!serie && datos.numero !== null && e.serieId === serie.id && e.numero === datos.numero
    })
    .each((e) => encontrados.set(e.id, e))

  if (excluirId) encontrados.delete(excluirId)
  return [...encontrados.values()]
}

/** Crea o actualiza un ejemplar. `portada`: Blob nuevo, null para quitarla, undefined para no tocarla. */
export async function guardarEjemplar(
  datos: DatosEjemplar,
  opciones: { id?: string; portada?: Blob | null; origenPortada?: Portada['origen'] } = {},
): Promise<string> {
  return db.transaction('rw', db.ejemplares, db.series, db.portadas, async () => {
    const id = opciones.id ?? crypto.randomUUID()
    const anterior = opciones.id ? await db.ejemplares.get(opciones.id) : undefined
    const serieId = await obtenerOCrearSerie(datos.serieNombre, datos)
    const { serieNombre: _, ...resto } = datos

    let tienePortada: 0 | 1 = anterior?.tienePortada ?? 0
    if (opciones.portada) {
      await db.portadas.put({ ejemplarId: id, blob: opciones.portada, origen: opciones.origenPortada ?? 'foto' })
      tienePortada = 1
    } else if (opciones.portada === null) {
      await db.portadas.delete(id)
      tienePortada = 0
    }

    await db.ejemplares.put({
      ...resto,
      titulo: resto.titulo.trim(),
      id,
      serieId,
      fechaAlta: anterior?.fechaAlta ?? new Date().toISOString(),
      tienePortada,
    })
    return id
  })
}

export async function borrarEjemplar(id: string): Promise<void> {
  await db.transaction('rw', db.ejemplares, db.portadas, db.prestamos, db.series, async () => {
    const ejemplar = await db.ejemplares.get(id)
    await db.ejemplares.delete(id)
    await db.portadas.delete(id)
    await db.prestamos.where('ejemplarId').equals(id).delete()
    // Si la serie se queda vacía, se borra también
    if (ejemplar?.serieId && (await db.ejemplares.where('serieId').equals(ejemplar.serieId).count()) === 0) {
      await db.series.delete(ejemplar.serieId)
    }
  })
}

// ---------- Series ----------

export async function actualizarSerie(id: string, cambios: { nombre?: string; totalNumeros?: number | null; cerrada?: 0 | 1 }): Promise<void> {
  const datos: Partial<Serie> = { ...cambios }
  if (cambios.nombre !== undefined) {
    const nombre = cambios.nombre.trim()
    if (!nombre) throw new Error('El nombre no puede quedar vacío')
    const nombreNorm = normalizarTexto(nombre)
    const otra = await db.series.where('nombreNorm').equals(nombreNorm).first()
    if (otra && otra.id !== id) throw new Error(`Ya existe la serie «${otra.nombre}»`)
    datos.nombre = nombre
    datos.nombreNorm = nombreNorm
  }
  await db.series.update(id, datos)
}

// ---------- Préstamos ----------

export async function prestar(ejemplarId: string, persona: string, fecha: string): Promise<void> {
  await db.transaction('rw', db.prestamos, async () => {
    // Un ejemplar solo puede estar prestado una vez a la vez
    await db.prestamos
      .where('ejemplarId')
      .equals(ejemplarId)
      .filter((p) => p.activo === 1)
      .modify({ activo: 0, fechaDevolucion: fecha })
    await db.prestamos.add({ id: crypto.randomUUID(), ejemplarId, persona: persona.trim(), fechaPrestamo: fecha, fechaDevolucion: null, activo: 1 })
  })
}

export async function devolver(prestamoId: string, fecha: string): Promise<void> {
  await db.prestamos.update(prestamoId, { activo: 0, fechaDevolucion: fecha })
}

// ---------- Ubicaciones ----------

/** Cambia el nombre de una ubicación en todos sus ejemplares (si ya existe, se fusionan). */
export async function renombrarUbicacion(actual: string, nueva: string): Promise<number> {
  return db.ejemplares.where('ubicacion').equals(actual).modify({ ubicacion: nueva.trim() })
}
