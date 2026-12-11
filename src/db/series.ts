import type { Ejemplar, Serie } from './tipos'

export interface ResumenSerie {
  /** Números enteros distintos que tienes */
  tengo: number[]
  /** Hasta dónde llega la serie: el total indicado o el número más alto que tienes */
  hasta: number
  faltan: number[]
  /** Ejemplares sin número o con número no entero (especiales, 1.5…) */
  especiales: Ejemplar[]
  /** Si se conoce el total: si están todos */
  completa: boolean | null
}

export function resumirSerie(serie: Serie, ejemplares: Ejemplar[]): ResumenSerie {
  const enteros = new Set<number>()
  const especiales: Ejemplar[] = []
  for (const e of ejemplares) {
    if (e.numero !== null && Number.isInteger(e.numero) && e.numero > 0) enteros.add(e.numero)
    else especiales.push(e)
  }
  const tengo = [...enteros].sort((a, b) => a - b)
  const hasta = Math.max(serie.totalNumeros ?? 0, tengo.at(-1) ?? 0)
  const faltan: number[] = []
  for (let i = 1; i <= hasta; i++) if (!enteros.has(i)) faltan.push(i)
  return {
    tengo,
    hasta,
    faltan,
    especiales,
    completa: serie.totalNumeros ? faltan.length === 0 : null,
  }
}

/** [3, 7, 15, 16, 17, 18] → "3, 7, 15–18" */
export function enRangos(numeros: number[]): string {
  const partes: string[] = []
  let i = 0
  while (i < numeros.length) {
    let j = i
    while (j + 1 < numeros.length && numeros[j + 1] === numeros[j] + 1) j++
    partes.push(j > i + 1 ? `${numeros[i]}–${numeros[j]}` : j === i + 1 ? `${numeros[i]}, ${numeros[j]}` : `${numeros[i]}`)
    i = j + 1
  }
  return partes.join(', ')
}

/** Días transcurridos desde una fecha AAAA-MM-DD. */
export function diasDesde(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number)
  const inicio = new Date(a, m - 1, d)
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  return Math.round((hoy.getTime() - inicio.getTime()) / 86_400_000)
}

export function textoDias(dias: number): string {
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  if (dias < 60) return `hace ${dias} días`
  const meses = Math.round(dias / 30)
  return meses < 24 ? `hace ${meses} meses` : `hace ${Math.round(dias / 365)} años`
}
