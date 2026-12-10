/** Minúsculas, sin tildes ni signos, espacios simples. Para buscar y comparar. */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim()
}

/** Deja solo dígitos y la X final de los ISBN-10. */
export function limpiarCodigo(codigo: string): string {
  return codigo.toUpperCase().replace(/[^0-9X]/g, '')
}

function isbn10Valido(c: string): boolean {
  if (!/^\d{9}[\dX]$/.test(c)) return false
  const suma = [...c].reduce((s, d, i) => s + (d === 'X' ? 10 : Number(d)) * (10 - i), 0)
  return suma % 11 === 0
}

function ean13Valido(c: string): boolean {
  if (!/^\d{13}$/.test(c)) return false
  const suma = [...c].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0)
  return suma % 10 === 0
}

/** Convierte un ISBN-10 a ISBN-13 (978…). */
export function isbn10a13(isbn10: string): string {
  const base = '978' + isbn10.slice(0, 9)
  const suma = [...base].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0)
  return base + ((10 - (suma % 10)) % 10)
}

/**
 * Clasifica un código leído o tecleado:
 * - ISBN válido → se devuelve como ISBN-13.
 * - Otro código (UPC/EAN de grapas, con o sin complemento) → codigoBarras.
 */
export function clasificarCodigo(entrada: string): { isbn: string; codigoBarras: string } {
  const c = limpiarCodigo(entrada)
  if (c.length === 10 && isbn10Valido(c)) return { isbn: isbn10a13(c), codigoBarras: '' }
  if (c.length === 13 && /^97[89]/.test(c) && ean13Valido(c)) return { isbn: c, codigoBarras: '' }
  return { isbn: '', codigoBarras: c }
}

/** Muestra un ISBN-13 con guion tras el prefijo, legible sin depender de tablas de rangos. */
export function formatearIsbn(isbn: string): string {
  return isbn.length === 13 ? `${isbn.slice(0, 3)}-${isbn.slice(3)}` : isbn
}

export function hoy(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function textoANumero(texto: string): number | null {
  const n = Number(texto.replace(',', '.').trim())
  return texto.trim() === '' || Number.isNaN(n) ? null : n
}
