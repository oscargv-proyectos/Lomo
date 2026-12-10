import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'

/** useState que sobrevive a cambiar de pantalla (sessionStorage) o a cerrar la app (localStorage). */
export function useGuardado<T>(clave: string, inicial: T, almacen: 'sesion' | 'local' = 'sesion') {
  const storage = almacen === 'local' ? localStorage : sessionStorage
  const [valor, setValor] = useState<T>(() => {
    try {
      const guardado = storage.getItem(clave)
      if (!guardado) return inicial
      const leido = JSON.parse(guardado)
      // En objetos se mezclan con el inicial por si se añaden campos nuevos
      return inicial && typeof inicial === 'object' && !Array.isArray(inicial) ? { ...inicial, ...leido } : leido
    } catch {
      return inicial
    }
  })
  useEffect(() => {
    storage.setItem(clave, JSON.stringify(valor))
  }, [clave, valor, storage])
  return [valor, setValor] as const
}

/** true cuando el elemento entra (o está cerca de entrar) en pantalla. Se queda en true. */
export function useVisible<T extends Element>() {
  const ref = useRef<T>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || visible) return
    const obs = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: '400px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [visible])
  return [ref, visible] as const
}

/** URL temporal de la portada guardada; se libera al desmontar. */
export function usePortadaUrl(ejemplarId: string | undefined, cargar = true): string | null {
  const portada = useLiveQuery(
    () => (ejemplarId && cargar ? db.portadas.get(ejemplarId) : undefined),
    [ejemplarId, cargar],
  )
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!portada) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(portada.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [portada])
  return url
}

/** URL temporal para un Blob en memoria (vista previa del formulario). */
export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

/** Valores distintos ya usados en un campo, para autocompletar. */
export function useValoresUsados(campo: 'ubicacion' | 'editorial' | 'idioma' | 'formato'): string[] {
  return (
    useLiveQuery(async () => {
      const valores = new Set<string>()
      await db.ejemplares.each((e) => e[campo] && valores.add(e[campo]))
      return [...valores].sort((a, b) => a.localeCompare(b, 'es'))
    }, [campo]) ?? []
  )
}

export function useNombresAutores(): string[] {
  return (
    useLiveQuery(async () => {
      const nombres = new Set<string>()
      await db.ejemplares.each((e) => e.autores.forEach((a) => nombres.add(a.nombre)))
      return [...nombres].sort((a, b) => a.localeCompare(b, 'es'))
    }) ?? []
  )
}
