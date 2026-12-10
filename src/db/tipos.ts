export type TipoEjemplar = 'libro' | 'manga' | 'comic' | 'novela-grafica'
export type EstadoLectura = 'pendiente' | 'leyendo' | 'leido'
export type RolAutor = 'autor' | 'guion' | 'dibujo'

export const TIPOS: { valor: TipoEjemplar; etiqueta: string }[] = [
  { valor: 'libro', etiqueta: 'Libro' },
  { valor: 'manga', etiqueta: 'Manga' },
  { valor: 'comic', etiqueta: 'Cómic' },
  { valor: 'novela-grafica', etiqueta: 'Novela gráfica' },
]

export const ESTADOS: { valor: EstadoLectura; etiqueta: string }[] = [
  { valor: 'pendiente', etiqueta: 'Pendiente' },
  { valor: 'leyendo', etiqueta: 'Leyendo' },
  { valor: 'leido', etiqueta: 'Leído' },
]

/** Sugerencias; el campo admite cualquier texto. */
export const FORMATOS = ['grapa', 'tomo', 'integral', 'omnibus', 'tankōbon', 'kanzenban', 'rústica', 'tapa dura', 'bolsillo']

export interface Autor {
  nombre: string
  rol: RolAutor
}

export interface Ejemplar {
  id: string
  tipo: TipoEjemplar
  titulo: string
  autores: Autor[]
  editorial: string
  isbn: string // solo dígitos (y X), vacío si no tiene
  codigoBarras: string // EAN/UPC que no es ISBN (grapas, etc.)
  anio: number | null
  idioma: string
  serieId: string | null
  numero: number | null // admite decimales (1.5) para especiales
  formato: string
  estado: EstadoLectura
  valoracion: number | null // 1–5
  fechaLectura: string | null // AAAA-MM-DD
  ubicacion: string
  precio: number | null
  notas: string
  sinopsis: string
  fechaAlta: string // ISO
  tienePortada: 0 | 1
  /** Portada remota si no se pudo descargar; se muestra con conexión */
  portadaUrl: string
}

export interface Serie {
  id: string
  nombre: string
  nombreNorm: string
  tipo: TipoEjemplar
  totalNumeros: number | null
  cerrada: 0 | 1
}

export interface Prestamo {
  id: string
  ejemplarId: string
  persona: string
  fechaPrestamo: string // AAAA-MM-DD
  fechaDevolucion: string | null
  activo: 0 | 1 // IndexedDB no indexa booleanos
}

export interface Portada {
  ejemplarId: string
  blob: Blob
  origen: 'foto' | 'url' | 'importada'
}

export interface Ajuste {
  clave: string
  valor: unknown
}

/** Lo que maneja el formulario: un ejemplar sin id ni metadatos, con la serie en texto. */
export type DatosEjemplar = Omit<Ejemplar, 'id' | 'fechaAlta' | 'serieId' | 'tienePortada'> & {
  serieNombre: string
}
